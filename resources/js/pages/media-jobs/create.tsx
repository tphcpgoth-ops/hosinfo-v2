import React, { useMemo } from 'react';
import PageTitle from '@/components/PageTitle';
import ThaiDatePicker from '@/components/ThaiDatePicker';
import IconifyIcon from '@/components/wrappers/IconifyIcon';
import MainLayout from '@/layouts/MainLayout';
import { Alert, Badge, Button, Card, CardBody, Col, Form, InputGroup, Row, Spinner } from 'react-bootstrap';
import { Link, useForm, usePage } from '@inertiajs/react';
import ReactSelect from 'react-select';
import Swal from 'sweetalert2';
import {
    formatThaiDateBE,
    LineStatusInfo,
    MediaCategoryItem,
    MediaJobItem,
    STATUS_CONFIG,
    URGENCY_CONFIG,
} from './constants';

interface CreateProps {
    categories: MediaCategoryItem[];
    departments: { id: number; dp_name: string }[];
    myActiveJobs: MediaJobItem[];
    unacceptedCount: number;
    blockThreshold: number;
    isBlockedByUnaccepted: boolean;
    lineStatus: LineStatusInfo;
}

const getFutureIsoDate = (daysAhead: number) => {
    const d = new Date();
    d.setDate(d.getDate() + daysAhead);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

const MediaJobCreatePage: React.FC<CreateProps> = ({
    categories = [],
    departments = [],
    myActiveJobs = [],
    unacceptedCount = 0,
    isBlockedByUnaccepted = false,
    lineStatus,
}) => {
    const { props } = usePage() as any;
    const currentUser = props.auth?.user;

    const { data, setData, post, processing, errors } = useForm({
        category_id: categories[0]?.id ?? ('' as number | ''),
        department_id: currentUser?.department_id ? String(currentUser.department_id) : '',
        contact_phone: currentUser?.phone || '',
        title: '',
        description: '',
        spec_details: {
            artwork_size: '',
            usage_channel: '',
            quantity_or_duration: '',
            equipment_needed: '',
        },
        requested_urgency: 'normal',
        urgency_reason: '',
        due_date: getFutureIsoDate(categories[0]?.default_sla_days || 5),
        event_date: '',
        event_start_time: '08:30',
        event_end_time: '12:00',
        location: '',
        reference_links: [''],
        files: [] as File[],
    });

    const selectedCategory = useMemo(
        () => categories.find((c) => Number(c.id) === Number(data.category_id)) || null,
        [categories, data.category_id]
    );

    const isEventWork = selectedCategory?.work_mode === 'event';

    const deptOptions = useMemo(
        () => departments.map((d) => ({ value: String(d.id), label: d.dp_name })),
        [departments]
    );

    const handleSelectCategory = (cat: MediaCategoryItem) => {
        setData((prev) => ({
            ...prev,
            category_id: cat.id,
            due_date: prev.due_date || getFutureIsoDate(cat.default_sla_days || 5),
        }));
    };

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (isBlockedByUnaccepted) {
            Swal.fire({
                icon: 'warning',
                title: 'มีงานส่งมอบแล้วรอตรวจรับ',
                text: 'กรุณากดตรวจรับมอบงานและประเมินความพึงพอใจใบงานเดิมก่อนเปิดใบสั่งงานใหม่',
            });
            return;
        }

        post('/media-jobs', {
            forceFormData: true,
        });
    };

    return (
        <MainLayout>
            <PageTitle
                title="สั่งงานโสตศิลป์ใหม่"
                subTitle="ระบบรับงานและจัดคิวงานโสตศิลป์"
                rightContent={
                    <div className="d-flex align-items-center gap-2">
                        <Link
                            href="/users/profile#line-oa"
                            className={`btn btn-sm ${lineStatus.linked ? 'btn-outline-success' : 'btn-success'} d-inline-flex align-items-center gap-1`}
                        >
                            <IconifyIcon icon="tabler:brand-line" className="fs-18" />
                            <span>{lineStatus.linked ? 'ผูก LINE OA สมาชิกแล้ว' : 'ผูก LINE OA ที่หน้าข้อมูลสมาชิก'}</span>
                        </Link>
                        <Link href="/media-jobs" className="btn btn-outline-secondary btn-sm d-inline-flex align-items-center gap-1">
                            <IconifyIcon icon="tabler:arrow-left" className="fs-16" />
                            กลับหน้ารายการ
                        </Link>
                    </div>
                }
            />

            {!lineStatus.linked && (
                <Alert variant="success" className="d-flex flex-wrap align-items-center justify-content-between gap-2 py-2 mb-3">
                    <div className="d-flex align-items-center gap-2 small">
                        <IconifyIcon icon="tabler:brand-line" className="fs-22 flex-shrink-0" />
                        <span>
                            <strong>แนะนำ:</strong> ผูกบัญชีสมาชิกของคุณกับ <strong>LINE OA</strong> ในหน้าข้อมูลส่วนตัว เพื่อรับแจ้งเตือนลำดับคิวและการส่งมอบงานเข้า LINE อัตโนมัติ
                        </span>
                    </div>
                    <Link href="/users/profile#line-oa" className="btn btn-sm btn-success">
                        ไปหน้าข้อมูลสมาชิกเพื่อผูก LINE OA
                    </Link>
                </Alert>
            )}

            {unacceptedCount > 0 && (
                <Alert variant={isBlockedByUnaccepted ? 'danger' : 'warning'} className="mb-3">
                    <div className="fw-bold">
                        <IconifyIcon icon="tabler:alert-triangle" className="me-1 fs-18" />
                        คุณมีผลงานที่โสตศิลป์ส่งมอบแล้วแต่ยังไม่ได้กดตรวจรับ ({unacceptedCount} รายการ)
                    </div>
                    <div className="small mt-1">
                        {isBlockedByUnaccepted
                            ? 'ระบบกำหนดให้ต้องกดตรวจรับและประเมินใบงานที่ส่งมอบแล้วก่อน จึงจะสามารถเปิดใบงานใหม่ได้'
                            : 'รบกวนช่วยกดตรวจรับและประเมินความพึงพอใจใบงานที่เสร็จแล้วในรายการด้านขวามือด้วยครับ'}
                    </div>
                </Alert>
            )}

            <Row className="g-3">
                <Col lg={8}>
                    <Form onSubmit={handleSubmit}>
                        {/* 1. เลือกประเภทงานโสตศิลป์ */}
                        <Card className="border-0 shadow-sm mb-3">
                            <Card.Header className="bg-primary-subtle py-2 px-3">
                                <h6 className="mb-0 fw-bold text-primary d-flex align-items-center gap-2">
                                    <IconifyIcon icon="tabler:category" className="fs-18" />
                                    <span>1. เลือกประเภทงานโสตศิลป์ที่ต้องการขอรับบริการ</span>
                                </h6>
                            </Card.Header>
                            <CardBody>
                                <Row className="g-2">
                                    {categories.map((cat) => {
                                        const active = Number(data.category_id) === Number(cat.id);
                                        return (
                                            <Col md={6} key={cat.id}>
                                                <div
                                                    onClick={() => handleSelectCategory(cat)}
                                                    className={`p-3 rounded-3 border h-100 cursor-pointer d-flex align-items-start gap-2 ${
                                                        active
                                                            ? `border-${cat.color} border-2 bg-${cat.color}-subtle`
                                                            : 'border-secondary-subtle bg-white'
                                                    }`}
                                                    style={{ cursor: 'pointer', transition: 'all 0.15s ease' }}
                                                >
                                                    <div
                                                        className={`rounded-circle p-2 bg-${cat.color}-subtle text-${cat.color} d-flex align-items-center justify-content-center flex-shrink-0`}
                                                    >
                                                        <IconifyIcon icon={cat.icon} className="fs-22" />
                                                    </div>
                                                    <div>
                                                        <div className="fw-bold text-dark small">{cat.name}</div>
                                                        <div className="text-muted" style={{ fontSize: '12px' }}>
                                                            {cat.description}
                                                        </div>
                                                        <Badge bg="light" text="dark" className="border mt-1">
                                                            ระยะเวลามาตรฐาน ~{cat.default_sla_days} วันทำการ
                                                        </Badge>
                                                    </div>
                                                </div>
                                            </Col>
                                        );
                                    })}
                                </Row>
                            </CardBody>
                        </Card>

                        {/* 2. รายละเอียดบรีฟงาน */}
                        <Card className="border-0 shadow-sm mb-3">
                            <Card.Header className="bg-primary-subtle py-2 px-3">
                                <h6 className="mb-0 fw-bold text-primary d-flex align-items-center gap-2">
                                    <IconifyIcon icon="tabler:file-description" className="fs-18" />
                                    <span>2. ข้อมูลผู้ขอ และรายละเอียดบรีฟงาน</span>
                                </h6>
                            </Card.Header>
                            <CardBody>
                                <Row className="g-3">
                                    <Col md={6}>
                                        <Form.Label className="fw-semibold mb-1">ผู้ขอรับบริการ</Form.Label>
                                        <Form.Control type="text" value={currentUser?.name || ''} disabled />
                                    </Col>

                                    <Col md={6}>
                                        <Form.Label className="fw-semibold mb-1">หน่วยงานที่ขอ</Form.Label>
                                        <ReactSelect
                                            isSearchable
                                            classNamePrefix="react-select"
                                            placeholder="เลือกหน่วยงาน..."
                                            options={deptOptions}
                                            value={deptOptions.find((o) => o.value === data.department_id) || null}
                                            onChange={(opt) => setData('department_id', opt ? opt.value : '')}
                                        />
                                    </Col>

                                    <Col md={6}>
                                        <Form.Label className="fw-semibold mb-1">
                                            เบอร์โทรติดต่อกลับ / เบอร์ภายใน / LINE ID <span className="text-danger">*</span>
                                        </Form.Label>
                                        <InputGroup>
                                            <InputGroup.Text>
                                                <IconifyIcon icon="tabler:phone" />
                                            </InputGroup.Text>
                                            <Form.Control
                                                type="text"
                                                placeholder="เช่น ต่อ 1234 หรือ 08x-xxx-xxxx"
                                                value={data.contact_phone}
                                                onChange={(e) => setData('contact_phone', e.target.value)}
                                                isInvalid={!!errors.contact_phone}
                                                required
                                            />
                                        </InputGroup>
                                        {errors.contact_phone && <div className="invalid-feedback d-block">{errors.contact_phone}</div>}
                                    </Col>

                                    <Col md={6}>
                                        <Form.Label className="fw-semibold mb-1">
                                            วันที่ต้องการใช้งานจริง{' '}
                                            <span className="badge bg-primary-subtle text-primary fs-11">พ.ศ.</span>{' '}
                                            <span className="text-danger">*</span>
                                        </Form.Label>
                                        <ThaiDatePicker
                                            value={data.due_date}
                                            onChange={(val) => setData('due_date', val)}
                                            isInvalid={!!errors.due_date}
                                        />
                                        {errors.due_date && <div className="invalid-feedback d-block">{errors.due_date}</div>}
                                    </Col>

                                    <Col xs={12}>
                                        <Form.Label className="fw-semibold mb-1">
                                            หัวข้องาน / ชื่องาน <span className="text-danger">*</span>
                                        </Form.Label>
                                        <Form.Control
                                            type="text"
                                            placeholder="เช่น ออกแบบโปสเตอร์รณรงค์ฉีดวัคซีนไข้หวัดใหญ่ / ถ่ายภาพพิธีเปิดโครงการ..."
                                            value={data.title}
                                            onChange={(e) => setData('title', e.target.value)}
                                            isInvalid={!!errors.title}
                                            required
                                        />
                                        {errors.title && <div className="invalid-feedback d-block">{errors.title}</div>}
                                    </Col>

                                    {/* ช่องข้อมูลเฉพาะตามประเภทงาน */}
                                    {isEventWork ? (
                                        <>
                                            <Col md={4}>
                                                <Form.Label className="fw-semibold mb-1">
                                                    วันที่จัดกิจกรรม{' '}
                                                    <span className="badge bg-primary-subtle text-primary fs-11">พ.ศ.</span>
                                                </Form.Label>
                                                <ThaiDatePicker
                                                    value={data.event_date}
                                                    onChange={(val) => {
                                                        setData((prev) => ({
                                                            ...prev,
                                                            event_date: val,
                                                            due_date: val || prev.due_date,
                                                        }));
                                                    }}
                                                />
                                            </Col>
                                            <Col md={2} xs={6}>
                                                <Form.Label className="fw-semibold mb-1">เวลาเริ่ม</Form.Label>
                                                <Form.Control
                                                    type="time"
                                                    value={data.event_start_time}
                                                    onChange={(e) => setData('event_start_time', e.target.value)}
                                                />
                                            </Col>
                                            <Col md={2} xs={6}>
                                                <Form.Label className="fw-semibold mb-1">เวลาสิ้นสุด</Form.Label>
                                                <Form.Control
                                                    type="time"
                                                    value={data.event_end_time}
                                                    onChange={(e) => setData('event_end_time', e.target.value)}
                                                />
                                            </Col>
                                            <Col md={4}>
                                                <Form.Label className="fw-semibold mb-1">สถานที่ / ห้องประชุม</Form.Label>
                                                <Form.Control
                                                    type="text"
                                                    placeholder="เช่น ห้องประชุมชั้น 4 อาคารผู้ป่วยนอก"
                                                    value={data.location}
                                                    onChange={(e) => setData('location', e.target.value)}
                                                />
                                            </Col>
                                            <Col xs={12}>
                                                <Form.Label className="fw-semibold mb-1">อุปกรณ์ / รูปแบบการบันทึกที่ต้องการ</Form.Label>
                                                <Form.Control
                                                    type="text"
                                                    placeholder="เช่น ภาพนิ่ง + วิดีโอไฮไลท์ / ไมค์ลอย 2 ตัว + Zoom + Live Facebook"
                                                    value={data.spec_details.equipment_needed}
                                                    onChange={(e) =>
                                                        setData('spec_details', { ...data.spec_details, equipment_needed: e.target.value })
                                                    }
                                                />
                                            </Col>
                                        </>
                                    ) : (
                                        <>
                                            <Col md={4}>
                                                <Form.Label className="fw-semibold mb-1">ขนาดชิ้นงาน / สัดส่วน</Form.Label>
                                                <Form.Control
                                                    type="text"
                                                    placeholder="เช่น A4 แนวตั้ง / ไวนิล 1.2x2.4 ม. / 1080x1080 px"
                                                    value={data.spec_details.artwork_size}
                                                    onChange={(e) =>
                                                        setData('spec_details', { ...data.spec_details, artwork_size: e.target.value })
                                                    }
                                                />
                                            </Col>
                                            <Col md={4}>
                                                <Form.Label className="fw-semibold mb-1">ช่องทางนำไปใช้งาน</Form.Label>
                                                <Form.Control
                                                    type="text"
                                                    placeholder="เช่น เพจ Facebook รพ. / จอทีวีหน้าห้องตรวจ / พิมพ์ป้าย"
                                                    value={data.spec_details.usage_channel}
                                                    onChange={(e) =>
                                                        setData('spec_details', { ...data.spec_details, usage_channel: e.target.value })
                                                    }
                                                />
                                            </Col>
                                            <Col md={4}>
                                                <Form.Label className="fw-semibold mb-1">จำนวนชิ้น / ความยาวคลิป</Form.Label>
                                                <Form.Control
                                                    type="text"
                                                    placeholder="เช่น 1 ชิ้น / 50 ใบ / คลิปยาว 3 นาที"
                                                    value={data.spec_details.quantity_or_duration}
                                                    onChange={(e) =>
                                                        setData('spec_details', {
                                                            ...data.spec_details,
                                                            quantity_or_duration: e.target.value,
                                                        })
                                                    }
                                                />
                                            </Col>
                                        </>
                                    )}

                                    <Col xs={12}>
                                        <Form.Label className="fw-semibold mb-1">รายละเอียดบรีฟงาน / ข้อความที่ต้องการให้ระบุในชิ้นงาน</Form.Label>
                                        <Form.Control
                                            as="textarea"
                                            rows={4}
                                            placeholder="ระบุข้อความสำคัญ โทนสี รูปแบบที่ต้องการ หรือกำหนดการโดยละเอียด เพื่อให้เจ้าหน้าที่ดำเนินงานได้ตรงตามความต้องการ..."
                                            value={data.description}
                                            onChange={(e) => setData('description', e.target.value)}
                                        />
                                    </Col>

                                    {/* ไฟล์แนบและลิงก์อ้างอิง */}
                                    <Col md={6}>
                                        <Form.Label className="fw-semibold mb-1">แนบไฟล์ต้นฉบับ / ร่าง / โลโก้ (เลือกได้หลายไฟล์)</Form.Label>
                                        <Form.Control
                                            type="file"
                                            multiple
                                            onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
                                                const fl = e.target.files ? Array.from(e.target.files) : [];
                                                setData('files', fl);
                                            }}
                                        />
                                        <Form.Text className="text-muted">รองรับรูปภาพ, PDF, Word, Excel, PowerPoint, ZIP (ไม่เกิน 25 MB/ไฟล์)</Form.Text>
                                    </Col>

                                    <Col md={6}>
                                        <Form.Label className="fw-semibold mb-1">ลิงก์อ้างอิง (Google Drive / Canva / ตัวอย่าง)</Form.Label>
                                        {data.reference_links.map((lnk, idx) => (
                                            <InputGroup className="mb-1" key={idx} size="sm">
                                                <Form.Control
                                                    type="url"
                                                    placeholder="https://drive.google.com/... หรือ https://canva.com/..."
                                                    value={lnk}
                                                    onChange={(e) => {
                                                        const next = [...data.reference_links];
                                                        next[idx] = e.target.value;
                                                        setData('reference_links', next);
                                                    }}
                                                />
                                                {idx === data.reference_links.length - 1 && (
                                                    <Button
                                                        variant="outline-primary"
                                                        onClick={() => setData('reference_links', [...data.reference_links, ''])}
                                                    >
                                                        + เพิ่มลิงก์
                                                    </Button>
                                                )}
                                            </InputGroup>
                                        ))}
                                    </Col>
                                </Row>
                            </CardBody>
                        </Card>

                        {/* 3. ความเร่งด่วน */}
                        <Card className="border-0 shadow-sm mb-4">
                            <Card.Header className="bg-primary-subtle py-2 px-3">
                                <h6 className="mb-0 fw-bold text-primary d-flex align-items-center gap-2">
                                    <IconifyIcon icon="tabler:urgent" className="fs-18" />
                                    <span>3. ระดับความเร่งด่วนของงาน</span>
                                </h6>
                            </Card.Header>
                            <CardBody>
                                <Row className="g-2 mb-2">
                                    {Object.entries(URGENCY_CONFIG).map(([key, cfg]) => {
                                        const active = data.requested_urgency === key;
                                        return (
                                            <Col md={4} key={key}>
                                                <div
                                                    onClick={() => setData('requested_urgency', key)}
                                                    className={`p-3 rounded-3 border h-100 ${
                                                        active ? `border-${cfg.color} border-2 bg-${cfg.color}-subtle` : 'bg-white'
                                                    }`}
                                                    style={{ cursor: 'pointer' }}
                                                >
                                                    <div className={`fw-bold text-${cfg.color} d-flex align-items-center gap-1 mb-1`}>
                                                        <IconifyIcon icon={cfg.icon} className="fs-18" />
                                                        <span>{cfg.label}</span>
                                                    </div>
                                                    <div className="text-muted" style={{ fontSize: '12px' }}>
                                                        {cfg.desc}
                                                    </div>
                                                </div>
                                            </Col>
                                        );
                                    })}
                                </Row>

                                {(data.requested_urgency === 'urgent' || data.requested_urgency === 'critical') && (
                                    <div className="mt-3">
                                        <Form.Label className="fw-semibold text-danger mb-1">
                                            เหตุผลความจำเป็นเร่งด่วน / ผู้อนุมัติงานด่วน <span className="text-danger">*</span>
                                        </Form.Label>
                                        <Form.Control
                                            type="text"
                                            placeholder="ระบุเหตุผลที่ต้องใช้เร่งด่วน เพื่อให้หัวหน้างานโสตศิลป์พิจารณาจัดคิวพิเศษ..."
                                            value={data.urgency_reason}
                                            onChange={(e) => setData('urgency_reason', e.target.value)}
                                            isInvalid={!!errors.urgency_reason}
                                            required
                                        />
                                        {errors.urgency_reason && <div className="invalid-feedback d-block">{errors.urgency_reason}</div>}
                                    </div>
                                )}

                                <div className="d-flex justify-content-end gap-2 mt-4 pt-3 border-top">
                                    <Link href="/media-jobs" className="btn btn-light border px-4">
                                        ยกเลิก
                                    </Link>
                                    <Button
                                        type="submit"
                                        variant="primary"
                                        disabled={processing || isBlockedByUnaccepted}
                                        className="px-4 d-inline-flex align-items-center gap-2 shadow-sm"
                                    >
                                        {processing ? (
                                            <>
                                                <Spinner size="sm" animation="border" />
                                                <span>กำลังส่งใบสั่งงาน...</span>
                                            </>
                                        ) : (
                                            <>
                                                <IconifyIcon icon="tabler:send" className="fs-18" />
                                                <span>ส่งใบสั่งงานโสตศิลป์</span>
                                            </>
                                        )}
                                    </Button>
                                </div>
                            </CardBody>
                        </Card>
                    </Form>
                </Col>

                {/* ── คอลัมน์ขวา: งานค้างปัจจุบันของผู้ขอ ──────────────────────── */}
                <Col lg={4}>
                    <Card className="border-0 shadow-sm mb-3">
                        <Card.Header className="bg-light-subtle py-2 px-3 d-flex align-items-center justify-content-between">
                            <span className="fw-bold text-dark d-flex align-items-center gap-1">
                                <IconifyIcon icon="tabler:clipboard-list" className="text-primary fs-18" />
                                งานค้างปัจจุบันของคุณ
                            </span>
                            <Badge bg="primary" pill>
                                {myActiveJobs.length}
                            </Badge>
                        </Card.Header>
                        <CardBody>
                            {myActiveJobs.length === 0 ? (
                                <div className="text-center text-muted py-3 small">
                                    <IconifyIcon icon="tabler:circle-check" className="fs-32 text-success d-block mx-auto mb-1" />
                                    ไม่มีงานค้างในระบบ
                                </div>
                            ) : (
                                <div className="d-flex flex-column gap-2">
                                    {myActiveJobs.map((aj) => {
                                        const st = STATUS_CONFIG[aj.status] || STATUS_CONFIG.pending;
                                        return (
                                            <Link
                                                key={aj.id}
                                                href={`/media-jobs/${aj.id}`}
                                                className="p-2 rounded border text-decoration-none bg-light-subtle hover-shadow"
                                            >
                                                <div className="d-flex justify-content-between align-items-center mb-1">
                                                    <span className="fw-bold text-primary small">{aj.job_number}</span>
                                                    <Badge bg={`${st.color}-subtle`} className={`text-${st.color}`}>
                                                        {st.label}
                                                    </Badge>
                                                </div>
                                                <div className="small text-dark fw-medium text-truncate">{aj.title}</div>
                                                <div className="text-muted" style={{ fontSize: '11.5px' }}>
                                                    กำหนดใช้: {formatThaiDateBE(aj.due_date)}
                                                </div>
                                            </Link>
                                        );
                                    })}
                                </div>
                            )}
                        </CardBody>
                    </Card>
                </Col>
            </Row>
        </MainLayout>
    );
};

export default MediaJobCreatePage;
