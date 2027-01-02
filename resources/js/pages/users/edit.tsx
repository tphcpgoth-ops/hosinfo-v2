import PageTitle from '@/components/PageTitle';
import MainLayout from '@/layouts/MainLayout';
import { Link, router, useForm, usePage } from '@inertiajs/react';
import { Button, Card, CardBody, CardHeader, CardTitle, Col, Row, Badge } from 'react-bootstrap';
import IconifyIcon from '@/components/wrappers/IconifyIcon';
import Select from 'react-select';
import Swal from 'sweetalert2';
import { useNotificationContext } from '@/context/useNotificationContext';
import SignatureManagerCard from '@/components/SignatureManagerCard';

interface User {
    id: number;
    name: string;
    email: string;
    phone?: string | null;
    role: string;
    department_id: number | null;
    is_active: boolean;
    signature_image?: string | null;
    signature_url?: string | null;
    line_user_id?: string | null;
    line_display_name?: string | null;
}

interface Props {
    user: User;
    departments: any[];
}

const EditUserPage = ({ user, departments }: Props) => {
    const { auth } = usePage().props as any;
    const isSelf = auth.user?.id === user.id;
    const { showNotification } = useNotificationContext();

    const { data, setData, put, processing, errors } = useForm({
        name: user.name,
        email: user.email,
        phone: user.phone || '',
        role: user.role,
        department_id: user.department_id || '',
        password: '',
        password_confirmation: '',
        is_active: !!user.is_active,
    });

    const deptOptions = departments.map((dept: any) => ({
        value: dept.id,
        label: dept.dp_name,
    }));

    const roleOptions = [
        { value: 'admin', label: 'Admin' },
        { value: 'head', label: 'Head' },
        { value: 'user', label: 'User' },
        { value: 'guest', label: 'Guest' }
    ];

    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        put(route('users.update', user.id), {
            onSuccess: () => {
                showNotification({
                    title: 'สำเร็จ!',
                    message: 'แก้ไขข้อมูลผู้ใช้งานเรียบร้อยแล้ว',
                    variant: 'success',
                    delay: 2000
                });
            }
        });
    };

    return (
        <MainLayout>
            <PageTitle title={isSelf ? "ข้อมูลส่วนตัว" : "แก้ไขผู้ใช้งาน"} subTitle="ระบบจัดการ" />
            <Row className="justify-content-center">
                <Col lg={8}>
                    <Card>
                        <CardHeader className="border-bottom border-dashed">
                            <CardTitle as="h4" className="mb-0">
                                {isSelf ? "ข้อมูลส่วนตัวของฉัน" : `แก้ไขข้อมูลผู้ใช้งาน: ${user.name}`}
                            </CardTitle>
                        </CardHeader>
                        <CardBody>
                            <form onSubmit={submit}>
                                <Row className="g-3">
                                    <Col md={6}>
                                        <label className="form-label">ชื่อ-นามสกุล</label>
                                        <input
                                            type="text"
                                            className={`form-control ${errors.name ? 'is-invalid' : ''}`}
                                            value={data.name}
                                            onChange={(e) => setData('name', e.target.value)}
                                            placeholder="กรอกชื่อ-นามสกุล"
                                        />
                                        {errors.name && <div className="invalid-feedback">{errors.name}</div>}
                                    </Col>

                                    <Col md={6}>
                                        <label className="form-label">เบอร์โทรศัพท์ติดต่อ / เบอร์ภายใน</label>
                                        <input
                                            type="text"
                                            className={`form-control ${(errors as any).phone ? 'is-invalid' : ''}`}
                                            value={data.phone}
                                            onChange={(e) => setData('phone', e.target.value)}
                                            placeholder="เช่น 08x-xxx-xxxx หรือ ต่อ 1234"
                                        />
                                        {(errors as any).phone && <div className="invalid-feedback">{(errors as any).phone}</div>}
                                    </Col>

                                    <Col md={6}>
                                        <label className="form-label">อีเมล</label>
                                        <input
                                            type="email"
                                            className={`form-control ${errors.email ? 'is-invalid' : ''}`}
                                            value={data.email}
                                            onChange={(e) => setData('email', e.target.value)}
                                            placeholder="example@mail.com"
                                        />
                                        {errors.email && <div className="invalid-feedback">{errors.email}</div>}
                                    </Col>

                                    <Col md={6}>
                                        <label className="form-label">หน่วยงาน/แผนก</label>
                                        <Select
                                            classNamePrefix="react-select"
                                            options={deptOptions}
                                            defaultValue={deptOptions.find(opt => opt.value === user.department_id)}
                                            onChange={(opt: any) => setData('department_id', opt ? opt.value : '')}
                                            placeholder="ค้นหาหรือเลือกหน่วยงาน..."
                                            isClearable={!(isSelf && auth.user?.role !== 'admin')}
                                            isDisabled={isSelf && auth.user?.role !== 'admin'}
                                        />
                                        {errors.department_id && <div className="text-danger fs-13 mt-1">{errors.department_id}</div>}
                                    </Col>

                                    <Col md={6}>
                                        <label className="form-label">บทบาท (Role)</label>
                                        <Select
                                            classNamePrefix="react-select"
                                            options={roleOptions}
                                            value={roleOptions.find(opt => opt.value === data.role)}
                                            onChange={(opt: any) => setData('role', opt ? opt.value : 'user')}
                                            placeholder="เลือกบทบาท..."
                                            isDisabled={isSelf && auth.user?.role !== 'admin'}
                                        />
                                        {errors.role && <div className="text-danger fs-13 mt-1">{errors.role}</div>}
                                    </Col>

                                    <Col md={6}>
                                        <label className="form-label d-block">สถานะการใช้งาน</label>
                                        <div className="d-flex align-items-center">
                                            <input
                                                type="checkbox"
                                                id="is_active"
                                                data-switch="success"
                                                checked={data.is_active === true}
                                                onChange={(e) => setData('is_active', e.target.checked)}
                                                disabled={auth.user?.role !== 'admin'}
                                            />
                                            <label htmlFor="is_active" data-on-label="เปิด" data-off-label="ปิด" className="mb-0" />
                                        </div>
                                        {errors.is_active && <div className="text-danger fs-13 mt-1">{errors.is_active}</div>}
                                    </Col>

                                    <Col md={12}>
                                        <div className="p-3 rounded-3 border bg-light-subtle d-flex flex-wrap align-items-center justify-content-between gap-2">
                                            <div className="d-flex align-items-center gap-2">
                                                <IconifyIcon icon="tabler:brand-line" className="fs-24 text-success" />
                                                <div>
                                                    <div className="fw-semibold text-dark small">การผูกบัญชี LINE Official Account (LINE OA)</div>
                                                    {user.line_user_id ? (
                                                        <div className="small text-success">
                                                            เชื่อมต่อแล้วกับ: <strong>{user.line_display_name || 'LINE User'}</strong>
                                                        </div>
                                                    ) : (
                                                        <div className="small text-muted">ยังไม่ได้ผูกบัญชี LINE OA</div>
                                                    )}
                                                </div>
                                            </div>
                                            <div>
                                                {user.line_user_id ? (
                                                    <Button
                                                        type="button"
                                                        size="sm"
                                                        variant="outline-danger"
                                                        onClick={() => {
                                                            Swal.fire({
                                                                title: 'ยกเลิกการผูกบัญชี LINE OA?',
                                                                text: `ต้องการยกเลิกการผูก LINE ของ ${user.name} ใช่หรือไม่?`,
                                                                icon: 'warning',
                                                                showCancelButton: true,
                                                                confirmButtonColor: '#d33',
                                                                confirmButtonText: 'ยืนยันยกเลิกการผูก',
                                                                cancelButtonText: 'ปิด',
                                                            }).then((res) => {
                                                                if (res.isConfirmed) {
                                                                    router.post(`/users/line/unlink/${user.id}`, {}, { preserveScroll: true });
                                                                }
                                                            });
                                                        }}
                                                    >
                                                        ยกเลิกผูก LINE
                                                    </Button>
                                                ) : isSelf ? (
                                                    <Link href="/users/profile#line-oa" className="btn btn-sm btn-success">
                                                        สแกน QR ผูกบัญชี LINE OA
                                                    </Link>
                                                ) : (
                                                    <Badge bg="secondary">ให้ผู้ใช้สแกน QR ผูกในหน้าข้อมูลส่วนตัว</Badge>
                                                )}
                                            </div>
                                        </div>
                                    </Col>

                                    <Col md={12}>
                                        <div className="alert alert-info py-2">
                                            <IconifyIcon icon="tabler:info-circle" className="me-1" />
                                            เว้นว่างรหัสผ่านไว้หากไม่ต้องการเปลี่ยน
                                        </div>
                                    </Col>

                                    <Col md={6}>
                                        <label className="form-label">รหัสผ่านใหม่ (ถ้ามี)</label>
                                        <input
                                            type="password"
                                            className={`form-control ${errors.password ? 'is-invalid' : ''}`}
                                            value={data.password}
                                            onChange={(e) => setData('password', e.target.value)}
                                            placeholder="อย่างน้อย 8 ตัวอักษร"
                                        />
                                        {errors.password && <div className="invalid-feedback">{errors.password}</div>}
                                    </Col>

                                    <Col md={6}>
                                        <label className="form-label">ยืนยันรหัสผ่านใหม่</label>
                                        <input
                                            type="password"
                                            className="form-control"
                                            value={data.password_confirmation}
                                            onChange={(e) => setData('password_confirmation', e.target.value)}
                                            placeholder="กรอกรหัสผ่านอีกครั้ง"
                                        />
                                    </Col>

                                    <Col md={12} className="text-end mt-4">
                                        <Link href={route('users.index')} className="btn btn-light me-2">
                                            ยกเลิก
                                        </Link>
                                        <Button type="submit" variant="primary" disabled={processing}>
                                            <IconifyIcon icon="tabler:device-floppy" className="me-1" />
                                            อัปเดตข้อมูล
                                        </Button>
                                    </Col>
                                </Row>
                            </form>
                        </CardBody>
                    </Card>

                    <div className="mt-3">
                        <SignatureManagerCard
                            userId={user.id}
                            userName={user.name}
                            signatureUrl={user.signature_url}
                            isSelf={isSelf}
                        />
                    </div>
                </Col>
            </Row>
        </MainLayout>
    );
};

export default EditUserPage;
