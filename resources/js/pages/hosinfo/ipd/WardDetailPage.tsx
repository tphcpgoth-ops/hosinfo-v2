import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Badge, Button, Card, CardBody, Col, Form, Row, Spinner } from 'react-bootstrap';
import IconifyIcon from '@/components/wrappers/IconifyIcon';
import axios from 'axios';
import Swal from 'sweetalert2';
import {
    BedSlot,
    evaluateBedAlerts,
    EvaluatedBed,
    MonitorRule,
    MonitorSetting,
    playClinicalAlertChime,
} from './components/bedMonitorTypes';
import BedMonitorCard from './components/BedMonitorCard';
import BedClinicalDrawer from './components/BedClinicalDrawer';
import AlertRulesModal from './components/AlertRulesModal';

type WardDetailPageProps = {
    wardId: string;
    api_token: string;
    external_api_url: string;
    wards: any[];
    onWardChange?: (nextWardId: string) => void;
};

const DEFAULT_SETTINGS: MonitorSetting = {
    ward_code: '03',
    refresh_interval_sec: 30,
    theme_mode: 'dark',
    sound_enabled: true,
    sort_critical_first: true,
    show_empty_beds: true,
    privacy_mask_name: false,
    grid_density: 'standard',
    auto_rotate_sec: 0,
    line_notify_enabled: false,
    line_notify_department_ids: [],
    line_notify_user_ids: [],
    line_cooldown_minutes: 180,
};

const WardDetailPage = ({ wardId, api_token, external_api_url, wards, onWardChange }: WardDetailPageProps) => {
    const apiUrl = external_api_url || 'http://127.0.0.1:8800';
    const [activeToken, setActiveToken] = useState<string>(api_token || '');
    const [currentWard, setCurrentWard] = useState<string>(wardId);

    // โหมดแสดงผลเต็มจอ (เฉพาะเตียง) — รองรับพารามิเตอร์ ?ward=03&monitor=1 สำหรับเปิดบนจอ TV อัตโนมัติ
    const [isFullscreenMonitor, setIsFullscreenMonitor] = useState<boolean>(() => {
        if (typeof window === 'undefined') return false;
        return new URLSearchParams(window.location.search).get('monitor') === '1';
    });

    const [loading, setLoading] = useState<boolean>(true);
    const [refreshing, setRefreshing] = useState<boolean>(false);
    const [error, setError] = useState<string | null>(null);

    // ข้อมูลผังเตียงและสรุปตึกจาก HOSxP Live API
    const [wardMeta, setWardMeta] = useState<{ ward: string; name: string; bedcount: number } | null>(null);
    const [rooms, setRooms] = useState<Array<{ roomno: string; name: string }>>([]);
    const [summary, setSummary] = useState<any>(null);
    const [beds, setBeds] = useState<BedSlot[]>([]);
    const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

    // การตั้งค่าและกฎแจ้งเตือนจาก Laravel Backend
    const [settings, setSettings] = useState<MonitorSetting>({ ...DEFAULT_SETTINGS, ward_code: wardId });
    const [rules, setRules] = useState<MonitorRule[]>([]);
    const [ackMap, setAckMap] = useState<Record<string, string>>({});
    const [canManage, setCanManage] = useState<boolean>(false);
    const [lineOaConfigured, setLineOaConfigured] = useState<boolean>(false);
    const [departments, setDepartments] = useState<any[]>([]);
    const [lineLinkedUsers, setLineLinkedUsers] = useState<any[]>([]);

    // ตัวกรองและการควบคุมหน้างานแบบด่วนบนหน้าจอ
    const [roomFilter, setRoomFilter] = useState<string>('all');
    const [alertFilter, setAlertFilter] = useState<'all' | 'critical' | 'warning' | 'occupied'>('all');
    const [showSummaryCards, setShowSummaryCards] = useState<boolean>(false);
    const [clockStr, setClockStr] = useState<string>('');
    const [countdownSec, setCountdownSec] = useState<number>(30);
    const [carouselPage, setCarouselPage] = useState<number>(0);

    // Modal & Clinical Drawer
    const [selectedBed, setSelectedBed] = useState<EvaluatedBed | null>(null);
    const [showRulesModal, setShowRulesModal] = useState<boolean>(false);

    const playedSoundSigsRef = useRef<Set<string>>(new Set());
    const sentLineSigsRef = useRef<Set<string>>(new Set());

    useEffect(() => {
        setCurrentWard(wardId);
        setRoomFilter('all');
        setCarouselPage(0);
    }, [wardId]);

    const wardName = useMemo(() => {
        if (wardMeta?.name) return wardMeta.name;
        return (wards || []).find((w: any) => w.ward === currentWard)?.name || `ตึก ${currentWard}`;
    }, [wardMeta, wards, currentWard]);

    // นาฬิกาดิจิทัลแบบ Live บนจอมอนิเตอร์
    useEffect(() => {
        const updateClock = () => {
            const now = new Date();
            setClockStr(
                now.toLocaleTimeString('th-TH', {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                }) + ' น.'
            );
        };
        updateClock();
        const t = setInterval(updateClock, 1000);
        return () => clearInterval(t);
    }, []);

    // โหลดกฎการแจ้งเตือน การตั้งค่าตึก และต่ออายุ JWT Token จาก Laravel
    const fetchMonitorConfig = useCallback(async (wCode: string) => {
        try {
            const res = await axios.get(`/hosinfo/ipd/monitor/config?ward=${encodeURIComponent(wCode)}`);
            const d = res.data;
            if (d.api_token) {
                setActiveToken(d.api_token);
            }
            if (d.settings) {
                setSettings(d.settings);
                setCountdownSec(d.settings.refresh_interval_sec || 30);
            }
            setRules(d.rules || []);
            setAckMap(d.acknowledged_signatures || {});
            setCanManage(Boolean(d.can_manage));
            setLineOaConfigured(Boolean(d.line_oa_configured));
            setDepartments(d.departments || []);
            setLineLinkedUsers(d.line_linked_users || []);
            return d.api_token as string | undefined;
        } catch (e) {
            console.error('Failed to load monitor config:', e);
            return undefined;
        }
    }, []);

    // โหลดผังเตียง สัญญาณชีพ และผลตรวจ Lab จาก FastAPI HOSxP
    const fetchBedMonitorData = useCallback(
        async (wCode: string, silent = false, tokenOverride?: string) => {
            const tok = tokenOverride || activeToken;
            try {
                if (!silent) setLoading(true);
                else setRefreshing(true);

                const res = await axios.get(`${apiUrl}/api/v1/ward/${encodeURIComponent(wCode)}/bed-monitor`, {
                    headers: { Authorization: `Bearer ${tok}` },
                });

                setWardMeta(res.data.ward || null);
                setRooms(res.data.rooms || []);
                setSummary(res.data.summary || null);
                setBeds(res.data.beds || []);
                setLastUpdated(new Date());
                setError(null);
            } catch (err: any) {
                // หาก JWT Token หมดอายุระหว่างเปิดจอ TV ทิ้งไว้ข้ามวัน ให้ขอ Token ใหม่จาก Laravel อัตโนมัติทันที
                if (err.response?.status === 401) {
                    const freshTok = await fetchMonitorConfig(wCode);
                    if (freshTok && freshTok !== tok) {
                        return fetchBedMonitorData(wCode, silent, freshTok);
                    }
                }
                console.error('Bed Monitor API Error:', err);
                const msg = err.response?.data?.detail || err.message || 'ไม่สามารถเชื่อมต่อกับ HOSxP API ได้';
                setError(`API Error: ${msg}`);
            } finally {
                setLoading(false);
                setRefreshing(false);
            }
        },
        [apiUrl, activeToken, fetchMonitorConfig]
    );

    // โหลดเริ่มต้นเมื่อเปลี่ยนตึก
    useEffect(() => {
        if (!currentWard) return;
        let mounted = true;
        (async () => {
            const freshToken = await fetchMonitorConfig(currentWard);
            if (mounted) {
                await fetchBedMonitorData(currentWard, false, freshToken);
            }
        })();
        return () => {
            mounted = false;
        };
    }, [currentWard]);

    // ระบบนับถอยหลัง & Live Polling อัตโนมัติ
    useEffect(() => {
        const intervalSec = Math.max(10, settings.refresh_interval_sec || 30);
        setCountdownSec(intervalSec);

        const tick = setInterval(() => {
            setCountdownSec((prev) => {
                if (prev <= 1) {
                    fetchBedMonitorData(currentWard, true);
                    return intervalSec;
                }
                return prev - 1;
            });
        }, 1000);

        // ซิงค์กฎการแจ้งเตือนจาก Server ทุก 5 นาที เผื่อหัวหน้าตึกปรับเกณฑ์จากเครื่องอื่น
        const cfgSync = setInterval(() => {
            fetchMonitorConfig(currentWard);
        }, 300000);

        return () => {
            clearInterval(tick);
            clearInterval(cfgSync);
        };
    }, [currentWard, settings.refresh_interval_sec, fetchBedMonitorData, fetchMonitorConfig]);

    // ประมวลผลกฎแจ้งเตือนกับทุกเตียงในหอผู้ป่วย
    const evaluatedBeds: EvaluatedBed[] = useMemo(() => {
        const baseSlots = beds.filter((b) => !b.is_extra_inactive);
        const list = baseSlots.map((slot) => evaluateBedAlerts(slot, rules, ackMap));

        if (settings.sort_critical_first) {
            const rank = { critical: 3, warning: 2, info: 1, normal: 0 };
            list.sort((a, b) => {
                // เตียงมีคนไข้ที่มีแจ้งเตือนขึ้นก่อนเตียงปกติ และเตียงว่างไว้ท้ายสุด
                if (a.slot.is_occupied !== b.slot.is_occupied) {
                    return a.slot.is_occupied ? -1 : 1;
                }
                if (rank[b.highestSeverity] !== rank[a.highestSeverity]) {
                    return rank[b.highestSeverity] - rank[a.highestSeverity];
                }
                return a.slot.bedno.localeCompare(b.slot.bedno, undefined, { numeric: true });
            });
        }

        return list;
    }, [beds, rules, ackMap, settings.sort_critical_first]);

    // สถิติจำนวนเตียงตามระดับแจ้งเตือน
    const alertCounts = useMemo(() => {
        let critical = 0;
        let warning = 0;
        let occupied = 0;
        for (const eb of evaluatedBeds) {
            if (eb.slot.is_occupied) {
                occupied++;
                if (eb.highestSeverity === 'critical') critical++;
                else if (eb.highestSeverity === 'warning') warning++;
            }
        }
        return { critical, warning, occupied };
    }, [evaluatedBeds]);

    // ส่งเสียงเตือนอัตโนมัติเมื่อพบสัญญาณวิกฤตใหม่ และส่งแจ้งเตือนเข้า LINE OA หากเปิดใช้งาน
    useEffect(() => {
        if (evaluatedBeds.length === 0) return;

        let shouldPlayCriticalSound = false;
        const lineCandidates: any[] = [];

        for (const eb of evaluatedBeds) {
            const pt = eb.slot.patient;
            if (!pt) continue;

            for (const al of eb.alerts) {
                if (al.play_sound && !al.is_acknowledged && !playedSoundSigsRef.current.has(al.signature)) {
                    playedSoundSigsRef.current.add(al.signature);
                    shouldPlayCriticalSound = true;
                }
            }

            if (settings.line_notify_enabled) {
                const lineAlerts = eb.alerts.filter((a) => a.notify_line && !sentLineSigsRef.current.has(a.signature));
                if (lineAlerts.length > 0) {
                    const combinedSig = lineAlerts.map((a) => a.signature).join(';').slice(0, 185);
                    if (!sentLineSigsRef.current.has(combinedSig)) {
                        lineAlerts.forEach((a) => sentLineSigsRef.current.add(a.signature));
                        sentLineSigsRef.current.add(combinedSig);

                        const vs = pt.vitals;
                        const vsText = [
                            vs.temp ? `T ${vs.temp.toFixed(1)}°C` : null,
                            vs.pulse ? `PR ${Math.round(vs.pulse)}` : null,
                            vs.rr ? `RR ${Math.round(vs.rr)}` : null,
                            vs.bps ? `BP ${Math.round(vs.bps)}/${vs.bpd ? Math.round(vs.bpd) : '-'}` : null,
                            vs.spo2 ? `SpO2 ${Math.round(vs.spo2)}%` : null,
                            vs.mews_score !== null ? `MEWS ${vs.mews_score}` : null,
                        ]
                            .filter(Boolean)
                            .join(' • ');

                        lineCandidates.push({
                            an: pt.an,
                            bedno: eb.slot.bedno,
                            patient_name: pt.full_name,
                            age_y: pt.age_y,
                            doctor_name: pt.doctorname || '-',
                            vitals_summary: vsText || 'ไม่มีข้อมูล V/S',
                            signature: combinedSig,
                            items: lineAlerts.map((a) => a.detail_text),
                        });
                    }
                }
            }
        }

        if (shouldPlayCriticalSound && settings.sound_enabled) {
            playClinicalAlertChime('critical');
        }

        if (settings.line_notify_enabled && lineCandidates.length > 0) {
            axios
                .post('/hosinfo/ipd/monitor/line-notify', {
                    ward_code: currentWard,
                    ward_name: wardName,
                    alerts: lineCandidates.slice(0, 10),
                })
                .catch(() => {});
        }
    }, [evaluatedBeds, settings.sound_enabled, settings.line_notify_enabled, currentWard, wardName]);

    // กรองรายการเตียงตามตัวกรองหน้าจอ
    const visibleBeds = useMemo(() => {
        return evaluatedBeds.filter((eb) => {
            if (!settings.show_empty_beds && !eb.slot.is_occupied) return false;
            if (roomFilter !== 'all' && eb.slot.roomno !== roomFilter) return false;
            if (alertFilter === 'occupied' && !eb.slot.is_occupied) return false;
            if (alertFilter === 'critical' && eb.highestSeverity !== 'critical') return false;
            if (alertFilter === 'warning' && eb.highestSeverity !== 'warning' && eb.highestSeverity !== 'critical') return false;
            return true;
        });
    }, [evaluatedBeds, settings.show_empty_beds, roomFilter, alertFilter]);

    // ระบบสลับหน้าอัตโนมัติ (Auto-Rotate Carousel) เมื่อเปิดตั้งค่าไว้
    const pageSize = settings.grid_density === 'compact' ? 24 : settings.grid_density === 'large' ? 12 : 16;
    const totalPages = settings.auto_rotate_sec > 0 ? Math.max(1, Math.ceil(visibleBeds.length / pageSize)) : 1;

    useEffect(() => {
        if (settings.auto_rotate_sec <= 0 || totalPages <= 1) {
            setCarouselPage(0);
            return;
        }
        const timer = setInterval(() => {
            setCarouselPage((p) => (p + 1) % totalPages);
        }, settings.auto_rotate_sec * 1000);
        return () => clearInterval(timer);
    }, [settings.auto_rotate_sec, totalPages]);

    const pagedBeds = useMemo(() => {
        if (settings.auto_rotate_sec <= 0 || totalPages <= 1) return visibleBeds;
        const start = carouselPage * pageSize;
        return visibleBeds.slice(start, start + pageSize);
    }, [visibleBeds, settings.auto_rotate_sec, totalPages, carouselPage, pageSize]);

    // จัดการเข้า-ออกโหมดแสดงผลเต็มจอ (เฉพาะเตียง)
    const enterFullscreenMonitor = async () => {
        setIsFullscreenMonitor(true);
        try {
            if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
                await document.documentElement.requestFullscreen();
            }
        } catch {
            // fallback full-viewport overlay works even if browser blocks native fullscreen
        }
    };

    const exitFullscreenMonitor = async () => {
        setIsFullscreenMonitor(false);
        try {
            if (document.fullscreenElement && document.exitFullscreen) {
                await document.exitFullscreen();
            }
        } catch {
            // ignore
        }
    };

    useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape' && isFullscreenMonitor && !showRulesModal && !selectedBed) {
                setIsFullscreenMonitor(false);
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [isFullscreenMonitor, showRulesModal, selectedBed]);

    // สลับตึก
    const handleSwitchWard = (nextWard: string) => {
        setCurrentWard(nextWard);
        if (typeof window !== 'undefined') {
            const url = new URL(window.location.href);
            url.searchParams.set('ward', nextWard);
            window.history.pushState({}, '', url.toString());
        }
        onWardChange?.(nextWard);
    };

    // กดรับทราบแจ้งเตือนรายเตียง (Acknowledge)
    const handleAcknowledgeBed = async (bed: EvaluatedBed, e?: React.MouseEvent) => {
        if (e) e.stopPropagation();
        const pt = bed.slot.patient;
        if (!pt) return;
        const sigs = bed.alerts.filter((a) => !a.is_acknowledged).map((a) => a.signature);
        if (sigs.length === 0) return;

        try {
            const res = await axios.post('/hosinfo/ipd/monitor/ack', {
                ward_code: currentWard,
                an: pt.an,
                bedno: bed.slot.bedno,
                signatures: sigs,
                mute_minutes: 60,
            });
            setAckMap(res.data.acknowledged_signatures || {});
        } catch {
            Swal.fire({ icon: 'error', title: 'ไม่สามารถบันทึกการรับทราบได้' });
        }
    };

    const isDark = isFullscreenMonitor ? settings.theme_mode === 'dark' : false;

    const gridColsClass =
        settings.grid_density === 'compact'
            ? 'col-xxl-2 col-xl-3 col-lg-3 col-md-4 col-sm-6'
            : settings.grid_density === 'large'
              ? 'col-xxl-4 col-xl-4 col-lg-6 col-md-6'
              : 'col-xxl-3 col-xl-3 col-lg-4 col-md-6';

    return (
        <>
            <style>{`
                @keyframes ipdCriticalGlow {
                    0%, 100% {
                        box-shadow: 0 0 8px rgba(239, 68, 68, 0.35), inset 0 0 0 1px rgba(239, 68, 68, 0.4);
                        border-color: #ef4444;
                    }
                    50% {
                        box-shadow: 0 0 24px rgba(239, 68, 68, 0.95), inset 0 0 10px rgba(239, 68, 68, 0.35);
                        border-color: #fca5a5;
                    }
                }
                .ipd-bed-critical-pulse {
                    animation: ipdCriticalGlow 1.35s infinite ease-in-out;
                }
                @keyframes liveDotPulse {
                    0% { transform: scale(0.9); opacity: 1; }
                    50% { transform: scale(1.25); opacity: 0.55; }
                    100% { transform: scale(0.9); opacity: 1; }
                }
                .ipd-live-dot {
                    width: 9px;
                    height: 9px;
                    border-radius: 50%;
                    background-color: #22c55e;
                    display: inline-block;
                    animation: liveDotPulse 1.5s infinite;
                }
            `}</style>

            <div
                className={isFullscreenMonitor ? 'ipd-fullscreen-monitor-canvas' : 'ward-detail-container'}
                style={
                    isFullscreenMonitor
                        ? {
                              position: 'fixed',
                              inset: 0,
                              zIndex: 1045,
                              backgroundColor: isDark ? '#0b1120' : '#f1f5f9',
                              color: isDark ? '#f8fafc' : '#0f172a',
                              overflowY: 'auto',
                              padding: '12px 16px',
                          }
                        : undefined
                }
            >
                {/* ══════════════════════════════════════════════════════════════════════
                    TOP MONITOR COMMAND BAR (รองรับทั้งโหมดหน้าเว็บปกติ และโหมดเต็มจอเฉพาะเตียง)
                ══════════════════════════════════════════════════════════════════════ */}
                <div
                    className="rounded-3 mb-3 px-3 py-2 d-flex flex-wrap align-items-center justify-content-between gap-2 shadow-sm"
                    style={{
                        backgroundColor: isDark ? '#1e293b' : '#ffffff',
                        border: isDark ? '1px solid rgba(148,163,184,0.2)' : '1px solid #e2e8f0',
                    }}
                >
                    {/* ซ้าย: ชื่อตึก + สลับตึก + สถานะ LIVE + สรุปจำนวนเตียง */}
                    <div className="d-flex flex-wrap align-items-center gap-2">
                        <div className="d-flex align-items-center gap-2">
                            <div
                                className="rounded-2 d-flex align-items-center justify-content-center bg-primary text-white"
                                style={{ width: '36px', height: '36px' }}
                            >
                                <IconifyIcon icon="tabler:device-heart-monitor" className="fs-22" />
                            </div>
                            <div>
                                <div className="d-flex align-items-center gap-2">
                                    <Form.Select
                                        size="sm"
                                        value={currentWard}
                                        onChange={(e) => handleSwitchWard(e.target.value)}
                                        className="fw-bold border-0 py-0 ps-1 pe-4"
                                        style={{
                                            fontSize: '16px',
                                            backgroundColor: 'transparent',
                                            color: isDark ? '#ffffff' : '#0f172a',
                                            width: 'auto',
                                            cursor: 'pointer',
                                        }}
                                    >
                                        {(wards && wards.length > 0
                                            ? wards
                                            : [{ ward: currentWard, name: wardName }]
                                        ).map((w: any) => (
                                            <option key={w.ward} value={w.ward} className="text-dark">
                                                {w.name} (รหัส {w.ward})
                                            </option>
                                        ))}
                                    </Form.Select>

                                    <span
                                        className="rounded-pill px-2 py-0 fw-bold d-inline-flex align-items-center gap-1"
                                        style={{
                                            fontSize: '11px',
                                            backgroundColor: 'rgba(34, 197, 94, 0.16)',
                                            color: '#22c55e',
                                            border: '1px solid rgba(34, 197, 94, 0.35)',
                                        }}
                                    >
                                        <span className="ipd-live-dot" />
                                        LIVE {countdownSec}s
                                    </span>
                                </div>
                                <div style={{ fontSize: '11px', color: isDark ? '#94a3b8' : '#64748b' }}>
                                    เวลา {clockStr}
                                    {lastUpdated && ` • อัปเดตล่าสุด ${lastUpdated.toLocaleTimeString('th-TH')}`}
                                    {totalPages > 1 && ` • หน้า ${carouselPage + 1}/${totalPages}`}
                                </div>
                            </div>
                        </div>

                        {/* ป้ายสรุปจำนวนเตียง & ตัวกรองสถานะคลิกด่วน */}
                        <div className="d-flex flex-wrap align-items-center gap-1 ms-lg-2">
                            <button
                                type="button"
                                onClick={() => setAlertFilter('all')}
                                className={`btn btn-sm py-1 px-2 fw-semibold ${
                                    alertFilter === 'all'
                                        ? 'btn-primary'
                                        : isDark
                                          ? 'btn-outline-light'
                                          : 'btn-outline-secondary'
                                }`}
                                style={{ fontSize: '12px' }}
                            >
                                เตียงทั้งหมด {summary?.bed_capacity ?? evaluatedBeds.length}
                            </button>

                            <button
                                type="button"
                                onClick={() => setAlertFilter(alertFilter === 'occupied' ? 'all' : 'occupied')}
                                className={`btn btn-sm py-1 px-2 fw-semibold ${
                                    alertFilter === 'occupied' ? 'btn-info text-white' : 'btn-outline-info'
                                }`}
                                style={{ fontSize: '12px' }}
                            >
                                ครองเตียง {alertCounts.occupied} • ว่าง {summary?.empty_beds ?? 0}
                            </button>

                            <button
                                type="button"
                                onClick={() => setAlertFilter(alertFilter === 'critical' ? 'all' : 'critical')}
                                className={`btn btn-sm py-1 px-2 fw-bold ${
                                    alertFilter === 'critical'
                                        ? 'btn-danger'
                                        : alertCounts.critical > 0
                                          ? 'btn-danger'
                                          : 'btn-outline-danger'
                                }`}
                                style={{ fontSize: '12px' }}
                            >
                                <IconifyIcon icon="tabler:urgent" className="me-1" />
                                วิกฤต {alertCounts.critical}
                            </button>

                            <button
                                type="button"
                                onClick={() => setAlertFilter(alertFilter === 'warning' ? 'all' : 'warning')}
                                className={`btn btn-sm py-1 px-2 fw-semibold ${
                                    alertFilter === 'warning' ? 'btn-warning text-dark' : 'btn-outline-warning'
                                }`}
                                style={{ fontSize: '12px' }}
                            >
                                เฝ้าระวัง {alertCounts.warning}
                            </button>
                        </div>
                    </div>

                    {/* ขวา: ตัวกรองโซนห้อง + ปุ่มเครื่องมือด่วน + ตั้งค่าเกณฑ์ + ปุ่มเต็มจอ (เฉพาะเตียง) */}
                    <div className="d-flex flex-wrap align-items-center gap-1">
                        {rooms.length > 1 && (
                            <Form.Select
                                size="sm"
                                value={roomFilter}
                                onChange={(e) => setRoomFilter(e.target.value)}
                                style={{ width: 'auto', fontSize: '12px' }}
                            >
                                <option value="all">ทุกโซนห้องพัก</option>
                                {rooms.map((rm) => (
                                    <option key={rm.roomno} value={rm.roomno}>
                                        {rm.name}
                                    </option>
                                ))}
                            </Form.Select>
                        )}

                        {/* ปุ่มสลับแสดงเตียงว่าง */}
                        <Button
                            size="sm"
                            variant={settings.show_empty_beds ? 'outline-success' : 'outline-secondary'}
                            className="py-1 px-2"
                            style={{ fontSize: '12px' }}
                            title="แสดง/ซ่อนเตียงว่าง"
                            onClick={() => setSettings((s) => ({ ...s, show_empty_beds: !s.show_empty_beds }))}
                        >
                            <IconifyIcon icon="tabler:bed" className="me-1" />
                            {settings.show_empty_beds ? 'รวมเตียงว่าง' : 'เฉพาะมีผู้ป่วย'}
                        </Button>

                        {/* ปุ่มเปิด/ปิดเสียงเตือน */}
                        <Button
                            size="sm"
                            variant={settings.sound_enabled ? 'outline-warning' : 'outline-secondary'}
                            className="py-1 px-2"
                            title={settings.sound_enabled ? 'เปิดเสียงเตือนอยู่ (คลิกเพื่อปิด)' : 'ปิดเสียงเตือนอยู่'}
                            onClick={() => {
                                const next = !settings.sound_enabled;
                                setSettings((s) => ({ ...s, sound_enabled: next }));
                                if (next) playClinicalAlertChime('warning');
                            }}
                        >
                            <IconifyIcon icon={settings.sound_enabled ? 'tabler:volume' : 'tabler:volume-off'} />
                        </Button>

                        {/* ปุ่มซ่อนนามสกุลผู้ป่วย (PDPA) */}
                        <Button
                            size="sm"
                            variant={settings.privacy_mask_name ? 'info' : 'outline-secondary'}
                            className="py-1 px-2"
                            title="ซ่อน/แสดงนามสกุลผู้ป่วยสำหรับจอภาพสาธารณะ (PDPA)"
                            onClick={() => setSettings((s) => ({ ...s, privacy_mask_name: !s.privacy_mask_name }))}
                        >
                            <IconifyIcon icon={settings.privacy_mask_name ? 'tabler:eye-off' : 'tabler:eye'} />
                        </Button>

                        {/* ปุ่มสลับโทนมืด/สว่างเมื่ออยู่ในโหมดเต็มจอ */}
                        {isFullscreenMonitor ? (
                            <Button
                                size="sm"
                                variant={isDark ? 'outline-light' : 'outline-dark'}
                                className="py-1 px-2"
                                title="สลับโทนสีจอมืด / จอสว่าง"
                                onClick={() =>
                                    setSettings((s) => ({ ...s, theme_mode: s.theme_mode === 'dark' ? 'light' : 'dark' }))
                                }
                            >
                                <IconifyIcon icon={isDark ? 'tabler:sun' : 'tabler:moon'} />
                            </Button>
                        ) : (
                            <Button
                                size="sm"
                                variant={showSummaryCards ? 'secondary' : 'outline-secondary'}
                                className="py-1 px-2"
                                style={{ fontSize: '12px' }}
                                onClick={() => setShowSummaryCards((v) => !v)}
                            >
                                <IconifyIcon icon="tabler:chart-bar" className="me-1" />
                                สรุปค่าใช้จ่ายตึก
                            </Button>
                        )}

                        {/* ปุ่มรีเฟรชทันที */}
                        <Button
                            size="sm"
                            variant={isDark ? 'outline-light' : 'outline-primary'}
                            className="py-1 px-2"
                            onClick={() => fetchBedMonitorData(currentWard, true)}
                            disabled={refreshing}
                            title="รีเฟรชข้อมูลทันที"
                        >
                            <IconifyIcon
                                icon="tabler:refresh"
                                className={refreshing ? 'spin' : ''}
                            />
                        </Button>

                        {/* ปุ่มตั้งค่าเกณฑ์แจ้งเตือน (เฉพาะ Admin / Head) */}
                        {canManage ? (
                            <Button
                                size="sm"
                                variant="warning"
                                className="py-1 px-2 fw-bold text-dark d-inline-flex align-items-center gap-1"
                                style={{ fontSize: '12px' }}
                                onClick={() => setShowRulesModal(true)}
                            >
                                <IconifyIcon icon="tabler:bell-cog" className="fs-16" />
                                <span>ตั้งค่าแจ้งเตือน</span>
                            </Button>
                        ) : (
                            <span
                                className="badge bg-secondary-subtle text-secondary px-2 py-1"
                                style={{ fontSize: '11px' }}
                                title="เฉพาะผู้ดูแลระบบ (Admin) หรือหัวหน้าหน่วยงาน (Head) ที่สามารถปรับเกณฑ์แจ้งเตือนได้"
                            >
                                <IconifyIcon icon="tabler:lock" className="me-1" />
                                เกณฑ์มาตรฐาน ({rules.filter((r) => r.is_active).length} กฎ)
                            </span>
                        )}

                        {/* ปุ่มเข้า/ออกโหมดแสดงผลเต็มจอ (เฉพาะเตียง) */}
                        {isFullscreenMonitor ? (
                            <Button
                                size="sm"
                                variant="danger"
                                className="py-1 px-3 fw-bold d-inline-flex align-items-center gap-1"
                                style={{ fontSize: '12.5px' }}
                                onClick={exitFullscreenMonitor}
                            >
                                <IconifyIcon icon="tabler:minimize" className="fs-16" />
                                <span>ออกจากเต็มจอ</span>
                            </Button>
                        ) : (
                            <Button
                                size="sm"
                                variant="dark"
                                className="py-1 px-3 fw-bold d-inline-flex align-items-center gap-1 shadow-xs"
                                style={{ fontSize: '12.5px' }}
                                onClick={enterFullscreenMonitor}
                            >
                                <IconifyIcon icon="tabler:maximize" className="fs-16 text-info" />
                                <span>แสดงผลเต็มจอ (เฉพาะเตียง)</span>
                            </Button>
                        )}
                    </div>
                </div>

                {/* แผงสรุปสถิติหอผู้ป่วยและค่าใช้จ่าย (ซ่อนอัตโนมัติในโหมดเต็มจอเฉพาะเตียง และพับเก็บได้ในโหมดปกติ) */}
                {!isFullscreenMonitor && showSummaryCards && summary && (
                    <Row className="g-2 mb-3">
                        <Col md={3} sm={6}>
                            <Card className="border-0 shadow-xs mb-0">
                                <CardBody className="py-2 px-3 d-flex justify-content-between align-items-center">
                                    <div>
                                        <div className="small text-muted">อัตราครองเตียงวันนี้</div>
                                        <div className="fs-18 fw-bold text-primary">{summary.occupancy_rate}%</div>
                                    </div>
                                    <Badge bg="primary-subtle" className="text-primary">
                                        {summary.occupied_beds}/{summary.bed_capacity} เตียง
                                    </Badge>
                                </CardBody>
                            </Card>
                        </Col>
                        <Col md={3} sm={6}>
                            <Card className="border-0 shadow-xs mb-0">
                                <CardBody className="py-2 px-3 d-flex justify-content-between align-items-center">
                                    <div>
                                        <div className="small text-muted">รับใหม่ / จำหน่ายวันนี้</div>
                                        <div className="fs-18 fw-bold text-dark">
                                            +{summary.admit_today} / -{summary.dch_today}
                                        </div>
                                    </div>
                                    <Badge bg="info-subtle" className="text-info">
                                        ย้ายเตียง {summary.move_today}
                                    </Badge>
                                </CardBody>
                            </Card>
                        </Col>
                        <Col md={6} sm={12}>
                            <Card className="border-0 shadow-xs mb-0">
                                <CardBody className="py-2 px-3 d-flex justify-content-between align-items-center">
                                    <div>
                                        <div className="small text-muted">ค่าใช้จ่ายสะสมผู้ป่วยที่ครองเตียงใน{wardName}</div>
                                        <div className="fs-18 fw-bold text-danger">
                                            {Number(summary.total_income || 0).toLocaleString(undefined, {
                                                minimumFractionDigits: 2,
                                                maximumFractionDigits: 2,
                                            })}{' '}
                                            บาท
                                        </div>
                                    </div>
                                    <Badge bg="success-subtle" className="text-success">
                                        {settings.line_notify_enabled ? 'เปิดแจ้งเตือน LINE OA' : 'ปิดแจ้งเตือน LINE OA'}
                                    </Badge>
                                </CardBody>
                            </Card>
                        </Col>
                    </Row>
                )}

                {error && (
                    <Alert variant="danger" className="py-2 px-3 mb-3 d-flex align-items-center justify-content-between">
                        <span>
                            <IconifyIcon icon="tabler:alert-circle" className="me-2" />
                            {error}
                        </span>
                        <Button size="sm" variant="outline-danger" onClick={() => fetchBedMonitorData(currentWard, false)}>
                            ลองเชื่อมต่อใหม่
                        </Button>
                    </Alert>
                )}

                {/* ══════════════════════════════════════════════════════════════════════
                    LIVE BED MONITOR GRID (เฉพาะเตียง)
                ══════════════════════════════════════════════════════════════════════ */}
                {loading ? (
                    <div className="d-flex flex-column justify-content-center align-items-center py-5">
                        <Spinner animation="border" variant="info" />
                        <div className="small mt-2" style={{ color: isDark ? '#94a3b8' : '#64748b' }}>
                            กำลังโหลดผังเตียงและสัญญาณชีพแบบ Live ของ{wardName}...
                        </div>
                    </div>
                ) : pagedBeds.length === 0 ? (
                    <div
                        className="text-center py-5 rounded-3"
                        style={{
                            border: isDark ? '1px dashed rgba(148,163,184,0.25)' : '1px dashed #cbd5e1',
                        }}
                    >
                        <IconifyIcon icon="tabler:bed-off" className="fs-40 opacity-50 mb-2" />
                        <div className="fw-semibold">ไม่พบรายการเตียงตามเงื่อนไขตัวกรองที่เลือก</div>
                        {alertFilter !== 'all' && (
                            <Button size="sm" variant="outline-primary" className="mt-2" onClick={() => setAlertFilter('all')}>
                                แสดงเตียงทั้งหมด
                            </Button>
                        )}
                    </div>
                ) : (
                    <div className="row g-2">
                        {pagedBeds.map((eb) => (
                            <div key={`${eb.slot.bedno}-${eb.slot.patient?.an || 'empty'}`} className={gridColsClass}>
                                <BedMonitorCard
                                    evaluated={eb}
                                    isDark={isDark}
                                    density={settings.grid_density}
                                    privacyMask={settings.privacy_mask_name}
                                    showIncome={!isFullscreenMonitor && showSummaryCards}
                                    onSelect={(bed) => setSelectedBed(bed)}
                                    onAcknowledge={(e, bed) => handleAcknowledgeBed(bed, e)}
                                />
                            </div>
                        ))}
                    </div>
                )}
            </div>

            {/* หน้าต่างสไลด์ดูกราฟแนวโน้มสัญญาณชีพและผลตรวจ Lab รายเตียง */}
            <BedClinicalDrawer
                show={Boolean(selectedBed)}
                onHide={() => setSelectedBed(null)}
                evaluatedBed={selectedBed}
                apiUrl={apiUrl}
                apiToken={activeToken}
                privacyMask={settings.privacy_mask_name}
                onAcknowledgeBed={(bed) => handleAcknowledgeBed(bed)}
            />

            {/* หน้าต่างกำหนดรายการแจ้งเตือนเอง & ตั้งค่า LINE OA (เฉพาะ Admin / Head) */}
            {canManage && (
                <AlertRulesModal
                    show={showRulesModal}
                    onHide={() => setShowRulesModal(false)}
                    wardCode={currentWard}
                    wardName={wardName}
                    rules={rules}
                    settings={settings}
                    lineOaConfigured={lineOaConfigured}
                    departments={departments}
                    lineLinkedUsers={lineLinkedUsers}
                    apiUrl={apiUrl}
                    apiToken={activeToken}
                    onUpdated={(nextRules, nextSettings) => {
                        setRules(nextRules);
                        if (nextSettings) setSettings(nextSettings);
                    }}
                />
            )}
        </>
    );
};

export default WardDetailPage;
