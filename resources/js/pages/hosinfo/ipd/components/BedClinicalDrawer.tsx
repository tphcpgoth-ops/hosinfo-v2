import React, { useEffect, useState } from 'react';
import { Badge, Button, Nav, Offcanvas, Spinner, Table } from 'react-bootstrap';
import IconifyIcon from '@/components/wrappers/IconifyIcon';
import ReactApexChart from 'react-apexcharts';
import { ApexOptions } from 'apexcharts';
import axios from 'axios';
import { EvaluatedBed, formatPatientDisplayName, formatThaiShortDateTime } from './bedMonitorTypes';

interface BedClinicalDrawerProps {
    show: boolean;
    onHide: () => void;
    evaluatedBed: EvaluatedBed | null;
    apiUrl: string;
    apiToken: string;
    privacyMask: boolean;
    onAcknowledgeBed: (bed: EvaluatedBed) => void;
}

const BedClinicalDrawer: React.FC<BedClinicalDrawerProps> = ({
    show,
    onHide,
    evaluatedBed,
    apiUrl,
    apiToken,
    privacyMask,
    onAcknowledgeBed,
}) => {
    const [activeTab, setActiveTab] = useState<'overview' | 'labs' | 'moves'>('overview');
    const [loading, setLoading] = useState(false);
    const [detail, setDetail] = useState<any>(null);

    const pt = evaluatedBed?.slot.patient || null;

    useEffect(() => {
        if (!show || !pt?.an) {
            setDetail(null);
            return;
        }

        let cancelled = false;
        const loadDetail = async () => {
            setLoading(true);
            try {
                const res = await axios.get(`${apiUrl}/api/v1/ward/patient/${pt.an}/clinical-detail`, {
                    headers: { Authorization: `Bearer ${apiToken}` },
                });
                if (!cancelled) {
                    setDetail(res.data);
                }
            } catch {
                // fallback to inline bed data
            } finally {
                if (!cancelled) setLoading(false);
            }
        };

        loadDetail();
        return () => {
            cancelled = true;
        };
    }, [show, pt?.an, apiUrl, apiToken]);

    if (!evaluatedBed || !pt) return null;

    const history: any[] = detail?.vitals_history || [];
    const labs: any[] = detail?.labs || pt.labs || [];
    const moves: any[] = detail?.bed_moves || [];

    const chartCategories = history.map((h) => formatThaiShortDateTime(h.recorded_at));
    const chartOptions: ApexOptions = {
        chart: { type: 'line', toolbar: { show: false }, animations: { enabled: true } },
        stroke: { width: 2.5, curve: 'smooth' },
        markers: { size: 4 },
        xaxis: { categories: chartCategories, labels: { rotate: -25, style: { fontSize: '10px' } } },
        colors: ['#ef4444', '#3b82f6', '#10b981', '#f59e0b'],
        legend: { position: 'top' },
        tooltip: { shared: true },
    };

    const chartSeries = [
        { name: 'Pulse (bpm)', data: history.map((h) => h.pulse ?? null) },
        { name: 'SBP (mmHg)', data: history.map((h) => h.bps ?? null) },
        { name: 'RR (/min)', data: history.map((h) => h.rr ?? null) },
        { name: 'Temp (°C)', data: history.map((h) => h.temp ?? null) },
    ];

    const unackedAlerts = evaluatedBed.alerts.filter((a) => !a.is_acknowledged);

    return (
        <Offcanvas show={show} onHide={onHide} placement="end" style={{ width: '620px', maxWidth: '96vw', zIndex: 1065 }}>
            <Offcanvas.Header closeButton className="border-bottom bg-dark text-white py-3">
                <div>
                    <div className="d-flex align-items-center gap-2">
                        <Badge bg="info" className="fs-14 px-2 py-1">
                            เตียง {evaluatedBed.slot.bedno}
                        </Badge>
                        {evaluatedBed.slot.room_name && (
                            <span className="small text-white-50">{evaluatedBed.slot.room_name}</span>
                        )}
                        {pt.vitals.mews_score !== null && (
                            <Badge bg={pt.vitals.mews_score >= 4 ? 'danger' : pt.vitals.mews_score >= 2 ? 'warning' : 'success'}>
                                SOS/MEWS: {pt.vitals.mews_score}
                            </Badge>
                        )}
                    </div>
                    <h5 className="mb-0 mt-1 fw-bold text-white">
                        {formatPatientDisplayName(pt, privacyMask)} ({pt.age_y} ปี)
                    </h5>
                    <div className="small text-white-50">
                        AN: {pt.an} • HN: {pt.hn} • นอน รพ. {pt.admdate} วัน • แพทย์: {pt.doctorname || '-'}
                    </div>
                </div>
            </Offcanvas.Header>

            <Offcanvas.Body className="p-3">
                {/* แพ้ยา */}
                {pt.drugallergy && (
                    <div className="alert alert-danger py-2 px-3 mb-3 d-flex align-items-center gap-2">
                        <IconifyIcon icon="tabler:pill-off" className="fs-22 flex-shrink-0" />
                        <div className="small">
                            <strong>ประวัติแพ้ยา:</strong> {pt.drugallergy}
                        </div>
                    </div>
                )}

                {/* รายการแจ้งเตือนที่ตรวจพบบนเตียงนี้ */}
                {evaluatedBed.alerts.length > 0 && (
                    <div className="p-3 rounded-3 border border-danger-subtle bg-danger-subtle bg-opacity-25 mb-3">
                        <div className="d-flex align-items-center justify-content-between mb-2">
                            <span className="fw-bold text-danger small d-flex align-items-center gap-1">
                                <IconifyIcon icon="tabler:bell-ringing" className="fs-18" />
                                รายการแจ้งเตือนบนเตียงนี้ ({evaluatedBed.alerts.length} รายการ)
                            </span>
                            {unackedAlerts.length > 0 && (
                                <Button
                                    size="sm"
                                    variant="danger"
                                    className="py-0 px-2 fs-12 fw-semibold"
                                    onClick={() => onAcknowledgeBed(evaluatedBed)}
                                >
                                    <IconifyIcon icon="tabler:check" className="me-1" />
                                    รับทราบแจ้งเตือน (พักเสียง 1 ชม.)
                                </Button>
                            )}
                        </div>
                        <div className="d-flex flex-column gap-1">
                            {evaluatedBed.alerts.map((al, idx) => (
                                <div
                                    key={idx}
                                    className="d-flex align-items-center justify-content-between small bg-white rounded px-2 py-1 border"
                                >
                                    <span className="fw-semibold text-dark d-flex align-items-center gap-1">
                                        <Badge
                                            bg={
                                                al.severity === 'critical'
                                                    ? 'danger'
                                                    : al.severity === 'warning'
                                                      ? 'warning'
                                                      : 'info'
                                            }
                                            text={al.severity === 'warning' ? 'dark' : undefined}
                                        >
                                            {al.severity.toUpperCase()}
                                        </Badge>
                                        <span>{al.detail_text}</span>
                                    </span>
                                    {al.is_acknowledged && (
                                        <Badge bg="secondary" className="fs-10">
                                            รับทราบแล้ว
                                        </Badge>
                                    )}
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                {/* อาการสำคัญ / การวินิจฉัย */}
                <div className="p-2 px-3 rounded bg-light border mb-3 small">
                    <div className="text-muted fw-semibold">อาการแรกรับ / การวินิจฉัย:</div>
                    <div className="text-dark fw-medium">{pt.diag_text || 'ไม่ระบุ'}</div>
                    <div className="text-muted mt-1">
                        สิทธิการรักษา: <strong className="text-dark">{pt.pttypename || '-'}</strong> • ค่าใช้จ่ายสะสม:{' '}
                        <strong className="text-primary">{pt.income.toLocaleString(undefined, { minimumFractionDigits: 2 })} บาท</strong>
                    </div>
                </div>

                {/* แท็บข้อมูลคลินิก */}
                <div className="border-bottom mb-3">
                    <Nav variant="tabs" className="nav-bordered border-0 mb-0 gap-1">
                        <Nav.Item>
                            <Nav.Link
                                as="button"
                                type="button"
                                active={activeTab === 'overview'}
                                onClick={() => setActiveTab('overview')}
                                className={`py-2 px-3 small fw-semibold ${
                                    activeTab === 'overview' ? 'text-primary border-bottom border-2 border-primary' : 'text-muted'
                                }`}
                            >
                                แนวโน้มสัญญาณชีพ (Vital Signs)
                            </Nav.Link>
                        </Nav.Item>
                        <Nav.Item>
                            <Nav.Link
                                as="button"
                                type="button"
                                active={activeTab === 'labs'}
                                onClick={() => setActiveTab('labs')}
                                className={`py-2 px-3 small fw-semibold ${
                                    activeTab === 'labs' ? 'text-primary border-bottom border-2 border-primary' : 'text-muted'
                                }`}
                            >
                                ผลตรวจ Lab ({labs.length})
                            </Nav.Link>
                        </Nav.Item>
                        <Nav.Item>
                            <Nav.Link
                                as="button"
                                type="button"
                                active={activeTab === 'moves'}
                                onClick={() => setActiveTab('moves')}
                                className={`py-2 px-3 small fw-semibold ${
                                    activeTab === 'moves' ? 'text-primary border-bottom border-2 border-primary' : 'text-muted'
                                }`}
                            >
                                ประวัติย้ายเตียง ({moves.length})
                            </Nav.Link>
                        </Nav.Item>
                    </Nav>
                </div>

                {loading ? (
                    <div className="text-center py-4">
                        <Spinner animation="border" variant="primary" size="sm" className="me-2" />
                        <span className="small text-muted">กำลังดึงข้อมูลคลินิกจาก HOSxP...</span>
                    </div>
                ) : activeTab === 'overview' ? (
                    <div>
                        {history.length > 1 ? (
                            <div className="border rounded p-2 mb-3 bg-white">
                                <ReactApexChart options={chartOptions} series={chartSeries} type="line" height={230} />
                            </div>
                        ) : null}

                        <h6 className="fw-bold small text-dark mb-2">ตารางบันทึกสัญญาณชีพล่าสุด</h6>
                        <div className="table-responsive">
                            <Table size="sm" bordered hover className="align-middle fs-12 mb-0 text-center">
                                <thead className="table-light">
                                    <tr>
                                        <th>วัน-เวลา</th>
                                        <th>Temp</th>
                                        <th>Pulse</th>
                                        <th>RR</th>
                                        <th>BP</th>
                                        <th>SpO2</th>
                                        <th>แหล่งข้อมูล</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {history.length === 0 ? (
                                        <tr>
                                            <td colSpan={7} className="text-muted py-3">
                                                ยังไม่มีประวัติการบันทึกสัญญาณชีพในรอบนี้
                                            </td>
                                        </tr>
                                    ) : (
                                        [...history].reverse().map((h, i) => (
                                            <tr key={i}>
                                                <td className="text-nowrap">{formatThaiShortDateTime(h.recorded_at)}</td>
                                                <td className={h.temp >= 37.8 ? 'text-danger fw-bold' : ''}>{h.temp ?? '-'}</td>
                                                <td className={h.pulse > 100 ? 'text-danger fw-bold' : ''}>{h.pulse ?? '-'}</td>
                                                <td className={h.rr >= 24 ? 'text-danger fw-bold' : ''}>{h.rr ?? '-'}</td>
                                                <td className={h.bps >= 140 || (h.bps && h.bps < 90) ? 'text-danger fw-bold' : ''}>
                                                    {h.bps ? `${h.bps}/${h.bpd ?? '-'}` : '-'}
                                                </td>
                                                <td className={h.spo2 && h.spo2 < 95 ? 'text-danger fw-bold' : ''}>
                                                    {h.spo2 ? `${h.spo2}%` : '-'}
                                                </td>
                                                <td className="text-muted fs-11">{h.source || '-'}</td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </Table>
                        </div>
                    </div>
                ) : activeTab === 'labs' ? (
                    <div className="table-responsive">
                        <Table size="sm" bordered hover className="align-middle fs-12 mb-0">
                            <thead className="table-light">
                                <tr>
                                    <th>รายการตรวจ (Lab)</th>
                                    <th className="text-center">ผลตรวจ</th>
                                    <th className="text-center">ค่าปกติอ้างอิง</th>
                                    <th className="text-center">สถานะ</th>
                                </tr>
                            </thead>
                            <tbody>
                                {labs.length === 0 ? (
                                    <tr>
                                        <td colSpan={4} className="text-center text-muted py-4">
                                            ยังไม่มีผลตรวจทางห้องปฏิบัติการที่ยืนยันผลแล้วในรอบ Admit นี้
                                        </td>
                                    </tr>
                                ) : (
                                    labs.map((lb, idx) => (
                                        <tr
                                            key={idx}
                                            className={
                                                lb.is_critical
                                                    ? 'table-danger'
                                                    : lb.is_abnormal
                                                      ? 'table-warning'
                                                      : ''
                                            }
                                        >
                                            <td>
                                                <div className="fw-semibold text-dark">{lb.lab_name}</div>
                                                <div className="text-muted fs-11">
                                                    {formatThaiShortDateTime(lb.ordered_at || lb.reported_at)}
                                                </div>
                                            </td>
                                            <td className="text-center fw-bold font-monospace">{lb.result}</td>
                                            <td className="text-center text-muted">{lb.normal_ref || '-'}</td>
                                            <td className="text-center">
                                                {lb.is_critical ? (
                                                    <Badge bg="danger">วิกฤต!</Badge>
                                                ) : lb.is_abnormal ? (
                                                    <Badge bg="warning" text="dark">
                                                        ผิดปกติ
                                                    </Badge>
                                                ) : (
                                                    <Badge bg="success-subtle" className="text-success">
                                                        ปกติ
                                                    </Badge>
                                                )}
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </Table>
                    </div>
                ) : (
                    <div className="table-responsive">
                        <Table size="sm" bordered className="align-middle fs-12 mb-0">
                            <thead className="table-light">
                                <tr>
                                    <th>วัน-เวลา</th>
                                    <th>จากเตียง</th>
                                    <th>ไปยังเตียง</th>
                                    <th>เหตุผล</th>
                                </tr>
                            </thead>
                            <tbody>
                                {moves.length === 0 ? (
                                    <tr>
                                        <td colSpan={4} className="text-center text-muted py-4">
                                            ไม่มีประวัติการย้ายเตียง
                                        </td>
                                    </tr>
                                ) : (
                                    moves.map((mv, idx) => (
                                        <tr key={idx}>
                                            <td>{formatThaiShortDateTime(mv.moved_at)}</td>
                                            <td>{mv.from_bed}</td>
                                            <td className="fw-bold text-primary">{mv.to_bed}</td>
                                            <td>{mv.reason || '-'}</td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </Table>
                    </div>
                )}
            </Offcanvas.Body>
        </Offcanvas>
    );
};

export default BedClinicalDrawer;
