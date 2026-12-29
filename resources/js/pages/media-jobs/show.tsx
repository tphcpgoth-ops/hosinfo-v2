import React, { useState } from 'react';
import PageTitle from '@/components/PageTitle';
import ThaiDatePicker from '@/components/ThaiDatePicker';
import IconifyIcon from '@/components/wrappers/IconifyIcon';
import MainLayout from '@/layouts/MainLayout';
import { Alert, Badge, Button, Card, CardBody, Col, Form, InputGroup, Modal, Nav, Row, Spinner } from 'react-bootstrap';
import { Link, router, useForm } from '@inertiajs/react';
import { Rating, RoundedStar } from '@smastrom/react-rating';
import '@smastrom/react-rating/style.css';
import Swal from 'sweetalert2';
import {
    formatThaiDateBE,
    formatThaiDateTimeBE,
    getDueCountdownInfo,
    getEffectiveUrgency,
    LineStatusInfo,
    MediaJobItem,
    STATUS_CONFIG,
    URGENCY_CONFIG,
} from './constants';

interface ShowProps {
    job: MediaJobItem;
    queueRank: number | null;
    isStaff: boolean;
    canAcceptOrRevise: boolean;
    requesterBacklog: {
        total_active: number;
        unaccepted_delivered: number;
        in_queue: number;
        department_active: number;
        items: Array<{
            id: number;
            job_number: string;
            title: string;
            status: string;
            due_date: string;
            category?: { name: string } | null;
            assignee?: { name: string } | null;
        }>;
    };
    staffList: Array<{ id: number; name: string; line_user_id?: string | null }>;
    lineStatus: LineStatusInfo;
}

const STAR_STYLE = {
    itemShapes: RoundedStar,
    activeFillColor: '#f59e0b',
    inactiveFillColor: '#fde68a',
};

const MediaJobShowPage: React.FC<ShowProps> = ({
    job,
    queueRank,
    isStaff,
    canAcceptOrRevise,
    requesterBacklog,
    staffList = [],
    lineStatus,
}) => {
    const [staffTab, setStaffTab] = useState<'manage' | 'deliver'>(
        job.status === 'in_progress' || job.status === 'revision' ? 'deliver' : 'manage'
    );
    const [showRevisionModal, setShowRevisionModal] = useState(false);

    // ฟอร์มสำหรับเจ้าหน้าที่โสตศิลป์: รับงานเข้าคิว / อัปเดตสถานะ
    const acceptForm = useForm({
        approved_urgency: job.approved_urgency || job.requested_urgency || 'normal',
        assigned_to: job.assigned_to ? String(job.assigned_to) : '',
        due_date: job.due_date ? String(job.due_date).split('T')[0] : '',
        place_at_top: false,
        staff_note: job.staff_note || '',
    });

    const statusForm = useForm({
        status: job.status === 'pending' ? 'queued' : job.status,
        assigned_to: job.assigned_to ? String(job.assigned_to) : '',
        approved_urgency: job.approved_urgency || job.requested_urgency || 'normal',
        staff_note: '',
    });

    // ฟอร์มสำหรับเจ้าหน้าที่โสตศิลป์: ส่งมอบงาน
    const deliverForm = useForm({
        staff_note: '',
        delivery_links: [''],
        delivery_files: [] as File[],
    });

    // ฟอร์มสำหรับผู้ขอ: ขอแก้ไขชิ้นงาน
    const revisionForm = useForm({
        revision_note: '',
        files: [] as File[],
    });

    // ฟอร์มสำหรับผู้ขอ: ยืนยันรับมอบงาน + ประเมินความพึงพอใจ 5 ดาว
    const evalForm = useForm({
        rating_speed: 5,
        rating_quality: 5,
        rating_service: 5,
        comment: '',
    });

    const statusCfg = STATUS_CONFIG[job.status] || STATUS_CONFIG.pending;
    const effUrgency = getEffectiveUrgency(job);
    const urgencyCfg = URGENCY_CONFIG[effUrgency] || URGENCY_CONFIG.normal;
    const countdown = getDueCountdownInfo(job.due_date, job.status);

    const attachments = job.attachments || [];
    const briefAttachments = attachments.filter((a) => a.attachment_type === 'request_file' || a.attachment_type === 'request_link');
    const deliveryAttachments = attachments.filter((a) => a.attachment_type === 'delivery_file' || a.attachment_type === 'delivery_link');
    const lineLogs = job.line_notifications || job.lineNotifications || [];

    const handleAcceptQueue = (e: React.FormEvent) => {
        e.preventDefault();
        acceptForm.post(`/media-jobs/${job.id}/accept-queue`, {
            preserveScroll: true,
            onSuccess: () => {
                Swal.fire({ icon: 'success', title: 'รับงานเข้าคิวและส่ง LINE แจ้งผู้ขอแล้ว', timer: 1600, showConfirmButton: false });
            },
        });
    };

    const handleStatusUpdate = (e: React.FormEvent) => {
        e.preventDefault();
        statusForm.post(`/media-jobs/${job.id}/status`, {
            preserveScroll: true,
            onSuccess: () => {
                Swal.fire({ icon: 'success', title: 'อัปเดตสถานะและแจ้ง LINE แล้ว', timer: 1500, showConfirmButton: false });
            },
        });
    };

    const handleDeliverSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        deliverForm.post(`/media-jobs/${job.id}/deliver`, {
            forceFormData: true,
            preserveScroll: true,
            onSuccess: () => {
                deliverForm.reset();
                Swal.fire({
                    icon: 'success',
                    title: 'ส่งมอบงานเรียบร้อย!',
                    text: 'ระบบส่งการ์ดแจ้งเตือน LINE OA ให้ผู้ขอตรวจรับผลงานแล้ว',
                    timer: 2000,
                    showConfirmButton: false,
                });
            },
        });
    };

    const handleRevisionSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        revisionForm.post(`/media-jobs/${job.id}/revision`, {
            forceFormData: true,
            preserveScroll: true,
            onSuccess: () => {
                setShowRevisionModal(false);
                revisionForm.reset();
                Swal.fire({ icon: 'success', title: 'ส่งคำขอแก้ไขงานแล้ว', timer: 1600, showConfirmButton: false });
            },
        });
    };

    const handleCompleteSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        evalForm.post(`/media-jobs/${job.id}/complete`, {
            preserveScroll: true,
            onSuccess: () => {
                Swal.fire({
                    icon: 'success',
                    title: 'รับมอบงานและประเมินความพึงพอใจสำเร็จ!',
                    text: 'ขอบคุณที่ใช้บริการงานโสตศิลป์ครับ',
                    timer: 2000,
                    showConfirmButton: false,
                });
            },
        });
    };

    const handleNudgeLine = () => {
        router.post(
            `/media-jobs/${job.id}/nudge`,
            {},
            {
                preserveScroll: true,
                onSuccess: () => {
                    Swal.fire({
                        icon: 'success',
                        title: 'ส่ง LINE แจ้งเตือนผู้ขอแล้ว',
                        timer: 1500,
                        showConfirmButton: false,
                    });
                },
            }
        );
    };

    return (
        <MainLayout>
            <PageTitle
                title={`ใบสั่งงาน ${job.job_number}`}
                subTitle="รายละเอียดใบงาน การส่งมอบ และตรวจรับผลงานโสตศิลป์"
                rightContent={
                    <div className="d-flex flex-wrap align-items-center gap-2">
                        <Link
                            href={`/media-jobs/${job.id}/print`}
                            className="btn btn-primary btn-sm fw-semibold d-inline-flex align-items-center gap-1 shadow-xs"
                        >
                            <IconifyIcon icon="tabler:printer" className="fs-16" />
                            พิมพ์เอกสารสรุปการรับงาน (A4)
                        </Link>
                        {isStaff && (
                            <Link href="/media-jobs/queue" className="btn btn-outline-info btn-sm d-inline-flex align-items-center gap-1">
                                <IconifyIcon icon="tabler:list-details" className="fs-16" />
                                กระดานคิวงานโสตศิลป์
                            </Link>
                        )}
                        <Link href="/media-jobs" className="btn btn-outline-secondary btn-sm d-inline-flex align-items-center gap-1">
                            <IconifyIcon icon="tabler:arrow-left" className="fs-16" />
                            กลับหน้ารายการ
                        </Link>
                    </div>
                }
            />

            {/* ── Header Banner สรุปสถานะและลำดับคิวปัจจุบัน ────────────────── */}
            <Card className="border-0 shadow-sm mb-3">
                <CardBody className="p-3">
                    <div className="d-flex flex-wrap align-items-center justify-content-between gap-3">
                        <div>
                            <div className="d-flex flex-wrap align-items-center gap-2 mb-1">
                                <Badge bg="dark" className="fs-13 px-2 py-1">
                                    {job.job_number}
                                </Badge>
                                <Badge bg={`${statusCfg.color}-subtle`} className={`text-${statusCfg.color} border border-${statusCfg.color}-subtle fs-13 px-2 py-1`}>
                                    <IconifyIcon icon={statusCfg.icon} className="me-1" />
                                    {statusCfg.label}
                                </Badge>
                                <Badge bg={`${urgencyCfg.color}-subtle`} className={`text-${urgencyCfg.color} border border-${urgencyCfg.color}-subtle fs-13 px-2 py-1`}>
                                    <IconifyIcon icon={urgencyCfg.icon} className="me-1" />
                                    ความเร่งด่วน: {urgencyCfg.label}
                                </Badge>
                                {job.revision_count > 0 && (
                                    <Badge bg="danger-subtle" className="text-danger border border-danger-subtle">
                                        แก้ไขแล้ว {job.revision_count} รอบ
                                    </Badge>
                                )}
                            </div>
                            <h4 className="fw-bold text-dark mb-1">{job.title}</h4>
                            <div className="small text-muted d-flex flex-wrap gap-3">
                                <span>
                                    <IconifyIcon icon="tabler:user" className="me-1" />
                                    ผู้ขอ: <strong className="text-dark">{job.requester?.name || '-'}</strong> ({job.department?.dp_name || '-'})
                                </span>
                                {job.contact_phone && (
                                    <span className="text-success fw-semibold">
                                        <IconifyIcon icon="tabler:phone" className="me-1" />
                                        ติดต่อ: {job.contact_phone}
                                    </span>
                                )}
                                <span>
                                    <IconifyIcon icon="tabler:user-check" className="me-1" />
                                    ผู้รับผิดชอบโสตศิลป์: <strong className="text-primary">{job.assignee?.name || 'รอมอบหมาย'}</strong>
                                </span>
                            </div>
                        </div>

                        <div className="d-flex align-items-center gap-3">
                            {queueRank && (
                                <div className="text-center px-3 py-2 rounded-3 bg-info-subtle border border-info">
                                    <div className="small text-info fw-semibold">ลำดับคิวปัจจุบัน</div>
                                    <div className="fw-bold text-info fs-22">คิวที่ {queueRank}</div>
                                </div>
                            )}
                            <div className="text-end px-3 py-2 rounded-3 bg-light border">
                                <div className="small text-muted">วันที่ต้องการใช้งาน</div>
                                <div className="fw-bold text-dark fs-16">{formatThaiDateBE(job.due_date)}</div>
                                {countdown && (
                                    <Badge bg={`${countdown.color}-subtle`} className={`text-${countdown.color}`}>
                                        {countdown.text}
                                    </Badge>
                                )}
                            </div>
                        </div>
                    </div>
                </CardBody>
            </Card>

            <Row className="g-3">
                {/* ══════════════════════════════════════════════════════════════
                    คอลัมน์ซ้าย: ตรวจรับงาน/ประเมินผล + รายละเอียดบรีฟ + ผลงานที่ส่งมอบ
                ══════════════════════════════════════════════════════════════ */}
                <Col lg={7}>
                    {/* ── กล่องตรวจรับมอบงานและประเมินความพึงพอใจ (แสดงเด่นสุดเมื่อโสตศิลป์ส่งมอบงานแล้ว!) ── */}
                    {job.status === 'delivered' && canAcceptOrRevise && (
                        <Card className="border-success border-2 shadow-sm mb-3">
                            <Card.Header className="bg-success text-white py-3 d-flex align-items-center justify-content-between flex-wrap gap-2">
                                <h5 className="mb-0 fw-bold d-flex align-items-center gap-2">
                                    <IconifyIcon icon="tabler:package-check" className="fs-22" />
                                    <span>ผลงานพร้อมส่งมอบแล้ว — กรุณาตรวจรับและประเมินความพึงพอใจ</span>
                                </h5>
                                <Button
                                    variant="light"
                                    size="sm"
                                    className="text-danger fw-semibold"
                                    onClick={() => setShowRevisionModal(true)}
                                >
                                    <IconifyIcon icon="tabler:edit-circle" className="me-1" />
                                    แจ้งขอแก้ไขชิ้นงาน
                                </Button>
                            </Card.Header>
                            <CardBody>
                                {job.staff_note && (
                                    <Alert variant="info" className="py-2 small mb-3">
                                        <strong>ข้อความจากเจ้าหน้าที่โสตศิลป์:</strong> {job.staff_note}
                                    </Alert>
                                )}

                                <Form onSubmit={handleCompleteSubmit}>
                                    <div className="p-3 rounded-3 bg-light border mb-3">
                                        <h6 className="fw-bold text-dark mb-3">
                                            <IconifyIcon icon="tabler:stars" className="text-warning me-1 fs-18" />
                                            ประเมินความพึงพอใจการให้บริการงานโสตศิลป์ (1 – 5 ดาว)
                                        </h6>

                                        <Row className="g-3 align-items-center">
                                            <Col sm={7} className="fw-medium text-dark">
                                                1. ความรวดเร็ว / ทันตามกำหนดเวลา
                                            </Col>
                                            <Col sm={5} className="d-flex align-items-center gap-2">
                                                <div style={{ maxWidth: '150px', width: '100%' }}>
                                                    <Rating
                                                        value={evalForm.data.rating_speed}
                                                        onChange={(v: number) => evalForm.setData('rating_speed', v || 1)}
                                                        itemStyles={STAR_STYLE}
                                                    />
                                                </div>
                                                <Badge bg="warning" text="dark">
                                                    {evalForm.data.rating_speed}/5
                                                </Badge>
                                            </Col>

                                            <Col sm={7} className="fw-medium text-dark">
                                                2. คุณภาพ ความสวยงาม และความถูกต้องของผลงาน
                                            </Col>
                                            <Col sm={5} className="d-flex align-items-center gap-2">
                                                <div style={{ maxWidth: '150px', width: '100%' }}>
                                                    <Rating
                                                        value={evalForm.data.rating_quality}
                                                        onChange={(v: number) => evalForm.setData('rating_quality', v || 1)}
                                                        itemStyles={STAR_STYLE}
                                                    />
                                                </div>
                                                <Badge bg="warning" text="dark">
                                                    {evalForm.data.rating_quality}/5
                                                </Badge>
                                            </Col>

                                            <Col sm={7} className="fw-medium text-dark">
                                                3. การให้บริการและการประสานงานของเจ้าหน้าที่
                                            </Col>
                                            <Col sm={5} className="d-flex align-items-center gap-2">
                                                <div style={{ maxWidth: '150px', width: '100%' }}>
                                                    <Rating
                                                        value={evalForm.data.rating_service}
                                                        onChange={(v: number) => evalForm.setData('rating_service', v || 1)}
                                                        itemStyles={STAR_STYLE}
                                                    />
                                                </div>
                                                <Badge bg="warning" text="dark">
                                                    {evalForm.data.rating_service}/5
                                                </Badge>
                                            </Col>

                                            <Col xs={12}>
                                                <Form.Control
                                                    as="textarea"
                                                    rows={2}
                                                    placeholder="ข้อเสนอแนะ / คำชื่นชมเพิ่มเติมถึงทีมโสตศิลป์ (ถ้ามี)..."
                                                    value={evalForm.data.comment}
                                                    onChange={(e) => evalForm.setData('comment', e.target.value)}
                                                />
                                            </Col>
                                        </Row>
                                    </div>

                                    <div className="d-flex justify-content-end">
                                        <Button
                                            type="submit"
                                            variant="success"
                                            disabled={evalForm.processing}
                                            className="px-4 fw-semibold d-inline-flex align-items-center gap-2 shadow-sm"
                                        >
                                            <IconifyIcon icon="tabler:circle-check-filled" className="fs-18" />
                                            <span>ยืนยันรับมอบงานและส่งผลประเมิน</span>
                                        </Button>
                                    </div>
                                </Form>
                            </CardBody>
                        </Card>
                    )}

                    {/* ── แสดงผลคะแนนประเมินความพึงพอใจ (กรณีปิดงานแล้ว) ────────────── */}
                    {job.evaluation && (
                        <Card className="border-success border shadow-xs mb-3 bg-success-subtle">
                            <CardBody className="py-3">
                                <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
                                    <h6 className="mb-0 fw-bold text-success d-flex align-items-center gap-1">
                                        <IconifyIcon icon="tabler:award" className="fs-20" />
                                        ผลการรับมอบงานและประเมินความพึงพอใจ
                                    </h6>
                                    <Badge bg="success" className="fs-14 px-3 py-1">
                                        ★ เฉลี่ย {job.evaluation.overall_rating} / 5.00
                                    </Badge>
                                </div>
                                <Row className="g-2 small text-dark">
                                    <Col sm={4}>ความรวดเร็ว: <strong>{job.evaluation.rating_speed}/5</strong></Col>
                                    <Col sm={4}>คุณภาพผลงาน: <strong>{job.evaluation.rating_quality}/5</strong></Col>
                                    <Col sm={4}>การให้บริการ: <strong>{job.evaluation.rating_service}/5</strong></Col>
                                    {job.evaluation.comment && (
                                        <Col xs={12} className="mt-1">
                                            <strong>ข้อเสนอแนะ:</strong> "{job.evaluation.comment}"
                                        </Col>
                                    )}
                                </Row>
                            </CardBody>
                        </Card>
                    )}

                    {/* ── ไฟล์และลิงก์ผลงานที่โสตศิลป์ส่งมอบ ────────────────────────── */}
                    <Card className="border-0 shadow-sm mb-3">
                        <Card.Header className="bg-light-subtle py-2 px-3 d-flex align-items-center justify-content-between">
                            <h6 className="mb-0 fw-bold text-dark d-flex align-items-center gap-2">
                                <IconifyIcon icon="tabler:package" className="text-success fs-18" />
                                <span>ไฟล์ผลงาน / ลิงก์ส่งมอบงาน ({deliveryAttachments.length})</span>
                            </h6>
                            {job.last_delivered_at && (
                                <span className="small text-muted">ส่งมอบล่าสุด: {formatThaiDateTimeBE(job.last_delivered_at)}</span>
                            )}
                        </Card.Header>
                        <CardBody>
                            {deliveryAttachments.length === 0 ? (
                                <div className="text-center text-muted py-3 small">ยังไม่มีไฟล์หรือลิงก์ผลงานที่ส่งมอบ</div>
                            ) : (
                                <div className="d-flex flex-column gap-2">
                                    {deliveryAttachments.map((att) => {
                                        const isImage = att.mime_type?.startsWith('image/');
                                        return (
                                            <div key={att.id} className="p-2 border rounded-2 bg-light-subtle">
                                                <div className="d-flex align-items-center justify-content-between gap-2">
                                                    <div className="d-flex align-items-center gap-2 text-truncate">
                                                        <IconifyIcon
                                                            icon={
                                                                att.attachment_type === 'delivery_link'
                                                                    ? 'tabler:external-link'
                                                                    : 'tabler:file-check'
                                                            }
                                                            className="fs-20 text-success flex-shrink-0"
                                                        />
                                                        <div className="text-truncate">
                                                            <div className="fw-semibold text-dark small text-truncate">{att.file_name}</div>
                                                            <div className="text-muted" style={{ fontSize: '11px' }}>
                                                                รอบส่งมอบ #{att.revision_round} • โดย {att.uploader?.name || '-'}
                                                            </div>
                                                        </div>
                                                    </div>
                                                    <a
                                                        href={att.file_path_or_url}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        className="btn btn-sm btn-success text-nowrap"
                                                    >
                                                        <IconifyIcon icon="tabler:download" className="me-1" />
                                                        เปิดดู / ดาวน์โหลด
                                                    </a>
                                                </div>
                                                {isImage && (
                                                    <div className="mt-2 text-center">
                                                        <img
                                                            src={att.file_path_or_url}
                                                            alt={att.file_name}
                                                            className="img-fluid rounded border"
                                                            style={{ maxHeight: '280px' }}
                                                        />
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </CardBody>
                    </Card>

                    {/* ── รายละเอียดบรีฟงานจากผู้ขอ ─────────────────────────────────── */}
                    <Card className="border-0 shadow-sm mb-3">
                        <Card.Header className="bg-light-subtle py-2 px-3">
                            <h6 className="mb-0 fw-bold text-dark d-flex align-items-center gap-2">
                                <IconifyIcon icon="tabler:file-text" className="text-primary fs-18" />
                                <span>รายละเอียดบรีฟงานและไฟล์ต้นฉบับ</span>
                            </h6>
                        </Card.Header>
                        <CardBody>
                            <Row className="g-2 small mb-3">
                                <Col sm={6}>
                                    <span className="text-muted">ประเภทงาน:</span>{' '}
                                    <strong className="text-dark">{job.category?.name || '-'}</strong>
                                </Col>
                                <Col sm={6}>
                                    <span className="text-muted">วันที่สั่งงาน:</span>{' '}
                                    <strong className="text-dark">{formatThaiDateTimeBE(job.created_at)}</strong>
                                </Col>
                                {job.event_start_at && (
                                    <Col sm={6}>
                                        <span className="text-muted">วัน-เวลาจัดกิจกรรม:</span>{' '}
                                        <strong className="text-primary">
                                            {formatThaiDateTimeBE(job.event_start_at)}
                                            {job.event_end_at ? ` - ${new Date(job.event_end_at).toTimeString().slice(0, 5)} น.` : ''}
                                        </strong>
                                    </Col>
                                )}
                                {job.location && (
                                    <Col sm={6}>
                                        <span className="text-muted">สถานที่:</span>{' '}
                                        <strong className="text-dark">{job.location}</strong>
                                    </Col>
                                )}
                                {job.spec_details?.artwork_size && (
                                    <Col sm={6}>
                                        <span className="text-muted">ขนาดชิ้นงาน:</span>{' '}
                                        <strong className="text-dark">{job.spec_details.artwork_size}</strong>
                                    </Col>
                                )}
                                {job.spec_details?.usage_channel && (
                                    <Col sm={6}>
                                        <span className="text-muted">ช่องทางใช้งาน:</span>{' '}
                                        <strong className="text-dark">{job.spec_details.usage_channel}</strong>
                                    </Col>
                                )}
                                {job.spec_details?.quantity_or_duration && (
                                    <Col sm={6}>
                                        <span className="text-muted">จำนวน/ความยาว:</span>{' '}
                                        <strong className="text-dark">{job.spec_details.quantity_or_duration}</strong>
                                    </Col>
                                )}
                                {job.spec_details?.equipment_needed && (
                                    <Col xs={12}>
                                        <span className="text-muted">อุปกรณ์ที่ต้องการ:</span>{' '}
                                        <strong className="text-dark">{job.spec_details.equipment_needed}</strong>
                                    </Col>
                                )}
                                {job.urgency_reason && (
                                    <Col xs={12}>
                                        <span className="text-danger fw-semibold">เหตุผลความเร่งด่วน:</span>{' '}
                                        <span className="text-dark">{job.urgency_reason}</span>
                                    </Col>
                                )}
                            </Row>

                            <div className="p-3 rounded-2 bg-light border small mb-3" style={{ whiteSpace: 'pre-wrap' }}>
                                {job.description || 'ไม่ได้ระบุรายละเอียดเพิ่มเติม'}
                            </div>

                            {briefAttachments.length > 0 && (
                                <div>
                                    <div className="fw-semibold small mb-2">ไฟล์ต้นฉบับ / ลิงก์อ้างอิงจากผู้ขอ ({briefAttachments.length})</div>
                                    <div className="d-flex flex-column gap-1">
                                        {briefAttachments.map((att) => (
                                            <a
                                                key={att.id}
                                                href={att.file_path_or_url}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="d-flex align-items-center justify-content-between p-2 border rounded text-decoration-none small bg-white"
                                            >
                                                <span className="text-truncate text-dark">
                                                    <IconifyIcon
                                                        icon={att.attachment_type === 'request_link' ? 'tabler:link' : 'tabler:paperclip'}
                                                        className="me-2 text-primary"
                                                    />
                                                    {att.file_name}
                                                </span>
                                                <span className="text-primary text-nowrap ms-2">เปิดดู</span>
                                            </a>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </CardBody>
                    </Card>
                </Col>

                {/* ══════════════════════════════════════════════════════════════
                    คอลัมน์ขวา: ดูงานค้างของคนขอ + แผงจัดการของโสตศิลป์ + Timeline
                ══════════════════════════════════════════════════════════════ */}
                <Col lg={5}>
                    {/* ── 1. การ์ดดูงานค้างของผู้ขอคนนี้ (Requester Backlog Visibility) ── */}
                    <Card className="border-0 shadow-sm mb-3">
                        <Card.Header className="bg-warning-subtle py-2 px-3 d-flex align-items-center justify-content-between">
                            <span className="fw-bold text-dark d-flex align-items-center gap-1">
                                <IconifyIcon icon="tabler:user-exclamation" className="text-warning fs-18" />
                                ตรวจสอบงานค้างของผู้ขอ ({job.requester?.name})
                            </span>
                            <Badge bg={job.requester?.line_user_id ? 'success' : 'secondary'}>
                                {job.requester?.line_user_id ? 'ผูก LINE OA แล้ว' : 'ยังไม่ผูก LINE'}
                            </Badge>
                        </Card.Header>
                        <CardBody className="py-3">
                            <Row className="g-2 text-center mb-2">
                                <Col xs={4}>
                                    <div className="p-2 rounded bg-light border">
                                        <div className="fw-bold text-primary fs-18">{requesterBacklog.in_queue}</div>
                                        <div className="text-muted" style={{ fontSize: '11px' }}>
                                            ค้างในคิว (บุคคล)
                                        </div>
                                    </div>
                                </Col>
                                <Col xs={4}>
                                    <div className="p-2 rounded bg-warning-subtle border border-warning-subtle">
                                        <div className="fw-bold text-danger fs-18">{requesterBacklog.unaccepted_delivered}</div>
                                        <div className="text-dark" style={{ fontSize: '11px' }}>
                                            ยังไม่กดตรวจรับ
                                        </div>
                                    </div>
                                </Col>
                                <Col xs={4}>
                                    <div className="p-2 rounded bg-light border">
                                        <div className="fw-bold text-info fs-18">{requesterBacklog.department_active}</div>
                                        <div className="text-muted" style={{ fontSize: '11px' }}>
                                            ค้างทั้งหน่วยงาน
                                        </div>
                                    </div>
                                </Col>
                            </Row>

                            {requesterBacklog.items.length > 0 && (
                                <div className="mt-2">
                                    <div className="small fw-semibold text-muted mb-1">รายการใบงานที่ยังค้างอยู่ของผู้ขอรายนี้:</div>
                                    <div className="d-flex flex-column gap-1" style={{ maxHeight: '170px', overflowY: 'auto' }}>
                                        {requesterBacklog.items.map((bi) => {
                                            const st = STATUS_CONFIG[bi.status] || STATUS_CONFIG.pending;
                                            return (
                                                <Link
                                                    key={bi.id}
                                                    href={`/media-jobs/${bi.id}`}
                                                    className={`d-flex align-items-center justify-content-between p-2 rounded border text-decoration-none small ${
                                                        bi.id === job.id ? 'bg-primary-subtle border-primary' : 'bg-white'
                                                    }`}
                                                >
                                                    <div className="text-truncate me-2">
                                                        <strong className="text-primary">{bi.job_number}</strong>{' '}
                                                        <span className="text-dark">{bi.title}</span>
                                                    </div>
                                                    <Badge bg={`${st.color}-subtle`} className={`text-${st.color} flex-shrink-0`}>
                                                        {st.label}
                                                    </Badge>
                                                </Link>
                                            );
                                        })}
                                    </div>
                                </div>
                            )}

                            {isStaff && job.status === 'delivered' && job.requester?.line_user_id && (
                                <div className="mt-2 pt-2 border-top">
                                    <Button
                                        size="sm"
                                        variant="outline-success"
                                        onClick={handleNudgeLine}
                                        className="w-100 d-inline-flex align-items-center justify-content-center gap-1"
                                    >
                                        <IconifyIcon icon="tabler:brand-line" className="fs-18" />
                                        ส่ง LINE เตือนผู้ขอให้กดตรวจรับมอบงานนี้
                                    </Button>
                                </div>
                            )}
                        </CardBody>
                    </Card>

                    {/* ── 2. แผงจัดการสำหรับเจ้าหน้าที่โสตศิลป์ (Staff Control Panel) ── */}
                    {isStaff && job.status !== 'completed' && (
                        <Card className="border-primary border shadow-sm mb-3">
                            <Card.Header className="bg-primary text-white py-2 px-3">
                                <h6 className="mb-0 fw-bold d-flex align-items-center gap-2">
                                    <IconifyIcon icon="tabler:tool" className="fs-18" />
                                    <span>ส่วนจัดการเจ้าหน้าที่งานโสตศิลป์</span>
                                </h6>
                            </Card.Header>

                            <div className="px-3 pt-2 bg-light border-bottom">
                                <Nav variant="tabs" className="nav-bordered border-0 mb-0 gap-1">
                                    <Nav.Item>
                                        <Nav.Link
                                            as="button"
                                            type="button"
                                            active={staffTab === 'manage'}
                                            onClick={() => setStaffTab('manage')}
                                            className={`py-2 px-3 small fw-semibold ${
                                                staffTab === 'manage' ? 'text-primary border-bottom border-2 border-primary' : 'text-muted'
                                            }`}
                                        >
                                            1. รับงาน / จัดคิว & สถานะ
                                        </Nav.Link>
                                    </Nav.Item>
                                    <Nav.Item>
                                        <Nav.Link
                                            as="button"
                                            type="button"
                                            active={staffTab === 'deliver'}
                                            onClick={() => setStaffTab('deliver')}
                                            className={`py-2 px-3 small fw-semibold ${
                                                staffTab === 'deliver' ? 'text-primary border-bottom border-2 border-primary' : 'text-muted'
                                            }`}
                                        >
                                            2. ส่งมอบผลงาน
                                        </Nav.Link>
                                    </Nav.Item>
                                </Nav>
                            </div>

                            <CardBody>
                                {staffTab === 'manage' ? (
                                    job.status === 'pending' ? (
                                        <Form onSubmit={handleAcceptQueue}>
                                            <div className="mb-2">
                                                <Form.Label className="small fw-semibold mb-1">อนุมัติระดับความเร่งด่วน</Form.Label>
                                                <Form.Select
                                                    size="sm"
                                                    value={acceptForm.data.approved_urgency}
                                                    onChange={(e) => acceptForm.setData('approved_urgency', e.target.value)}
                                                >
                                                    <option value="normal">ปกติ (Normal)</option>
                                                    <option value="urgent">ด่วน (Urgent)</option>
                                                    <option value="critical">ด่วนที่สุด (Critical)</option>
                                                </Form.Select>
                                            </div>

                                            <div className="mb-2">
                                                <Form.Label className="small fw-semibold mb-1">มอบหมายเจ้าหน้าที่ผู้รับผิดชอบ</Form.Label>
                                                <Form.Select
                                                    size="sm"
                                                    value={acceptForm.data.assigned_to}
                                                    onChange={(e) => acceptForm.setData('assigned_to', e.target.value)}
                                                >
                                                    <option value="">-- รับงานเอง (ผู้กดรับ) --</option>
                                                    {staffList.map((st) => (
                                                        <option key={st.id} value={String(st.id)}>
                                                            {st.name}
                                                        </option>
                                                    ))}
                                                </Form.Select>
                                            </div>

                                            <div className="mb-2">
                                                <Form.Label className="small fw-semibold mb-1">
                                                    วันกำหนดส่งงาน{' '}
                                                    <span className="badge bg-primary-subtle text-primary fs-10">พ.ศ.</span>
                                                </Form.Label>
                                                <ThaiDatePicker
                                                    size="sm"
                                                    showThaiDatePreview={false}
                                                    value={acceptForm.data.due_date}
                                                    onChange={(val) => acceptForm.setData('due_date', val)}
                                                />
                                            </div>

                                            <Form.Check
                                                type="checkbox"
                                                id="place-at-top-check"
                                                className="mb-2 small"
                                                label="จัดลัดคิวไว้ลำดับที่ 1 (กรณีภารกิจด่วนพิเศษผู้บริหาร)"
                                                checked={acceptForm.data.place_at_top}
                                                onChange={(e) => acceptForm.setData('place_at_top', e.target.checked)}
                                            />

                                            <div className="mb-3">
                                                <Form.Label className="small fw-semibold mb-1">ข้อความแจ้งผู้ขอผ่าน LINE OA (ถ้ามี)</Form.Label>
                                                <Form.Control
                                                    as="textarea"
                                                    rows={2}
                                                    size="sm"
                                                    placeholder="เช่น รับบรีฟเรียบร้อย อยู่ระหว่างจัดคิวออกแบบครับ..."
                                                    value={acceptForm.data.staff_note}
                                                    onChange={(e) => acceptForm.setData('staff_note', e.target.value)}
                                                />
                                            </div>

                                            <Button
                                                type="submit"
                                                variant="primary"
                                                size="sm"
                                                disabled={acceptForm.processing}
                                                className="w-100 fw-semibold d-inline-flex align-items-center justify-content-center gap-1"
                                            >
                                                <IconifyIcon icon="tabler:check" className="fs-16" />
                                                <span>รับงานเข้าคิว & แจ้ง LINE ผู้ขอ</span>
                                            </Button>
                                        </Form>
                                    ) : (
                                        <Form onSubmit={handleStatusUpdate}>
                                            <div className="mb-2">
                                                <Form.Label className="small fw-semibold mb-1">เปลี่ยนสถานะใบงาน</Form.Label>
                                                <Form.Select
                                                    size="sm"
                                                    value={statusForm.data.status}
                                                    onChange={(e) => statusForm.setData('status', e.target.value)}
                                                >
                                                    <option value="queued">อยู่ในคิวรอดำเนินการ</option>
                                                    <option value="in_progress">กำลังดำเนินการผลิตชิ้นงาน</option>
                                                    <option value="cancelled">ยกเลิกใบงาน / ตีกลับข้อมูลไม่ครบ</option>
                                                </Form.Select>
                                            </div>

                                            <div className="mb-2">
                                                <Form.Label className="small fw-semibold mb-1">ผู้รับผิดชอบงาน</Form.Label>
                                                <Form.Select
                                                    size="sm"
                                                    value={statusForm.data.assigned_to}
                                                    onChange={(e) => statusForm.setData('assigned_to', e.target.value)}
                                                >
                                                    <option value="">-- เลือกผู้รับผิดชอบ --</option>
                                                    {staffList.map((st) => (
                                                        <option key={st.id} value={String(st.id)}>
                                                            {st.name}
                                                        </option>
                                                    ))}
                                                </Form.Select>
                                            </div>

                                            <div className="mb-2">
                                                <Form.Label className="small fw-semibold mb-1">ระดับความเร่งด่วน</Form.Label>
                                                <Form.Select
                                                    size="sm"
                                                    value={statusForm.data.approved_urgency}
                                                    onChange={(e) => statusForm.setData('approved_urgency', e.target.value)}
                                                >
                                                    <option value="normal">ปกติ</option>
                                                    <option value="urgent">ด่วน</option>
                                                    <option value="critical">ด่วนที่สุด</option>
                                                </Form.Select>
                                            </div>

                                            <div className="mb-3">
                                                <Form.Label className="small fw-semibold mb-1">บันทึกข้อความแจ้งผู้ขอทาง LINE</Form.Label>
                                                <Form.Control
                                                    as="textarea"
                                                    rows={2}
                                                    size="sm"
                                                    placeholder="ระบุความคืบหน้า หรือเหตุผลกรณีตีกลับ/ยกเลิก..."
                                                    value={statusForm.data.staff_note}
                                                    onChange={(e) => statusForm.setData('staff_note', e.target.value)}
                                                />
                                            </div>

                                            <Button
                                                type="submit"
                                                variant="primary"
                                                size="sm"
                                                disabled={statusForm.processing}
                                                className="w-100 fw-semibold"
                                            >
                                                บันทึกสถานะ & ส่ง LINE แจ้งผู้ขอ
                                            </Button>
                                        </Form>
                                    )
                                ) : (
                                    <Form onSubmit={handleDeliverSubmit}>
                                        <div className="mb-2">
                                            <Form.Label className="small fw-semibold mb-1">อัปโหลดไฟล์ผลงาน (รูปภาพ / PDF / ZIP)</Form.Label>
                                            <Form.Control
                                                type="file"
                                                size="sm"
                                                multiple
                                                onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
                                                    const fl = e.target.files ? Array.from(e.target.files) : [];
                                                    deliverForm.setData('delivery_files', fl);
                                                }}
                                            />
                                        </div>

                                        <div className="mb-2">
                                            <Form.Label className="small fw-semibold mb-1">
                                                ลิงก์ดาวน์โหลดผลงาน (Google Drive / Canva / YouTube)
                                            </Form.Label>
                                            {deliverForm.data.delivery_links.map((lnk, idx) => (
                                                <InputGroup size="sm" className="mb-1" key={idx}>
                                                    <Form.Control
                                                        type="url"
                                                        placeholder="https://drive.google.com/..."
                                                        value={lnk}
                                                        onChange={(e) => {
                                                            const next = [...deliverForm.data.delivery_links];
                                                            next[idx] = e.target.value;
                                                            deliverForm.setData('delivery_links', next);
                                                        }}
                                                    />
                                                    {idx === deliverForm.data.delivery_links.length - 1 && (
                                                        <Button
                                                            variant="outline-secondary"
                                                            onClick={() =>
                                                                deliverForm.setData('delivery_links', [
                                                                    ...deliverForm.data.delivery_links,
                                                                    '',
                                                                ])
                                                            }
                                                        >
                                                            +
                                                        </Button>
                                                    )}
                                                </InputGroup>
                                            ))}
                                        </div>

                                        <div className="mb-3">
                                            <Form.Label className="small fw-semibold mb-1">ข้อความส่งมอบงานถึงผู้ขอ</Form.Label>
                                            <Form.Control
                                                as="textarea"
                                                rows={2}
                                                size="sm"
                                                placeholder="เช่น จัดทำโปสเตอร์และอัปโหลดไฟล์ความละเอียดสูงเรียบร้อยแล้ว กรุณาตรวจรับงานครับ..."
                                                value={deliverForm.data.staff_note}
                                                onChange={(e) => deliverForm.setData('staff_note', e.target.value)}
                                            />
                                        </div>

                                        <Button
                                            type="submit"
                                            variant="success"
                                            size="sm"
                                            disabled={deliverForm.processing}
                                            className="w-100 fw-semibold d-inline-flex align-items-center justify-content-center gap-1"
                                        >
                                            {deliverForm.processing ? (
                                                <Spinner size="sm" animation="border" />
                                            ) : (
                                                <IconifyIcon icon="tabler:package-export" className="fs-18" />
                                            )}
                                            <span>ส่งมอบงาน & ยิง LINE แจ้งผู้ขอตรวจรับ</span>
                                        </Button>
                                    </Form>
                                )}
                            </CardBody>
                        </Card>
                    )}

                    {/* ── 3. Timeline ประวัติการดำเนินงานและแจ้งเตือน LINE OA ─────── */}
                    <Card className="border-0 shadow-sm mb-3">
                        <Card.Header className="bg-light-subtle py-2 px-3">
                            <h6 className="mb-0 fw-bold text-dark d-flex align-items-center gap-2">
                                <IconifyIcon icon="tabler:history" className="text-primary fs-18" />
                                <span>ประวัติการดำเนินงาน (Timeline)</span>
                            </h6>
                        </Card.Header>
                        <CardBody>
                            <div className="d-flex flex-column gap-2" style={{ maxHeight: '320px', overflowY: 'auto' }}>
                                {(job.logs || []).map((lg) => (
                                    <div key={lg.id} className="p-2 border-start border-3 border-primary bg-light-subtle rounded-end small">
                                        <div className="d-flex justify-content-between text-muted" style={{ fontSize: '11px' }}>
                                            <span>โดย {lg.actor?.name || 'ระบบ'}</span>
                                            <span>{formatThaiDateTimeBE(lg.created_at)}</span>
                                        </div>
                                        <div className="text-dark mt-1">{lg.note}</div>
                                    </div>
                                ))}
                            </div>

                            {lineLogs.length > 0 && (
                                <div className="mt-3 pt-2 border-top">
                                    <div className="small fw-bold text-success mb-1 d-flex align-items-center gap-1">
                                        <IconifyIcon icon="tabler:brand-line" className="fs-16" />
                                        ประวัติการส่งแจ้งเตือน LINE OA ({lineLogs.length})
                                    </div>
                                    <div className="d-flex flex-column gap-1" style={{ maxHeight: '150px', overflowY: 'auto' }}>
                                        {lineLogs.map((ll) => (
                                            <div key={ll.id} className="d-flex justify-content-between align-items-center small py-1 border-bottom">
                                                <span className="text-truncate me-2" style={{ fontSize: '11.5px' }}>
                                                    {ll.message_summary || ll.event_type}
                                                </span>
                                                <Badge
                                                    bg={ll.status === 'sent' ? 'success' : ll.status === 'failed' ? 'danger' : 'secondary'}
                                                >
                                                    {ll.status === 'sent' ? 'ส่งแล้ว' : ll.status === 'failed' ? 'ล้มเหลว' : 'ข้าม'}
                                                </Badge>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </CardBody>
                    </Card>
                </Col>
            </Row>

            {/* ── Modal ขอแก้ไขชิ้นงาน (Request Revision) ─────────────────────── */}
            <Modal show={showRevisionModal} onHide={() => setShowRevisionModal(false)} centered>
                <Form onSubmit={handleRevisionSubmit}>
                    <Modal.Header closeButton className="bg-warning-subtle">
                        <Modal.Title className="fs-16 fw-bold text-dark">
                            แจ้งขอแก้ไขชิ้นงาน ({job.job_number})
                        </Modal.Title>
                    </Modal.Header>
                    <Modal.Body>
                        <div className="mb-3">
                            <Form.Label className="fw-semibold">
                                รายละเอียดจุดที่ต้องการปรับแก้ไข <span className="text-danger">*</span>
                            </Form.Label>
                            <Form.Control
                                as="textarea"
                                rows={4}
                                placeholder="ระบุข้อความ สี รูปภาพ หรือจุดที่ต้องการให้เจ้าหน้าที่โสตศิลป์ปรับแก้ไข..."
                                value={revisionForm.data.revision_note}
                                onChange={(e) => revisionForm.setData('revision_note', e.target.value)}
                                required
                            />
                        </div>
                        <div>
                            <Form.Label className="fw-semibold small">แนบไฟล์ตัวอย่างจุดที่ต้องการแก้ (ถ้ามี)</Form.Label>
                            <Form.Control
                                type="file"
                                size="sm"
                                multiple
                                onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
                                    const fl = e.target.files ? Array.from(e.target.files) : [];
                                    revisionForm.setData('files', fl);
                                }}
                            />
                        </div>
                    </Modal.Body>
                    <Modal.Footer>
                        <Button variant="light" onClick={() => setShowRevisionModal(false)}>
                            ยกเลิก
                        </Button>
                        <Button type="submit" variant="warning" className="fw-semibold" disabled={revisionForm.processing}>
                            ส่งคำขอแก้ไขงาน & แจ้ง LINE โสตศิลป์
                        </Button>
                    </Modal.Footer>
                </Form>
            </Modal>
        </MainLayout>
    );
};

export default MediaJobShowPage;
