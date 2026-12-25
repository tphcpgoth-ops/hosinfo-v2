import React from 'react';
import PageTitle from '@/components/PageTitle';
import IconifyIcon from '@/components/wrappers/IconifyIcon';
import MainLayout from '@/layouts/MainLayout';
import { Badge, Button, Card, CardBody, Col, ProgressBar, Row, Table } from 'react-bootstrap';
import { Link, router } from '@inertiajs/react';
import ReactApexChart from 'react-apexcharts';
import { ApexOptions } from 'apexcharts';
import * as XLSX from 'xlsx';
import Swal from 'sweetalert2';
import {
    formatThaiDateBE,
    formatThaiDateTimeBE,
    getEffectiveUrgency,
    MediaJobItem,
    STATUS_CONFIG,
    URGENCY_CONFIG,
} from './constants';

interface DashboardProps {
    fiscalYear: number;
    isStaff: boolean;
    summary: {
        total: number;
        completed: number;
        delivered_waiting: number;
        active_backlog: number;
        cancelled: number;
        on_time_rate: number;
        evaluated_count: number;
        avg_overall: number;
        avg_speed: number;
        avg_quality: number;
        avg_service: number;
    };
    monthlySeries: Array<{ label: string; total: number; completed: number }>;
    byCategory: Array<{ id: number; name: string; color: string; total: number; completed: number; pending: number }>;
    byUrgency: { normal: number; urgent: number; critical: number };
    byDepartment: Array<{
        department_name: string;
        total: number;
        completed: number;
        in_queue: number;
        unaccepted: number;
        avg_rating: number | null;
    }>;
    byStaff: Array<{
        staff_id: number;
        staff_name: string;
        total_assigned: number;
        completed: number;
        active_in_hand: number;
        waiting_acceptance: number;
        on_time_rate: number;
        avg_revisions: number;
        avg_rating: number | null;
    }>;
    exportRows: MediaJobItem[];
}

const MediaJobDashboardPage: React.FC<DashboardProps> = ({
    fiscalYear,
    isStaff,
    summary,
    monthlySeries = [],
    byCategory = [],
    byUrgency,
    byDepartment = [],
    byStaff = [],
    exportRows = [],
}) => {
    const changeFiscalYear = (nextFy: number) => {
        router.get('/media-jobs/dashboard', { fiscal_year: nextFy }, { preserveState: true });
    };

    const monthlyChartOptions: ApexOptions = {
        chart: { type: 'bar', toolbar: { show: false } },
        plotOptions: { bar: { horizontal: false, columnWidth: '52%', borderRadius: 4 } },
        dataLabels: { enabled: false },
        stroke: { show: true, width: 2, colors: ['transparent'] },
        xaxis: { categories: monthlySeries.map((m) => m.label) },
        colors: ['#0284c7', '#16a34a'],
        legend: { position: 'top' },
    };

    const monthlyChartSeries = [
        { name: 'ใบสั่งงานทั้งหมด', data: monthlySeries.map((m) => m.total) },
        { name: 'รับมอบเสร็จสมบูรณ์', data: monthlySeries.map((m) => m.completed) },
    ];

    const urgencyDonutOptions: ApexOptions = {
        chart: { type: 'donut' },
        labels: ['ปกติ (Normal)', 'ด่วน (Urgent)', 'ด่วนที่สุด (Critical)'],
        colors: ['#16a34a', '#f59e0b', '#dc2626'],
        legend: { position: 'bottom' },
        dataLabels: { enabled: true },
    };

    const urgencyDonutSeries = [byUrgency?.normal || 0, byUrgency?.urgent || 0, byUrgency?.critical || 0];

    const handleExportExcel = () => {
        if (exportRows.length === 0) {
            Swal.fire({ icon: 'info', title: 'ไม่มีข้อมูลใบงานในปีงบประมาณนี้' });
            return;
        }

        const rows = exportRows.map((j, idx) => ({
            ลำดับ: idx + 1,
            เลขใบงาน: j.job_number,
            วันที่สั่งงาน: formatThaiDateTimeBE(j.created_at),
            หัวข้องาน: j.title,
            ประเภทงาน: j.category?.name || '',
            ผู้ขอรับบริการ: j.requester?.name || '',
            หน่วยงานที่ขอ: j.department?.dp_name || '',
            เบอร์ติดต่อ: j.contact_phone || '',
            ความเร่งด่วน: URGENCY_CONFIG[getEffectiveUrgency(j)]?.label || '',
            วันที่ต้องการใช้งาน: formatThaiDateBE(j.due_date),
            สถานะ: STATUS_CONFIG[j.status]?.label || j.status,
            ผู้รับผิดชอบโสตศิลป์: j.assignee?.name || '',
            จำนวนรอบแก้ไข: j.revision_count || 0,
            วันที่ส่งมอบครั้งแรก: formatThaiDateTimeBE(j.first_delivered_at),
            วันที่รับมอบเสร็จสมบูรณ์: formatThaiDateTimeBE(j.completed_at),
            'คะแนนความรวดเร็ว (5)': j.evaluation?.rating_speed ?? '',
            'คะแนนคุณภาพผลงาน (5)': j.evaluation?.rating_quality ?? '',
            'คะแนนการให้บริการ (5)': j.evaluation?.rating_service ?? '',
            'คะแนนเฉลี่ยรวม (5)': j.evaluation?.overall_rating ?? '',
            ข้อเสนอแนะผู้รับบริการ: j.evaluation?.comment || '',
        }));

        const ws = XLSX.utils.json_to_sheet(rows);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, `AV_Report_${fiscalYear}`);
        XLSX.writeFile(wb, `media_jobs_summary_FY${fiscalYear}.xlsx`);
    };

    const satisfactionPercent = summary.avg_overall > 0 ? ((summary.avg_overall / 5) * 100).toFixed(1) : '0.0';

    return (
        <MainLayout>
            <PageTitle
                title="สรุปผลการดำเนินงานโสตศิลป์ทั้งระบบ"
                subTitle={`รายงานสถิติ ภาระงาน และความพึงพอใจ ปีงบประมาณ ${fiscalYear}`}
                rightContent={
                    <div className="d-flex flex-wrap align-items-center gap-2">
                        <div className="d-flex align-items-center gap-1 bg-white px-2 py-1 rounded-pill border shadow-xs">
                            <Button variant="link" size="sm" className="p-0 text-primary" onClick={() => changeFiscalYear(fiscalYear - 1)}>
                                <IconifyIcon icon="tabler:chevron-left" className="fs-18" />
                            </Button>
                            <span className="fw-bold text-primary small px-2">ปีงบ {fiscalYear}</span>
                            <Button variant="link" size="sm" className="p-0 text-primary" onClick={() => changeFiscalYear(fiscalYear + 1)}>
                                <IconifyIcon icon="tabler:chevron-right" className="fs-18" />
                            </Button>
                        </div>

                        <Button size="sm" variant="outline-success" onClick={handleExportExcel} className="d-inline-flex align-items-center gap-1">
                            <IconifyIcon icon="tabler:file-spreadsheet" className="fs-16" />
                            ส่งออก Excel
                        </Button>

                        {isStaff && (
                            <Link href="/users/line-oa-settings" className="btn btn-outline-secondary btn-sm d-inline-flex align-items-center gap-1">
                                <IconifyIcon icon="tabler:settings" className="fs-16" />
                                ตั้งค่า LINE OA
                            </Link>
                        )}

                        <Link href="/media-jobs/queue" className="btn btn-primary btn-sm d-inline-flex align-items-center gap-1">
                            <IconifyIcon icon="tabler:list-details" className="fs-16" />
                            ไปหน้าคิวงาน
                        </Link>
                    </div>
                }
            />

            {/* ── Top KPI Cards ─────────────────────────────────────────────── */}
            <Row className="g-3 mb-3">
                <Col xl={3} sm={6}>
                    <Card className="border-0 shadow-sm h-100">
                        <CardBody>
                            <div className="d-flex justify-content-between align-items-center">
                                <div>
                                    <div className="text-muted small fw-semibold">ใบสั่งงานทั้งหมด (ปีงบ {fiscalYear})</div>
                                    <h3 className="fw-bold text-primary my-1">{summary.total.toLocaleString()}</h3>
                                    <div className="small text-muted">
                                        เสร็จสมบูรณ์ <strong className="text-success">{summary.completed}</strong> | ยกเลิก {summary.cancelled}
                                    </div>
                                </div>
                                <div className="avatar-md bg-primary-subtle text-primary rounded-circle d-flex align-items-center justify-content-center">
                                    <IconifyIcon icon="tabler:files" className="fs-24" />
                                </div>
                            </div>
                        </CardBody>
                    </Card>
                </Col>

                <Col xl={3} sm={6}>
                    <Card className="border-0 shadow-sm h-100">
                        <CardBody>
                            <div className="d-flex justify-content-between align-items-center">
                                <div>
                                    <div className="text-muted small fw-semibold">งานค้างในระบบปัจจุบัน</div>
                                    <h3 className="fw-bold text-warning my-1">
                                        {(summary.active_backlog + summary.delivered_waiting).toLocaleString()}
                                    </h3>
                                    <div className="small text-muted">
                                        ในคิวผลิต <strong className="text-info">{summary.active_backlog}</strong> | รอผู้ขอตรวจรับ{' '}
                                        <strong className="text-danger">{summary.delivered_waiting}</strong>
                                    </div>
                                </div>
                                <div className="avatar-md bg-warning-subtle text-warning rounded-circle d-flex align-items-center justify-content-center">
                                    <IconifyIcon icon="tabler:clock-exclamation" className="fs-24" />
                                </div>
                            </div>
                        </CardBody>
                    </Card>
                </Col>

                <Col xl={3} sm={6}>
                    <Card className="border-0 shadow-sm h-100">
                        <CardBody>
                            <div className="d-flex justify-content-between align-items-center">
                                <div>
                                    <div className="text-muted small fw-semibold">อัตราส่งมอบทันกำหนด (On-Time SLA)</div>
                                    <h3 className="fw-bold text-info my-1">{summary.on_time_rate}%</h3>
                                    <div className="small text-muted">เทียบวันส่งมอบครั้งแรกกับวันใช้งานจริง</div>
                                </div>
                                <div className="avatar-md bg-info-subtle text-info rounded-circle d-flex align-items-center justify-content-center">
                                    <IconifyIcon icon="tabler:bolt" className="fs-24" />
                                </div>
                            </div>
                        </CardBody>
                    </Card>
                </Col>

                <Col xl={3} sm={6}>
                    <Card className="border-0 shadow-sm h-100">
                        <CardBody>
                            <div className="d-flex justify-content-between align-items-center">
                                <div>
                                    <div className="text-muted small fw-semibold">ความพึงพอใจเฉลี่ย ({summary.evaluated_count} รีวิว)</div>
                                    <h3 className="fw-bold text-success my-1">
                                        ★ {summary.avg_overall.toFixed(2)} <span className="fs-14 fw-normal text-muted">({satisfactionPercent}%)</span>
                                    </h3>
                                    <div className="small text-muted">
                                        เร็ว {summary.avg_speed} • คุณภาพ {summary.avg_quality} • บริการ {summary.avg_service}
                                    </div>
                                </div>
                                <div className="avatar-md bg-success-subtle text-success rounded-circle d-flex align-items-center justify-content-center">
                                    <IconifyIcon icon="tabler:stars" className="fs-24" />
                                </div>
                            </div>
                        </CardBody>
                    </Card>
                </Col>
            </Row>

            {/* ── Charts Row ────────────────────────────────────────────────── */}
            <Row className="g-3 mb-3">
                <Col lg={8}>
                    <Card className="border-0 shadow-sm h-100">
                        <Card.Header className="bg-white py-2 px-3 border-bottom">
                            <h6 className="mb-0 fw-bold text-dark">แนวโน้มปริมาณงานโสตศิลป์รายเดือน (ปีงบประมาณ {fiscalYear})</h6>
                        </Card.Header>
                        <CardBody>
                            <ReactApexChart options={monthlyChartOptions} series={monthlyChartSeries} type="bar" height={290} />
                        </CardBody>
                    </Card>
                </Col>

                <Col lg={4}>
                    <Card className="border-0 shadow-sm h-100">
                        <Card.Header className="bg-white py-2 px-3 border-bottom">
                            <h6 className="mb-0 fw-bold text-dark">สัดส่วนแยกตามระดับความเร่งด่วน</h6>
                        </Card.Header>
                        <CardBody className="d-flex align-items-center justify-content-center">
                            {summary.total === 0 ? (
                                <div className="text-muted small py-5">ยังไม่มีข้อมูลใบงาน</div>
                            ) : (
                                <ReactApexChart options={urgencyDonutOptions} series={urgencyDonutSeries} type="donut" height={280} />
                            )}
                        </CardBody>
                    </Card>
                </Col>
            </Row>

            {/* ── Category Breakdown & Staff Performance ────────────────────── */}
            <Row className="g-3 mb-3">
                <Col lg={5}>
                    <Card className="border-0 shadow-sm h-100">
                        <Card.Header className="bg-white py-2 px-3 border-bottom">
                            <h6 className="mb-0 fw-bold text-dark">ปริมาณงานแยกตามหมวดหมู่งานโสตศิลป์</h6>
                        </Card.Header>
                        <CardBody>
                            <div className="d-flex flex-column gap-3">
                                {byCategory.map((cat) => {
                                    const pct = summary.total > 0 ? Math.round((cat.total * 100) / summary.total) : 0;
                                    return (
                                        <div key={cat.id}>
                                            <div className="d-flex justify-content-between small mb-1">
                                                <span className="fw-semibold text-dark">{cat.name}</span>
                                                <span className="text-muted">
                                                    <strong>{cat.total}</strong> งาน (เสร็จ {cat.completed} / ค้าง {cat.pending})
                                                </span>
                                            </div>
                                            <ProgressBar now={pct} variant={cat.color} style={{ height: '8px' }} />
                                        </div>
                                    );
                                })}
                            </div>
                        </CardBody>
                    </Card>
                </Col>

                <Col lg={7}>
                    <Card className="border-0 shadow-sm h-100">
                        <Card.Header className="bg-white py-2 px-3 border-bottom">
                            <h6 className="mb-0 fw-bold text-dark">สรุปภาระงานและผลการปฏิบัติงานรายบุคคล (ทีมโสตศิลป์)</h6>
                        </Card.Header>
                        <CardBody className="p-0">
                            <div className="table-responsive">
                                <Table hover size="sm" className="align-middle mb-0">
                                    <thead className="bg-light">
                                        <tr>
                                            <th className="ps-3">เจ้าหน้าที่ผู้รับผิดชอบ</th>
                                            <th className="text-center">รับทั้งหมด</th>
                                            <th className="text-center">เสร็จแล้ว</th>
                                            <th className="text-center">ค้างในมือ</th>
                                            <th className="text-center">ทันกำหนด</th>
                                            <th className="text-center">แก้เฉลี่ย</th>
                                            <th className="text-center pe-3">ความพึงพอใจ</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {byStaff.length === 0 ? (
                                            <tr>
                                                <td colSpan={7} className="text-center py-4 text-muted small">
                                                    ยังไม่มีข้อมูลการมอบหมายงาน
                                                </td>
                                            </tr>
                                        ) : (
                                            byStaff.map((st) => (
                                                <tr key={st.staff_id}>
                                                    <td className="ps-3 fw-semibold text-dark">{st.staff_name}</td>
                                                    <td className="text-center">{st.total_assigned}</td>
                                                    <td className="text-center text-success fw-semibold">{st.completed}</td>
                                                    <td className="text-center text-warning fw-semibold">
                                                        {st.active_in_hand + st.waiting_acceptance}
                                                    </td>
                                                    <td className="text-center">{st.on_time_rate}%</td>
                                                    <td className="text-center">{st.avg_revisions} รอบ</td>
                                                    <td className="text-center pe-3">
                                                        {st.avg_rating ? (
                                                            <Badge bg="warning" text="dark">
                                                                ★ {st.avg_rating.toFixed(2)}
                                                            </Badge>
                                                        ) : (
                                                            <span className="text-muted">-</span>
                                                        )}
                                                    </td>
                                                </tr>
                                            ))
                                        )}
                                    </tbody>
                                </Table>
                            </div>
                        </CardBody>
                    </Card>
                </Col>
            </Row>

            {/* ── Department Request & Backlog Table ────────────────────────── */}
            <Card className="border-0 shadow-sm mb-4">
                <Card.Header className="bg-white py-2 px-3 border-bottom">
                    <h6 className="mb-0 fw-bold text-dark">สรุปการขอใช้บริการและงานค้างแยกตามหน่วยงาน</h6>
                </Card.Header>
                <CardBody className="p-0">
                    <div className="table-responsive">
                        <Table hover size="sm" className="align-middle mb-0">
                            <thead className="bg-light">
                                <tr>
                                    <th className="ps-3">หน่วยงาน</th>
                                    <th className="text-center">สั่งงานทั้งหมด</th>
                                    <th className="text-center">เสร็จสมบูรณ์</th>
                                    <th className="text-center">กำลังอยู่ในคิวผลิต</th>
                                    <th className="text-center">ส่งมอบแล้ว (รอหน่วยงานกดตรวจรับ)</th>
                                    <th className="text-center pe-3">คะแนนประเมินเฉลี่ย</th>
                                </tr>
                            </thead>
                            <tbody>
                                {byDepartment.length === 0 ? (
                                    <tr>
                                        <td colSpan={6} className="text-center py-4 text-muted small">
                                            ยังไม่มีข้อมูลการขอใช้บริการในปีงบประมาณนี้
                                        </td>
                                    </tr>
                                ) : (
                                    byDepartment.map((dp, idx) => (
                                        <tr key={idx}>
                                            <td className="ps-3 fw-medium text-dark">{dp.department_name}</td>
                                            <td className="text-center fw-bold">{dp.total}</td>
                                            <td className="text-center text-success">{dp.completed}</td>
                                            <td className="text-center text-info">{dp.in_queue}</td>
                                            <td className="text-center">
                                                {dp.unaccepted > 0 ? (
                                                    <Badge bg="warning" text="dark">
                                                        {dp.unaccepted} งาน
                                                    </Badge>
                                                ) : (
                                                    <span className="text-muted">0</span>
                                                )}
                                            </td>
                                            <td className="text-center pe-3">
                                                {dp.avg_rating ? `★ ${dp.avg_rating.toFixed(2)}` : '-'}
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </Table>
                    </div>
                </CardBody>
            </Card>
        </MainLayout>
    );
};

export default MediaJobDashboardPage;
