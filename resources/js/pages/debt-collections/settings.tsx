import React, { useMemo, useState } from 'react';
import MainLayout from '@/layouts/MainLayout';
import PageTitle from '@/components/PageTitle';
import IconifyIcon from '@/components/wrappers/IconifyIcon';
import { Head, Link, useForm } from '@inertiajs/react';
import { Alert, Badge, Button, Card, CardBody, Col, Form, Row } from 'react-bootstrap';
import Select from 'react-select';
import { findSignatureUrlByName } from '@/utils/signatureMatch';
import { buildClientThaiQrPayload, DebtSettings } from './constants';
import { ThaiQrPaymentCard } from './components/VectorQrSvg';

interface SettingsPageProps {
    settings: DebtSettings;
    departments: Array<{ id: number; dp_name: string }>;
    users: Array<{
        id: number;
        name: string;
        role: string;
        department_id: number | null;
        signature_url?: string | null;
    }>;
    isAdmin: boolean;
    hospitalName: string;
}

const DebtCollectionSettingsPage: React.FC<SettingsPageProps> = ({
    settings,
    departments,
    users,
    isAdmin,
}) => {
    const { data, setData, post, processing, errors } = useForm({
        header_emblem_type: settings.header_emblem_type || 'hospital_logo',
        doc_prefix: settings.doc_prefix || 'พจ 0033.301/',
        doc_next_number: settings.doc_next_number || 1,
        hospital_department_name:
            settings.hospital_department_name ||
            'กลุ่มงานการเงินและบัญชี โรงพยาบาลสมเด็จพระยุพราชตะพานหิน',
        hospital_address:
            settings.hospital_address ||
            'ถนนชมฐีระเวช ตำบลตะพานหิน อำเภอตะพานหิน จังหวัดพิจิตร 66110',
        contact_phone: settings.contact_phone || '056-621-355 ต่อ งานการเงินและบัญชี',
        contact_line_id: settings.contact_line_id || '',
        signer_name: settings.signer_name || '',
        signer_position:
            settings.signer_position || 'ผู้อำนวยการโรงพยาบาลสมเด็จพระยุพราชตะพานหิน',
        signer_acting_for: settings.signer_acting_for || '',
        due_days_round_1: settings.due_days_round_1 || 30,
        due_days_round_2: settings.due_days_round_2 || 15,
        due_days_round_3: settings.due_days_round_3 || 15,
        qr_enabled: settings.qr_enabled ?? true,
        qr_mode: settings.qr_mode || 'bill_payment_tag30',
        biller_id: settings.biller_id || '',
        biller_suffix: settings.biller_suffix || '00',
        promptpay_id: settings.promptpay_id || '',
        merchant_name: settings.merchant_name || 'TAPHANHIN CROWN PRINCE',
        bank_name: settings.bank_name || 'ธนาคารกรุงไทย สาขาตะพานหิน',
        bank_account_no: settings.bank_account_no || '',
        bank_account_name:
            settings.bank_account_name || 'เงินบำรุงโรงพยาบาลสมเด็จพระยุพราชตะพานหิน',
        slip_verify_url: settings.slip_verify_url || '',
        allowed_department_ids: settings.allowed_department_ids || [],
        allowed_user_ids: settings.allowed_user_ids || [],
    });

    // ค่าสำหรับจำลองทดสอบสแกน QR ด้วยแอปธนาคารบนมือถือ
    const [testAmount, setTestAmount] = useState<string>('1.00');
    const [testRef1, setTestRef1] = useState<string>('000256972');
    const [testRef2, setTestRef2] = useState<string>('69120001');

    const liveQrPreview = useMemo(() => {
        return buildClientThaiQrPayload({
            qr_mode: data.qr_mode,
            biller_id: data.biller_id,
            biller_suffix: data.biller_suffix,
            promptpay_id: data.promptpay_id,
            ref1: testRef1,
            ref2: testRef2,
            amount: parseFloat(testAmount) || 0,
            merchant_name: data.merchant_name,
        });
    }, [
        data.qr_mode,
        data.biller_id,
        data.biller_suffix,
        data.promptpay_id,
        data.merchant_name,
        testAmount,
        testRef1,
        testRef2,
    ]);

    const deptOptions = useMemo(
        () => departments.map((d) => ({ value: d.id, label: d.dp_name })),
        [departments]
    );
    const userOptions = useMemo(
        () => users.map((u) => ({ value: u.id, label: `${u.name} (${u.role})` })),
        [users]
    );

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        post('/debt-collections/settings', { preserveScroll: true });
    };

    return (
        <MainLayout>
            <Head title="ตั้งค่าระบบติดตามหนี้ & บัญชี Thai QR Payment" />

            <PageTitle
                title="ตั้งค่าระบบหนังสือติดตามหนี้ & บัญชี Thai QR Payment"
                subTitle="กำหนดรูปแบบหนังสือราชการ ผู้ลงนาม รหัส Biller ID / PromptPay และทดสอบสแกน QR ชำระเงิน"
                rightContent={
                    <div className="d-flex flex-wrap gap-2">
                        <Link
                            href="/debt-collections/letters"
                            className="btn btn-outline-primary btn-sm d-inline-flex align-items-center gap-1"
                        >
                            <IconifyIcon icon="tabler:books" className="fs-16" />
                            ทะเบียนคุมหนังสือ
                        </Link>
                        <Link
                            href="/debt-collections"
                            className="btn btn-outline-secondary btn-sm d-inline-flex align-items-center gap-1"
                        >
                            <IconifyIcon icon="tabler:arrow-left" className="fs-16" />
                            กลับหน้าตรวจสอบหนี้
                        </Link>
                    </div>
                }
            />

            <Form onSubmit={handleSubmit}>
                <Row className="g-3">
                    {/* คอลัมน์ซ้าย: ฟอร์มตั้งค่า */}
                    <Col lg={8}>
                        {/* 1. ตั้งค่าบัญชีธนาคารและ QR Code รับชำระเงิน */}
                        <Card className="border-0 shadow-sm mb-3">
                            <CardBody>
                                <div className="d-flex align-items-center justify-content-between mb-3 pb-2 border-bottom">
                                    <div className="d-flex align-items-center gap-2">
                                        <IconifyIcon icon="tabler:qrcode" className="fs-22 text-primary" />
                                        <h5 className="mb-0 fw-bold text-dark">
                                            1. ตั้งค่าบัญชีเงินบำรุงโรงพยาบาล & มาตรฐาน Thai QR Payment
                                        </h5>
                                    </div>
                                    <Form.Check
                                        type="switch"
                                        id="qr-enabled-switch"
                                        label="เปิดแสดง QR ชำระเงินในหนังสือ"
                                        className="fw-semibold"
                                        checked={data.qr_enabled}
                                        onChange={(e) => setData('qr_enabled', e.target.checked)}
                                    />
                                </div>

                                <Row className="g-3">
                                    <Col md={12}>
                                        <Form.Label className="fw-semibold">
                                            รูปแบบมาตรฐาน QR Code (มาตรฐาน EMVCo ธนาคารแห่งประเทศไทย)
                                        </Form.Label>
                                        <div className="d-flex flex-wrap gap-3">
                                            <Form.Check
                                                type="radio"
                                                id="mode-tag30"
                                                name="qr_mode"
                                                label="Thai QR Bill Payment หน่วยงานราชการ (Tag 30 — ระบุ Biller ID 15 หลัก + Ref.1 HN + Ref.2 เลขหนังสือ)"
                                                checked={data.qr_mode === 'bill_payment_tag30'}
                                                onChange={() => setData('qr_mode', 'bill_payment_tag30')}
                                            />
                                            <Form.Check
                                                type="radio"
                                                id="mode-tag29"
                                                name="qr_mode"
                                                label="Thai QR PromptPay มาตรฐาน (Tag 29 — เลขผู้เสียภาษี 13 หลัก / เบอร์โทร 10 หลัก / e-Wallet 15 หลัก)"
                                                checked={data.qr_mode === 'promptpay_tag29'}
                                                onChange={() => setData('qr_mode', 'promptpay_tag29')}
                                            />
                                        </div>
                                    </Col>

                                    {data.qr_mode === 'bill_payment_tag30' ? (
                                        <>
                                            <Col md={8}>
                                                <Form.Label className="fw-semibold">
                                                    รหัส Biller ID ของโรงพยาบาล (15 หลัก หรือเลขผู้เสียภาษี 13 หลัก)
                                                </Form.Label>
                                                <Form.Control
                                                    type="text"
                                                    value={data.biller_id}
                                                    onChange={(e) => setData('biller_id', e.target.value)}
                                                    placeholder="เช่น 0994000XXXXXX00 (จากธนาคารกรุงไทย Corporate / Bill Payment)"
                                                />
                                                <Form.Text className="text-muted">
                                                    หากกรอกเลขประจำตัวผู้เสียภาษี 13 หลัก ระบบจะต่อท้ายด้วยรหัส Suffix ด้านขวาให้ครบ 15 หลักอัตโนมัติ
                                                </Form.Text>
                                            </Col>
                                            <Col md={4}>
                                                <Form.Label className="fw-semibold">Suffix (2 หลัก)</Form.Label>
                                                <Form.Control
                                                    type="text"
                                                    maxLength={2}
                                                    value={data.biller_suffix}
                                                    onChange={(e) => setData('biller_suffix', e.target.value)}
                                                    placeholder="00"
                                                />
                                            </Col>
                                        </>
                                    ) : (
                                        <Col md={12}>
                                            <Form.Label className="fw-semibold">
                                                หมายเลข PromptPay ของบัญชีโรงพยาบาล (10, 13 หรือ 15 หลัก)
                                            </Form.Label>
                                            <Form.Control
                                                type="text"
                                                value={data.promptpay_id}
                                                onChange={(e) => setData('promptpay_id', e.target.value)}
                                                placeholder="ระบุเลขประจำตัวผู้เสียภาษี 13 หลัก, เบอร์โทรศัพท์ 10 หลัก หรือ e-Wallet 15 หลัก"
                                            />
                                        </Col>
                                    )}

                                    <Col md={6}>
                                        <Form.Label className="fw-semibold">ชื่อธนาคาร / สาขา (แสดงในหนังสือ)</Form.Label>
                                        <Form.Control
                                            type="text"
                                            value={data.bank_name}
                                            onChange={(e) => setData('bank_name', e.target.value)}
                                            placeholder="เช่น ธนาคารกรุงไทย สาขาตะพานหิน"
                                        />
                                    </Col>
                                    <Col md={6}>
                                        <Form.Label className="fw-semibold">เลขที่บัญชีเงินบำรุงโรงพยาบาล</Form.Label>
                                        <Form.Control
                                            type="text"
                                            value={data.bank_account_no}
                                            onChange={(e) => setData('bank_account_no', e.target.value)}
                                            placeholder="เช่น 610-X-XXXXX-X"
                                        />
                                    </Col>

                                    <Col md={6}>
                                        <Form.Label className="fw-semibold">ชื่อบัญชีทางการ (ภาษาไทย แสดงใต้ QR)</Form.Label>
                                        <Form.Control
                                            type="text"
                                            value={data.bank_account_name}
                                            onChange={(e) => setData('bank_account_name', e.target.value)}
                                            placeholder="เช่น เงินบำรุงโรงพยาบาลสมเด็จพระยุพราชตะพานหิน"
                                        />
                                    </Col>
                                    <Col md={6}>
                                        <Form.Label className="fw-semibold">
                                            Merchant Name (ภาษาอังกฤษ A-Z ไม่เกิน 25 ตัวอักษร)
                                        </Form.Label>
                                        <Form.Control
                                            type="text"
                                            maxLength={25}
                                            value={data.merchant_name}
                                            onChange={(e) => setData('merchant_name', e.target.value)}
                                            placeholder="TAPHANHIN CROWN PRINCE"
                                        />
                                    </Col>

                                    <Col md={12}>
                                        <Form.Label className="fw-semibold">
                                            ลิงก์แจ้งสลิปการโอนเงิน / ลิงก์เพิ่มเพื่อน LINE การเงิน (ไม่บังคับ — หากระบุจะสร้าง Mini-QR แจ้งสลิปแนบให้ด้วย)
                                        </Form.Label>
                                        <Form.Control
                                            type="text"
                                            value={data.slip_verify_url}
                                            onChange={(e) => setData('slip_verify_url', e.target.value)}
                                            placeholder="เช่น https://line.me/R/ti/p/@..."
                                        />
                                    </Col>
                                </Row>
                            </CardBody>
                        </Card>

                        {/* 2. ตั้งค่ารูปแบบหนังสือราชการและผู้ลงนาม */}
                        <Card className="border-0 shadow-sm mb-3">
                            <CardBody>
                                <div className="d-flex align-items-center gap-2 mb-3 pb-2 border-bottom">
                                    <IconifyIcon icon="tabler:file-certificate" className="fs-22 text-primary" />
                                    <h5 className="mb-0 fw-bold text-dark">
                                        2. ตั้งค่าหัวหนังสือราชการ เลขทะเบียนหนังสือ และผู้ลงนาม
                                    </h5>
                                </div>

                                <Row className="g-3">
                                    <Col md={4}>
                                        <Form.Label className="fw-semibold">ตราสัญลักษณ์หัวหนังสือ</Form.Label>
                                        <Form.Select
                                            value={data.header_emblem_type}
                                            onChange={(e) =>
                                                setData(
                                                    'header_emblem_type',
                                                    e.target.value as 'garuda' | 'hospital_logo' | 'none'
                                                )
                                            }
                                        >
                                            <option value="hospital_logo">ตราสัญลักษณ์ รพร.ตะพานหิน</option>
                                            <option value="garuda">ตราครุฑราชการ (หนังสือภายนอก)</option>
                                            <option value="none">ไม่แสดงตราสัญลักษณ์</option>
                                        </Form.Select>
                                    </Col>
                                    <Col md={4}>
                                        <Form.Label className="fw-semibold">เลขที่หนังสือส่วนต้น (Prefix)</Form.Label>
                                        <Form.Control
                                            type="text"
                                            value={data.doc_prefix}
                                            onChange={(e) => setData('doc_prefix', e.target.value)}
                                            isInvalid={!!errors.doc_prefix}
                                        />
                                    </Col>
                                    <Col md={4}>
                                        <Form.Label className="fw-semibold">เลขรันหนังสือลำดับถัดไป</Form.Label>
                                        <Form.Control
                                            type="number"
                                            min={1}
                                            value={data.doc_next_number}
                                            onChange={(e) =>
                                                setData('doc_next_number', parseInt(e.target.value, 10) || 1)
                                            }
                                        />
                                    </Col>

                                    <Col md={12}>
                                        <Form.Label className="fw-semibold">ชื่อส่วนราชการเจ้าของเรื่อง</Form.Label>
                                        <Form.Control
                                            type="text"
                                            value={data.hospital_department_name}
                                            onChange={(e) => setData('hospital_department_name', e.target.value)}
                                        />
                                    </Col>
                                    <Col md={12}>
                                        <Form.Label className="fw-semibold">ที่ตั้งส่วนราชการ (แสดงมุมขวาบนและหน้าซองผู้ส่ง)</Form.Label>
                                        <Form.Control
                                            type="text"
                                            value={data.hospital_address}
                                            onChange={(e) => setData('hospital_address', e.target.value)}
                                        />
                                    </Col>

                                    <Col md={6}>
                                        <Form.Label className="fw-semibold">เบอร์โทรศัพท์ติดต่อเจ้าหน้าที่การเงิน</Form.Label>
                                        <Form.Control
                                            type="text"
                                            value={data.contact_phone}
                                            onChange={(e) => setData('contact_phone', e.target.value)}
                                        />
                                    </Col>
                                    <Col md={6}>
                                        <Form.Label className="fw-semibold">LINE ID / ช่องทางติดต่อส่งหลักฐานโอนเงิน</Form.Label>
                                        <Form.Control
                                            type="text"
                                            value={data.contact_line_id}
                                            onChange={(e) => setData('contact_line_id', e.target.value)}
                                            placeholder="เช่น @tphcp-finance หรือเบอร์โทรผูก LINE"
                                        />
                                    </Col>

                                    <Col md={4}>
                                        <Form.Label className="fw-semibold">ชื่อ-สกุล ผู้ลงนามในหนังสือ</Form.Label>
                                        <Form.Control
                                            type="text"
                                            list="debt-settings-signers"
                                            value={data.signer_name}
                                            onChange={(e) => setData('signer_name', e.target.value)}
                                            placeholder="เว้นว่างเพื่อให้แสดงเส้นประกรอกเองได้"
                                        />
                                        <datalist id="debt-settings-signers">
                                            {users.map((u) => (
                                                <option key={u.id} value={u.name} />
                                            ))}
                                        </datalist>
                                        {(() => {
                                            const matchedSig = findSignatureUrlByName(data.signer_name, users);
                                            if (!data.signer_name.trim()) return null;
                                            return matchedSig ? (
                                                <div className="small text-success mt-1 d-flex align-items-center gap-1">
                                                    <IconifyIcon icon="tabler:circle-check-filled" />
                                                    <span>พบภาพลายเซ็นในโปรไฟล์พร้อมพิมพ์</span>
                                                </div>
                                            ) : (
                                                <div className="small text-muted mt-1">
                                                    หากต้องการแสดงรูปลายเซ็น ให้อัปโหลดในหน้าข้อมูลส่วนตัวของผู้ลงนาม
                                                </div>
                                            );
                                        })()}
                                    </Col>
                                    <Col md={4}>
                                        <Form.Label className="fw-semibold">ตำแหน่งผู้ลงนาม</Form.Label>
                                        <Form.Control
                                            type="text"
                                            value={data.signer_position}
                                            onChange={(e) => setData('signer_position', e.target.value)}
                                        />
                                    </Col>
                                    <Col md={4}>
                                        <Form.Label className="fw-semibold">ปฏิบัติราชการแทน (ถ้ามี)</Form.Label>
                                        <Form.Control
                                            type="text"
                                            value={data.signer_acting_for}
                                            onChange={(e) => setData('signer_acting_for', e.target.value)}
                                            placeholder="เว้นว่างหากลงนามในตำแหน่งโดยตรง"
                                        />
                                    </Col>

                                    <Col md={4}>
                                        <Form.Label className="fw-semibold">กำหนดชำระ ครั้งที่ 1 (วัน)</Form.Label>
                                        <Form.Control
                                            type="number"
                                            min={1}
                                            value={data.due_days_round_1}
                                            onChange={(e) =>
                                                setData('due_days_round_1', parseInt(e.target.value, 10) || 30)
                                            }
                                        />
                                    </Col>
                                    <Col md={4}>
                                        <Form.Label className="fw-semibold">กำหนดชำระ ครั้งที่ 2 (วัน)</Form.Label>
                                        <Form.Control
                                            type="number"
                                            min={1}
                                            value={data.due_days_round_2}
                                            onChange={(e) =>
                                                setData('due_days_round_2', parseInt(e.target.value, 10) || 15)
                                            }
                                        />
                                    </Col>
                                    <Col md={4}>
                                        <Form.Label className="fw-semibold">กำหนดชำระ ครั้งที่ 3 / สุดท้าย (วัน)</Form.Label>
                                        <Form.Control
                                            type="number"
                                            min={1}
                                            value={data.due_days_round_3}
                                            onChange={(e) =>
                                                setData('due_days_round_3', parseInt(e.target.value, 10) || 15)
                                            }
                                        />
                                    </Col>
                                </Row>
                            </CardBody>
                        </Card>

                        {/* 3. สิทธิ์การใช้งานระบบติดตามหนี้ (เฉพาะ Admin) */}
                        {isAdmin && (
                            <Card className="border-0 shadow-sm mb-3">
                                <CardBody>
                                    <div className="d-flex align-items-center gap-2 mb-3 pb-2 border-bottom">
                                        <IconifyIcon icon="tabler:shield-lock" className="fs-22 text-primary" />
                                        <h5 className="mb-0 fw-bold text-dark">
                                            3. กำหนดสิทธิ์การเข้าถึงเมนูระบบติดตามหนี้ค้างชำระ (PDPA)
                                        </h5>
                                    </div>

                                    <Row className="g-3">
                                        <Col md={12}>
                                            <Form.Label className="fw-semibold">
                                                หน่วยงานที่อนุญาตให้เข้าถึงระบบ (นอกเหนือจากผู้ดูแลระบบ Admin)
                                            </Form.Label>
                                            <Select
                                                isMulti
                                                options={deptOptions}
                                                value={deptOptions.filter((o) =>
                                                    data.allowed_department_ids.includes(o.value)
                                                )}
                                                onChange={(selected) =>
                                                    setData(
                                                        'allowed_department_ids',
                                                        selected.map((s) => s.value)
                                                    )
                                                }
                                                placeholder="เลือกหน่วยงาน เช่น งานการเงินและบัญชี, งานประกันสุขภาพ..."
                                            />
                                        </Col>
                                        <Col md={12}>
                                            <Form.Label className="fw-semibold">
                                                เจ้าหน้าที่ที่อนุญาตเพิ่มเติมรายบุคคล
                                            </Form.Label>
                                            <Select
                                                isMulti
                                                options={userOptions}
                                                value={userOptions.filter((o) =>
                                                    data.allowed_user_ids.includes(o.value)
                                                )}
                                                onChange={(selected) =>
                                                    setData(
                                                        'allowed_user_ids',
                                                        selected.map((s) => s.value)
                                                    )
                                                }
                                                placeholder="เลือกบุคลากรเพิ่มเติม..."
                                            />
                                        </Col>
                                    </Row>
                                </CardBody>
                            </Card>
                        )}

                        <div className="d-flex justify-content-end mb-4">
                            <Button type="submit" variant="primary" disabled={processing} className="px-4 fw-semibold">
                                <IconifyIcon icon="tabler:device-floppy" className="me-1 fs-18" />
                                {processing ? 'กำลังบันทึก...' : 'บันทึกการตั้งค่าระบบติดตามหนี้'}
                            </Button>
                        </div>
                    </Col>

                    {/* คอลัมน์ขวา: กล่องจำลองทดสอบสแกน QR Code สดด้วยแอปธนาคาร */}
                    <Col lg={4}>
                        <Card className="border-0 shadow-sm sticky-top" style={{ top: '85px' }}>
                            <CardBody>
                                <div className="d-flex align-items-center justify-content-between mb-2">
                                    <h6 className="mb-0 fw-bold text-dark">
                                        <IconifyIcon icon="tabler:scan" className="me-1 text-primary fs-18" />
                                        ทดสอบสแกน QR ด้วยแอปธนาคาร
                                    </h6>
                                    <Badge bg={liveQrPreview.valid ? 'success' : 'warning'}>
                                        {liveQrPreview.valid ? 'พร้อมสแกน' : 'รอระบุรหัส'}
                                    </Badge>
                                </div>
                                <p className="small text-muted mb-3">
                                    ทดลองเปิดแอปธนาคารบนมือถือสแกน QR ด้านล่างเพื่อตรวจสอบว่าขึ้นชื่อบัญชีเงินบำรุงโรงพยาบาลและยอดเงินถูกต้องก่อนพิมพ์หนังสือจริง (ไม่ต้องกดยืนยันโอนเงิน)
                                </p>

                                <div className="py-2 bg-light rounded-3 mb-3 text-center">
                                    <ThaiQrPaymentCard
                                        payload={liveQrPreview.payload}
                                        qrMode={data.qr_mode}
                                        accountName={data.bank_account_name}
                                        ref1={liveQrPreview.ref1}
                                        ref2={liveQrPreview.ref2}
                                        amount={parseFloat(testAmount) || 0}
                                        qrSize={150}
                                        errorText={liveQrPreview.error}
                                    />
                                </div>

                                <Row className="g-2 mb-2">
                                    <Col xs={12}>
                                        <Form.Label className="small fw-semibold mb-1">ยอดเงินจำลองทดสอบ (บาท)</Form.Label>
                                        <Form.Control
                                            size="sm"
                                            type="number"
                                            step="0.01"
                                            min="0.01"
                                            value={testAmount}
                                            onChange={(e) => setTestAmount(e.target.value)}
                                        />
                                    </Col>
                                    {data.qr_mode === 'bill_payment_tag30' && (
                                        <>
                                            <Col xs={6}>
                                                <Form.Label className="small fw-semibold mb-1">Ref.1 (HN ตัวอย่าง)</Form.Label>
                                                <Form.Control
                                                    size="sm"
                                                    type="text"
                                                    value={testRef1}
                                                    onChange={(e) => setTestRef1(e.target.value)}
                                                />
                                            </Col>
                                            <Col xs={6}>
                                                <Form.Label className="small fw-semibold mb-1">Ref.2 (เลขหนังสือ)</Form.Label>
                                                <Form.Control
                                                    size="sm"
                                                    type="text"
                                                    value={testRef2}
                                                    onChange={(e) => setTestRef2(e.target.value)}
                                                />
                                            </Col>
                                        </>
                                    )}
                                </Row>

                                {liveQrPreview.valid ? (
                                    <Alert variant="info" className="py-2 px-3 small mb-0 mt-2">
                                        <div className="fw-semibold mb-1">รหัส EMVCo Payload + CRC16:</div>
                                        <code className="d-block text-break" style={{ fontSize: '10.5px' }}>
                                            {liveQrPreview.payload}
                                        </code>
                                    </Alert>
                                ) : (
                                    <Alert variant="warning" className="py-2 px-3 small mb-0 mt-2">
                                        {liveQrPreview.error}
                                    </Alert>
                                )}
                            </CardBody>
                        </Card>
                    </Col>
                </Row>
            </Form>
        </MainLayout>
    );
};

export default DebtCollectionSettingsPage;
