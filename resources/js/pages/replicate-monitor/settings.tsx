import React, { useMemo, useState } from 'react';
import MainLayout from '@/layouts/MainLayout';
import PageTitle from '@/components/PageTitle';
import IconifyIcon from '@/components/wrappers/IconifyIcon';
import { Head, Link, useForm } from '@inertiajs/react';
import axios from 'axios';
import Select from 'react-select';
import Swal from 'sweetalert2';
import { Alert, Badge, Button, Card, CardBody, Col, Form, InputGroup, Row, Spinner } from 'react-bootstrap';

interface AdminMonitorSettings {
    connection_via: 'hosxp_api' | 'direct_pdo';
    hosxp_api_url: string;
    main_db_type: 'mysql' | 'postgresql';
    main_db_host: string;
    main_db_port: number;
    main_db_name: string;
    main_db_user: string;
    has_main_db_pass: boolean;
    rep_use_same_auth: boolean;
    rep_db_type: 'mysql' | 'postgresql';
    rep_db_host: string;
    rep_db_port: number;
    rep_db_name: string;
    rep_db_user: string;
    has_rep_db_pass: boolean;
    db_configured: boolean;
    line_alert_enabled: boolean;
    warn_threshold: number;
    critical_threshold: number;
    cooldown_minutes: number;
    confirm_strikes: number;
    notify_admins: boolean;
    notify_department_ids: number[];
    notify_user_ids: number[];
    allowed_department_ids: number[];
    allowed_user_ids: number[];
    announce_text: string;
}

interface NodeTestResult {
    online: boolean;
    host: string;
    port: number;
    database: string;
    version: string;
    server_time: string;
    latency_ms: number;
    error?: string | null;
}

interface SettingsProps {
    settings: AdminMonitorSettings;
    departments: Array<{ id: number; dp_name: string }>;
    users: Array<{
        id: number;
        name: string;
        role: string;
        department_id: number | null;
        line_user_id?: string | null;
    }>;
    lineConfigured: boolean;
    hospitalName: string;
}

const ReplicateMonitorSettingsPage: React.FC<SettingsProps> = ({
    settings,
    departments,
    users,
    lineConfigured,
}) => {
    const { data, setData, post, processing, errors } = useForm({
        connection_via: settings.connection_via || 'hosxp_api',
        hosxp_api_url: settings.hosxp_api_url || 'http://127.0.0.1:8800',
        main_db_type: settings.main_db_type || 'mysql',
        main_db_host: settings.main_db_host || '10.10.10.10',
        main_db_port: settings.main_db_port || 3306,
        main_db_name: settings.main_db_name || 'hos',
        main_db_user: settings.main_db_user || '',
        main_db_password: '',

        rep_use_same_auth: settings.rep_use_same_auth ?? true,
        rep_db_type: settings.rep_db_type || 'mysql',
        rep_db_host: settings.rep_db_host || '10.10.10.20',
        rep_db_port: settings.rep_db_port || 3306,
        rep_db_name: settings.rep_db_name || 'hos',
        rep_db_user: settings.rep_db_user || '',
        rep_db_password: '',

        line_alert_enabled: settings.line_alert_enabled ?? true,
        warn_threshold: settings.warn_threshold || 3,
        critical_threshold: settings.critical_threshold || 10,
        cooldown_minutes: settings.cooldown_minutes || 15,
        confirm_strikes: settings.confirm_strikes || 3,
        notify_admins: settings.notify_admins ?? true,
        notify_department_ids: settings.notify_department_ids || [],
        notify_user_ids: settings.notify_user_ids || [],
        allowed_department_ids: settings.allowed_department_ids || [],
        allowed_user_ids: settings.allowed_user_ids || [],
        announce_text:
            settings.announce_text ||
            'ระบบ Server Monitor เพื่อตรวจสอบสถานะการสำรองข้อมูล HOSxP ระหว่างเครื่องหลักกับเครื่องสำรอง',
    });

    const [showMainPass, setShowMainPass] = useState<boolean>(false);
    const [showRepPass, setShowRepPass] = useState<boolean>(false);
    const [testingConn, setTestingConn] = useState<boolean>(false);
    const [testResult, setTestResult] = useState<{
        main_server?: NodeTestResult | null;
        replicate_server?: NodeTestResult | null;
    } | null>(null);
    const [testingLine, setTestingLine] = useState<boolean>(false);

    const deptOptions = useMemo(
        () => departments.map((d) => ({ value: d.id, label: d.dp_name })),
        [departments]
    );
    const userOptions = useMemo(
        () =>
            users.map((u) => ({
                value: u.id,
                label: `${u.name} (${u.line_user_id ? 'ผูก LINE แล้ว' : 'ยังไม่ผูก LINE'})`,
            })),
        [users]
    );

    const handleTestConnection = async () => {
        setTestingConn(true);
        setTestResult(null);
        try {
            const res = await axios.post('/replicate-monitor/test-connection', data);
            setTestResult({
                main_server: res.data?.main_server || null,
                replicate_server: res.data?.replicate_server || null,
            });
        } catch (err: any) {
            Swal.fire({
                icon: 'error',
                title: 'ทดสอบการเชื่อมต่อไม่สำเร็จ',
                text:
                    err?.response?.data?.message ||
                    'กรุณาตรวจสอบ URL ของ API Gateway หรือข้อมูลการเชื่อมต่อ',
            });
        } finally {
            setTestingConn(false);
        }
    };

    const handleTestLineAlert = async () => {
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
                title: 'ส่งทดสอบ LINE ไม่สำเร็จ',
                text: err?.response?.data?.message || 'กรุณาตรวจสอบการตั้งค่า LINE OA',
            });
        } finally {
            setTestingLine(false);
        }
    };

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        post('/replicate-monitor/settings', { preserveScroll: true });
    };

    const renderNodeTestAlert = (label: string, res?: NodeTestResult | null) => {
        if (!res) return null;
        return (
            <Alert variant={res.online ? 'success' : 'danger'} className="py-2 px-3 small mb-0 mt-2">
                <div className="d-flex align-items-center justify-content-between fw-bold">
                    <span>
                        <IconifyIcon
                            icon={
                                res.online
                                    ? 'tabler:circle-check-filled'
                                    : 'tabler:alert-circle-filled'
                            }
                            className="me-1 fs-16"
                        />
                        {label} ({res.host}:{res.port}/{res.database})
                    </span>
                    <Badge bg={res.online ? 'success' : 'danger'}>
                        {res.online ? `ONLINE • ${res.latency_ms} ms` : 'OFFLINE'}
                    </Badge>
                </div>
                {res.online ? (
                    <div className="mt-1 text-dark">
                        เวอร์ชัน: <strong>{res.version}</strong> • เวลาเครื่อง:{' '}
                        <span className="font-monospace">{res.server_time}</span>
                    </div>
                ) : (
                    <div className="mt-1 text-break">สาเหตุ: {res.error}</div>
                )}
            </Alert>
        );
    };

    return (
        <MainLayout>
            <Head title="ตั้งค่าเชื่อมต่อ Server Main & Replicate (Admin)" />

            <PageTitle
                title="ตั้งค่าเชื่อมต่อ Server Main & Replicate (สำหรับผู้ดูแลระบบ Admin)"
                subTitle="กำหนดค่าการเชื่อมต่อฐานข้อมูลหลักและฐานข้อมูลสำรองผ่านหน้าเว็บโดยตรง (ไม่ต้องแก้ไขไฟล์ .env)"
                rightContent={
                    <div className="d-flex flex-wrap gap-2">
                        <Link
                            href="/replicate-monitor"
                            className="btn btn-primary btn-sm fw-semibold d-inline-flex align-items-center gap-1"
                        >
                            <IconifyIcon icon="tabler:device-desktop-analytics" className="fs-16" />
                            เปิดหน้าจอ Replicate Monitor
                        </Link>
                    </div>
                }
            />

            <Form onSubmit={handleSubmit}>
                {/* ── ส่วนที่ 1: รูปแบบช่องทางการเชื่อมต่อ (Gateway vs Direct PDO) ── */}
                <Card className="border-0 shadow-sm mb-3">
                    <CardBody>
                        <div className="d-flex align-items-center justify-content-between mb-3 pb-2 border-bottom">
                            <div className="d-flex align-items-center gap-2">
                                <IconifyIcon icon="tabler:plug-connected" className="fs-22 text-primary" />
                                <h5 className="mb-0 fw-bold text-dark">
                                    1. ช่องทางการเชื่อมต่อไปยังฐานข้อมูล HOSxP
                                </h5>
                            </div>
                            <Badge bg={settings.db_configured ? 'success' : 'warning'}>
                                {settings.db_configured ? 'ตั้งค่าฐานข้อมูลแล้ว' : 'รอระบุข้อมูลเชื่อมต่อ'}
                            </Badge>
                        </div>

                        <Row className="g-3 align-items-end">
                            <Col md={7}>
                                <Form.Label className="fw-semibold">เลือกช่องทางการเชื่อมต่อ</Form.Label>
                                <div className="d-flex flex-column gap-2">
                                    <Form.Check
                                        type="radio"
                                        id="via-api"
                                        name="connection_via"
                                        label="เชื่อมผ่านบริการ HOSxP API Gateway (เหมาะกับกรณีเว็บอยู่คนละวงเครือข่ายและเชื่อมผ่าน API Bridge)"
                                        checked={data.connection_via === 'hosxp_api'}
                                        onChange={() => setData('connection_via', 'hosxp_api')}
                                    />
                                    <Form.Check
                                        type="radio"
                                        id="via-pdo"
                                        name="connection_via"
                                        label="เชื่อมต่อฐานข้อมูลโดยตรงจากเว็บเซิร์ฟเวอร์ (Direct PHP PDO — ไม่ต้องพึ่งบริการ Python API)"
                                        checked={data.connection_via === 'direct_pdo'}
                                        onChange={() => setData('connection_via', 'direct_pdo')}
                                    />
                                </div>
                            </Col>

                            {data.connection_via === 'hosxp_api' && (
                                <Col md={5}>
                                    <Form.Label className="fw-semibold">
                                        URL ของบริการ HOSxP API Gateway
                                    </Form.Label>
                                    <Form.Control
                                        type="text"
                                        value={data.hosxp_api_url}
                                        onChange={(e) => setData('hosxp_api_url', e.target.value)}
                                        placeholder="เช่น http://127.0.0.1:8800 หรือ http://10.10.8.132:8889"
                                    />
                                    <Form.Text className="text-muted">
                                        ระบบจะส่งข้อมูล Host/User/Pass ที่ตั้งค่าด้านล่างไปยัง API Gateway โดยอัตโนมัติ (ไม่อ่านจาก .env)
                                    </Form.Text>
                                </Col>
                            )}
                        </Row>
                    </CardBody>
                </Card>

                {/* ── ส่วนที่ 2: ข้อมูลการเชื่อมต่อ Main Server และ Replicate Server ── */}
                <Row className="g-3 mb-3">
                    {/* ฝั่งซ้าย: เครื่องแม่ข่ายหลัก (Main Server) */}
                    <Col lg={6}>
                        <Card className="border-0 shadow-sm h-100">
                            <CardBody>
                                <div className="d-flex align-items-center gap-2 mb-3 pb-2 border-bottom">
                                    <IconifyIcon icon="tabler:server-bolt" className="fs-22 text-primary" />
                                    <h5 className="mb-0 fw-bold text-primary">
                                        2.1 เครื่องแม่ข่ายหลัก (Main Production Server)
                                    </h5>
                                </div>

                                <Row className="g-3">
                                    <Col md={4}>
                                        <Form.Label className="small fw-semibold">ประเภท DB</Form.Label>
                                        <Form.Select
                                            value={data.main_db_type}
                                            onChange={(e) =>
                                                setData(
                                                    'main_db_type',
                                                    e.target.value as 'mysql' | 'postgresql'
                                                )
                                            }
                                        >
                                            <option value="mysql">MySQL / MariaDB</option>
                                            <option value="postgresql">PostgreSQL</option>
                                        </Form.Select>
                                    </Col>
                                    <Col md={5}>
                                        <Form.Label className="small fw-semibold">
                                            IP Address / Hostname *
                                        </Form.Label>
                                        <Form.Control
                                            type="text"
                                            required
                                            value={data.main_db_host}
                                            onChange={(e) => setData('main_db_host', e.target.value)}
                                            isInvalid={!!errors.main_db_host}
                                            placeholder="เช่น 10.10.10.10"
                                        />
                                    </Col>
                                    <Col md={3}>
                                        <Form.Label className="small fw-semibold">Port *</Form.Label>
                                        <Form.Control
                                            type="number"
                                            required
                                            value={data.main_db_port}
                                            onChange={(e) =>
                                                setData(
                                                    'main_db_port',
                                                    parseInt(e.target.value, 10) || 3306
                                                )
                                            }
                                        />
                                    </Col>

                                    <Col md={4}>
                                        <Form.Label className="small fw-semibold">
                                            ชื่อฐานข้อมูล (DB Name) *
                                        </Form.Label>
                                        <Form.Control
                                            type="text"
                                            required
                                            value={data.main_db_name}
                                            onChange={(e) => setData('main_db_name', e.target.value)}
                                            placeholder="hos"
                                        />
                                    </Col>
                                    <Col md={4}>
                                        <Form.Label className="small fw-semibold">DB Username *</Form.Label>
                                        <Form.Control
                                            type="text"
                                            required
                                            value={data.main_db_user}
                                            onChange={(e) => setData('main_db_user', e.target.value)}
                                            isInvalid={!!errors.main_db_user}
                                            placeholder="ระบุชื่อผู้ใช้ DB"
                                        />
                                    </Col>
                                    <Col md={4}>
                                        <Form.Label className="small fw-semibold d-flex align-items-center justify-content-between">
                                            <span>DB Password</span>
                                            {settings.has_main_db_pass && (
                                                <Badge bg="success-subtle" className="text-success">
                                                    บันทึกไว้แล้ว
                                                </Badge>
                                            )}
                                        </Form.Label>
                                        <InputGroup>
                                            <Form.Control
                                                type={showMainPass ? 'text' : 'password'}
                                                value={data.main_db_password}
                                                onChange={(e) =>
                                                    setData('main_db_password', e.target.value)
                                                }
                                                placeholder={
                                                    settings.has_main_db_pass
                                                        ? 'เว้นว่างเพื่อใช้รหัสเดิม'
                                                        : 'ระบุรหัสผ่าน DB'
                                                }
                                            />
                                            <Button
                                                variant="outline-secondary"
                                                onClick={() => setShowMainPass((v) => !v)}
                                            >
                                                <IconifyIcon
                                                    icon={
                                                        showMainPass ? 'tabler:eye-off' : 'tabler:eye'
                                                    }
                                                />
                                            </Button>
                                        </InputGroup>
                                    </Col>
                                </Row>

                                {renderNodeTestAlert('Main Server', testResult?.main_server)}
                            </CardBody>
                        </Card>
                    </Col>

                    {/* ฝั่งขวา: เครื่องแม่ข่ายสำรอง (Replicate Server) */}
                    <Col lg={6}>
                        <Card className="border-0 shadow-sm h-100">
                            <CardBody>
                                <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3 pb-2 border-bottom">
                                    <div className="d-flex align-items-center gap-2">
                                        <IconifyIcon
                                            icon="tabler:database-import"
                                            className="fs-22 text-info"
                                        />
                                        <h5 className="mb-0 fw-bold text-info">
                                            2.2 เครื่องแม่ข่ายสำรอง (Replicate Server)
                                        </h5>
                                    </div>
                                    <Form.Check
                                        type="switch"
                                        id="same-auth-switch"
                                        label="ใช้ Port / DB / User / Pass เดียวกับเครื่องหลัก"
                                        className="small fw-semibold"
                                        checked={data.rep_use_same_auth}
                                        onChange={(e) => setData('rep_use_same_auth', e.target.checked)}
                                    />
                                </div>

                                <Row className="g-3">
                                    <Col md={data.rep_use_same_auth ? 12 : 5}>
                                        <Form.Label className="small fw-semibold">
                                            IP Address / Hostname เครื่องสำรอง *
                                        </Form.Label>
                                        <Form.Control
                                            type="text"
                                            required
                                            value={data.rep_db_host}
                                            onChange={(e) => setData('rep_db_host', e.target.value)}
                                            isInvalid={!!errors.rep_db_host}
                                            placeholder="เช่น 10.10.10.20"
                                        />
                                    </Col>

                                    {data.rep_use_same_auth ? (
                                        <Col md={12}>
                                            <div className="p-3 bg-light rounded border small text-muted">
                                                <IconifyIcon
                                                    icon="tabler:link"
                                                    className="me-1 text-primary fs-16"
                                                />
                                                ใช้ค่าเชื่อมต่อร่วมกับเครื่องหลักอัตโนมัติ: ประเภท{' '}
                                                <strong>{data.main_db_type.toUpperCase()}</strong> • Port{' '}
                                                <strong>{data.main_db_port}</strong> • ฐานข้อมูล{' '}
                                                <strong>{data.main_db_name || '-'}</strong> • Username{' '}
                                                <strong>{data.main_db_user || '-'}</strong>
                                            </div>
                                        </Col>
                                    ) : (
                                        <>
                                            <Col md={4}>
                                                <Form.Label className="small fw-semibold">
                                                    ประเภท DB
                                                </Form.Label>
                                                <Form.Select
                                                    value={data.rep_db_type}
                                                    onChange={(e) =>
                                                        setData(
                                                            'rep_db_type',
                                                            e.target.value as 'mysql' | 'postgresql'
                                                        )
                                                    }
                                                >
                                                    <option value="mysql">MySQL / MariaDB</option>
                                                    <option value="postgresql">PostgreSQL</option>
                                                </Form.Select>
                                            </Col>
                                            <Col md={3}>
                                                <Form.Label className="small fw-semibold">Port</Form.Label>
                                                <Form.Control
                                                    type="number"
                                                    value={data.rep_db_port}
                                                    onChange={(e) =>
                                                        setData(
                                                            'rep_db_port',
                                                            parseInt(e.target.value, 10) || 3306
                                                        )
                                                    }
                                                />
                                            </Col>
                                            <Col md={4}>
                                                <Form.Label className="small fw-semibold">
                                                    ชื่อฐานข้อมูล
                                                </Form.Label>
                                                <Form.Control
                                                    type="text"
                                                    value={data.rep_db_name}
                                                    onChange={(e) =>
                                                        setData('rep_db_name', e.target.value)
                                                    }
                                                />
                                            </Col>
                                            <Col md={4}>
                                                <Form.Label className="small fw-semibold">
                                                    DB Username
                                                </Form.Label>
                                                <Form.Control
                                                    type="text"
                                                    value={data.rep_db_user}
                                                    onChange={(e) =>
                                                        setData('rep_db_user', e.target.value)
                                                    }
                                                />
                                            </Col>
                                            <Col md={4}>
                                                <Form.Label className="small fw-semibold d-flex align-items-center justify-content-between">
                                                    <span>DB Password</span>
                                                    {settings.has_rep_db_pass && (
                                                        <Badge
                                                            bg="success-subtle"
                                                            className="text-success"
                                                        >
                                                            บันทึกไว้แล้ว
                                                        </Badge>
                                                    )}
                                                </Form.Label>
                                                <InputGroup>
                                                    <Form.Control
                                                        type={showRepPass ? 'text' : 'password'}
                                                        value={data.rep_db_password}
                                                        onChange={(e) =>
                                                            setData('rep_db_password', e.target.value)
                                                        }
                                                        placeholder={
                                                            settings.has_rep_db_pass
                                                                ? 'เว้นว่างเพื่อใช้รหัสเดิม'
                                                                : 'ระบุรหัสผ่าน DB'
                                                        }
                                                    />
                                                    <Button
                                                        variant="outline-secondary"
                                                        onClick={() => setShowRepPass((v) => !v)}
                                                    >
                                                        <IconifyIcon
                                                            icon={
                                                                showRepPass
                                                                    ? 'tabler:eye-off'
                                                                    : 'tabler:eye'
                                                            }
                                                        />
                                                    </Button>
                                                </InputGroup>
                                            </Col>
                                        </>
                                    )}
                                </Row>

                                {renderNodeTestAlert('Replicate Server', testResult?.replicate_server)}
                            </CardBody>
                        </Card>
                    </Col>
                </Row>

                {/* ปุ่มกดทดสอบการเชื่อมต่อสด */}
                <div className="d-flex justify-content-end mb-3">
                    <Button
                        type="button"
                        variant="outline-primary"
                        className="fw-semibold"
                        disabled={testingConn}
                        onClick={handleTestConnection}
                    >
                        {testingConn ? (
                            <>
                                <Spinner animation="border" size="sm" className="me-2" />
                                กำลังทดสอบการเชื่อมต่อทั้ง 2 เครื่อง...
                            </>
                        ) : (
                            <>
                                <IconifyIcon icon="tabler:plug-connected" className="me-1 fs-18" />
                                ทดสอบการเชื่อมต่อทั้ง 2 เครื่องทันที (Test Connection)
                            </>
                        )}
                    </Button>
                </div>

                {/* ── ส่วนที่ 3: เกณฑ์แจ้งเตือน LINE OA & สิทธิ์ผู้เข้าใช้งาน ── */}
                <Card className="border-0 shadow-sm mb-3">
                    <CardBody>
                        <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3 pb-2 border-bottom">
                            <div className="d-flex align-items-center gap-2">
                                <IconifyIcon icon="tabler:brand-line" className="fs-22 text-success" />
                                <h5 className="mb-0 fw-bold text-dark">
                                    3. เกณฑ์แจ้งเตือน LINE OA อัตโนมัติ & สิทธิ์การเข้าดูหน้ามอนิเตอร์
                                </h5>
                            </div>
                            <Button
                                type="button"
                                size="sm"
                                variant="outline-success"
                                disabled={testingLine}
                                onClick={handleTestLineAlert}
                            >
                                <IconifyIcon icon="tabler:send" className="me-1" />
                                {testingLine ? 'กำลังส่ง...' : 'ทดสอบส่งการ์ดแจ้งเตือน LINE'}
                            </Button>
                        </div>

                        {!lineConfigured && (
                            <Alert variant="warning" className="py-2 small">
                                ยังไม่ได้ตั้งค่า LINE OA Channel Access Token ในเมนูตั้งค่า LINE OA สมาชิก
                            </Alert>
                        )}

                        <Row className="g-3">
                            <Col md={12}>
                                <Form.Check
                                    type="switch"
                                    id="line-alert-enabled-sw"
                                    label="เปิดส่งแจ้งเตือนเข้า LINE OA อัตโนมัติเมื่อ Replicate ค้างเกินเกณฑ์วิกฤตหรือเซิร์ฟเวอร์ดับ (พร้อมแจ้งเมื่อกลับมาซิงค์ปกติ)"
                                    className="fw-semibold"
                                    checked={data.line_alert_enabled}
                                    onChange={(e) => setData('line_alert_enabled', e.target.checked)}
                                />
                            </Col>

                            <Col md={3}>
                                <Form.Label className="small fw-semibold">
                                    เกณฑ์เฝ้าระวัง Warning (แถว)
                                </Form.Label>
                                <Form.Control
                                    type="number"
                                    min={1}
                                    value={data.warn_threshold}
                                    onChange={(e) =>
                                        setData('warn_threshold', parseInt(e.target.value, 10) || 3)
                                    }
                                />
                            </Col>
                            <Col md={3}>
                                <Form.Label className="small fw-semibold text-danger">
                                    เกณฑ์วิกฤตส่ง LINE Critical (แถว)
                                </Form.Label>
                                <Form.Control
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
                            </Col>
                            <Col md={3}>
                                <Form.Label className="small fw-semibold">
                                    ยืนยันผิดปกติติดต่อกัน (รอบ)
                                </Form.Label>
                                <Form.Control
                                    type="number"
                                    min={1}
                                    max={20}
                                    value={data.confirm_strikes}
                                    onChange={(e) =>
                                        setData('confirm_strikes', parseInt(e.target.value, 10) || 3)
                                    }
                                />
                            </Col>
                            <Col md={3}>
                                <Form.Label className="small fw-semibold">
                                    เว้นวรรคแจ้งซ้ำ Cooldown (นาที)
                                </Form.Label>
                                <Form.Control
                                    type="number"
                                    min={1}
                                    value={data.cooldown_minutes}
                                    onChange={(e) =>
                                        setData('cooldown_minutes', parseInt(e.target.value, 10) || 15)
                                    }
                                />
                            </Col>

                            <Col md={12}>
                                <Form.Check
                                    type="checkbox"
                                    id="notify-admins-box"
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
                                />
                            </Col>
                            <Col md={6}>
                                <Form.Label className="small fw-semibold">
                                    ผู้รับแจ้งเตือน LINE OA เพิ่มเติมรายบุคคล
                                </Form.Label>
                                <Select
                                    isMulti
                                    options={userOptions}
                                    value={userOptions.filter((o) =>
                                        data.notify_user_ids.includes(o.value)
                                    )}
                                    onChange={(sel) =>
                                        setData(
                                            'notify_user_ids',
                                            sel.map((s) => s.value)
                                        )
                                    }
                                />
                            </Col>

                            <Col md={6}>
                                <Form.Label className="small fw-semibold">
                                    หน่วยงานที่มีสิทธิ์เข้าดูหน้าจอ Replicate Monitor (นอกเหนือจาก Admin)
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
                                    options={userOptions}
                                    value={userOptions.filter((o) =>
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

                            <Col md={12}>
                                <Form.Label className="small fw-semibold">
                                    ข้อความแถบวิ่งด้านล่างในโหมดจอ TV (Footer Ticker Text)
                                </Form.Label>
                                <Form.Control
                                    type="text"
                                    value={data.announce_text}
                                    onChange={(e) => setData('announce_text', e.target.value)}
                                />
                            </Col>
                        </Row>
                    </CardBody>
                </Card>

                <div className="d-flex justify-content-end mb-4">
                    <Button
                        type="submit"
                        variant="primary"
                        className="px-4 fw-bold"
                        disabled={processing}
                    >
                        <IconifyIcon icon="tabler:device-floppy" className="me-1 fs-18" />
                        {processing
                            ? 'กำลังบันทึกการตั้งค่า...'
                            : 'บันทึกการตั้งค่าเชื่อมต่อ Server & การแจ้งเตือน'}
                    </Button>
                </div>
            </Form>
        </MainLayout>
    );
};

export default ReplicateMonitorSettingsPage;
