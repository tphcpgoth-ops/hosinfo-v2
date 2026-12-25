import React, { useMemo } from 'react';
import PageTitle from '@/components/PageTitle';
import IconifyIcon from '@/components/wrappers/IconifyIcon';
import MainLayout from '@/layouts/MainLayout';
import { Alert, Badge, Button, Card, CardBody, Col, Form, InputGroup, Row, Spinner, Table } from 'react-bootstrap';
import { Link, router, useForm } from '@inertiajs/react';
import ReactSelect from 'react-select';
import Swal from 'sweetalert2';
import { formatThaiDateTimeBE, LineStatusInfo, MediaLineLogItem } from './constants';

interface LineSettingsProps {
    settings: {
        line_oa_enabled: boolean;
        line_login_channel_id: string;
        line_login_channel_secret: string;
        line_login_callback_url: string;
        line_oa_channel_access_token: string;
        line_oa_notify_linked_staff: boolean;
        line_oa_include_admins?: boolean;
        line_oa_staff_user_ids?: number[];
        line_oa_staff_group_id: string;
        line_oa_add_friend_url: string;
        line_oa_bot_basic_id: string;
        staff_department_ids: number[];
        block_new_if_unaccepted_count: number;
    };
    callbackUrl: string;
    posterRegisterUrl: string;
    departments: Array<{ id: number; dp_name: string }>;
    linkedUsers?: Array<{
        id: number;
        name: string;
        role: string;
        department_id: number | null;
        line_display_name: string | null;
        department?: { id: number; dp_name: string };
    }>;
    recentLogs: MediaLineLogItem[];
    linkedUsersCount: number;
    lineStatus: LineStatusInfo;
}

const MediaLineSettingsPage: React.FC<LineSettingsProps> = ({
    settings,
    callbackUrl,
    posterRegisterUrl,
    departments = [],
    linkedUsers = [],
    recentLogs = [],
    linkedUsersCount = 0,
}) => {
    const { data, setData, post, processing } = useForm({
        line_oa_enabled: settings.line_oa_enabled,
        line_login_channel_id: settings.line_login_channel_id || '',
        line_login_channel_secret: settings.line_login_channel_secret || '',
        line_login_callback_url: settings.line_login_callback_url || '',
        line_oa_channel_access_token: settings.line_oa_channel_access_token || '',
        line_oa_notify_linked_staff: settings.line_oa_notify_linked_staff ?? true,
        line_oa_include_admins: settings.line_oa_include_admins ?? true,
        line_oa_staff_user_ids: settings.line_oa_staff_user_ids || [],
        line_oa_staff_group_id: settings.line_oa_staff_group_id || '',
        line_oa_add_friend_url: settings.line_oa_add_friend_url || '',
        line_oa_bot_basic_id: settings.line_oa_bot_basic_id || '',
        staff_department_ids: settings.staff_department_ids || [705],
        block_new_if_unaccepted_count: settings.block_new_if_unaccepted_count ?? 0,
    });

    const deptOptions = useMemo(
        () => departments.map((d) => ({ value: d.id, label: d.dp_name })),
        [departments]
    );

    const linkedUserOptions = useMemo(
        () =>
            linkedUsers.map((u) => ({
                value: u.id,
                label: `${u.name} (${u.department?.dp_name || u.role}) — LINE: ${u.line_display_name || 'เชื่อมแล้ว'}`,
            })),
        [linkedUsers]
    );

    const handleSave = (e: React.FormEvent) => {
        e.preventDefault();
        post('/media-jobs/line-settings', {
            preserveScroll: true,
            onSuccess: () => {
                Swal.fire({ icon: 'success', title: 'บันทึกการตั้งค่าเรียบร้อยแล้ว', timer: 1500, showConfirmButton: false });
            },
        });
    };

    const handleTestPush = (target: 'self' | 'staff' | 'group') => {
        router.post('/media-jobs/line-settings/test', { target }, { preserveScroll: true });
    };

    const effectiveCallbackUrl = data.line_login_callback_url || callbackUrl;
    const posterQrSrc = posterRegisterUrl
        ? `https://api.qrserver.com/v1/create-qr-code/?size=210x210&data=${encodeURIComponent(posterRegisterUrl)}`
        : '';

    return (
        <MainLayout>
            <PageTitle
                title="ตั้งค่าระบบผูกบัญชี LINE สมาชิก & แจ้งเตือน LINE OA (ไม่ใช้ Webhook)"
                subTitle="LINE Login OAuth 2.0 + Outbound Messaging Push API"
                rightContent={
                    <div className="d-flex align-items-center gap-2">
                        <Link href="/users/profile#line-oa" className="btn btn-sm btn-success">
                            <IconifyIcon icon="tabler:brand-line" className="me-1 fs-16" />
                            ผูกบัญชี LINE ของฉัน (หน้าข้อมูลส่วนตัว)
                        </Link>
                        <Link href="/users" className="btn btn-outline-secondary btn-sm">
                            จัดการผู้ใช้งาน
                        </Link>
                    </div>
                }
            />

            <Row className="g-3">
                <Col lg={7}>
                    <Form onSubmit={handleSave}>
                        {/* ส่วนที่ 1: LINE Login OAuth สำหรับผูกบัญชีสมาชิกโดยไม่ใช้ Webhook */}
                        <Card className="border-0 shadow-sm mb-3">
                            <Card.Header className="bg-success text-white py-2 px-3 d-flex align-items-center justify-content-between">
                                <h6 className="mb-0 fw-bold d-flex align-items-center gap-2">
                                    <IconifyIcon icon="tabler:login-2" className="fs-20" />
                                    <span>1. ตั้งค่าการผูกบัญชีสมาชิกผ่าน LINE Login (ไม่ต้องเปิด Webhook)</span>
                                </h6>
                                <Badge bg="light" text="dark">
                                    สมาชิกผูก LINE แล้ว {linkedUsersCount} คน
                                </Badge>
                            </Card.Header>

                            <CardBody>
                                <Alert variant="success" className="small py-2 mb-3">
                                    <div className="fw-bold mb-1">ขั้นตอนการตั้งค่าใน LINE Developers Console (ไม่ต้องใช้ Webhook / Ngrok):</div>
                                    <ol className="mb-0 ps-3">
                                        <li>
                                            สร้าง Channel ประเภท <strong>LINE Login</strong> ให้อยู่ภายใต้ <strong>Provider เดียวกัน</strong> กับ LINE Official Account ของโรงพยาบาล (เพื่อให้ได้รหัส <code>userId</code> ชุดเดียวกัน)
                                        </li>
                                        <li>
                                            ในแท็บ Basic settings ของ LINE Login ให้เลือก <strong>Linked LINE Official Account</strong> เป็นบัญชี LINE OA ของท่าน (เมื่อสมาชิกกดผูกบัญชี ระบบจะชวนเพิ่มเพื่อนให้อัตโนมัติ)
                                        </li>
                                        <li>
                                            ในแท็บ <strong>LINE Login</strong> &gt; ช่อง <strong>Callback URL</strong> ให้วาง URL ด้านล่างนี้ (รองรับแม้เป็นเครือข่ายภายใน Intranet / <code>localhost</code>)
                                        </li>
                                        <li>คัดลอก <strong>Channel ID</strong> และ <strong>Channel secret</strong> ของ LINE Login มาวางด้านล่าง</li>
                                    </ol>
                                </Alert>

                                <div className="mb-3">
                                    <Form.Label className="fw-semibold small mb-1">
                                        LINE Login Callback URL (นำไปวางในแท็บ LINE Login &gt; Callback URL)
                                    </Form.Label>
                                    <InputGroup size="sm">
                                        <Form.Control type="text" value={effectiveCallbackUrl} readOnly className="bg-light font-monospace" />
                                        <Button
                                            variant="outline-success"
                                            onClick={() => {
                                                navigator.clipboard.writeText(effectiveCallbackUrl);
                                                Swal.fire({ icon: 'success', title: 'คัดลอก Callback URL แล้ว', timer: 1200, showConfirmButton: false });
                                            }}
                                        >
                                            คัดลอก
                                        </Button>
                                    </InputGroup>
                                </div>

                                <Row className="g-3">
                                    <Col md={6}>
                                        <Form.Label className="fw-semibold small mb-1">LINE Login Channel ID</Form.Label>
                                        <Form.Control
                                            type="text"
                                            className="font-monospace small"
                                            placeholder="เช่น 2001234567"
                                            value={data.line_login_channel_id}
                                            onChange={(e) => setData('line_login_channel_id', e.target.value)}
                                        />
                                    </Col>

                                    <Col md={6}>
                                        <Form.Label className="fw-semibold small mb-1">LINE Login Channel Secret</Form.Label>
                                        <Form.Control
                                            type="text"
                                            className="font-monospace small"
                                            placeholder="เช่น a1b2c3d4e5f6..."
                                            value={data.line_login_channel_secret}
                                            onChange={(e) => setData('line_login_channel_secret', e.target.value)}
                                        />
                                    </Col>

                                    <Col xs={12}>
                                        <Form.Label className="fw-semibold small mb-1">
                                            กำหนด Callback URL เอง (เว้นว่างไว้เพื่อใช้ค่าอัตโนมัติตามโดเมนปัจจุบัน)
                                        </Form.Label>
                                        <Form.Control
                                            type="url"
                                            className="font-monospace small"
                                            placeholder={callbackUrl}
                                            value={data.line_login_callback_url}
                                            onChange={(e) => setData('line_login_callback_url', e.target.value)}
                                        />
                                    </Col>
                                </Row>
                            </CardBody>
                        </Card>

                        {/* ส่วนที่ 2: LINE Messaging API ขาออก (Push Notification ล้วน) */}
                        <Card className="border-0 shadow-sm mb-3">
                            <Card.Header className="bg-dark text-white py-2 px-3">
                                <h6 className="mb-0 fw-bold d-flex align-items-center gap-2 text-white">
                                    <IconifyIcon icon="tabler:send" className="fs-18" />
                                    <span>2. ตั้งค่าการส่งข้อความแจ้งเตือนขาออก (LINE OA Messaging Push API)</span>
                                </h6>
                            </Card.Header>
                            <CardBody>
                                <div className="mb-3">
                                    <Form.Check
                                        type="switch"
                                        id="line-oa-enabled-switch"
                                        label={<span className="fw-bold text-success">เปิดใช้งานการส่งแจ้งเตือนอัตโนมัติผ่าน LINE OA (ขาออก Outbound เท่านั้น)</span>}
                                        checked={data.line_oa_enabled}
                                        onChange={(e) => setData('line_oa_enabled', e.target.checked)}
                                    />
                                </div>

                                <Row className="g-3">
                                    <Col xs={12}>
                                        <Form.Label className="fw-semibold small mb-1">
                                            Messaging API — Channel Access Token (Long-lived)
                                        </Form.Label>
                                        <Form.Control
                                            as="textarea"
                                            rows={2}
                                            className="font-monospace small"
                                            placeholder="วาง Channel Access Token จาก Channel Messaging API (อยู่ใน Provider เดียวกับ LINE Login)..."
                                            value={data.line_oa_channel_access_token}
                                            onChange={(e) => setData('line_oa_channel_access_token', e.target.value)}
                                        />
                                    </Col>

                                    <Col md={4}>
                                        <Form.Label className="fw-semibold small mb-1">LINE OA Basic ID</Form.Label>
                                        <Form.Control
                                            type="text"
                                            placeholder="เช่น @tphcp-av"
                                            value={data.line_oa_bot_basic_id}
                                            onChange={(e) => setData('line_oa_bot_basic_id', e.target.value)}
                                        />
                                    </Col>

                                    <Col md={8}>
                                        <Form.Label className="fw-semibold small mb-1">ลิงก์เพิ่มเพื่อน LINE OA (Add Friend URL)</Form.Label>
                                        <Form.Control
                                            type="url"
                                            placeholder="เช่น https://lin.ee/xxxxxxx"
                                            value={data.line_oa_add_friend_url}
                                            onChange={(e) => setData('line_oa_add_friend_url', e.target.value)}
                                        />
                                    </Col>

                                    <Col xs={12}>
                                        <Form.Check
                                            type="checkbox"
                                            id="notify-linked-staff-check"
                                            label={
                                                <span className="small fw-semibold text-dark">
                                                    แจ้งเตือนใบงานใหม่/งานแก้ไขไปยัง <strong>เจ้าหน้าที่โสตศิลป์ทุกคนที่ผูกบัญชี LINE</strong> โดยตรง (ไม่ต้องตั้งค่า Group ID หรือ Webhook)
                                                </span>
                                            }
                                            checked={data.line_oa_notify_linked_staff}
                                            onChange={(e) => setData('line_oa_notify_linked_staff', e.target.checked)}
                                        />
                                        <Form.Check
                                            type="checkbox"
                                            id="notify-include-admins-check"
                                            className="mt-1"
                                            label={
                                                <span className="small fw-semibold text-dark">
                                                    รวมส่งแจ้งเตือนใบงานใหม่ให้ <strong>ผู้ดูแลระบบ (Admin)</strong> ที่ผูกบัญชี LINE OA ด้วย
                                                </span>
                                            }
                                            checked={data.line_oa_include_admins}
                                            onChange={(e) => setData('line_oa_include_admins', e.target.checked)}
                                        />
                                    </Col>

                                    <Col xs={12}>
                                        <Form.Label className="fw-semibold small mb-1">
                                            เลือกรายชื่อเจ้าหน้าที่ผู้รับแจ้งเตือนใบงานโสตศิลป์เพิ่มเติมรายบุคคล (นอกเหนือจากแผนกโสตศิลป์)
                                        </Form.Label>
                                        <ReactSelect
                                            isMulti
                                            classNamePrefix="react-select"
                                            placeholder="ค้นหาชื่อสมาชิกที่ผูก LINE OA แล้ว..."
                                            options={linkedUserOptions}
                                            value={linkedUserOptions.filter((o) => data.line_oa_staff_user_ids.includes(o.value))}
                                            onChange={(sel) =>
                                                setData(
                                                    'line_oa_staff_user_ids',
                                                    sel ? sel.map((s) => s.value) : []
                                                )
                                            }
                                        />
                                    </Col>

                                    <Col xs={12}>
                                        <Form.Label className="fw-semibold small mb-1 text-muted">
                                            รหัสกลุ่ม LINE ทีมโสตศิลป์ (Staff Group ID — ระบุเพิ่มเติมเฉพาะกรณีทราบ Group ID อยู่แล้ว)
                                        </Form.Label>
                                        <Form.Control
                                            type="text"
                                            className="font-monospace small"
                                            placeholder="ไม่บังคับ (ระบบส่งตรงหาเจ้าหน้าที่โสตศิลป์ที่ผูกบัญชี LINE ให้อัตโนมัติอยู่แล้ว)"
                                            value={data.line_oa_staff_group_id}
                                            onChange={(e) => setData('line_oa_staff_group_id', e.target.value)}
                                        />
                                    </Col>
                                </Row>
                            </CardBody>
                        </Card>

                        {/* ส่วนที่ 3: กติกาการรับงานโสตศิลป์ */}
                        <Card className="border-0 shadow-sm mb-3">
                            <Card.Header className="bg-primary-subtle py-2 px-3">
                                <h6 className="mb-0 fw-bold text-primary">3. กติกาการรับงานและสิทธิ์เจ้าหน้าที่โสตศิลป์</h6>
                            </Card.Header>
                            <CardBody>
                                <div className="mb-3">
                                    <Form.Label className="fw-semibold small mb-1">
                                        หน่วยงานที่มีสิทธิ์รับงาน / จัดคิว / ส่งมอบงานโสตศิลป์ (นอกเหนือจาก Admin)
                                    </Form.Label>
                                    <ReactSelect
                                        isMulti
                                        classNamePrefix="react-select"
                                        options={deptOptions}
                                        value={deptOptions.filter((o) => data.staff_department_ids.includes(o.value))}
                                        onChange={(selected) =>
                                            setData(
                                                'staff_department_ids',
                                                selected ? selected.map((s) => s.value) : []
                                            )
                                        }
                                        placeholder="เลือกหน่วยงานโสตศิลป์..."
                                    />
                                </div>

                                <div className="mb-3">
                                    <Form.Label className="fw-semibold small mb-1">
                                        จำกัดการสั่งงานใหม่ หากผู้ขอมีงานที่ส่งมอบแล้วแต่ยังไม่กดตรวจรับ/ประเมิน (จำนวนงาน)
                                    </Form.Label>
                                    <Form.Control
                                        type="number"
                                        min={0}
                                        max={50}
                                        value={data.block_new_if_unaccepted_count}
                                        onChange={(e) => setData('block_new_if_unaccepted_count', Number(e.target.value) || 0)}
                                    />
                                    <Form.Text className="text-muted">
                                        ตั้งเป็น <code>0</code> = ขึ้นแถบแจ้งเตือนแต่ยังสั่งงานใหม่ได้ | ตั้งเป็น <code>1</code> ขึ้นไป = บังคับให้ผู้ขอกดตรวจรับงานเก่าก่อนเมื่อค้างครบจำนวนนี้
                                    </Form.Text>
                                </div>

                                <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 pt-2 border-top">
                                    <div className="d-flex flex-wrap gap-2">
                                        <Button type="button" size="sm" variant="outline-success" onClick={() => handleTestPush('self')}>
                                            ทดสอบส่งเข้า LINE ฉัน
                                        </Button>
                                        <Button type="button" size="sm" variant="outline-primary" onClick={() => handleTestPush('staff')}>
                                            ทดสอบส่งหาเจ้าหน้าที่โสตศิลป์ทุกคน
                                        </Button>
                                    </div>

                                    <Button type="submit" variant="primary" disabled={processing} className="px-4">
                                        {processing ? <Spinner size="sm" animation="border" /> : 'บันทึกการตั้งค่า'}
                                    </Button>
                                </div>
                            </CardBody>
                        </Card>
                    </Form>
                </Col>

                <Col lg={5}>
                    {/* ป้าย QR Code สำหรับให้บุคลากรสแกนยืนยันตัวตนผ่าน LINE Login โดยไม่ใช้ Webhook */}
                    <Card className="border-success border shadow-sm mb-3">
                        <Card.Header className="bg-success-subtle py-2 px-3 d-flex align-items-center justify-content-between">
                            <h6 className="mb-0 fw-bold text-success d-flex align-items-center gap-1">
                                <IconifyIcon icon="tabler:qrcode" className="fs-18" />
                                <span>QR Code สแกนลงทะเบียนสมาชิกด้วย LINE Login</span>
                            </h6>
                            <Link href="/line-oa/register" target="_blank" className="btn btn-sm btn-outline-success py-0 px-2 fs-12">
                                เปิดหน้าป้าย QR
                            </Link>
                        </Card.Header>
                        <CardBody className="text-center py-3">
                            {posterQrSrc && (
                                <div>
                                    <img
                                        src={posterQrSrc}
                                        alt="QR Code ลงทะเบียนสมาชิกด้วย LINE Login"
                                        width={180}
                                        height={180}
                                        className="border border-2 border-success rounded-3 p-2 bg-white mb-2"
                                    />
                                    <div className="fw-bold text-dark small">
                                        สแกนเพื่อยืนยันตัวตนผ่าน LINE Login & ผูกบัญชีสมาชิกทันที
                                    </div>
                                    <div className="text-muted mt-1" style={{ fontSize: '11.5px' }}>
                                        ทำงานผ่าน Browser Redirect OAuth 2.0 100% — ไม่ต้องเปิดรับ Webhook จากอินเทอร์เน็ตภายนอก
                                    </div>
                                </div>
                            )}
                        </CardBody>
                    </Card>

                    <Card className="border-0 shadow-sm">
                        <Card.Header className="bg-light-subtle py-2 px-3">
                            <h6 className="mb-0 fw-bold text-dark">ประวัติการส่งแจ้งเตือน LINE OA ขาออกล่าสุด (50 รายการ)</h6>
                        </Card.Header>
                        <CardBody className="p-0">
                            <div className="table-responsive" style={{ maxHeight: '620px' }}>
                                <Table hover size="sm" className="align-middle mb-0">
                                    <thead className="bg-light">
                                        <tr>
                                            <th className="ps-3">เวลา / รายการ</th>
                                            <th className="text-center pe-3">สถานะ</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {recentLogs.length === 0 ? (
                                            <tr>
                                                <td colSpan={2} className="text-center py-4 text-muted small">
                                                    ยังไม่มีประวัติการส่งข้อความ LINE OA
                                                </td>
                                            </tr>
                                        ) : (
                                            recentLogs.map((lg) => (
                                                <tr key={lg.id}>
                                                    <td className="ps-3 py-2">
                                                        <div className="small fw-medium text-dark">
                                                            {lg.message_summary || lg.event_type}
                                                        </div>
                                                        <div className="text-muted" style={{ fontSize: '11px' }}>
                                                            {formatThaiDateTimeBE(lg.created_at)}
                                                            {lg.recipient ? ` • ถึง ${lg.recipient.name}` : lg.target_type === 'group' ? ' • กลุ่มโสตศิลป์' : ''}
                                                        </div>
                                                        {lg.error_message && (
                                                            <div className="text-danger" style={{ fontSize: '11px' }}>
                                                                {lg.error_message}
                                                            </div>
                                                        )}
                                                    </td>
                                                    <td className="text-center pe-3">
                                                        <Badge
                                                            bg={lg.status === 'sent' ? 'success' : lg.status === 'failed' ? 'danger' : 'secondary'}
                                                        >
                                                            {lg.status === 'sent' ? 'สำเร็จ' : lg.status === 'failed' ? 'ล้มเหลว' : 'ข้าม'}
                                                        </Badge>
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
        </MainLayout>
    );
};

export default MediaLineSettingsPage;
