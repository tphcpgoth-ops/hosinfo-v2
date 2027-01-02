import React, { useMemo, useState } from 'react';
import PageTitle from '@/components/PageTitle';
import IconifyIcon from '@/components/wrappers/IconifyIcon';
import MainLayout from '@/layouts/MainLayout';
import { Alert, Badge, Button, Card, CardBody, Col, Form, Nav, Row, Table } from 'react-bootstrap';
import { Link } from '@inertiajs/react';
import {
    formatThaiDateBE,
    getDueCountdownInfo,
    getEffectiveUrgency,
    LineStatusInfo,
    MediaCategoryItem,
    MediaJobItem,
    STATUS_CONFIG,
    URGENCY_CONFIG,
} from './constants';

interface IndexProps {
    isStaff: boolean;
    myJobs: MediaJobItem[];
    deptJobs: MediaJobItem[];
    publicQueue: MediaJobItem[];
    unacceptedJobs: MediaJobItem[];
    categories: MediaCategoryItem[];
    lineStatus: LineStatusInfo;
}

const MediaJobsIndexPage: React.FC<IndexProps> = ({
    isStaff,
    myJobs = [],
    deptJobs = [],
    publicQueue = [],
    unacceptedJobs = [],
    categories = [],
    lineStatus,
}) => {
    const [activeTab, setActiveTab] = useState<'my' | 'dept' | 'public'>('my');
    const [statusFilter, setStatusFilter] = useState<string>('');
    const [categoryFilter, setCategoryFilter] = useState<string>('');
    const [onlyPending, setOnlyPending] = useState<boolean>(false);
    const [searchTerm, setSearchTerm] = useState<string>('');

    const mySummary = useMemo(() => {
        return {
            total: myJobs.length,
            activeInQueue: myJobs.filter((j) => ['pending', 'queued', 'in_progress', 'revision'].includes(j.status)).length,
            waitingAccept: myJobs.filter((j) => j.status === 'delivered').length,
            completed: myJobs.filter((j) => j.status === 'completed').length,
        };
    }, [myJobs]);

    const currentSource = activeTab === 'my' ? myJobs : activeTab === 'dept' ? deptJobs : publicQueue;

    const filteredJobs = useMemo(() => {
        let list = currentSource;
        if (onlyPending) {
            list = list.filter((j) => ['pending', 'queued', 'in_progress', 'revision', 'delivered'].includes(j.status));
        }
        if (statusFilter) {
            list = list.filter((j) => j.status === statusFilter);
        }
        if (categoryFilter) {
            list = list.filter((j) => String(j.category_id) === categoryFilter);
        }
        if (searchTerm.trim()) {
            const q = searchTerm.trim().toLowerCase();
            list = list.filter(
                (j) =>
                    (j.job_number || '').toLowerCase().includes(q) ||
                    (j.title || '').toLowerCase().includes(q) ||
                    (j.department?.dp_name || '').toLowerCase().includes(q) ||
                    (j.requester?.name || '').toLowerCase().includes(q)
            );
        }
        return list;
    }, [currentSource, onlyPending, statusFilter, categoryFilter, searchTerm]);

    const renderStatusBadge = (status: string) => {
        const cfg = STATUS_CONFIG[status] || { label: status, color: 'secondary', icon: 'tabler:circle' };
        return (
            <Badge bg={`${cfg.color}-subtle`} className={`text-${cfg.color} border border-${cfg.color}-subtle`}>
                <IconifyIcon icon={cfg.icon} className="me-1" />
                {cfg.label}
            </Badge>
        );
    };

    const renderUrgencyBadge = (job: MediaJobItem) => {
        const urg = getEffectiveUrgency(job);
        const cfg = URGENCY_CONFIG[urg] || URGENCY_CONFIG.normal;
        return (
            <Badge bg={`${cfg.color}-subtle`} className={`text-${cfg.color} border border-${cfg.color}-subtle`}>
                <IconifyIcon icon={cfg.icon} className="me-1" />
                {cfg.label}
            </Badge>
        );
    };

    return (
        <MainLayout>
            <PageTitle
                title="ระบบขอรับบริการงานโสตศิลป์"
                subTitle="สั่งงานโสตศิลป์ ติดตามคิวงาน และตรวจรับผลงาน"
                rightContent={
                    <div className="d-flex flex-wrap align-items-center gap-2">
                        <Link
                            href="/users/profile#line-oa"
                            className={`btn btn-sm ${lineStatus.linked ? 'btn-outline-success' : 'btn-success'} d-inline-flex align-items-center gap-1 shadow-xs`}
                        >
                            <IconifyIcon icon="tabler:brand-line" className="fs-18" />
                            <span>
                                {lineStatus.linked
                                    ? `LINE OA: ${lineStatus.display_name || 'เชื่อมต่อแล้ว'}`
                                    : 'ผูก LINE OA ในข้อมูลสมาชิก'}
                            </span>
                        </Link>

                        {isStaff && (
                            <Link
                                href="/media-jobs/queue"
                                className="btn btn-info btn-sm text-white d-inline-flex align-items-center gap-1 shadow-xs"
                            >
                                <IconifyIcon icon="tabler:list-details" className="fs-16" />
                                จัดการคิวงานโสตศิลป์
                            </Link>
                        )}

                        <Link
                            href="/media-jobs/create"
                            className="btn btn-primary btn-sm d-inline-flex align-items-center gap-1 shadow-sm"
                        >
                            <IconifyIcon icon="tabler:plus" className="fs-16" />
                            สั่งงานโสตศิลป์ใหม่
                        </Link>
                    </div>
                }
            />

            {/* ── แจ้งเตือนเด่นชัดเมื่อมีงานที่โสตศิลป์ส่งมอบแล้ว รอผู้ขอกดตรวจรับ & ประเมิน ── */}
            {unacceptedJobs.length > 0 && (
                <Alert variant="warning" className="border-warning shadow-xs mb-3">
                    <div className="d-flex flex-wrap align-items-center justify-content-between gap-2">
                        <div className="d-flex align-items-center gap-2">
                            <IconifyIcon icon="tabler:package-export" className="fs-28 text-warning flex-shrink-0" />
                            <div>
                                <div className="fw-bold text-dark">
                                    คุณมีผลงานที่งานโสตศิลป์ส่งมอบแล้ว รอการตรวจรับและประเมินความพึงพอใจ ({unacceptedJobs.length} งาน)
                                </div>
                                <div className="small text-dark">
                                    กรุณาเปิดตรวจสอบผลงานและกดยืนยันรับมอบงาน (หรือแจ้งขอแก้ไข) เพื่อปิดใบงานในระบบ
                                </div>
                            </div>
                        </div>
                        <div className="d-flex flex-wrap gap-2">
                            {unacceptedJobs.slice(0, 3).map((uj) => (
                                <Link
                                    key={uj.id}
                                    href={`/media-jobs/${uj.id}`}
                                    className="btn btn-sm btn-warning text-dark fw-semibold d-inline-flex align-items-center gap-1"
                                >
                                    <IconifyIcon icon="tabler:checkbox" className="fs-16" />
                                    ตรวจรับ {uj.job_number}
                                </Link>
                            ))}
                        </div>
                    </div>
                </Alert>
            )}

            {/* ── KPI Summary Cards ของผู้ใช้งาน ─────────────────────────────── */}
            <Row className="g-3 mb-3">
                <Col xl={3} sm={6}>
                    <Card className="border-0 shadow-sm h-100">
                        <CardBody className="d-flex align-items-center justify-content-between">
                            <div>
                                <div className="text-muted small fw-semibold">ใบสั่งงานของฉันทั้งหมด</div>
                                <h3 className="fw-bold text-primary mb-0 mt-1">{mySummary.total}</h3>
                            </div>
                            <div className="avatar-md bg-primary-subtle text-primary rounded-circle d-flex align-items-center justify-content-center">
                                <IconifyIcon icon="tabler:clipboard-list" className="fs-24" />
                            </div>
                        </CardBody>
                    </Card>
                </Col>

                <Col xl={3} sm={6}>
                    <Card className="border-0 shadow-sm h-100">
                        <CardBody className="d-flex align-items-center justify-content-between">
                            <div>
                                <div className="text-muted small fw-semibold">กำลังอยู่ในคิว / ดำเนินการ</div>
                                <h3 className="fw-bold text-info mb-0 mt-1">{mySummary.activeInQueue}</h3>
                            </div>
                            <div className="avatar-md bg-info-subtle text-info rounded-circle d-flex align-items-center justify-content-center">
                                <IconifyIcon icon="tabler:clock-play" className="fs-24" />
                            </div>
                        </CardBody>
                    </Card>
                </Col>

                <Col xl={3} sm={6}>
                    <Card className="border-0 shadow-sm h-100">
                        <CardBody className="d-flex align-items-center justify-content-between">
                            <div>
                                <div className="text-muted small fw-semibold">ส่งมอบแล้ว รอฉันตรวจรับ</div>
                                <h3 className="fw-bold text-warning mb-0 mt-1">{mySummary.waitingAccept}</h3>
                            </div>
                            <div className="avatar-md bg-warning-subtle text-warning rounded-circle d-flex align-items-center justify-content-center">
                                <IconifyIcon icon="tabler:package-export" className="fs-24" />
                            </div>
                        </CardBody>
                    </Card>
                </Col>

                <Col xl={3} sm={6}>
                    <Card className="border-0 shadow-sm h-100">
                        <CardBody className="d-flex align-items-center justify-content-between">
                            <div>
                                <div className="text-muted small fw-semibold">รับมอบ & เสร็จสมบูรณ์แล้ว</div>
                                <h3 className="fw-bold text-success mb-0 mt-1">{mySummary.completed}</h3>
                            </div>
                            <div className="avatar-md bg-success-subtle text-success rounded-circle d-flex align-items-center justify-content-center">
                                <IconifyIcon icon="tabler:circle-check" className="fs-24" />
                            </div>
                        </CardBody>
                    </Card>
                </Col>
            </Row>

            {/* ── Tabs & Filters ────────────────────────────────────────────── */}
            <Card className="border-0 shadow-sm">
                <div className="bg-body pb-0 pt-2 px-3 border-bottom rounded-top">
                    <Nav variant="tabs" className="nav-bordered border-0 mb-0 gap-1">
                        <Nav.Item>
                            <Nav.Link
                                as="button"
                                type="button"
                                active={activeTab === 'my'}
                                onClick={() => setActiveTab('my')}
                                className={`fw-semibold py-2 px-3 d-inline-flex align-items-center gap-2 ${
                                    activeTab === 'my' ? 'text-primary border-bottom border-2 border-primary' : 'text-muted'
                                }`}
                            >
                                <IconifyIcon icon="tabler:user" className="fs-18" />
                                <span>งานของฉัน</span>
                                <Badge bg="primary" pill>
                                    {myJobs.length}
                                </Badge>
                            </Nav.Link>
                        </Nav.Item>
                        <Nav.Item>
                            <Nav.Link
                                as="button"
                                type="button"
                                active={activeTab === 'dept'}
                                onClick={() => setActiveTab('dept')}
                                className={`fw-semibold py-2 px-3 d-inline-flex align-items-center gap-2 ${
                                    activeTab === 'dept' ? 'text-primary border-bottom border-2 border-primary' : 'text-muted'
                                }`}
                            >
                                <IconifyIcon icon="tabler:building-hospital" className="fs-18" />
                                <span>งานของหน่วยงานฉัน</span>
                                <Badge bg="info" pill>
                                    {deptJobs.length}
                                </Badge>
                            </Nav.Link>
                        </Nav.Item>
                        <Nav.Item>
                            <Nav.Link
                                as="button"
                                type="button"
                                active={activeTab === 'public'}
                                onClick={() => setActiveTab('public')}
                                className={`fw-semibold py-2 px-3 d-inline-flex align-items-center gap-2 ${
                                    activeTab === 'public' ? 'text-primary border-bottom border-2 border-primary' : 'text-muted'
                                }`}
                            >
                                <IconifyIcon icon="tabler:list-numbers" className="fs-18" />
                                <span>คิวงานโสตศิลป์ปัจจุบัน (ทั้ง รพ.)</span>
                                <Badge bg="secondary" pill>
                                    {publicQueue.length}
                                </Badge>
                            </Nav.Link>
                        </Nav.Item>
                    </Nav>
                </div>

                <CardBody className="py-3 border-bottom bg-light-subtle">
                    <Row className="g-2 align-items-center">
                        <Col lg={4} md={6}>
                            <div className="input-group input-group-sm">
                                <span className="input-group-text bg-white">
                                    <IconifyIcon icon="tabler:search" />
                                </span>
                                <Form.Control
                                    type="text"
                                    placeholder="ค้นหาเลขใบงาน, ชื่องาน, ผู้ขอ, หน่วยงาน..."
                                    value={searchTerm}
                                    onChange={(e) => setSearchTerm(e.target.value)}
                                />
                            </div>
                        </Col>

                        <Col lg={3} md={6}>
                            <Form.Select size="sm" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
                                <option value="">ทุกประเภทงานโสตศิลป์</option>
                                {categories.map((cat) => (
                                    <option key={cat.id} value={String(cat.id)}>
                                        {cat.name}
                                    </option>
                                ))}
                            </Form.Select>
                        </Col>

                        <Col lg={2} md={4}>
                            <Form.Select size="sm" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                                <option value="">ทุกสถานะงาน</option>
                                {Object.entries(STATUS_CONFIG).map(([key, cfg]) => (
                                    <option key={key} value={key}>
                                        {cfg.label}
                                    </option>
                                ))}
                            </Form.Select>
                        </Col>

                        <Col lg={3} md={8} className="d-flex align-items-center justify-content-between gap-2">
                            <Form.Check
                                type="switch"
                                id="only-pending-switch"
                                label={<span className="small fw-semibold">เฉพาะงานค้าง</span>}
                                checked={onlyPending}
                                onChange={(e) => setOnlyPending(e.target.checked)}
                            />
                            <Button
                                size="sm"
                                variant="outline-secondary"
                                onClick={() => {
                                    setSearchTerm('');
                                    setCategoryFilter('');
                                    setStatusFilter('');
                                    setOnlyPending(false);
                                }}
                            >
                                ล้างตัวกรอง
                            </Button>
                        </Col>
                    </Row>
                </CardBody>

                <CardBody className="p-0">
                    <div className="table-responsive">
                        <Table hover className="align-middle mb-0">
                            <thead className="bg-light text-muted">
                                <tr>
                                    <th className="ps-3">เลขใบงาน / คิว</th>
                                    <th>หัวข้องาน / ประเภทงาน</th>
                                    <th>ผู้ขอ / หน่วยงาน</th>
                                    <th className="text-center">ความเร่งด่วน</th>
                                    <th>วันต้องการใช้</th>
                                    <th>สถานะ / ผู้รับผิดชอบ</th>
                                    <th className="text-center pe-3">จัดการ</th>
                                </tr>
                            </thead>
                            <tbody>
                                {filteredJobs.length === 0 ? (
                                    <tr>
                                        <td colSpan={7} className="text-center py-5 text-muted">
                                            <IconifyIcon icon="tabler:inbox-off" className="fs-42 d-block mx-auto mb-2 opacity-50" />
                                            <div className="fw-medium">ไม่พบรายการใบงานโสตศิลป์</div>
                                            <div className="small mt-1">
                                                คลิกปุ่ม <strong>"สั่งงานโสตศิลป์ใหม่"</strong> ด้านบนเพื่อส่งคำขอรับบริการ
                                            </div>
                                        </td>
                                    </tr>
                                ) : (
                                    filteredJobs.map((job) => {
                                        const countdown = getDueCountdownInfo(job.due_date, job.status);
                                        return (
                                            <tr key={job.id}>
                                                <td className="ps-3 text-nowrap">
                                                    <Link href={`/media-jobs/${job.id}`} className="fw-bold text-primary text-decoration-none">
                                                        {job.job_number}
                                                    </Link>
                                                    <div className="mt-1">
                                                        {job.queue_rank ? (
                                                            <Badge bg="dark" className="px-2">
                                                                คิวที่ {job.queue_rank}
                                                            </Badge>
                                                        ) : (
                                                            <span className="small text-muted">{formatThaiDateBE(job.created_at)}</span>
                                                        )}
                                                    </div>
                                                </td>

                                                <td>
                                                    <Link href={`/media-jobs/${job.id}`} className="fw-semibold text-dark text-decoration-none">
                                                        {job.title}
                                                    </Link>
                                                    <div className="small text-muted mt-1">
                                                        {job.category && (
                                                            <span className={`text-${job.category.color} fw-medium`}>
                                                                <IconifyIcon icon={job.category.icon} className="me-1" />
                                                                {job.category.name}
                                                            </span>
                                                        )}
                                                    </div>
                                                </td>

                                                <td>
                                                    <div className="small fw-medium text-dark">{job.requester?.name || '-'}</div>
                                                    <div className="small text-muted">{job.department?.dp_name || '-'}</div>
                                                </td>

                                                <td className="text-center">{renderUrgencyBadge(job)}</td>

                                                <td className="text-nowrap">
                                                    <div className="fw-medium text-dark">{formatThaiDateBE(job.due_date)}</div>
                                                    {countdown && (
                                                        <Badge bg={`${countdown.color}-subtle`} className={`text-${countdown.color} mt-1`}>
                                                            {countdown.text}
                                                        </Badge>
                                                    )}
                                                </td>

                                                <td>
                                                    <div>{renderStatusBadge(job.status)}</div>
                                                    <div className="small text-muted mt-1">
                                                        ผู้รับผิดชอบ: <strong>{job.assignee?.name || 'รอมอบหมาย'}</strong>
                                                    </div>
                                                    {job.evaluation && (
                                                        <div className="small text-warning fw-semibold">
                                                            ★ {job.evaluation.overall_rating} / 5.00
                                                        </div>
                                                    )}
                                                </td>

                                                <td className="text-center pe-3 text-nowrap">
                                                    <div className="d-inline-flex align-items-center gap-1">
                                                        <Link
                                                            href={`/media-jobs/${job.id}`}
                                                            className={`btn btn-sm ${
                                                                job.status === 'delivered' ? 'btn-warning text-dark fw-semibold' : 'btn-outline-primary'
                                                            } d-inline-flex align-items-center gap-1`}
                                                        >
                                                            <IconifyIcon
                                                                icon={job.status === 'delivered' ? 'tabler:checkbox' : 'tabler:eye'}
                                                                className="fs-15"
                                                            />
                                                            <span>{job.status === 'delivered' ? 'ตรวจรับงาน' : 'เปิดดู'}</span>
                                                        </Link>
                                                        {isStaff && (
                                                            <Link
                                                                href={`/media-jobs/${job.id}/print`}
                                                                className="btn btn-sm btn-outline-secondary d-inline-flex align-items-center"
                                                                title="พิมพ์เอกสารสรุปการรับงาน (A4)"
                                                            >
                                                                <IconifyIcon icon="tabler:printer" className="fs-15" />
                                                            </Link>
                                                        )}
                                                    </div>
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
        </MainLayout>
    );
};

export default MediaJobsIndexPage;
