import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import MainLayout from '@/layouts/MainLayout';
import PageTitle from '@/components/PageTitle';
import IconifyIcon from '@/components/wrappers/IconifyIcon';
import mysqlReplicateIcon from '@/images/mysql_replicate_icon.png';
import { Head, Link } from '@inertiajs/react';
import axios from 'axios';
import {
    Alert,
    Badge,
    Button,
    Card,
    CardBody,
    Col,
    Form,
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
    not_configured?: boolean;
    checked_at: string;
    mode: 'today' | 'full';
    cached?: boolean;
    overall_status: 'OK' | 'WARNING' | 'CRITICAL' | 'OFFLINE' | 'NOT_CONFIGURED';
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
    connection_via: 'hosxp_api' | 'direct_pdo';
    main_db_host: string;
    main_db_name: string;
    rep_db_host: string;
    rep_db_name: string;
    db_configured: boolean;
    announce_text: string;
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
    recentEvents,
    isAdmin,
    hospitalName,
    initialFullscreen = false,
}) => {
    const [mode, setMode] = useState<'today' | 'full'>('today');
    const [refreshSec, setRefreshSec] = useState<number>(15);
    const [countdown, setCountdown] = useState<number>(15);
    const [soundEnabled, setSoundEnabled] = useState<boolean>(false);
    const [isFullscreen, setIsFullscreen] = useState<boolean>(initialFullscreen);
    const [tvTheme, setTvTheme] = useState<'dark_noc' | 'classic_rcm'>('dark_noc');
    const [clockStr, setClockStr] = useState<string>('');

    const [loading, setLoading] = useState<boolean>(settings.db_configured);
    const [refreshing, setRefreshing] = useState<boolean>(false);
    const [snapshot, setSnapshot] = useState<SnapshotData | null>(null);

    const inFlightRef = useRef<boolean>(false);
    const softOfflineStrikeRef = useRef<number>(0);

    const mainHostDisplay = snapshot?.main_server?.host || settings.main_db_host || 'ยังไม่ตั้งค่า';
    const repHostDisplay = snapshot?.replicate_server?.host || settings.rep_db_host || 'ยังไม่ตั้งค่า';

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

    const fetchMonitorData = useCallback(
        async (targetMode: 'today' | 'full', forceRefresh = false) => {
            if (!settings.db_configured) {
                setLoading(false);
                return;
            }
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
        [settings.db_configured, soundEnabled, refreshSec]
    );

    useEffect(() => {
        if (settings.db_configured) {
            fetchMonitorData(mode, false);
        }
    }, [mode, settings.db_configured]);

    useEffect(() => {
        if (!settings.db_configured || refreshSec <= 0) return;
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
    }, [settings.db_configured, refreshSec, mode, fetchMonitorData]);

    const toggleFullscreen = async () => {
        if (!isFullscreen) {
            setIsFullscreen(true);
            try {
                if (!document.fullscreenElement) {
                    await document.documentElement.requestFullscreen();
                }
            } catch {
                // fallback overlay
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

    const overallStatus = !settings.db_configured
        ? 'NOT_CONFIGURED'
        : snapshot?.overall_status || 'OK';

    const overallTheme = useMemo(() => {
        if (overallStatus === 'NOT_CONFIGURED') {
            return {
                color: 'secondary',
                badgeText: 'รอผู้ดูแลระบบตั้งค่าการเชื่อมต่อ DB',
                icon: 'tabler:database-cog',
            };
        }
        if (overallStatus === 'CRITICAL' || overallStatus === 'OFFLINE') {
            return {
                color: 'danger',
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
                badgeText: 'WARNING • กำลังซิงค์ข้อมูล',
                icon: 'tabler:alert-triangle-filled',
            };
        }
        return {
            color: 'success',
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
            <Head title="HOSxP Replicate Server Monitor" />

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
                                    Main: <strong>{mainHostDisplay}</strong> (
                                    {snapshot?.main_server?.online
                                        ? `${snapshot.main_server.latency_ms} ms`
                                        : 'OFFLINE'}
                                    ) &harr; Replicate: <strong>{repHostDisplay}</strong> (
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
                                    <th className="text-end py-2 px-3" style={{ color: '#FACC15' }}>
                                        Count Main ({mainHostDisplay})
                                    </th>
                                    <th className="py-2 px-3">Last Data (Main)</th>
                                    <th className="text-end py-2 px-3" style={{ color: '#38BDF8' }}>
                                        Count Replicate ({repHostDisplay})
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
                                {settings.announce_text} • สถานะปัจจุบัน: {snapshot?.overall_message || '-'} •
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
                title="HOSxP Replicate Server Monitor"
                subTitle="ระบบเปรียบเทียบสถานะการสำรองข้อมูลแบบ Real-time ระหว่างเครื่องแม่ข่ายหลักและเครื่องสำรอง"
                rightContent={
                    <div className="d-flex flex-wrap align-items-center gap-2">
                        <div className="btn-group btn-group-sm" role="group">
                            <Button
                                variant={mode === 'today' ? 'primary' : 'outline-primary'}
                                onClick={() => setMode('today')}
                                disabled={refreshing || !settings.db_configured}
                            >
                                ข้อมูลวันนี้ (Live เร็วสูง)
                            </Button>
                            <Button
                                variant={mode === 'full' ? 'primary' : 'outline-primary'}
                                onClick={() => setMode('full')}
                                disabled={refreshing || !settings.db_configured}
                            >
                                นับทั้งตาราง (Full Count)
                            </Button>
                        </div>

                        <Form.Select
                            size="sm"
                            style={{ width: '145px' }}
                            value={refreshSec}
                            disabled={!settings.db_configured}
                            onChange={(e) => setRefreshSec(parseInt(e.target.value, 10))}
                        >
                            <option value={10}>รีเฟรชทุก 10 วิ ({countdown}s)</option>
                            <option value={15}>รีเฟรชทุก 15 วิ ({countdown}s)</option>
                            <option value={30}>รีเฟรชทุก 30 วิ ({countdown}s)</option>
                            <option value={60}>รีเฟรชทุก 1 นาที ({countdown}s)</option>
                            <option value={0}>หยุดรีเฟรชอัตโนมัติ</option>
                        </Form.Select>

                        <Button
                            size="sm"
                            variant="outline-primary"
                            disabled={refreshing || !settings.db_configured}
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

                        {isAdmin && (
                            <Link
                                href="/replicate-monitor/settings"
                                className="btn btn-outline-dark btn-sm fw-semibold d-inline-flex align-items-center gap-1"
                            >
                                <IconifyIcon icon="tabler:database-cog" className="fs-16" />
                                ตั้งค่าเชื่อมต่อ Server (Admin)
                            </Link>
                        )}

                        <Button
                            size="sm"
                            variant="dark"
                            className="fw-semibold"
                            disabled={!settings.db_configured}
                            onClick={toggleFullscreen}
                        >
                            <IconifyIcon icon="tabler:device-tv" className="me-1" />
                            แสดงผลเต็มจอ (TV)
                        </Button>
                    </div>
                }
            />

            {!settings.db_configured && (
                <Alert
                    variant="warning"
                    className="d-flex flex-wrap align-items-center justify-content-between gap-2 py-3 mb-3"
                >
                    <div className="d-flex align-items-center gap-2">
                        <IconifyIcon icon="tabler:database-cog" className="fs-26" />
                        <div>
                            <div className="fw-bold">
                                ยังไม่ได้ตั้งค่าการเชื่อมต่อฐานข้อมูลเครื่องหลัก (Main) และเครื่องสำรอง (Replicate)
                            </div>
                            <div className="small">
                                ระบบนี้ใช้การตั้งค่าจากหน้าผู้ดูแลระบบโดยตรง (ไม่อ่านจากไฟล์ .env) กรุณาระบุ IP, ชื่อฐานข้อมูล, Username และ Password เพื่อเริ่มมอนิเตอร์
                            </div>
                        </div>
                    </div>
                    {isAdmin && (
                        <Link
                            href="/replicate-monitor/settings"
                            className="btn btn-primary btn-sm fw-bold px-3"
                        >
                            <IconifyIcon icon="tabler:settings" className="me-1" />
                            ไปหน้าตั้งค่าเชื่อมต่อ Server ทันที
                        </Link>
                    )}
                </Alert>
            )}

            {/* การ์ดสถานะเครื่องหลัก สถานะภาพรวม และเครื่องสำรอง */}
            <Row className="g-3 mb-3">
                <Col md={4}>
                    <Card className="border-0 shadow-sm h-100">
                        <CardBody className="p-3">
                            <div className="d-flex align-items-center justify-content-between mb-2">
                                <span className="small fw-bold text-muted">
                                    MAIN PRODUCTION SERVER (ฐานจริง)
                                </span>
                                <Badge
                                    bg={
                                        !settings.db_configured
                                            ? 'secondary'
                                            : snapshot?.main_server?.online
                                              ? 'success'
                                              : 'danger'
                                    }
                                >
                                    {!settings.db_configured
                                        ? 'NOT SET'
                                        : snapshot?.main_server?.online
                                          ? 'ONLINE'
                                          : 'OFFLINE'}
                                </Badge>
                            </div>
                            <div className="d-flex align-items-center gap-2">
                                <IconifyIcon
                                    icon="tabler:server-bolt"
                                    className="fs-32 text-primary"
                                />
                                <div>
                                    <h4 className="fw-bold text-dark mb-0 font-monospace">
                                        {mainHostDisplay}
                                    </h4>
                                    <div className="small text-muted">
                                        DB:{' '}
                                        <strong>
                                            {snapshot?.main_server?.database ||
                                                settings.main_db_name ||
                                                'hos'}
                                        </strong>{' '}
                                        • Latency:{' '}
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
                    <Card className={`border-2 border-${overallTheme.color} shadow-sm h-100`}>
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
                                {settings.db_configured
                                    ? `ตารางข้อมูลตรงกัน ${okTablesCount} / ${snapshot?.tables?.length || 9} ตาราง`
                                    : 'รอการตั้งค่าเชื่อมต่อจาก Admin'}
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
                                    bg={
                                        !settings.db_configured
                                            ? 'secondary'
                                            : snapshot?.replicate_server?.online
                                              ? 'success'
                                              : 'danger'
                                    }
                                >
                                    {!settings.db_configured
                                        ? 'NOT SET'
                                        : snapshot?.replicate_server?.online
                                          ? 'ONLINE'
                                          : 'OFFLINE'}
                                </Badge>
                            </div>
                            <div className="d-flex align-items-center gap-2">
                                <IconifyIcon
                                    icon="tabler:database-import"
                                    className="fs-32 text-info"
                                />
                                <div>
                                    <h4 className="fw-bold text-dark mb-0 font-monospace">
                                        {repHostDisplay}
                                    </h4>
                                    <div className="small text-muted">
                                        DB:{' '}
                                        <strong>
                                            {snapshot?.replicate_server?.database ||
                                                settings.rep_db_name ||
                                                'hos'}
                                        </strong>{' '}
                                        • Latency:{' '}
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

            {snapshot &&
                snapshot.overall_status !== 'OK' &&
                snapshot.overall_status !== 'NOT_CONFIGURED' && (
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
                                ตารางเปรียบเทียบข้อมูลฐานหลัก ({mainHostDisplay}) เทียบกับฐานสำรอง (
                                {repHostDisplay})
                            </span>
                        </div>
                        <Badge bg="primary-subtle" className="text-primary">
                            {settings.connection_via === 'direct_pdo'
                                ? 'Direct PHP PDO'
                                : 'HOSxP API Gateway'}{' '}
                            •{' '}
                            {mode === 'today'
                                ? 'เปรียบเทียบรายการเคลื่อนไหววันนี้ + ข้อมูลล่าสุด'
                                : 'เปรียบเทียบจำนวนแถวสะสมทั้งตาราง (Full Count)'}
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
                                        Count Main ({mainHostDisplay})
                                    </th>
                                    <th>Last Data (Main)</th>
                                    <th className="text-end" style={{ color: '#7DD3FC' }}>
                                        Count Replicate ({repHostDisplay})
                                    </th>
                                    <th>Last Data (Replicate)</th>
                                    <th className="text-center pe-3">Replicate Status</th>
                                </tr>
                            </thead>
                            <tbody>
                                {!settings.db_configured ? (
                                    <tr>
                                        <td colSpan={7} className="text-center py-5 text-muted">
                                            <IconifyIcon
                                                icon="tabler:database-cog"
                                                className="fs-42 d-block mx-auto mb-2 opacity-50"
                                            />
                                            กรุณาตั้งค่าข้อมูลการเชื่อมต่อฐานข้อมูล Main และ Replicate ในหน้าผู้ดูแลระบบก่อนเริ่มมอนิเตอร์
                                        </td>
                                    </tr>
                                ) : loading ? (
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
        </MainLayout>
    );
};

export default ReplicateMonitorPage;
