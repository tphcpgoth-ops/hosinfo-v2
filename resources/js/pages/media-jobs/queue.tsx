import React, { useEffect, useMemo, useState } from 'react';
import PageTitle from '@/components/PageTitle';
import IconifyIcon from '@/components/wrappers/IconifyIcon';
import MainLayout from '@/layouts/MainLayout';
import { Alert, Badge, Button, Card, CardBody, Col, Form, Nav, Row, Spinner, Table } from 'react-bootstrap';
import { Link, router } from '@inertiajs/react';
import { ReactSortable } from 'react-sortablejs';
import FullCalendar from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/daygrid';
import listPlugin from '@fullcalendar/list';
import interactionPlugin from '@fullcalendar/interaction';
import axios from 'axios';
import Swal from 'sweetalert2';
import {
    formatThaiDateBE,
    getDueCountdownInfo,
    getEffectiveUrgency,
    MediaCategoryItem,
    MediaJobItem,
    STATUS_CONFIG,
    URGENCY_CONFIG,
} from './constants';

interface RequesterBacklogGroup {
    requester_id: number;
    requester_name: string;
    line_linked: boolean;
    department_name: string;
    total_pending: number;
    waiting_intake: number;
    in_production: number;
    unaccepted_delivered: number;
    jobs: MediaJobItem[];
}

interface QueuePageProps {
    isStaff: boolean;
    activeJobs: MediaJobItem[];
    requesterBacklogs: RequesterBacklogGroup[];
    calendarEvents: Array<{
        id: string;
        title: string;
        start: string;
        end: string | null;
        backgroundColor: string;
        borderColor: string;
        url: string;
    }>;
    categories: MediaCategoryItem[];
    staffList: Array<{ id: number; name: string }>;
}

const MediaJobQueuePage: React.FC<QueuePageProps> = ({
    isStaff,
    activeJobs = [],
    requesterBacklogs = [],
    calendarEvents = [],
    staffList = [],
}) => {
    const [viewTab, setViewTab] = useState<'queue' | 'kanban' | 'requesters' | 'calendar'>('queue');
    const [assigneeFilter, setAssigneeFilter] = useState<string>('');
    const [isSavingOrder, setIsSavingOrder] = useState<boolean>(false);
    const [hasUnsavedOrder, setHasUnsavedOrder] = useState<boolean>(false);

    const pendingIntakeJobs = useMemo(
        () => activeJobs.filter((j) => j.status === 'pending'),
        [activeJobs]
    );

    const initialSortableQueue = useMemo(
        () => activeJobs.filter((j) => ['queued', 'in_progress', 'revision'].includes(j.status)),
        [activeJobs]
    );

    const [sortableQueue, setSortableQueue] = useState<MediaJobItem[]>(initialSortableQueue);

    useEffect(() => {
        setSortableQueue(initialSortableQueue);
        setHasUnsavedOrder(false);
    }, [activeJobs]);

    const filteredActiveJobs = useMemo(() => {
        if (!assigneeFilter) return activeJobs;
        if (assigneeFilter === 'unassigned') return activeJobs.filter((j) => !j.assigned_to);
        return activeJobs.filter((j) => String(j.assigned_to) === assigneeFilter);
    }, [activeJobs, assigneeFilter]);

    const handleSaveQueueOrder = async () => {
        setIsSavingOrder(true);
        try {
            const orderedIds = sortableQueue.map((j) => j.id);
            await axios.post('/media-jobs/queue/reorder', { ordered_ids: orderedIds });
            setHasUnsavedOrder(false);
            Swal.fire({
                icon: 'success',
                title: 'บันทึกลำดับคิวใหม่เรียบร้อยแล้ว',
                timer: 1400,
                showConfirmButton: false,
            });
            router.reload({ only: ['activeJobs'] });
        } catch {
            Swal.fire({ icon: 'error', title: 'ไม่สามารถบันทึกลำดับคิวได้' });
        } finally {
            setIsSavingOrder(false);
        }
    };

    const handleNudge = (jobId: number) => {
        router.post(
            `/media-jobs/${jobId}/nudge`,
            {},
            {
                preserveScroll: true,
                onSuccess: () => {
                    Swal.fire({ icon: 'success', title: 'ส่ง LINE เตือนผู้ขอแล้ว', timer: 1400, showConfirmButton: false });
                },
            }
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

    const kanbanColumns: Array<{ status: string; title: string; color: string }> = [
        { status: 'pending', title: '1. รอรับเรื่อง', color: 'secondary' },
        { status: 'queued', title: '2. อยู่ในคิว', color: 'info' },
        { status: 'in_progress', title: '3. กำลังดำเนินการ', color: 'primary' },
        { status: 'revision', title: '4. รอแก้ไขชิ้นงาน', color: 'danger' },
        { status: 'delivered', title: '5. ส่งมอบแล้ว (รอผู้ขอตรวจรับ)', color: 'warning' },
    ];

    return (
        <MainLayout>
            <PageTitle
                title="จัดการคิวงานและตารางงานโสตศิลป์"
                subTitle="จัดลำดับคิว ตรวจสอบงานค้างผู้ขอ และปฏิทินงานภาคสนาม"
                rightContent={
                    <div className="d-flex flex-wrap align-items-center gap-2">
                        {isStaff && (
                            <Link href="/users/line-oa-settings" className="btn btn-outline-success btn-sm d-inline-flex align-items-center gap-1">
                                <IconifyIcon icon="tabler:brand-line" className="fs-16" />
                                ตั้งค่า LINE OA
                            </Link>
                        )}
                        <Link href="/media-jobs/dashboard" className="btn btn-outline-primary btn-sm d-inline-flex align-items-center gap-1">
                            <IconifyIcon icon="tabler:chart-pie" className="fs-16" />
                            สรุปผลงานทั้งระบบ
                        </Link>
                        <Link href="/media-jobs/create" className="btn btn-primary btn-sm d-inline-flex align-items-center gap-1 shadow-sm">
                            <IconifyIcon icon="tabler:plus" className="fs-16" />
                            สั่งงานใหม่
                        </Link>
                    </div>
                }
            />

            {/* ── Navigation Tabs ───────────────────────────────────────────── */}
            <Card className="border-0 shadow-sm mb-3">
                <div className="bg-body pb-0 pt-2 px-3 border-bottom rounded-top d-flex flex-wrap align-items-center justify-content-between gap-2">
                    <Nav variant="tabs" className="nav-bordered border-0 mb-0 gap-1">
                        <Nav.Item>
                            <Nav.Link
                                as="button"
                                type="button"
                                active={viewTab === 'queue'}
                                onClick={() => setViewTab('queue')}
                                className={`fw-semibold py-2 px-3 d-inline-flex align-items-center gap-2 ${
                                    viewTab === 'queue' ? 'text-primary border-bottom border-2 border-primary' : 'text-muted'
                                }`}
                            >
                                <IconifyIcon icon="tabler:list-numbers" className="fs-18" />
                                <span>1. จัดลำดับคิวงาน</span>
                                <Badge bg="primary" pill>
                                    {sortableQueue.length}
                                </Badge>
                            </Nav.Link>
                        </Nav.Item>

                        <Nav.Item>
                            <Nav.Link
                                as="button"
                                type="button"
                                active={viewTab === 'kanban'}
                                onClick={() => setViewTab('kanban')}
                                className={`fw-semibold py-2 px-3 d-inline-flex align-items-center gap-2 ${
                                    viewTab === 'kanban' ? 'text-primary border-bottom border-2 border-primary' : 'text-muted'
                                }`}
                            >
                                <IconifyIcon icon="tabler:layout-kanban" className="fs-18" />
                                <span>2. กระดานสถานะ (Kanban)</span>
                                <Badge bg="info" pill>
                                    {activeJobs.length}
                                </Badge>
                            </Nav.Link>
                        </Nav.Item>

                        <Nav.Item>
                            <Nav.Link
                                as="button"
                                type="button"
                                active={viewTab === 'requesters'}
                                onClick={() => setViewTab('requesters')}
                                className={`fw-semibold py-2 px-3 d-inline-flex align-items-center gap-2 ${
                                    viewTab === 'requesters' ? 'text-primary border-bottom border-2 border-primary' : 'text-muted'
                                }`}
                            >
                                <IconifyIcon icon="tabler:user-exclamation" className="fs-18" />
                                <span>3. ดูงานค้างของผู้ขอ</span>
                                <Badge bg="warning" text="dark" pill>
                                    {requesterBacklogs.length} คน
                                </Badge>
                            </Nav.Link>
                        </Nav.Item>

                        <Nav.Item>
                            <Nav.Link
                                as="button"
                                type="button"
                                active={viewTab === 'calendar'}
                                onClick={() => setViewTab('calendar')}
                                className={`fw-semibold py-2 px-3 d-inline-flex align-items-center gap-2 ${
                                    viewTab === 'calendar' ? 'text-primary border-bottom border-2 border-primary' : 'text-muted'
                                }`}
                            >
                                <IconifyIcon icon="tabler:calendar-event" className="fs-18" />
                                <span>4. ปฏิทินถ่ายภาพ / เครื่องเสียง</span>
                                <Badge bg="success" pill>
                                    {calendarEvents.length}
                                </Badge>
                            </Nav.Link>
                        </Nav.Item>
                    </Nav>

                    {(viewTab === 'kanban' || viewTab === 'queue') && (
                        <div className="pb-2" style={{ minWidth: '220px' }}>
                            <Form.Select size="sm" value={assigneeFilter} onChange={(e) => setAssigneeFilter(e.target.value)}>
                                <option value="">ผู้รับผิดชอบ: ทั้งหมด</option>
                                <option value="unassigned">ยังไม่ได้มอบหมาย</option>
                                {staffList.map((st) => (
                                    <option key={st.id} value={String(st.id)}>
                                        {st.name}
                                    </option>
                                ))}
                            </Form.Select>
                        </div>
                    )}
                </div>

                <CardBody>
                    {/* ══════════════════════════════════════════════════════════
                        VIEW 1: จัดลำดับคิวงาน (Drag & Drop Queue)
                    ══════════════════════════════════════════════════════════ */}
                    {viewTab === 'queue' && (
                        <div>
                            {/* ส่วนใบงานใหม่รอรับเรื่องเข้าคิว */}
                            {pendingIntakeJobs.length > 0 && (
                                <div className="mb-4">
                                    <h6 className="fw-bold text-danger d-flex align-items-center gap-2 mb-2">
                                        <IconifyIcon icon="tabler:bell-ringing" className="fs-18" />
                                        <span>ใบสั่งงานใหม่ รอตรวจสอบและกดรับเข้าคิว ({pendingIntakeJobs.length} รายการ)</span>
                                    </h6>
                                    <div className="d-flex flex-column gap-2">
                                        {pendingIntakeJobs.map((pj) => (
                                            <div
                                                key={pj.id}
                                                className="p-3 rounded-3 border border-warning bg-warning-subtle d-flex flex-wrap align-items-center justify-content-between gap-2"
                                            >
                                                <div>
                                                    <div className="d-flex align-items-center gap-2">
                                                        <strong className="text-primary">{pj.job_number}</strong>
                                                        {renderUrgencyBadge(pj)}
                                                        <span className="fw-bold text-dark">{pj.title}</span>
                                                    </div>
                                                    <div className="small text-muted mt-1">
                                                        หมวด: {pj.category?.name} • ผู้ขอ: <strong>{pj.requester?.name}</strong> (
                                                        {pj.department?.dp_name || '-'}) • ต้องการใช้วันที่:{' '}
                                                        <strong className="text-dark">{formatThaiDateBE(pj.due_date)}</strong>
                                                    </div>
                                                </div>
                                                <Link href={`/media-jobs/${pj.id}`} className="btn btn-sm btn-primary fw-semibold">
                                                    ตรวจสอบ & รับเข้าคิว
                                                </Link>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {/* ส่วนตารางคิวงานที่กำลังดำเนินงาน (รองรับลากสลับคิว) */}
                            <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
                                <div>
                                    <h6 className="fw-bold text-dark mb-0">
                                        ลำดับคิวงานปัจจุบัน ({sortableQueue.length} คิว)
                                    </h6>
                                    <small className="text-muted">
                                        {isStaff
                                            ? 'เจ้าหน้าที่โสตศิลป์สามารถลากแถบไอคอน ⠿ ด้านซ้ายเพื่อสลับลำดับคิว แล้วกดปุ่ม "บันทึกลำดับคิว"'
                                            : 'แสดงลำดับคิวการผลิตและดำเนินงานปัจจุบันของงานโสตศิลป์'}
                                    </small>
                                </div>
                                {isStaff && hasUnsavedOrder && (
                                    <Button
                                        variant="success"
                                        size="sm"
                                        disabled={isSavingOrder}
                                        onClick={handleSaveQueueOrder}
                                        className="fw-semibold d-inline-flex align-items-center gap-1 shadow-sm"
                                    >
                                        {isSavingOrder ? <Spinner size="sm" animation="border" /> : <IconifyIcon icon="tabler:device-floppy" />}
                                        <span>บันทึกลำดับคิวใหม่</span>
                                    </Button>
                                )}
                            </div>

                            {sortableQueue.length === 0 ? (
                                <div className="text-center py-5 text-muted border rounded bg-light-subtle">
                                    ไม่มีงานที่กำลังค้างอยู่ในคิวผลิตขณะนี้
                                </div>
                            ) : (
                                <ReactSortable
                                    list={sortableQueue}
                                    setList={(newList) => {
                                        if (!isStaff) return;
                                        const changed = newList.map((i) => i.id).join(',') !== sortableQueue.map((i) => i.id).join(',');
                                        setSortableQueue(newList);
                                        if (changed) setHasUnsavedOrder(true);
                                    }}
                                    handle=".drag-handle"
                                    animation={180}
                                    disabled={!isStaff || !!assigneeFilter}
                                    className="d-flex flex-column gap-2"
                                >
                                    {sortableQueue
                                        .filter((j) =>
                                            !assigneeFilter
                                                ? true
                                                : assigneeFilter === 'unassigned'
                                                  ? !j.assigned_to
                                                  : String(j.assigned_to) === assigneeFilter
                                        )
                                        .map((job, idx) => {
                                            const st = STATUS_CONFIG[job.status] || STATUS_CONFIG.queued;
                                            const cd = getDueCountdownInfo(job.due_date, job.status);
                                            return (
                                                <div
                                                    key={job.id}
                                                    className="p-3 rounded-3 border bg-white shadow-xs d-flex flex-wrap align-items-center justify-content-between gap-2"
                                                >
                                                    <div className="d-flex align-items-center gap-3">
                                                        {isStaff && !assigneeFilter && (
                                                            <span
                                                                className="drag-handle text-muted px-1"
                                                                style={{ cursor: 'grab' }}
                                                                title="ลากเพื่อเปลี่ยนลำดับคิว"
                                                            >
                                                                <IconifyIcon icon="tabler:grip-vertical" className="fs-20" />
                                                            </span>
                                                        )}
                                                        <div
                                                            className="rounded-circle bg-dark text-white fw-bold d-flex align-items-center justify-content-center flex-shrink-0"
                                                            style={{ width: '36px', height: '36px', fontSize: '14px' }}
                                                        >
                                                            {idx + 1}
                                                        </div>
                                                        <div>
                                                            <div className="d-flex flex-wrap align-items-center gap-2">
                                                                <Link
                                                                    href={`/media-jobs/${job.id}`}
                                                                    className="fw-bold text-primary text-decoration-none"
                                                                >
                                                                    {job.job_number}
                                                                </Link>
                                                                {renderUrgencyBadge(job)}
                                                                <Badge bg={`${st.color}-subtle`} className={`text-${st.color}`}>
                                                                    {st.label}
                                                                </Badge>
                                                                <span className="fw-semibold text-dark">{job.title}</span>
                                                            </div>
                                                            <div className="small text-muted mt-1">
                                                                {job.category?.name} • ผู้ขอ: <strong>{job.requester?.name}</strong> (
                                                                {job.department?.dp_name || '-'}) • ผู้รับผิดชอบ:{' '}
                                                                <strong className="text-primary">{job.assignee?.name || 'รอมอบหมาย'}</strong>
                                                            </div>
                                                        </div>
                                                    </div>

                                                    <div className="d-flex align-items-center gap-3">
                                                        <div className="text-end">
                                                            <div className="small text-muted">กำหนดใช้งาน</div>
                                                            <div className="fw-semibold text-dark small">{formatThaiDateBE(job.due_date)}</div>
                                                            {cd && (
                                                                <Badge bg={`${cd.color}-subtle`} className={`text-${cd.color}`}>
                                                                    {cd.text}
                                                                </Badge>
                                                            )}
                                                        </div>
                                                        <Link href={`/media-jobs/${job.id}`} className="btn btn-sm btn-outline-primary">
                                                            จัดการงาน
                                                        </Link>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                </ReactSortable>
                            )}
                        </div>
                    )}

                    {/* ══════════════════════════════════════════════════════════
                        VIEW 2: กระดานสถานะ (Kanban Board)
                    ══════════════════════════════════════════════════════════ */}
                    {viewTab === 'kanban' && (
                        <Row className="g-3 flex-nowrap overflow-auto pb-2">
                            {kanbanColumns.map((col) => {
                                const colJobs = filteredActiveJobs.filter((j) => j.status === col.status);
                                return (
                                    <Col key={col.status} style={{ minWidth: '275px', maxWidth: '320px' }}>
                                        <div className="rounded-3 border bg-light p-2 h-100">
                                            <div className={`d-flex align-items-center justify-content-between px-2 py-1 mb-2 border-bottom border-${col.color}`}>
                                                <span className={`fw-bold text-${col.color} small`}>{col.title}</span>
                                                <Badge bg={col.color} pill>
                                                    {colJobs.length}
                                                </Badge>
                                            </div>
                                            <div className="d-flex flex-column gap-2">
                                                {colJobs.map((j) => {
                                                    const cd = getDueCountdownInfo(j.due_date, j.status);
                                                    return (
                                                        <Link
                                                            key={j.id}
                                                            href={`/media-jobs/${j.id}`}
                                                            className="p-2 rounded-2 bg-white border shadow-xs text-decoration-none d-block"
                                                        >
                                                            <div className="d-flex justify-content-between align-items-center mb-1">
                                                                <span className="fw-bold text-primary small">{j.job_number}</span>
                                                                {j.queue_rank ? (
                                                                    <Badge bg="dark">คิว #{j.queue_rank}</Badge>
                                                                ) : (
                                                                    renderUrgencyBadge(j)
                                                                )}
                                                            </div>
                                                            <div className="fw-semibold text-dark small mb-1">{j.title}</div>
                                                            <div className="text-muted" style={{ fontSize: '11.5px' }}>
                                                                {j.department?.dp_name || j.requester?.name}
                                                            </div>
                                                            <div className="d-flex justify-content-between align-items-center mt-2 pt-1 border-top">
                                                                <span className="text-muted" style={{ fontSize: '11px' }}>
                                                                    {j.assignee?.name || 'รอมอบหมาย'}
                                                                </span>
                                                                {cd ? (
                                                                    <Badge bg={`${cd.color}-subtle`} className={`text-${cd.color}`}>
                                                                        {cd.text}
                                                                    </Badge>
                                                                ) : (
                                                                    <span className="text-muted" style={{ fontSize: '11px' }}>
                                                                        {formatThaiDateBE(j.due_date)}
                                                                    </span>
                                                                )}
                                                            </div>
                                                        </Link>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    </Col>
                                );
                            })}
                        </Row>
                    )}

                    {/* ══════════════════════════════════════════════════════════
                        VIEW 3: ดูงานค้างของผู้ขอรับบริการ (Requester Backlog Table)
                    ══════════════════════════════════════════════════════════ */}
                    {viewTab === 'requesters' && (
                        <div>
                            <Alert variant="info" className="py-2 small mb-3">
                                <IconifyIcon icon="tabler:info-circle" className="me-1 fs-16" />
                                ตารางสรุปยอดงานค้างแยกตามรายชื่อผู้ขอรับบริการ เพื่อให้ทราบว่าผู้ขอรายใดมีงานค้างอยู่ในคิว หรือมีงานที่โสตศิลป์ส่งมอบแล้วแต่ยังไม่กดตรวจรับ
                            </Alert>

                            <div className="table-responsive">
                                <Table hover className="align-middle mb-0">
                                    <thead className="bg-light">
                                        <tr>
                                            <th>ผู้ขอรับบริการ</th>
                                            <th>หน่วยงาน</th>
                                            <th className="text-center">รอรับเรื่อง</th>
                                            <th className="text-center">กำลังทำในคิว</th>
                                            <th className="text-center">ส่งมอบแล้ว (ยังไม่กดตรวจรับ)</th>
                                            <th className="text-center">รวมงานค้าง</th>
                                            <th>รายการใบงานค้าง</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {requesterBacklogs.length === 0 ? (
                                            <tr>
                                                <td colSpan={7} className="text-center py-4 text-muted">
                                                    ไม่มีงานค้างของผู้ขอในขณะนี้
                                                </td>
                                            </tr>
                                        ) : (
                                            requesterBacklogs.map((rb) => (
                                                <tr key={rb.requester_id}>
                                                    <td>
                                                        <div className="fw-semibold text-dark">{rb.requester_name}</div>
                                                        <Badge bg={rb.line_linked ? 'success-subtle' : 'secondary-subtle'} className={rb.line_linked ? 'text-success' : 'text-muted'}>
                                                            {rb.line_linked ? 'ผูก LINE OA แล้ว' : 'ยังไม่ผูก LINE'}
                                                        </Badge>
                                                    </td>
                                                    <td className="small">{rb.department_name}</td>
                                                    <td className="text-center">{rb.waiting_intake}</td>
                                                    <td className="text-center text-primary fw-bold">{rb.in_production}</td>
                                                    <td className="text-center">
                                                        {rb.unaccepted_delivered > 0 ? (
                                                            <Badge bg="warning" text="dark" className="fs-13 px-2">
                                                                {rb.unaccepted_delivered} งาน
                                                            </Badge>
                                                        ) : (
                                                            <span className="text-muted">0</span>
                                                        )}
                                                    </td>
                                                    <td className="text-center fw-bold fs-15">{rb.total_pending}</td>
                                                    <td>
                                                        <div className="d-flex flex-column gap-1">
                                                            {rb.jobs.map((rj) => (
                                                                <div key={rj.id} className="d-flex align-items-center justify-content-between gap-2 small">
                                                                    <Link href={`/media-jobs/${rj.id}`} className="text-decoration-none">
                                                                        <strong>{rj.job_number}</strong> — {rj.title}
                                                                    </Link>
                                                                    {isStaff && rj.status === 'delivered' && rb.line_linked && (
                                                                        <Button
                                                                            size="sm"
                                                                            variant="outline-success"
                                                                            className="py-0 px-2 fs-11 text-nowrap"
                                                                            onClick={() => handleNudge(rj.id)}
                                                                        >
                                                                            ส่ง LINE เตือนรับงาน
                                                                        </Button>
                                                                    )}
                                                                </div>
                                                            ))}
                                                        </div>
                                                    </td>
                                                </tr>
                                            ))
                                        )}
                                    </tbody>
                                </Table>
                            </div>
                        </div>
                    )}

                    {/* ══════════════════════════════════════════════════════════
                        VIEW 4: ปฏิทินถ่ายภาพ / วิดีโอ / เครื่องเสียงห้องประชุม
                    ══════════════════════════════════════════════════════════ */}
                    {viewTab === 'calendar' && (
                        <div>
                            <FullCalendar
                                plugins={[dayGridPlugin, listPlugin, interactionPlugin]}
                                initialView="dayGridMonth"
                                locale="th"
                                headerToolbar={{
                                    left: 'prev,next today',
                                    center: 'title',
                                    right: 'dayGridMonth,listMonth',
                                }}
                                buttonText={{
                                    today: 'วันนี้',
                                    month: 'ปฏิทินรายเดือน',
                                    list: 'รายการนัดหมาย',
                                }}
                                events={calendarEvents}
                                eventClick={(info) => {
                                    info.jsEvent.preventDefault();
                                    if (info.event.url) {
                                        router.visit(info.event.url);
                                    }
                                }}
                                height={650}
                            />
                        </div>
                    )}
                </CardBody>
            </Card>
        </MainLayout>
    );
};

export default MediaJobQueuePage;
