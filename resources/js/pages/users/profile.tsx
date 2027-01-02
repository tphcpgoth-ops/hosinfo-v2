import React, { useEffect, useRef, useState } from 'react';
import PageTitle from '@/components/PageTitle';
import IconifyIcon from '@/components/wrappers/IconifyIcon';
import MainLayout from '@/layouts/MainLayout';
import { Card, CardBody, CardTitle, Col, Row, Button, Badge, Spinner, Alert } from 'react-bootstrap';
import { Link, router, usePage } from '@inertiajs/react';
import axios from 'axios';
import Swal from 'sweetalert2';
import avatar1 from '@/images/users/avatar-2.jpg';
import SignatureManagerCard from '@/components/SignatureManagerCard';

interface User {
    id: number;
    name: string;
    email: string;
    phone?: string | null;
    role: string;
    avatar?: string;
    signature_image?: string | null;
    signature_url?: string | null;
    line_user_id?: string | null;
    line_display_name?: string | null;
    line_picture_url?: string | null;
    line_linked_at?: string | null;
    department?: {
        dp_name: string;
    };
    created_at: string;
}

interface Props {
    user: User;
    lineConfig?: {
        oa_configured: boolean;
        login_configured?: boolean;
        add_friend_url: string;
        bot_basic_id: string;
    };
}

const ProfilePage = ({ user, lineConfig }: Props) => {
    const fileInputRef = useRef<HTMLInputElement>(null);
    const [uploading, setUploading] = useState(false);

    // State สำหรับผูกบัญชี LINE OA ผ่าน LINE Login OAuth & สแกน QR ข้ามอุปกรณ์ (ไม่ต้องใช้ Webhook)
    const [isLinked, setIsLinked] = useState<boolean>(Boolean(user.line_user_id));
    const [lineDisplayName, setLineDisplayName] = useState<string | null>(user.line_display_name || null);
    const [linePictureUrl, setLinePictureUrl] = useState<string | null>(user.line_picture_url || null);
    const [showQrBox, setShowQrBox] = useState<boolean>(false);
    const [loadingQr, setLoadingQr] = useState<boolean>(false);
    const [qrTargetUrl, setQrTargetUrl] = useState<string>('');
    const [loginConfigured, setLoginConfigured] = useState<boolean>(Boolean(lineConfig?.login_configured));
    const [botBasicId, setBotBasicId] = useState<string>(lineConfig?.bot_basic_id || '');

    const { auth } = usePage().props as any;
    const isLineLogin = auth?.loginProvider === 'line';
    const webAvatarUrl = user.avatar ? `/storage/${user.avatar}` : avatar1;
    const avatarUrl = isLineLogin && linePictureUrl ? linePictureUrl : webAvatarUrl;

    useEffect(() => {
        setIsLinked(Boolean(user.line_user_id));
        setLineDisplayName(user.line_display_name || null);
        setLinePictureUrl(user.line_picture_url || null);
    }, [user]);

    // หากเข้ามาด้วยลิงก์ /users/profile#line-oa ให้เปิดกล่องสแกน QR อัตโนมัติ (ถ้ายังไม่ผูกและตั้งค่า LINE Login แล้ว)
    useEffect(() => {
        if (typeof window !== 'undefined' && window.location.hash === '#line-oa' && !user.line_user_id && lineConfig?.login_configured) {
            handleGenerateQr();
        }
    }, []);

    const handleGenerateQr = async () => {
        setShowQrBox(true);
        setLoadingQr(true);
        try {
            const res = await axios.post('/users/line/generate-qr');
            setQrTargetUrl(res.data?.pair_qr_url || '');
            setLoginConfigured(Boolean(res.data?.login_configured));
            setBotBasicId(res.data?.bot_basic_id || lineConfig?.bot_basic_id || '');
        } catch {
            Swal.fire({ icon: 'error', title: 'ไม่สามารถสร้าง QR Code ได้' });
        } finally {
            setLoadingQr(false);
        }
    };

    // ตรวจสอบแบบ Real-time ขณะเปิดแสดง QR Code รอการสแกนจากมือถือ
    useEffect(() => {
        if (!showQrBox || isLinked || !qrTargetUrl) return;

        const timer = setInterval(async () => {
            try {
                const res = await axios.get('/users/line/check-status');
                if (res.data?.linked) {
                    setIsLinked(true);
                    setLineDisplayName(res.data.line_display_name || 'LINE User');
                    setLinePictureUrl(res.data.line_picture_url || null);
                    setShowQrBox(false);
                    clearInterval(timer);
                    Swal.fire({
                        icon: 'success',
                        title: 'ผูกบัญชี LINE OA สำเร็จ!',
                        text: `เชื่อมต่อกับบัญชี LINE "${res.data.line_display_name || 'LINE'}" เรียบร้อยแล้ว`,
                        timer: 2000,
                        showConfirmButton: false,
                    });
                    router.reload();
                }
            } catch {
                // ignore network hiccup
            }
        }, 3500);

        return () => clearInterval(timer);
    }, [showQrBox, isLinked, qrTargetUrl]);

    const handleUnlinkLine = () => {
        Swal.fire({
            title: 'ยกเลิกการผูกบัญชี LINE OA?',
            text: 'บัญชีสมาชิกของคุณจะไม่ได้รับการแจ้งเตือนผ่านทาง LINE จนกว่าจะสแกนผูกใหม่อีกครั้ง',
            icon: 'warning',
            showCancelButton: true,
            confirmButtonColor: '#d33',
            confirmButtonText: 'ยืนยันยกเลิกการผูก',
            cancelButtonText: 'ปิด',
        }).then((result) => {
            if (result.isConfirmed) {
                router.post(
                    '/users/line/unlink',
                    {},
                    {
                        preserveScroll: true,
                        onSuccess: () => {
                            setIsLinked(false);
                            setQrTargetUrl('');
                            Swal.fire({ icon: 'success', title: 'ยกเลิกการผูก LINE OA แล้ว', timer: 1400, showConfirmButton: false });
                        },
                    }
                );
            }
        });
    };

    const handleAvatarClick = () => {
        fileInputRef.current?.click();
    };

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        setUploading(true);
        router.post(
            route('users.avatar'),
            { avatar: file },
            {
                forceFormData: true,
                onFinish: () => setUploading(false),
            }
        );
    };

    const qrImageSrc = qrTargetUrl
        ? `https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(qrTargetUrl)}`
        : '';

    return (
        <MainLayout>
            <PageTitle title="ข้อมูลส่วนตัว" subTitle="ระบบสมาชิกผู้ใช้งาน" />

            <Row>
                <Col xl={4} lg={12}>
                    {/* Profile Summary Card */}
                    <Card className="shadow-sm border-0 mb-3">
                        <CardBody>
                            <div
                                className="dr-profile-bg rounded-top position-relative mx-n3 mt-n3"
                                style={{ height: '100px', backgroundColor: '#4a6cf7' }}
                            >
                                <div
                                    className="position-absolute top-100 start-50 translate-middle"
                                    style={{ cursor: 'pointer' }}
                                    onClick={handleAvatarClick}
                                    title="คลิกเพื่อเปลี่ยนรูปโปรไฟล์"
                                >
                                    <img
                                        src={avatarUrl}
                                        onError={(e) => {
                                            if (e.currentTarget.src !== webAvatarUrl) {
                                                e.currentTarget.src = webAvatarUrl;
                                            }
                                        }}
                                        alt="avatar"
                                        className="border border-light border-3 rounded-circle"
                                        height={100}
                                        width={100}
                                        style={{ objectFit: 'cover' }}
                                    />
                                    <div
                                        className="position-absolute bottom-0 end-0 bg-primary text-white rounded-circle d-flex align-items-center justify-content-center shadow"
                                        style={{ width: '30px', height: '30px' }}
                                    >
                                        <IconifyIcon icon="tabler:camera" className="fs-14" />
                                    </div>
                                </div>
                                <input
                                    type="file"
                                    ref={fileInputRef}
                                    className="d-none"
                                    accept="image/jpeg,image/png,image/jpg,image/gif,image/webp"
                                    onChange={handleFileChange}
                                />
                            </div>
                            <div className="mt-4 mb-2 pt-3 text-center">
                                <p className="mb-1 fs-18 fw-semibold text-dark">{user.name}</p>
                                <p className="mb-2 fw-medium text-muted">บทบาท: {user.role.toUpperCase()}</p>
                                <div className="d-flex flex-wrap justify-content-center gap-1">
                                    <Badge bg={isLinked ? 'success-subtle' : 'secondary-subtle'} className={isLinked ? 'text-success border border-success-subtle' : 'text-muted'}>
                                        <IconifyIcon icon="tabler:brand-line" className="me-1" />
                                        {isLinked ? `ผูก LINE แล้ว (${lineDisplayName || 'LINE'})` : 'ยังไม่ได้ผูกบัญชี LINE OA'}
                                    </Badge>
                                    <Badge bg={user.signature_url ? 'primary-subtle' : 'secondary-subtle'} className={user.signature_url ? 'text-primary border border-primary-subtle' : 'text-muted'}>
                                        <IconifyIcon icon="tabler:signature" className="me-1" />
                                        {user.signature_url ? 'มีลายเซ็นแล้ว' : 'ยังไม่มีลายเซ็น'}
                                    </Badge>
                                </div>
                                {uploading && (
                                    <p className="text-primary small mt-1">
                                        <IconifyIcon icon="svg-spinners:180-ring-with-halves" className="me-1" />
                                        กำลังอัปโหลด...
                                    </p>
                                )}
                            </div>

                            <hr className="my-3 border-dashed" />

                            <CardTitle as={'h5'} className="fw-semibold">
                                เกี่ยวกับสมาชิก :
                            </CardTitle>
                            <p className="mt-2 text-muted small">
                                ยินดีต้อนรับสู่ระบบ HOS-info ข้อมูลสมาชิกของคุณใช้สำหรับกำหนดสิทธิ์การเข้าถึงเมนู รายงาน ระบบงานโสตศิลป์
                                และการรับแจ้งเตือนผ่าน LINE Official Account
                            </p>

                            <div className="mt-3">
                                <h6 className="fw-semibold mb-2">สิทธิ์การเข้าถึง :</h6>
                                <div className="d-flex flex-wrap gap-1">
                                    <Badge bg="soft-primary" className="text-primary rounded-pill px-2 py-1">
                                        ดูตัวชี้วัด
                                    </Badge>
                                    <Badge bg="soft-success" className="text-success rounded-pill px-2 py-1">
                                        ดูรายงาน
                                    </Badge>
                                    <Badge bg="soft-info" className="text-info rounded-pill px-2 py-1">
                                        ระบบงานโสตศิลป์
                                    </Badge>
                                    {user.role === 'admin' && (
                                        <Badge bg="soft-danger" className="text-danger rounded-pill px-2 py-1">
                                            จัดการระบบ
                                        </Badge>
                                    )}
                                </div>
                            </div>
                        </CardBody>
                        <Card.Footer className="bg-light-subtle d-flex gap-2">
                            <Link
                                href={route('users.edit', user.id)}
                                className="btn btn-primary w-100 d-flex align-items-center justify-content-center gap-1"
                            >
                                <IconifyIcon icon="tabler:edit" className="fs-18" /> แก้ไขข้อมูลส่วนตัว / รหัสผ่าน
                            </Link>
                        </Card.Footer>
                    </Card>
                </Col>

                <Col xl={8} lg={12}>
                    {/* ── ส่วนผูกบัญชี LINE Official Account ของสมาชิก (User LINE OA Binding) ── */}
                    <Card id="line-oa" className="shadow-sm border-success border mb-3">
                        <Card.Header
                            className="py-3 d-flex flex-wrap align-items-center justify-content-between gap-2"
                            style={{ backgroundColor: '#06C755', color: '#fff' }}
                        >
                            <div className="d-flex align-items-center gap-2">
                                <IconifyIcon icon="tabler:brand-line" className="fs-24" />
                                <h5 className="mb-0 fw-bold text-white">การผูกบัญชี LINE Official Account (LINE OA)</h5>
                            </div>
                            <Badge bg="light" text="dark" className="px-2 py-1">
                                {isLinked ? 'เชื่อมต่อแล้ว' : 'ยังไม่เชื่อมต่อ'}
                            </Badge>
                        </Card.Header>

                        <CardBody>
                            {isLinked ? (
                                <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 p-3 rounded-3 bg-success-subtle border border-success-subtle">
                                    <div className="d-flex align-items-center gap-3">
                                        {linePictureUrl ? (
                                            <img
                                                src={linePictureUrl}
                                                alt={lineDisplayName || 'LINE'}
                                                width={56}
                                                height={56}
                                                className="rounded-circle border border-2 border-white shadow-xs"
                                            />
                                        ) : (
                                            <div
                                                className="rounded-circle bg-success text-white d-flex align-items-center justify-content-center"
                                                style={{ width: '56px', height: '56px' }}
                                            >
                                                <IconifyIcon icon="tabler:brand-line" className="fs-28" />
                                            </div>
                                        )}
                                        <div>
                                            <div className="small text-success fw-semibold">บัญชี LINE ที่ผูกกับสมาชิกนี้</div>
                                            <div className="fw-bold text-dark fs-17">{lineDisplayName || 'เชื่อมต่อ LINE OA แล้ว'}</div>
                                            {user.line_linked_at && (
                                                <div className="small text-muted">
                                                    เชื่อมต่อเมื่อ:{' '}
                                                    {new Date(user.line_linked_at).toLocaleDateString('th-TH', {
                                                        year: 'numeric',
                                                        month: 'short',
                                                        day: 'numeric',
                                                        hour: '2-digit',
                                                        minute: '2-digit',
                                                    })}
                                                </div>
                                            )}
                                        </div>
                                    </div>

                                    <Button variant="outline-danger" size="sm" onClick={handleUnlinkLine}>
                                        <IconifyIcon icon="tabler:unlink" className="me-1" />
                                        ยกเลิกการผูกบัญชี LINE
                                    </Button>
                                </div>
                            ) : (
                                <div>
                                    {!loginConfigured && !lineConfig?.login_configured && (
                                        <Alert variant="warning" className="small py-2 mb-3">
                                            <IconifyIcon icon="tabler:alert-circle" className="me-1" />
                                            ผู้ดูแลระบบยังไม่ได้ตั้งค่า <strong>LINE Login Channel ID / Secret</strong> ในเมนู{' '}
                                            <Link href="/users/line-oa-settings" className="fw-bold text-dark">
                                                ตั้งค่า LINE OA สมาชิก
                                            </Link>
                                        </Alert>
                                    )}

                                    <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-2">
                                        <div className="text-dark small" style={{ maxWidth: '520px' }}>
                                            ผูกบัญชีสมาชิก HOS-info ของท่านเข้ากับ <strong>LINE Official Account</strong> ผ่านระบบ{' '}
                                            <strong>LINE Login (ไม่ต้องใช้ Webhook)</strong>{' '}
                                            เพื่อรับการแจ้งเตือนสถานะงาน การรับงาน และการส่งมอบงานผ่านแชท LINE อัตโนมัติ
                                        </div>
                                        <div className="d-flex flex-wrap gap-2">
                                            <a
                                                href="/auth/line/redirect?intent=link"
                                                className="btn btn-success fw-semibold d-inline-flex align-items-center gap-2 shadow-xs"
                                            >
                                                <IconifyIcon icon="tabler:brand-line" className="fs-18" />
                                                <span>ผูกบัญชีด้วย LINE ทันที</span>
                                            </a>
                                            <Button
                                                variant={showQrBox ? 'outline-secondary' : 'outline-success'}
                                                onClick={() => (showQrBox ? setShowQrBox(false) : handleGenerateQr())}
                                                className="fw-semibold d-inline-flex align-items-center gap-2"
                                            >
                                                <IconifyIcon icon="tabler:qrcode" className="fs-18" />
                                                <span>{showQrBox ? 'ซ่อน QR Code' : 'สแกน QR ด้วยมือถือ'}</span>
                                            </Button>
                                        </div>
                                    </div>

                                    {showQrBox && (
                                        <div className="mt-3 p-4 rounded-3 border border-2 border-success bg-light text-center">
                                            <h6 className="fw-bold text-dark mb-1">
                                                ใช้กล้องมือถือหรือแอป LINE สแกน QR Code เพื่อยืนยันผูกกับบัญชีนี้
                                            </h6>
                                            <div className="small text-muted mb-3">
                                                เมื่อสแกนแล้ว มือถือจะเปิดหน้า <strong>LINE Login</strong> ให้กดปุ่ม{' '}
                                                <strong>"อนุญาต (Allow)"</strong> และกดติดตาม LINE OA — ระบบจะผูกเข้ากับบัญชี{' '}
                                                <strong>{user.name}</strong> ทันทีโดยไม่ผ่าน Webhook
                                            </div>

                                            {loadingQr ? (
                                                <div className="py-4">
                                                    <Spinner animation="border" variant="success" />
                                                </div>
                                            ) : (
                                                <div className="d-inline-block p-3 bg-white rounded-3 border shadow-xs mb-3">
                                                    {qrImageSrc && (
                                                        <img
                                                            src={qrImageSrc}
                                                            alt="QR ผูกบัญชี LINE Login"
                                                            width={210}
                                                            height={210}
                                                            className="d-block mx-auto"
                                                        />
                                                    )}
                                                    {botBasicId && (
                                                        <Badge bg="success-subtle" className="text-success mt-2">
                                                            LINE OA: {botBasicId}
                                                        </Badge>
                                                    )}
                                                </div>
                                            )}

                                            <div className="d-flex justify-content-center gap-2 mb-2">
                                                <Button variant="outline-success" size="sm" onClick={handleGenerateQr}>
                                                    <IconifyIcon icon="tabler:refresh" className="me-1" />
                                                    สร้าง QR Code ใหม่
                                                </Button>
                                            </div>

                                            <div className="small text-muted d-flex align-items-center justify-content-center gap-2 mt-2">
                                                <Spinner animation="grow" size="sm" variant="success" />
                                                <span>หน้านี้กำลังรอรับผลการยืนยัน LINE Login จากมือถือของคุณอัตโนมัติ (อายุ QR 15 นาที)...</span>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}
                        </CardBody>
                    </Card>

                    {/* ── ส่วนบันทึกและจัดการภาพลายเซ็นอิเล็กทรอนิกส์สำหรับเอกสารพิมพ์ ── */}
                    <SignatureManagerCard
                        userId={user.id}
                        userName={user.name}
                        signatureUrl={user.signature_url}
                        isSelf={true}
                    />

                    {/* Detailed Information Card */}
                    <Card className="shadow-sm border-0">
                        <CardBody>
                            <CardTitle as={'h4'} className="mb-3">
                                ข้อมูลพื้นฐานสมาชิก (Personal Information) :
                            </CardTitle>
                            <div className="table-responsive border border-dashed rounded px-3 py-2 bg-light-subtle">
                                <table className="table table-borderless m-0">
                                    <tbody>
                                        <tr>
                                            <td style={{ width: '200px' }}>
                                                <p className="mb-0 text-muted"> ชื่อ-นามสกุล : </p>
                                            </td>
                                            <td className="px-2 text-dark fw-medium fs-15">{user.name}</td>
                                        </tr>
                                        <tr>
                                            <td>
                                                <p className="mb-0 text-muted"> อีเมล : </p>
                                            </td>
                                            <td className="px-2 text-dark fw-medium fs-15">{user.email}</td>
                                        </tr>
                                        <tr>
                                            <td>
                                                <p className="mb-0 text-muted"> เบอร์โทรศัพท์ติดต่อ : </p>
                                            </td>
                                            <td className="px-2 text-dark fw-medium fs-15">{user.phone || 'ยังไม่ได้ระบุ'}</td>
                                        </tr>
                                        <tr>
                                            <td>
                                                <p className="mb-0 text-muted"> หน่วยงาน/แผนก : </p>
                                            </td>
                                            <td className="px-2 text-dark fw-medium fs-15">{user.department?.dp_name || 'ไม่ระบุ'}</td>
                                        </tr>
                                        <tr>
                                            <td>
                                                <p className="mb-0 text-muted"> บทบาทหน้าที่ : </p>
                                            </td>
                                            <td className="px-2">
                                                <Badge bg={user.role === 'admin' ? 'danger' : 'info'} className="fs-12">
                                                    {user.role.toUpperCase()}
                                                </Badge>
                                            </td>
                                        </tr>
                                        <tr>
                                            <td>
                                                <p className="mb-0 text-muted"> วันที่ลงทะเบียน : </p>
                                            </td>
                                            <td className="px-2 text-dark fw-medium fs-15">
                                                {new Date(user.created_at).toLocaleDateString('th-TH', {
                                                    year: 'numeric',
                                                    month: 'long',
                                                    day: 'numeric',
                                                })}
                                            </td>
                                        </tr>
                                    </tbody>
                                </table>
                            </div>

                            <div className="mt-4 p-3 bg-light rounded border border-info border-start-4">
                                <div className="d-flex gap-2">
                                    <IconifyIcon icon="tabler:info-circle" className="text-info fs-20 mt-1" />
                                    <div>
                                        <h6 className="fw-bold mb-1">หมายเหตุระบบสมาชิก</h6>
                                        <p className="mb-0 small text-muted">
                                            หากข้อมูลหน่วยงานหรือบทบาทไม่ถูกต้อง กรุณาติดต่อผู้ดูแลระบบเพื่อดำเนินการแก้ไข
                                        </p>
                                    </div>
                                </div>
                            </div>
                        </CardBody>
                    </Card>
                </Col>
            </Row>
        </MainLayout>
    );
};

export default ProfilePage;
