import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import MainLayout from '@/layouts/MainLayout';
import PageTitle from '@/components/PageTitle';
import IconifyIcon from '@/components/wrappers/IconifyIcon';
import mysqlReplicateIcon from '@/images/mysql_replicate_icon.png';
import { Head, useForm } from '@inertiajs/react';
import axios from 'axios';
import Select from 'react-select';
import Swal from 'sweetalert2';
import {
    Alert,
    Badge,
    Button,
    Card,
    CardBody,
    Col,
    Form,
    Modal,
    Row,
    Spinner,
    Table,
} from 'react-bootstrap';

interface ServerNodeStatus {
    host: string;
    database: string;
    online: boolean;
    version: string;
    server_time: string;
    latency_ms: number;
    replicate_log_queue?: number | null;
    error?: string | null;
}

interface TableComparisonRow {
    no: number;
    table: string;
    label_th: string;
    main_count: number | null;
    main_estimated_total?: number | null;
    main_last_data: string;
    replicate_count: number | null;
    replicate_estimated_total?: number | null;
    replicate_last_data: string;
    last_data_matched: boolean;
    diff: number | null;
    status_code: 'OK' | 'SYNCING' | 'WARN' | 'CRITICAL' | 'OFFLINE';
    status_text: string;
}

interface SnapshotData {
    success?: boolean;
    checked_at: string;
    mode: 'today' | 'full';
    cached?: boolean;
    overall_status: 'OK' | 'WARNING' | 'CRITICAL' | 'OFFLINE';
    overall_message: string;
    ovst_diff: number;
    max_abs_diff: number;
    mismatched_tables_count: number;
    mismatched_last_data_count: number;
    main_server: ServerNodeStatus;
    replicate_server: ServerNodeStatus;
    tables: TableComparisonRow[];
}

interface MonitorSettings {
    line_alert_enabled: boolean;
    warn_threshold: number;
    critical_threshold: number;
    cooldown_minutes: number;
    notify_admins: boolean;
    notify_department_ids: number[];
    notify_user_ids: number[];
    allowed_department_ids: number[];
    allowed_user_ids: number[];
    announce_text: string;
    last_alert_state: string;
    last_alert_sent_at: string;
}

interface MonitorEventRecord {
    id: number;
    event_type: string;
    overall_status: string;
    ovst_diff: number;
    max_abs_diff: number;
    summary_message: string;
    line_sent_count: number;
    created_at: string;
}

interface PageProps {
    settings: MonitorSettings;
    departments: Array<{ id: number; dp_name: string }>;
    users: Array<{
        id: number;
        name: string;
        role: string;
        department_id: number | null;
        line_user_id?: string | null;
    }>;
    recentEvents: MonitorEventRecord[];
    lineConfigured: boolean;
    isAdmin: boolean;
    hospitalName: string;
    initialFullscreen?: boolean;
}

function playBeepAlert() {
    try {
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(880, ctx.currentTime);
        osc.frequency.setValueAtTime(660, ctx.currentTime + 0.18);
        gain.gain.setValueAtTime(0.18, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.42);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.42);
    } catch {
        // ignore autoplay restrictions
    }
}

function formatNum(val?: number | null): string {
    if (val === null || val === undefined) return '-';
    return Number(val).toLocaleString('th-TH');
}

function formatApproxMillion(val?: number | null): string {
    if (!val || val <= 0) return '';
    if (val >= 1_000_000) return `~${(val / 1_000_000).toFixed(2)}M แถวสะสม`;
    if (val >= 1_000) return `~${(val / 1_000).toFixed(0)}K แถวสะสม`;
    return `~${val} แถว`;
}

const ReplicateMonitorPage: React.FC<PageProps> = ({
    settings,
    departments,
    users,
    recentEvents,
    lineConfigured,
    isAdmin,
    hospitalName,
    initialFullscreen = false,
}) => {
    const [mode, setMode] = useState<'today' | 'full'>('today');
    const [refreshSec, setRefreshSec] = useState<number>(10);
    const [countdown, setCountdown] = useState<number>(10);
    const [soundEnabled, setSoundEnabled] = useState<boolean>(false);
    const [isFullscreen, setIsFullscreen] = useState<boolean>(initialFullscreen);
    const [tvTheme, setTvTheme] = useState<'dark_noc' | 'classic_rcm'>('dark_noc');
    const [clockStr, setClockStr] = useState<string>('');

    const [loading, setLoading] = useState<boolean>(true);
    const [refreshing, setRefreshing] = useState<boolean>(false);
    const [snapshot, setSnapshot] = useState<SnapshotData | null>(null);
    const [settingsModalOpen, setSettingsModalOpen] = useState<boolean>(false);
    const [testingLine, setTestingLine] = useState<boolean>(false);

    const inFlightRef = useRef<boolean>(false);

    const { data, setData, post, processing } = useForm({
        line_alert_enabled: settings.line_alert_enabled ?? true,
        warn_threshold: settings.warn_threshold || 3,
        critical_threshold: settings.critical_threshold || 10,
        cooldown_minutes: settings.cooldown_minutes || 15,
        notify_admins: settings.notify_admins ?? true,
        notify_department_ids: settings.notify_department_ids || [],
        notify_user_ids: settings.notify_user_ids || [],
        allowed_department_ids: settings.allowed_department_ids || [],
        allowed_user_ids: settings.allowed_user_ids || [],
        announce_text:
            settings.announce_text ||
            'ระบบ Server Monitor เพื่อตรวจสอบสถานะการสำรองข้อมูล HOSxP ระหว่างเครื่องหลัก (10.10.10.10) กับเครื่องสำรอง (10.10.10.20)',
    });

    // นาฬิกาดิจิทัลเดินทุกวินาที
    useEffect(() => {
        const tickClock = () => {
            const now = new Date();
            const hh = String(now.getHours()).padStart(2, '0');
            const mm = String(now.getMinutes()).padStart(2, '0');
            const ss = String(now.getSeconds()).padStart(2, '0');
            setClockStr(`${hh}:${mm}:${ss}`);
        };
        tickClock();
        const timer = setInterval(tickClock, 1000);
        return () => clearInterval(timer);
    }, []);

    const softOfflineStrikeRef = useRef<number>(0);

    const fetchMonitorData = useCallback(
        async (targetMode: 'today' | 'full', forceRefresh = false) => {
            if (inFlightRef.current) return;
            inFlightRef.current = true;
            setRefreshing(true);
            try {
                const res = await axios.get('/replicate-monitor/api/status', {
                    params: {
                        mode: targetMode,
                        force: forceRefresh ? 1 : 0,
                    },
                });
                const payload = res.data as SnapshotData;

                // ป้องกันหน้าจอกะพริบแดงชั่ววูบจากเน็ตสะดุด 1 ครั้ง: หากเคย Online อยู่แล้วหลุดครั้งแรก ให้ลองเช็คซ้ำยืนยันทันทีอีก 1 รอบก่อนเปลี่ยนหน้าจอเป็น OFFLINE
                if (
                    payload?.overall_status === 'OFFLINE' &&
                    !forceRefresh &&
                    softOfflineStrikeRef.current === 0
                ) {
                    softOfflineStrikeRef.current = 1;
                    const retryRes = await axios.get('/replicate-monitor/api/status', {
                        params: { mode: targetMode, force: 1 },
                    });
                    const retryPayload = retryRes.data as SnapshotData;
                    if (retryPayload?.overall_status !== 'OFFLINE') {
                        softOfflineStrikeRef.current = 0;
                    }
                    setSnapshot(retryPayload);
                    if (
                        soundEnabled &&
                        (retryPayload?.overall_status === 'CRITICAL' ||
                            retryPayload?.overall_status === 'OFFLINE')
                    ) {
                        playBeepAlert();
                    }
                } else {
                    if (payload?.overall_status !== 'OFFLINE') {
                        softOfflineStrikeRef.current = 0;
                    }
                    setSnapshot(payload);
                    if (
                        soundEnabled &&
                        (payload?.overall_status === 'CRITICAL' ||
                            payload?.overall_status === 'OFFLINE')
                    ) {
                        playBeepAlert();
                    }
                }
            } catch {
                // รักษาข้อมูลล่าสุดบนหน้าจอไว้ชั่วคราวหาก Network กระตุก 1 รอบ
            } finally {
                setLoading(false);
                setRefreshing(false);
                inFlightRef.current = false;
                setCountdown(refreshSec);
            }
        },
        [soundEnabled, refreshSec]
    );

    useEffect(() => {
        fetchMonitorData(mode, false);
    }, [mode]);

    // ตัวนับถอยหลัง Auto-Refresh
    useEffect(() => {
        if (refreshSec <= 0) return;
        setCountdown(refreshSec);
        const timer = setInterval(() => {
            setCountdown((prev) => {
                if (prev <= 1) {
                    fetchMonitorData(mode, false);
                    return refreshSec;
                }
                return prev - 1;
            });
        }, 1000);
        return () => clearInterval(timer);
    }, [refreshSec, mode, fetchMonitorData]);

    // จัดการปุ่ม Fullscreen API
    const toggleFullscreen = async () => {
        if (!isFullscreen) {
            setIsFullscreen(true);
            try {
                if (!document.fullscreenElement) {
                    await document.documentElement.requestFullscreen();
                }
            } catch {
                // overlay fallback works even if browser blocks fullscreen
            }
        } else {
            setIsFullscreen(false);
            try {
                if (document.fullscreenElement) {
                    await document.exitFullscreen();
                }
            } catch {
                // ignore
            }
        }
    };

    useEffect(() => {
        const onFsChange = () => {
            if (!document.fullscreenElement && isFullscreen) {
                setIsFullscreen(false);
            }
        };
        document.addEventListener('fullscreenchange', onFsChange);
        return () => document.removeEventListener('fullscreenchange', onFsChange);
    }, [isFullscreen]);

    const deptOptions = useMemo(
        () => departments.map((d) => ({ value: d.id, label: d.dp_name })),
        [departments]
    );
    const linkedUserOptions = useMemo(
        () =>
            users.map((u) => ({
                value: u.id,
                label: `${u.name} (${u.line_user_id ? 'ผูก LINE แล้ว' : 'ยังไม่ผูก LINE'})`,
            })),
        [users]
    );

    const handleSaveSettings = (e: React.FormEvent) => {
        e.preventDefault();
        post('/replicate-monitor/settings', {
            preserveScroll: true,
            onSuccess: () => setSettingsModalOpen(false),
        });
    };

    const handleTestLinePush = async () => {
        setTestingLine(true);
        try {
            const res = await axios.post('/replicate-monitor/test-line');
            Swal.fire({
                icon: res.data?.success ? 'success' : 'warning',
                title: res.data?.message || 'ส่งทดสอบแล้ว',
            });
        } catch (err: any) {
            Swal.fire({
                icon: 'error',
                title: 'ไม่สามารถส่งทดสอบได้',
                text: err?.response?.data?.message || 'กรุณาตรวจสอบการตั้งค่า LINE OA',
            });
        } finally {
            setTestingLine(false);
        }
    };

    const overallStatus = snapshot?.overall_status || 'OK';
    const overallTheme = useMemo(() => {
        if (overallStatus === 'CRITICAL' || overallStatus === 'OFFLINE') {
            return {
                color: 'danger',
                hex: '#DC2626',
                badgeText:
                    overallStatus === 'OFFLINE'
                        ? 'OFFLINE • ขาดการเชื่อมต่อ'
                        : 'CRITICAL • ข้อมูลตามหลังเกินเกณฑ์!',
                icon: 'tabler:alert-octagon-filled',
            };
        }
        if (overallStatus === 'WARNING') {
            return {
                color: 'warning',
                hex: '#D97706',
                badgeText: 'WARNING • กำลังซิงค์ข้อมูล',
                icon: 'tabler:alert-triangle-filled',
            };
        }
        return {
            color: 'success',
            hex: '#16A34A',
            badgeText: 'ONLINE • IN SYNC (ปกติ)',
            icon: 'tabler:circle-check-filled',
        };
    }, [overallStatus]);

    const okTablesCount = useMemo(
        () => (snapshot?.tables || []).filter((t) => t.status_code === 'OK').length,
        [snapshot]
    );

    const renderStatusBadge = (row: TableComparisonRow, large = false) => {
        if (row.status_code === 'OK') {
            return (
                <span
                    className={`badge bg-success ${large ? 'fs-18 px-3 py-2' : 'fs-13 px-2 py-1'}`}
                >
                    OK
                </span>
            );
        }
        if (row.status_code === 'CRITICAL') {
            return (
                <span
                    className={`badge bg-danger rep-blink ${large ? 'fs-18 px-3 py-2' : 'fs-13 px-2 py-1'}`}
                >
                    {row.status_text}
                </span>
            );
        }
        if (row.status_code === 'WARN' || row.status_code === 'SYNCING') {
            return (
                <span
                    className={`badge bg-warning text-dark rep-blink ${large ? 'fs-18 px-3 py-2' : 'fs-13 px-2 py-1'}`}
                >
                    {row.status_text}
                </span>
            );
        }
        return (
            <span className={`badge bg-secondary ${large ? 'fs-16 px-3 py-2' : 'fs-12'}`}>
                {row.status_text}
            </span>
        );
    };

    return (
        <MainLayout>
            <Head title="HOSxP Replicate Server Monitor (10.10.10.10 vs 10.10.10.20)" />

            <style>{`
                @keyframes repPulseBlink {
                    0%, 100% { opacity: 1; }
                    50% { opacity: 0.28; }
                }
                .rep-blink {
                    animation: repPulseBlink 1.1s infinite;
                }
                @keyframes repMarquee {
                    0% { transform: translateX(100%); }
                    100% { transform: translateX(-100%); }
                }
                .rep-ticker-wrap {
                    overflow: hidden;
                    white-space: nowrap;
                    width: 100%;
                }
                .rep-ticker-content {
                    display: inline-block;
                    padding-left: 20%;
                    animation: repMarquee 26s linear infinite;
                }
            `}</style>

            {/* ═══════════════════════════════════════════════════════════════════════
                โหมดแสดงผลเต็มจอ (NOC / Classic RCM TV Wallboard Overlay)
               ═══════════════════════════════════════════════════════════════════════ */}
            {isFullscreen && (
                <div
                    style={{
                        position: 'fixed',
                        inset: 0,
                        zIndex: 9999,
                        backgroundColor: tvTheme === 'classic_rcm' ? '#F3F4F6' : '#0B1120',
                        color: tvTheme === 'classic_rcm' ? '#111827' : '#F8FAFC',
                        display: 'flex',
                        flexDirection: 'column',
                        overflow: 'hidden',
                    }}
                >
                    {/* แถบหัวจอ TV */}
                    <div
                        style={{
                            background:
                                overallStatus === 'CRITICAL' || overallStatus === 'OFFLINE'
                                    ? '#B91C1C'
                                    : tvTheme === 'classic_rcm'
                                      ? '#000099'
                                      : '#0F172A',
                            color: '#FFFFFF',
                            padding: '10px 20px',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            borderBottom: '2px solid rgba(255,255,255,0.15)',
                        }}
                    >
                        <div className="d-flex align-items-center gap-3">
                            <img
                                src={mysqlReplicateIcon}
                                alt="Replicate Icon"
                                style={{ height: '48px', objectFit: 'contain' }}
                            />
                            <div>
                                <div className="fw-bold" style={{ fontSize: '26px', lineHeight: 1.15 }}>
                                    Replicate Server Monitor &rarr; RCM ({hospitalName})
                                </div>
                                <div style={{ fontSize: '13.5px', opacity: 0.9 }}>
                                    Main: <strong>{snapshot?.main_server?.host || '10.10.10.10'}</strong> (
                                    {snapshot?.main_server?.online
                                        ? `${snapshot.main_server.latency_ms} ms`
                                        : 'OFFLINE'}
                                    ) &harr; Replicate:{' '}
                                    <strong>{snapshot?.replicate_server?.host || '10.10.10.20'}</strong> (
                                    {snapshot?.replicate_server?.online
                                        ? `${snapshot.replicate_server.latency_ms} ms`
                                        : 'OFFLINE'}
                                    ) • โหมด:{' '}
                                    <strong>
                                        {mode === 'today' ? 'ข้อมูลเคลื่อนไหววันนี้ (Live)' : 'ยอดรวมทั้งตาราง (Full)'}
                                    </strong>
                                </div>
                            </div>
                        </div>

                        <div className="d-flex align-items-center gap-3">
                            <div className="d-flex align-items-center gap-2">
                                <Button
                                    size="sm"
                                    variant={tvTheme === 'dark_noc' ? 'info' : 'outline-light'}
                                    onClick={() =>
                                        setTvTheme((t) =>
                                            t === 'dark_noc' ? 'classic_rcm' : 'dark_noc'
                                        )
                                    }
                                >
                                    {tvTheme === 'dark_noc' ? 'ธีม: Dark NOC' : 'ธีม: Classic RCM'}
                                </Button>
                                <Button
                                    size="sm"
                                    variant={soundEnabled ? 'warning' : 'outline-light'}
                                    onClick={() => setSoundEnabled((s) => !s)}
                                >
                                    <IconifyIcon
                                        icon={soundEnabled ? 'tabler:volume' : 'tabler:volume-off'}
                                    />
                                </Button>
                                <Button
                                    size="sm"
                                    variant="light"
                                    className="fw-bold"
                                    onClick={toggleFullscreen}
                                >
                                    <IconifyIcon icon="tabler:minimize" className="me-1" />
                                    ออกจากเต็มจอ
                                </Button>
                            </div>

                            <div
                                className="font-monospace fw-bold px-3 py-1 rounded"
                                style={{
                                    fontSize: '34px',
                                    backgroundColor: 'rgba(0,0,0,0.28)',
                                    letterSpacing: '1px',
                                }}
                            >
                                {clockStr}
                            </div>
                        </div>
                    </div>

                    {/* ตารางเปรียบเทียบเต็มจอขนาดตัวอักษรใหญ่ */}
                    <div style={{ flex: 1, overflowY: 'auto', padding: '12px 18px' }}>
                        <table
                            style={{
                                width: '100%',
                                borderCollapse: 'collapse',
                                fontSize: '20px',
                            }}
                        >
                            <thead>
                                <tr
                                    style={{
                                        backgroundColor:
                                            tvTheme === 'classic_rcm' ? '#000099' : '#1E293B',
                                        color: '#FFFFFF',
                                    }}
                                >
                                    <th className="text-center py-2 px-2" style={{ width: '55px' }}>
                                        No
                                    </th>
                                    <th className="py-2 px-3">Table Name</th>
                                    <th
                                        className="text-end py-2 px-3"
                                        style={{ color: '#FACC15' }}
                                    >
                                        Count Main ({snapshot?.main_server?.host || '10.10.10.10'})
                                    </th>
                                    <th className="py-2 px-3">Last Data (Main)</th>
                                    <th
                                        className="text-end py-2 px-3"
                                        style={{ color: '#38BDF8' }}
                                    >
                                        Count Replicate ({snapshot?.replicate_server?.host || '10.10.10.20'})
                                    </th>
                                    <th className="py-2 px-3">Last Data (Replicate)</th>
                                    <th className="text-center py-2 px-3">Replicate Status</th>
                                </tr>
                            </thead>
                            <tbody>
                                {(snapshot?.tables || []).map((row) => {
                                    const hasLag = row.status_code !== 'OK';
                                    const rowBg =
                                        tvTheme === 'classic_rcm'
                                            ? hasLag
                                                ? '#FEE2E2'
                                                : '#FFFFFF'
                                            : hasLag
                                              ? 'rgba(220, 38, 38, 0.22)'
                                              : 'rgba(30, 41, 59, 0.55)';
                                    const borderCol =
                                        tvTheme === 'classic_rcm'
                                            ? '#D1D5DB'
                                            : 'rgba(148, 163, 184, 0.2)';

                                    return (
                                        <tr
                                            key={row.table}
                                            style={{
                                                backgroundColor: rowBg,
                                                borderBottom: `1.5px solid ${borderCol}`,
                                            }}
                                        >
                                            <td className="text-center py-2 px-2 fw-bold">
                                                {row.no}
                                            </td>
                                            <td className="py-2 px-3">
                                                <span className="fw-bold">{row.table}</span>
                                                <span
                                                    className="ms-2"
                                                    style={{ fontSize: '14px', opacity: 0.75 }}
                                                >
                                                    ({row.label_th})
                                                </span>
                                            </td>
                                            <td
                                                className="text-end py-2 px-3 fw-bold font-monospace"
                                                style={{
                                                    color:
                                                        tvTheme === 'classic_rcm'
                                                            ? '#1D4ED8'
                                                            : '#60A5FA',
                                                    fontSize: '23px',
                                                }}
                                            >
                                                {formatNum(row.main_count)}
                                            </td>
                                            <td className="py-2 px-3 font-monospace" style={{ fontSize: '17px' }}>
                                                {row.main_last_data}
                                            </td>
                                            <td
                                                className="text-end py-2 px-3 fw-bold font-monospace"
                                                style={{
                                                    color:
                                                        tvTheme === 'classic_rcm'
                                                            ? '#1D4ED8'
                                                            : '#38BDF8',
                                                    fontSize: '23px',
                                                }}
                                            >
                                                {formatNum(row.replicate_count)}
                                            </td>
                                            <td
                                                className="py-2 px-3 font-monospace"
                                                style={{
                                                    fontSize: '17px',
                                                    color: !row.last_data_matched
                                                        ? '#F59E0B'
                                                        : undefined,
                                                    fontWeight: !row.last_data_matched ? 700 : 400,
                                                }}
                                            >
                                                {row.replicate_last_data}
                                            </td>
                                            <td className="text-center py-2 px-3">
                                                {renderStatusBadge(row, true)}
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>

                    {/* แถบข้อความวิ่งด้านล่างสไตล์ RCM */}
                    <div
                        style={{
                            backgroundColor:
                                tvTheme === 'classic_rcm' ? '#000099' : '#0F172A',
                            color: '#FFFFFF',
                            padding: '10px 20px',
                            fontSize: '20px',
                            fontWeight: 600,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            borderTop: '2px solid rgba(255,255,255,0.15)',
                        }}
                    >
                        <div className="rep-ticker-wrap">
                            <div className="rep-ticker-content">
                                {data.announce_text} • สถานะปัจจุบัน: {snapshot?.overall_message || '-'} •
                                อัปเดตล่าสุด: {snapshot?.checked_at || '-'} (รีเฟรชถัดไปใน {countdown} วินาที)
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* ═══════════════════════════════════════════════════════════════════════
                โหมดหน้าเว็บปกติ (Standard Web Dashboard)
               ═══════════════════════════════════════════════════════════════════════ */}
            <PageTitle
                title="HOSxP Replicate Server Monitor (10.10.10.10 ↔ 10.10.10.20)"
                subTitle="ระบบเปรียบเทียบสถานะการสำรองข้อมูลแบบ Real-time ระหว่างเครื่องแม่ข่ายหลักและเครื่องสำรอง"
                rightContent={
                    <div className="d-flex flex-wrap align-items-center gap-2">
                        <div className="btn-group btn-group-sm" role="group">
                            <Button
                                variant={mode === 'today' ? 'primary' : 'outline-primary'}
                                onClick={() => setMode('today')}
                                disabled={refreshing}
                            >
                                ข้อมูลวันนี้ (Live เร็วสูง)
                            </Button>
                            <Button
                                variant={mode === 'full' ? 'primary' : 'outline-primary'}
                                onClick={() => setMode('full')}
                                disabled={refreshing}
                            >
                                นับทั้งตาราง (Full Count)
                            </Button>
                        </div>

                        <Form.Select
                            size="sm"
                            style={{ width: '140px' }}
                            value={refreshSec}
                            onChange={(e) => setRefreshSec(parseInt(e.target.value, 10))}
                        >
                            <option value={5}>รีเฟรชทุก 5 วิ ({countdown}s)</option>
                            <option value={10}>รีเฟรชทุก 10 วิ ({countdown}s)</option>
                            <option value={15}>รีเฟรชทุก 15 วิ ({countdown}s)</option>
                            <option value={30}>รีเฟรชทุก 30 วิ ({countdown}s)</option>
                            <option value={60}>รีเฟรชทุก 1 นาที ({countdown}s)</option>
                            <option value={0}>หยุดรีเฟรชอัตโนมัติ</option>
                        </Form.Select>

                        <Button
                            size="sm"
                            variant="outline-primary"
                            disabled={refreshing}
                            onClick={() => fetchMonitorData(mode, true)}
                        >
                            <IconifyIcon icon="tabler:refresh" className="me-1" />
                            {refreshing ? 'กำลังเช็ค...' : 'ตรวจทันที'}
                        </Button>

                        <Button
                            size="sm"
                            variant={soundEnabled ? 'warning' : 'outline-secondary'}
                            title="เปิด/ปิดเสียงเตือนเมื่อ Replicate หยุดทำงาน"
                            onClick={() => setSoundEnabled((v) => !v)}
                        >
                            <IconifyIcon
                                icon={soundEnabled ? 'tabler:volume' : 'tabler:volume-off'}
                            />
                        </Button>

                        <Button
                            size="sm"
                            variant="outline-dark"
                            onClick={() => setSettingsModalOpen(true)}
                        >
                            <IconifyIcon icon="tabler:bell-cog" className="me-1" />
                            ตั้งค่าแจ้งเตือน LINE
                        </Button>

                        <Button
                            size="sm"
                            variant="dark"
                            className="fw-semibold"
                            onClick={toggleFullscreen}
                        >
                            <IconifyIcon icon="tabler:device-tv" className="me-1" />
                            แสดงผลเต็มจอ (TV)
                        </Button>
                    </div>
                }
            />

            {/* การ์ดสถานะเครื่องหลัก สถานะภาพรวม และเครื่องสำรอง */}
            <Row className="g-3 mb-3">
                <Col md={4}>
                    <Card className="border-0 shadow-sm h-100">
                        <CardBody className="p-3">
                            <div className="d-flex align-items-center justify-content-between mb-2">
                                <span className="small fw-bold text-muted">
                                    MAIN PRODUCTION SERVER (ฐานจริง)
                                </span>
                                <Badge bg={snapshot?.main_server?.online ? 'success' : 'danger'}>
                                    {snapshot?.main_server?.online ? 'ONLINE' : 'OFFLINE'}
                                </Badge>
                            </div>
                            <div className="d-flex align-items-center gap-2">
                                <IconifyIcon
                                    icon="tabler:server-bolt"
                                    className="fs-32 text-primary"
                                />
                                <div>
                                    <h4 className="fw-bold text-dark mb-0 font-monospace">
                                        {snapshot?.main_server?.host || '10.10.10.10'}
                                    </h4>
                                    <div className="small text-muted">
                                        DB: <strong>{snapshot?.main_server?.database || 'hos'}</strong> •
                                        Latency:{' '}
                                        <strong className="text-primary">
                                            {snapshot?.main_server?.latency_ms ?? '-'} ms
                                        </strong>
                                    </div>
                                </div>
                            </div>
                            <div className="small text-muted mt-2 pt-2 border-top d-flex justify-content-between">
                                <span>{snapshot?.main_server?.version || '-'}</span>
                                <span className="font-monospace">
                                    {snapshot?.main_server?.server_time || ''}
                                </span>
                            </div>
                        </CardBody>
                    </Card>
                </Col>

                <Col md={4}>
                    <Card
                        className={`border-2 border-${overallTheme.color} shadow-sm h-100`}
                    >
                        <CardBody className="p-3 text-center d-flex flex-column justify-content-center">
                            <div>
                                <Badge
                                    bg={overallTheme.color}
                                    className={`fs-13 px-3 py-1 ${
                                        overallStatus === 'CRITICAL' || overallStatus === 'OFFLINE'
                                            ? 'rep-blink'
                                            : ''
                                    }`}
                                >
                                    <IconifyIcon icon={overallTheme.icon} className="me-1" />
                                    {overallTheme.badgeText}
                                </Badge>
                            </div>
                            <div className="fw-bold text-dark mt-2">
                                ตารางข้อมูลตรงกัน {okTablesCount} / {snapshot?.tables?.length || 9} ตาราง
                            </div>
                            <div className="small text-muted mt-1">
                                เวลาเครื่อง: <strong className="font-monospace">{clockStr}</strong> •
                                เช็คล่าสุด: {snapshot?.checked_at?.slice(11) || '-'}
                            </div>
                        </CardBody>
                    </Card>
                </Col>

                <Col md={4}>
                    <Card className="border-0 shadow-sm h-100">
                        <CardBody className="p-3">
                            <div className="d-flex align-items-center justify-content-between mb-2">
                                <span className="small fw-bold text-muted">
                                    BACKUP / REPLICATE SERVER (ฐานสำรอง)
                                </span>
                                <Badge
                                    bg={snapshot?.replicate_server?.online ? 'success' : 'danger'}
                                >
                                    {snapshot?.replicate_server?.online ? 'ONLINE' : 'OFFLINE'}
                                </Badge>
                            </div>
                            <div className="d-flex align-items-center gap-2">
                                <IconifyIcon
                                    icon="tabler:database-import"
                                    className="fs-32 text-info"
                                />
                                <div>
                                    <h4 className="fw-bold text-dark mb-0 font-monospace">
                                        {snapshot?.replicate_server?.host || '10.10.10.20'}
                                    </h4>
                                    <div className="small text-muted">
                                        DB:{' '}
                                        <strong>{snapshot?.replicate_server?.database || 'hos'}</strong> •
                                        Latency:{' '}
                                        <strong className="text-info">
                                            {snapshot?.replicate_server?.latency_ms ?? '-'} ms
                                        </strong>
                                    </div>
                                </div>
                            </div>
                            <div className="small text-muted mt-2 pt-2 border-top d-flex justify-content-between">
                                <span>{snapshot?.replicate_server?.version || '-'}</span>
                                <span className="font-monospace">
                                    {snapshot?.replicate_server?.server_time || ''}
                                </span>
                            </div>
                        </CardBody>
                    </Card>
                </Col>
            </Row>

            {snapshot && snapshot.overall_status !== 'OK' && (
                <Alert variant={overallTheme.color} className="py-2 mb-3 fw-semibold">
                    <IconifyIcon icon={overallTheme.icon} className="me-2 fs-18" />
                    {snapshot.overall_message}
                </Alert>
            )}

            {/* ตารางเปรียบเทียบ Side-by-Side 9 ตารางหลัก */}
            <Card className="border-0 shadow-sm mb-3">
                <CardBody className="p-0">
                    <div className="px-3 py-2 border-bottom bg-light d-flex flex-wrap align-items-center justify-content-between gap-2">
                        <div className="d-flex align-items-center gap-2">
                            <img
                                src={mysqlReplicateIcon}
                                alt="MySQL Replicate"
                                style={{ height: '28px' }}
                            />
                            <span className="fw-bold text-dark">
                                ตารางเปรียบเทียบข้อมูลฐานหลัก ({snapshot?.main_server?.host || '10.10.10.10'})
                                เทียบกับฐานสำรอง ({snapshot?.replicate_server?.host || '10.10.10.20'})
                            </span>
                        </div>
                        <Badge bg="primary-subtle" className="text-primary">
                            {mode === 'today'
                                ? 'โหมด: เปรียบเทียบรายการเคลื่อนไหววันนี้ + ข้อมูลล่าสุด (Indexed < 150ms)'
                                : 'โหมด: เปรียบเทียบจำนวนแถวสะสมทั้งหมดทั้งตาราง (Full Table Count)'}
                        </Badge>
                    </div>

                    <div className="table-responsive">
                        <Table hover className="align-middle mb-0">
                            <thead style={{ backgroundColor: '#001F54', color: '#FFFFFF' }}>
                                <tr>
                                    <th className="text-center ps-3" style={{ width: '50px' }}>
                                        No
                                    </th>
                                    <th>Table Name</th>
                                    <th className="text-end" style={{ color: '#FDE047' }}>
                                        Count Main ({snapshot?.main_server?.host || '10.10.10.10'})
                                    </th>
                                    <th>Last Data (Main)</th>
                                    <th className="text-end" style={{ color: '#7DD3FC' }}>
                                        Count Replicate ({snapshot?.replicate_server?.host || '10.10.10.20'})
                                    </th>
                                    <th>Last Data (Replicate)</th>
                                    <th className="text-center pe-3">Replicate Status</th>
                                </tr>
                            </thead>
                            <tbody>
                                {loading ? (
                                    <tr>
                                        <td colSpan={7} className="text-center py-5">
                                            <Spinner animation="border" size="sm" className="me-2" />
                                            กำลังเปรียบเทียบข้อมูลจากเครื่องหลักและเครื่องสำรอง...
                                        </td>
                                    </tr>
                                ) : (
                                    (snapshot?.tables || []).map((row) => {
                                        const isMismatch = row.status_code !== 'OK';
                                        return (
                                            <tr
                                                key={row.table}
                                                className={
                                                    row.status_code === 'CRITICAL'
                                                        ? 'table-danger'
                                                        : isMismatch
                                                          ? 'table-warning'
                                                          : ''
                                                }
                                            >
                                                <td className="text-center ps-3 fw-bold">
                                                    {row.no}
                                                </td>
                                                <td>
                                                    <div className="d-flex align-items-center gap-2">
                                                        <span className="fw-bold text-dark fs-15 font-monospace">
                                                            {row.table}
                                                        </span>
                                                        {row.main_estimated_total ? (
                                                            <Badge
                                                                bg="light"
                                                                text="dark"
                                                                className="border fw-normal"
                                                            >
                                                                {formatApproxMillion(
                                                                    row.main_estimated_total
                                                                )}
                                                            </Badge>
                                                        ) : null}
                                                    </div>
                                                    <div className="small text-muted">
                                                        {row.label_th}
                                                    </div>
                                                </td>
                                                <td className="text-end fw-bold text-primary fs-16 font-monospace">
                                                    {formatNum(row.main_count)}
                                                </td>
                                                <td className="font-monospace small text-dark">
                                                    {row.main_last_data}
                                                </td>
                                                <td className="text-end fw-bold text-info fs-16 font-monospace">
                                                    {formatNum(row.replicate_count)}
                                                </td>
                                                <td className="font-monospace small">
                                                    <span
                                                        className={
                                                            !row.last_data_matched
                                                                ? 'bg-warning-subtle text-danger fw-bold px-2 py-1 rounded'
                                                                : 'text-dark'
                                                        }
                                                    >
                                                        {row.replicate_last_data}
                                                    </span>
                                                </td>
                                                <td className="text-center pe-3">
                                                    {renderStatusBadge(row)}
                                                </td>
                                            </tr>
                                        );
                                    })
                                )}
                            </tbody>
                        </Table>
                    </div>
                </CardBody>
            </Card>

            {/* ประวัติเหตุการณ์แจ้งเตือน Replicate ล่าสุด */}
            <Card className="border-0 shadow-sm">
                <CardBody>
                    <h6 className="fw-bold text-dark mb-2">
                        <IconifyIcon icon="tabler:history" className="me-1 text-primary" />
                        ประวัติการแจ้งเตือนและการซิงค์ข้อมูลล่าสุด
                    </h6>
                    {recentEvents.length === 0 ? (
                        <div className="small text-muted">
                            ยังไม่พบเหตุการณ์ Replicate ค้างหรือขาดการเชื่อมต่อ
                        </div>
                    ) : (
                        <div className="table-responsive">
                            <Table size="sm" className="mb-0 small">
                                <thead className="bg-light">
                                    <tr>
                                        <th>วัน-เวลา</th>
                                        <th>ประเภทเหตุการณ์</th>
                                        <th>รายละเอียด</th>
                                        <th className="text-center">แจ้ง LINE OA</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {recentEvents.slice(0, 10).map((ev) => (
                                        <tr key={ev.id}>
                                            <td className="text-nowrap font-monospace">
                                                {String(ev.created_at).slice(0, 19).replace('T', ' ')}
                                            </td>
                                            <td>
                                                <Badge
                                                    bg={
                                                        ev.event_type === 'recovered'
                                                            ? 'success'
                                                            : ev.event_type === 'test_alert'
                                                              ? 'info'
                                                              : 'danger'
                                                    }
                                                >
                                                    {ev.event_type}
                                                </Badge>
                                            </td>
                                            <td>{ev.summary_message}</td>
                                            <td className="text-center">
                                                {ev.line_sent_count > 0
                                                    ? `${ev.line_sent_count} คน`
                                                    : '-'}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </Table>
                        </div>
                    )}
                </CardBody>
            </Card>

            {/* ── Modal ตั้งค่าเกณฑ์แจ้งเตือน LINE OA & สิทธิ์การเข้าดู ── */}
            <Modal
                show={settingsModalOpen}
                onHide={() => setSettingsModalOpen(false)}
                size="lg"
                centered
            >
                <Form onSubmit={handleSaveSettings}>
                    <Modal.Header closeButton>
                        <Modal.Title className="fs-16 fw-bold">
                            <IconifyIcon icon="tabler:brand-line" className="me-1 text-success fs-20" />
                            ตั้งค่าเกณฑ์แจ้งเตือน Replicate Monitor & LINE OA อัตโนมัติ
                        </Modal.Title>
                    </Modal.Header>
                    <Modal.Body>
                        {!lineConfigured && (
                            <Alert variant="warning" className="py-2 small">
                                ยังไม่ได้ตั้งค่า LINE OA Channel Access Token ในเมนูตั้งค่า LINE OA สมาชิก
                            </Alert>
                        )}

                        <Row className="g-3">
                            <Col md={12}>
                                <Form.Check
                                    type="switch"
                                    id="rep-line-switch"
                                    label="เปิดส่งแจ้งเตือนเข้า LINE OA อัตโนมัติเมื่อ Replicate ค้างเกินเกณฑ์วิกฤตหรือเซิร์ฟเวอร์ดับ (พร้อมแจ้งเมื่อกลับมาปกติ)"
                                    className="fw-semibold"
                                    checked={data.line_alert_enabled}
                                    onChange={(e) =>
                                        setData('line_alert_enabled', e.target.checked)
                                    }
                                />
                            </Col>

                            <Col md={4}>
                                <Form.Label className="small fw-semibold">
                                    เกณฑ์เฝ้าระวัง Warning (แถว)
                                </Form.Label>
                                <Form.Control
                                    size="sm"
                                    type="number"
                                    min={1}
                                    value={data.warn_threshold}
                                    onChange={(e) =>
                                        setData(
                                            'warn_threshold',
                                            parseInt(e.target.value, 10) || 3
                                        )
                                    }
                                />
                            </Col>
                            <Col md={4}>
                                <Form.Label className="small fw-semibold text-danger">
                                    เกณฑ์วิกฤตส่ง LINE Critical (แถว)
                                </Form.Label>
                                <Form.Control
                                    size="sm"
                                    type="number"
                                    min={1}
                                    value={data.critical_threshold}
                                    onChange={(e) =>
                                        setData(
                                            'critical_threshold',
                                            parseInt(e.target.value, 10) || 10
                                        )
                                    }
                                />
                                <Form.Text className="text-muted">
                                    ค่าเริ่มต้น 10 แถว (ตาม repl_check.php เดิม)
                                </Form.Text>
                            </Col>
                            <Col md={4}>
                                <Form.Label className="small fw-semibold">
                                    เว้นวรรคแจ้งซ้ำ Cooldown (นาที)
                                </Form.Label>
                                <Form.Control
                                    size="sm"
                                    type="number"
                                    min={1}
                                    value={data.cooldown_minutes}
                                    onChange={(e) =>
                                        setData(
                                            'cooldown_minutes',
                                            parseInt(e.target.value, 10) || 15
                                        )
                                    }
                                />
                            </Col>

                            <Col md={12}>
                                <Form.Check
                                    type="checkbox"
                                    id="notify-admins-chk"
                                    label="ส่งแจ้งเตือนถึงผู้ดูแลระบบ (Admin) ทุกคนที่ผูกบัญชี LINE OA ไว้"
                                    checked={data.notify_admins}
                                    onChange={(e) => setData('notify_admins', e.target.checked)}
                                />
                            </Col>

                            <Col md={6}>
                                <Form.Label className="small fw-semibold">
                                    หน่วยงานผู้รับแจ้งเตือน LINE OA
                                </Form.Label>
                                <Select
                                    isMulti
                                    options={deptOptions}
                                    value={deptOptions.filter((o) =>
                                        data.notify_department_ids.includes(o.value)
                                    )}
                                    onChange={(sel) =>
                                        setData(
                                            'notify_department_ids',
                                            sel.map((s) => s.value)
                                        )
                                    }
                                    placeholder="เลือกหน่วยงาน เช่น กลุ่มงานสุขภาพดิจิทัล..."
                                />
                            </Col>
                            <Col md={6}>
                                <Form.Label className="small fw-semibold">
                                    ผู้รับแจ้งเตือน LINE OA เพิ่มเติมรายบุคคล
                                </Form.Label>
                                <Select
                                    isMulti
                                    options={linkedUserOptions}
                                    value={linkedUserOptions.filter((o) =>
                                        data.notify_user_ids.includes(o.value)
                                    )}
                                    onChange={(sel) =>
                                        setData(
                                            'notify_user_ids',
                                            sel.map((s) => s.value)
                                        )
                                    }
                                    placeholder="เลือกรายชื่อ..."
                                />
                            </Col>

                            <Col md={12}>
                                <Form.Label className="small fw-semibold">
                                    ข้อความแถบวิ่งด้านล่างในโหมดจอ TV (Footer Ticker Text)
                                </Form.Label>
                                <Form.Control
                                    size="sm"
                                    value={data.announce_text}
                                    onChange={(e) => setData('announce_text', e.target.value)}
                                />
                            </Col>

                            {isAdmin && (
                                <>
                                    <Col md={6}>
                                        <Form.Label className="small fw-semibold">
                                            หน่วยงานที่มีสิทธิ์เข้าดูหน้า Replicate Monitor
                                        </Form.Label>
                                        <Select
                                            isMulti
                                            options={deptOptions}
                                            value={deptOptions.filter((o) =>
                                                data.allowed_department_ids.includes(o.value)
                                            )}
                                            onChange={(sel) =>
                                                setData(
                                                    'allowed_department_ids',
                                                    sel.map((s) => s.value)
                                                )
                                            }
                                        />
                                    </Col>
                                    <Col md={6}>
                                        <Form.Label className="small fw-semibold">
                                            บุคลากรที่มีสิทธิ์เข้าดูเพิ่มเติมรายบุคคล
                                        </Form.Label>
                                        <Select
                                            isMulti
                                            options={linkedUserOptions}
                                            value={linkedUserOptions.filter((o) =>
                                                data.allowed_user_ids.includes(o.value)
                                            )}
                                            onChange={(sel) =>
                                                setData(
                                                    'allowed_user_ids',
                                                    sel.map((s) => s.value)
                                                )
                                            }
                                        />
                                    </Col>
                                </>
                            )}
                        </Row>
                    </Modal.Body>
                    <Modal.Footer className="d-flex justify-content-between">
                        <Button
                            size="sm"
                            variant="outline-success"
                            disabled={testingLine}
                            onClick={handleTestLinePush}
                        >
                            <IconifyIcon icon="tabler:send" className="me-1" />
                            {testingLine
                                ? 'กำลังส่งทดสอบ...'
                                : 'ทดสอบส่งการ์ดแจ้งเตือนเข้า LINE ทันที'}
                        </Button>
                        <div className="d-flex gap-2">
                            <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => setSettingsModalOpen(false)}
                            >
                                ปิด
                            </Button>
                            <Button
                                size="sm"
                                type="submit"
                                variant="primary"
                                disabled={processing}
                            >
                                บันทึกการตั้งค่า
                            </Button>
                        </div>
                    </Modal.Footer>
                </Form>
            </Modal>
        </MainLayout>
    );
};

export default ReplicateMonitorPage;
