import React, { useMemo, useState } from 'react';
import { Head, Link, useForm, usePage } from '@inertiajs/react';
import { Alert, Badge, Button, Card, CardBody, Col, Container, Form, InputGroup, Nav, Row, Spinner } from 'react-bootstrap';
import IconifyIcon from '@/components/wrappers/IconifyIcon';
import ReactSelect from 'react-select';

interface LineRegisterProps {
    token: string;
    tokenExpired: boolean;
    lineProfile: {
        line_user_id: string;
        display_name: string;
        picture_url: string;
        friend_flag?: boolean | null;
    } | null;
    currentUser: {
        id: number;
        name: string;
        email: string;
        department_id: number | null;
        phone: string;
        line_display_name: string | null;
    } | null;
    departments: Array<{ id: number; dp_name: string }>;
    addFriendUrl: string;
    botBasicId: string;
    loginConfigured?: boolean;
    registerOauthUrl?: string;
    pairedResult?: {
        user_name: string;
        department_name: string;
        line_display_name: string;
        line_picture_url: string;
        friend_flag?: boolean | null;
    } | null;
}

const LineOaRegisterPage: React.FC<LineRegisterProps> = ({
    token,
    tokenExpired,
    lineProfile,
    currentUser,
    departments = [],
    addFriendUrl,
    botBasicId,
    loginConfigured = false,
    registerOauthUrl,
    pairedResult = null,
}) => {
    const { flash } = usePage().props as any;
    const [tabMode, setTabMode] = useState<'current_auth' | 'new_register' | 'existing_login'>(
        currentUser ? 'current_auth' : 'new_register'
    );

    const { data, setData, post, processing, errors } = useForm({
        token: token || '',
        mode: currentUser ? 'current_auth' : 'new_register',
        name: currentUser?.name || lineProfile?.display_name || '',
        department_id: currentUser?.department_id ? String(currentUser.department_id) : '',
        phone: currentUser?.phone || '',
        email: '',
        password: '',
    });

    const deptOptions = useMemo(
        () => departments.map((d) => ({ value: String(d.id), label: d.dp_name })),
        [departments]
    );

    const switchMode = (nextMode: 'current_auth' | 'new_register' | 'existing_login') => {
        setTabMode(nextMode);
        setData('mode', nextMode);
    };

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        post('/line-oa/register');
    };

    const oauthStartUrl =
        registerOauthUrl ||
        (typeof window !== 'undefined' ? `${window.location.origin}/auth/line/redirect?intent=register` : '/auth/line/redirect?intent=register');

    const qrUrl = oauthStartUrl
        ? `https://api.qrserver.com/v1/create-qr-code/?size=240x240&data=${encodeURIComponent(oauthStartUrl)}`
        : '';

    return (
        <div className="min-vh-100 py-4 d-flex align-items-center" style={{ backgroundColor: '#f3f6f9' }}>
            <Head title="ลงทะเบียนสมาชิก & ผูกบัญชี LINE OA - HOS-info" />
            <Container>
                <Row className="justify-content-center">
                    <Col lg={6} md={8}>
                        <Card className="border-0 shadow-lg rounded-4 overflow-hidden">
                            {/* Header สีเขียว LINE */}
                            <div className="p-4 text-center text-white" style={{ backgroundColor: '#06C755' }}>
                                <IconifyIcon icon="tabler:brand-line" className="fs-48 mb-1" />
                                <h4 className="fw-bold mb-1 text-white">ลงทะเบียนสมาชิก & ผูกบัญชี LINE OA</h4>
                                <div className="small opacity-90">
                                    เชื่อมต่อผ่านระบบ LINE Login ปลอดภัย ไม่ต้องพึ่งพา Webhook
                                </div>
                            </div>

                            <CardBody className="p-4">
                                {flash?.error && (
                                    <Alert variant="danger" className="small py-2 mb-3">
                                        {flash.error}
                                    </Alert>
                                )}

                                {/* กรณีสแกน QR ข้ามอุปกรณ์จากหน้าข้อมูลส่วนตัวสำเร็จ (Cross-Device QR Pairing Complete) */}
                                {pairedResult ? (
                                    <div className="text-center py-3">
                                        <div
                                            className="rounded-circle bg-success text-white d-inline-flex align-items-center justify-content-center mb-3 shadow-sm"
                                            style={{ width: '72px', height: '72px' }}
                                        >
                                            <IconifyIcon icon="tabler:check" className="fs-40" />
                                        </div>

                                        <h4 className="fw-bold text-success mb-1">ผูกบัญชี LINE OA สำเร็จแล้ว!</h4>
                                        <p className="text-muted small mb-3">
                                            หน้าจอคอมพิวเตอร์ของท่านได้รับการอัปเดตสถานะการผูกบัญชีอัตโนมัติแล้ว สามารถปิดหน้านี้บนมือถือได้เลยครับ
                                        </p>

                                        <div className="p-3 rounded-3 bg-success-subtle border border-success text-start mb-3">
                                            <div className="d-flex align-items-center gap-3">
                                                {pairedResult.line_picture_url ? (
                                                    <img
                                                        src={pairedResult.line_picture_url}
                                                        alt={pairedResult.line_display_name}
                                                        width={52}
                                                        height={52}
                                                        className="rounded-circle border border-2 border-white"
                                                    />
                                                ) : null}
                                                <div>
                                                    <div className="small text-muted">บัญชีสมาชิก HOS-info</div>
                                                    <div className="fw-bold text-dark">{pairedResult.user_name}</div>
                                                    <div className="small text-muted">หน่วยงาน: {pairedResult.department_name}</div>
                                                    <Badge bg="success" className="mt-1">
                                                        LINE: {pairedResult.line_display_name}
                                                    </Badge>
                                                </div>
                                            </div>
                                        </div>

                                        {pairedResult.friend_flag === false && addFriendUrl && (
                                            <Alert variant="warning" className="small text-start mb-3">
                                                <div className="fw-bold mb-1">สำคัญ: กรุณากดเพิ่มเพื่อน LINE OA</div>
                                                <div className="mb-2">
                                                    เพื่อให้ระบบส่งข้อความแจ้งเตือนเข้าแชท LINE ของท่านได้ กรุณากดเพิ่มเพื่อน{' '}
                                                    {botBasicId || 'LINE OA'} ด้านล่าง
                                                </div>
                                                <a href={addFriendUrl} className="btn btn-sm btn-success fw-semibold">
                                                    + เพิ่มเพื่อน LINE OA ({botBasicId || 'คลิกที่นี่'})
                                                </a>
                                            </Alert>
                                        )}
                                    </div>
                                ) : !lineProfile ? (
                                    /* กรณีเปิดหน้าเว็บป้าย QR หรือเริ่มต้นก่อนยืนยันตัวตนด้วย LINE Login */
                                    <div className="text-center py-2">
                                        {tokenExpired && (
                                            <Alert variant="warning" className="small text-start mb-3">
                                                <strong>เซสชันหมดอายุแล้ว:</strong> กรุณากดปุ่มยืนยันตัวตนด้วย LINE ด้านล่างเพื่อดำเนินการใหม่อีกครั้ง
                                            </Alert>
                                        )}

                                        {!loginConfigured && (
                                            <Alert variant="warning" className="small text-start mb-3">
                                                <strong>ยังไม่ได้ตั้งค่า LINE Login:</strong> ผู้ดูแลระบบสามารถระบุ{' '}
                                                <code>LINE Login Channel ID</code> และ <code>Channel Secret</code> ได้ที่เมนู{' '}
                                                <Link href="/users/line-oa-settings" className="fw-bold">
                                                    ตั้งค่า LINE OA สมาชิก
                                                </Link>
                                            </Alert>
                                        )}

                                        <h5 className="fw-bold text-dark mb-2">สแกน QR Code หรือกดปุ่มเพื่อผูกบัญชีด้วย LINE</h5>
                                        <p className="text-muted small mb-3">
                                            1. สแกน QR Code ด้านล่างด้วยกล้องมือถือหรือแอป LINE (หรือกดปุ่มสีเขียวด้านล่าง)
                                            <br />
                                            2. ยืนยันตัวตนผ่านหน้า <strong>LINE Login</strong> พร้อมกดเพิ่มเพื่อน{' '}
                                            {botBasicId ? <strong>({botBasicId})</strong> : 'LINE OA'}
                                            <br />
                                            3. กรอกข้อมูลหรือเชื่อมกับบัญชีสมาชิก HOS-info ของท่านได้ทันทีโดยไม่ต้องใช้ Webhook
                                        </p>

                                        {qrUrl && (
                                            <div className="mb-3">
                                                <img
                                                    src={qrUrl}
                                                    alt="QR Code ลงทะเบียนผ่าน LINE Login"
                                                    width={220}
                                                    height={220}
                                                    className="border border-2 border-success rounded-3 p-2 bg-white shadow-xs"
                                                />
                                            </div>
                                        )}

                                        <div className="d-grid gap-2 col-sm-9 mx-auto mb-3">
                                            <a
                                                href="/auth/line/redirect?intent=register"
                                                className="btn btn-success btn-lg fw-bold d-inline-flex align-items-center justify-content-center gap-2 shadow-sm"
                                            >
                                                <IconifyIcon icon="tabler:brand-line" className="fs-22" />
                                                <span>ยืนยันตัวตนด้วย LINE เพื่อลงทะเบียน/ผูกบัญชี</span>
                                            </a>

                                            {addFriendUrl && (
                                                <a
                                                    href={addFriendUrl}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="btn btn-outline-success btn-sm fw-semibold"
                                                >
                                                    เพิ่มเพื่อน LINE OA {botBasicId ? `(${botBasicId})` : ''}
                                                </a>
                                            )}
                                        </div>
                                    </div>
                                ) : (
                                    /* กรณีผ่านหน้า LINE Login OAuth Callback กลับมาพร้อมโปรไฟล์ LINE แล้ว */
                                    <div>
                                        <div className="d-flex align-items-center gap-3 p-3 rounded-3 bg-success-subtle border border-success mb-3">
                                            {lineProfile.picture_url ? (
                                                <img
                                                    src={lineProfile.picture_url}
                                                    alt={lineProfile.display_name}
                                                    width={56}
                                                    height={56}
                                                    className="rounded-circle border border-2 border-white shadow-xs flex-shrink-0"
                                                />
                                            ) : (
                                                <div
                                                    className="rounded-circle bg-success text-white d-flex align-items-center justify-content-center flex-shrink-0"
                                                    style={{ width: '56px', height: '56px' }}
                                                >
                                                    <IconifyIcon icon="tabler:brand-line" className="fs-28" />
                                                </div>
                                            )}
                                            <div className="flex-grow-1">
                                                <Badge bg="success" className="mb-1">
                                                    ยืนยันตัวตนผ่าน LINE Login สำเร็จ
                                                </Badge>
                                                <div className="fw-bold text-dark fs-16">{lineProfile.display_name}</div>
                                            </div>
                                        </div>

                                        {lineProfile.friend_flag === false && addFriendUrl && (
                                            <Alert variant="warning" className="small py-2 mb-3">
                                                ท่านยังไม่ได้เป็นเพื่อนกับ LINE OA {botBasicId} — กรุณา{' '}
                                                <a href={addFriendUrl} target="_blank" rel="noopener noreferrer" className="fw-bold text-success">
                                                    คลิกเพิ่มเพื่อนที่นี่
                                                </a>{' '}
                                                เพื่อให้ระบบส่งข้อความแจ้งเตือนถึงท่านได้
                                            </Alert>
                                        )}

                                        {(errors as any).token && (
                                            <Alert variant="danger" className="small py-2">
                                                {(errors as any).token}
                                            </Alert>
                                        )}

                                        {currentUser ? (
                                            /* กรณีที่เบราว์เซอร์นี้เข้าสู่ระบบ HOS-info อยู่แล้ว */
                                            <Form onSubmit={handleSubmit}>
                                                <Alert variant="info" className="small py-2 mb-3">
                                                    ตรวจพบบัญชีที่เข้าสู่ระบบอยู่: <strong>{currentUser.name}</strong> ({currentUser.email}) —
                                                    ตรวจสอบหน่วยงานและเบอร์โทรศัพท์แล้วกดยืนยันผูกบัญชีได้ทันที
                                                </Alert>

                                                <div className="mb-3">
                                                    <Form.Label className="fw-semibold small mb-1">
                                                        ชื่อ–นามสกุล <span className="text-danger">*</span>
                                                    </Form.Label>
                                                    <Form.Control
                                                        type="text"
                                                        value={data.name}
                                                        onChange={(e) => setData('name', e.target.value)}
                                                        isInvalid={!!errors.name}
                                                        required
                                                    />
                                                    {errors.name && <div className="invalid-feedback d-block">{errors.name}</div>}
                                                </div>

                                                <div className="mb-3">
                                                    <Form.Label className="fw-semibold small mb-1">
                                                        หน่วยงาน / แผนก <span className="text-danger">*</span>
                                                    </Form.Label>
                                                    <ReactSelect
                                                        isSearchable
                                                        classNamePrefix="react-select"
                                                        placeholder="ค้นหาและเลือกหน่วยงาน..."
                                                        options={deptOptions}
                                                        value={deptOptions.find((o) => o.value === data.department_id) || null}
                                                        onChange={(opt) => setData('department_id', opt ? opt.value : '')}
                                                    />
                                                    {errors.department_id && (
                                                        <div className="text-danger small mt-1">{errors.department_id}</div>
                                                    )}
                                                </div>

                                                <div className="mb-4">
                                                    <Form.Label className="fw-semibold small mb-1">
                                                        เบอร์โทรศัพท์ติดต่อ / เบอร์ภายใน <span className="text-danger">*</span>
                                                    </Form.Label>
                                                    <Form.Control
                                                        type="text"
                                                        placeholder="เช่น 08x-xxx-xxxx หรือ ต่อ 1234"
                                                        value={data.phone}
                                                        onChange={(e) => setData('phone', e.target.value)}
                                                        isInvalid={!!errors.phone}
                                                        required
                                                    />
                                                    {errors.phone && <div className="invalid-feedback d-block">{errors.phone}</div>}
                                                </div>

                                                <div className="d-grid">
                                                    <Button
                                                        type="submit"
                                                        variant="success"
                                                        size="lg"
                                                        disabled={processing}
                                                        className="fw-bold d-inline-flex align-items-center justify-content-center gap-2"
                                                    >
                                                        {processing ? (
                                                            <Spinner size="sm" animation="border" />
                                                        ) : (
                                                            <IconifyIcon icon="tabler:link" className="fs-20" />
                                                        )}
                                                        <span>ยืนยันลงทะเบียนและผูกบัญชี LINE OA</span>
                                                    </Button>
                                                </div>
                                            </Form>
                                        ) : (
                                            /* กรณีสแกนจากมือถือที่ยังไม่ได้ Login */
                                            <div>
                                                <Nav variant="pills" className="nav-justified bg-light p-1 rounded-3 mb-3">
                                                    <Nav.Item>
                                                        <Nav.Link
                                                            active={tabMode === 'new_register'}
                                                            onClick={() => switchMode('new_register')}
                                                            className="small fw-semibold py-2 cursor-pointer"
                                                        >
                                                            ลงทะเบียนผู้ใช้งานใหม่
                                                        </Nav.Link>
                                                    </Nav.Item>
                                                    <Nav.Item>
                                                        <Nav.Link
                                                            active={tabMode === 'existing_login'}
                                                            onClick={() => switchMode('existing_login')}
                                                            className="small fw-semibold py-2 cursor-pointer"
                                                        >
                                                            มีบัญชี HOS-info แล้ว
                                                        </Nav.Link>
                                                    </Nav.Item>
                                                </Nav>

                                                <Form onSubmit={handleSubmit}>
                                                    {tabMode === 'new_register' ? (
                                                        <>
                                                            <div className="mb-3">
                                                                <Form.Label className="fw-semibold small mb-1">
                                                                    ชื่อ–นามสกุลจริง <span className="text-danger">*</span>
                                                                </Form.Label>
                                                                <Form.Control
                                                                    type="text"
                                                                    placeholder="ระบุคำนำหน้า ชื่อ-นามสกุล"
                                                                    value={data.name}
                                                                    onChange={(e) => setData('name', e.target.value)}
                                                                    isInvalid={!!errors.name}
                                                                    required
                                                                />
                                                                {errors.name && <div className="invalid-feedback d-block">{errors.name}</div>}
                                                            </div>

                                                            <div className="mb-3">
                                                                <Form.Label className="fw-semibold small mb-1">
                                                                    หน่วยงาน / แผนก <span className="text-danger">*</span>
                                                                </Form.Label>
                                                                <ReactSelect
                                                                    isSearchable
                                                                    classNamePrefix="react-select"
                                                                    placeholder="ค้นหาและเลือกหน่วยงาน..."
                                                                    options={deptOptions}
                                                                    value={deptOptions.find((o) => o.value === data.department_id) || null}
                                                                    onChange={(opt) => setData('department_id', opt ? opt.value : '')}
                                                                />
                                                                {errors.department_id && (
                                                                    <div className="text-danger small mt-1">{errors.department_id}</div>
                                                                )}
                                                            </div>

                                                            <div className="mb-3">
                                                                <Form.Label className="fw-semibold small mb-1">
                                                                    เบอร์โทรศัพท์ติดต่อ <span className="text-danger">*</span>
                                                                </Form.Label>
                                                                <InputGroup>
                                                                    <InputGroup.Text>
                                                                        <IconifyIcon icon="tabler:phone" />
                                                                    </InputGroup.Text>
                                                                    <Form.Control
                                                                        type="text"
                                                                        placeholder="08x-xxx-xxxx หรือเบอร์ภายใน"
                                                                        value={data.phone}
                                                                        onChange={(e) => setData('phone', e.target.value)}
                                                                        isInvalid={!!errors.phone}
                                                                        required
                                                                    />
                                                                </InputGroup>
                                                                {errors.phone && <div className="invalid-feedback d-block">{errors.phone}</div>}
                                                            </div>

                                                            <div className="mb-3">
                                                                <Form.Label className="fw-semibold small mb-1">
                                                                    อีเมล (ใช้เข้าสู่ระบบครั้งถัดไป) <span className="text-danger">*</span>
                                                                </Form.Label>
                                                                <Form.Control
                                                                    type="email"
                                                                    placeholder="name@example.com"
                                                                    value={data.email}
                                                                    onChange={(e) => setData('email', e.target.value)}
                                                                    isInvalid={!!errors.email}
                                                                    required
                                                                />
                                                                {errors.email && <div className="invalid-feedback d-block">{errors.email}</div>}
                                                            </div>

                                                            <div className="mb-4">
                                                                <Form.Label className="fw-semibold small mb-1">
                                                                    ตั้งรหัสผ่าน (อย่างน้อย 6 ตัวอักษร) <span className="text-danger">*</span>
                                                                </Form.Label>
                                                                <Form.Control
                                                                    type="password"
                                                                    placeholder="••••••"
                                                                    value={data.password}
                                                                    onChange={(e) => setData('password', e.target.value)}
                                                                    isInvalid={!!errors.password}
                                                                    required
                                                                />
                                                                {errors.password && (
                                                                    <div className="invalid-feedback d-block">{errors.password}</div>
                                                                )}
                                                            </div>

                                                            <div className="d-grid">
                                                                <Button
                                                                    type="submit"
                                                                    variant="success"
                                                                    size="lg"
                                                                    disabled={processing}
                                                                    className="fw-bold"
                                                                >
                                                                    {processing ? (
                                                                        <Spinner size="sm" animation="border" className="me-2" />
                                                                    ) : null}
                                                                    ลงทะเบียนและผูกบัญชี LINE OA
                                                                </Button>
                                                            </div>
                                                        </>
                                                    ) : (
                                                        <>
                                                            <div className="d-grid gap-2 mb-3">
                                                                <a
                                                                    href="/auth/moph/redirect"
                                                                    className="btn btn-outline-primary fw-semibold d-inline-flex align-items-center justify-content-center gap-2"
                                                                >
                                                                    <IconifyIcon icon="tabler:shield-check" className="fs-18" />
                                                                    ยืนยันตัวตนด้วย MOPH Provider ID
                                                                </a>
                                                                <a
                                                                    href="/auth/thaid/redirect"
                                                                    className="btn btn-outline-dark fw-semibold d-inline-flex align-items-center justify-content-center gap-2"
                                                                >
                                                                    <IconifyIcon icon="tabler:id" className="fs-18" />
                                                                    ยืนยันตัวตนด้วยแอปพลิเคชัน ThaiD
                                                                </a>
                                                            </div>

                                                            <div className="text-center text-muted small my-2">— หรือเข้าสู่ระบบด้วยอีเมล —</div>

                                                            <div className="mb-3">
                                                                <Form.Label className="fw-semibold small mb-1">อีเมลผู้ใช้งาน</Form.Label>
                                                                <Form.Control
                                                                    type="email"
                                                                    placeholder="ระบุอีเมลบัญชี HOS-info เดิม"
                                                                    value={data.email}
                                                                    onChange={(e) => setData('email', e.target.value)}
                                                                    isInvalid={!!errors.email}
                                                                    required
                                                                />
                                                                {errors.email && <div className="invalid-feedback d-block">{errors.email}</div>}
                                                            </div>

                                                            <div className="mb-3">
                                                                <Form.Label className="fw-semibold small mb-1">รหัสผ่าน</Form.Label>
                                                                <Form.Control
                                                                    type="password"
                                                                    placeholder="ระบุรหัสผ่าน"
                                                                    value={data.password}
                                                                    onChange={(e) => setData('password', e.target.value)}
                                                                    isInvalid={!!errors.password}
                                                                    required
                                                                />
                                                            </div>

                                                            <div className="mb-4">
                                                                <Form.Label className="fw-semibold small mb-1">
                                                                    เบอร์โทรศัพท์ติดต่อ (อัปเดตเพิ่มเติม)
                                                                </Form.Label>
                                                                <Form.Control
                                                                    type="text"
                                                                    placeholder="เช่น 08x-xxx-xxxx หรือเบอร์ภายใน"
                                                                    value={data.phone}
                                                                    onChange={(e) => setData('phone', e.target.value)}
                                                                />
                                                            </div>

                                                            <div className="d-grid">
                                                                <Button
                                                                    type="submit"
                                                                    variant="success"
                                                                    size="lg"
                                                                    disabled={processing}
                                                                    className="fw-bold"
                                                                >
                                                                    {processing ? (
                                                                        <Spinner size="sm" animation="border" className="me-2" />
                                                                    ) : null}
                                                                    เข้าสู่ระบบและผูกบัญชี LINE OA
                                                                </Button>
                                                            </div>
                                                        </>
                                                    )}
                                                </Form>
                                            </div>
                                        )}
                                    </div>
                                )}

                                <div className="text-center mt-3 pt-3 border-top">
                                    <Link href="/users/profile" className="small text-muted text-decoration-none">
                                        ← ไปยังหน้าข้อมูลส่วนตัวสมาชิก HOS-info
                                    </Link>
                                </div>
                            </CardBody>
                        </Card>
                    </Col>
                </Row>
            </Container>
        </div>
    );
};

export default LineOaRegisterPage;
