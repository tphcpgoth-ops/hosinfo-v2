import React, { useMemo, useState } from 'react';
import MainLayout from '@/layouts/MainLayout';
import PageTitle from '@/components/PageTitle';
import ThaiDatePicker from '@/components/ThaiDatePicker';
import IconifyIcon from '@/components/wrappers/IconifyIcon';
import tphcpHospitalLogo from '@/images/tphcp-hospital-logo.png';
import { Head, Link, router } from '@inertiajs/react';
import { Alert, Badge, Button, Card, CardBody, Col, Form, Row } from 'react-bootstrap';
import { findSignatureUrlByName, SignableUserItem } from '@/utils/signatureMatch';
import {
    buildClientThaiQrPayload,
    DebtLetterRecord,
    DebtSettings,
    formatMoney,
    formatThaiDateBE,
    formatThaiDateOfficial,
    toThaiBahtText,
} from './constants';
import {
    OfficialGarudaEmblem,
    ThaiQrPaymentCard,
    VectorQrSvg,
} from './components/VectorQrSvg';

interface PrintPageProps {
    letters: DebtLetterRecord[];
    settings: DebtSettings;
    hospitalName: string;
    initialViewMode?: 'letter' | 'envelope';
    signableUsers?: SignableUserItem[];
}

function getDefaultSubject(round: number): string {
    if (round === 2) {
        return 'ขอติดตามทวงถามค่ารักษาพยาบาลค้างชำระ (ครั้งที่ 2)';
    }
    if (round >= 3) {
        return 'ขอติดตามทวงถามค่ารักษาพยาบาลค้างชำระครั้งสุดท้าย';
    }
    return 'ขอแจ้งยอดและขอความอนุเคราะห์ชำระเงินค่ารักษาพยาบาลค้างชำระ (ครั้งที่ 1)';
}

const DebtCollectionPrintPage: React.FC<PrintPageProps> = ({
    letters,
    settings,
    hospitalName = 'โรงพยาบาลสมเด็จพระยุพราชตะพานหิน',
    initialViewMode = 'letter',
    signableUsers = [],
}) => {
    const isSingle = letters.length === 1;
    const first = letters[0];

    const [viewMode, setViewMode] = useState<'letter' | 'envelope'>(
        initialViewMode === 'envelope' ? 'envelope' : 'letter'
    );
    const [emblemType, setEmblemType] = useState<'garuda' | 'hospital_logo' | 'none'>(
        first?.header_emblem_type || settings.header_emblem_type || 'hospital_logo'
    );

    // State สำหรับแก้ไขด่วนในกรณีเปิดดูฉบับเดียว (Single Letter Studio)
    const [docNo, setDocNo] = useState<string>(first?.official_doc_no || '');
    const [issueDate, setIssueDate] = useState<string>(first?.issue_date || '');
    const [dueDate, setDueDate] = useState<string>(first?.due_date || '');
    const [round, setRound] = useState<number>(first?.followup_round || 1);
    const [recipientName, setRecipientName] = useState<string>(
        first?.recipient_name || first?.patient_name || ''
    );
    const [recipientAddress, setRecipientAddress] = useState<string>(
        first?.recipient_address || ''
    );
    const [postalCode, setPostalCode] = useState<string>(first?.postal_code || '');
    const [totalAmountStr, setTotalAmountStr] = useState<string>(
        String(first?.total_debt_amount ?? 0)
    );
    const [signerName, setSignerName] = useState<string>(
        first?.signer_name ?? settings.signer_name ?? ''
    );
    const [signerPosition, setSignerPosition] = useState<string>(
        first?.signer_position ??
            settings.signer_position ??
            `ผู้อำนวยการ${hospitalName}`
    );
    const [signerActingFor, setSignerActingFor] = useState<string>(
        first?.signer_acting_for ?? settings.signer_acting_for ?? ''
    );
    const [customSubject, setCustomSubject] = useState<string>(first?.custom_subject || '');
    const [customBody, setCustomBody] = useState<string>(first?.custom_body || '');
    const [showEditor, setShowEditor] = useState<boolean>(isSingle);
    const [saving, setSaving] = useState<boolean>(false);
    const [showSignature, setShowSignature] = useState<boolean>(true);

    // เตรียมรายการหนังสือที่จะเรนเดอร์ (ถ้าเป็นฉบับเดียวให้นำค่าที่แก้สดบนหน้าจอมารวมคำนวณ QR ทันที)
    const effectiveLetters = useMemo(() => {
        if (!isSingle) {
            return letters.map((lt) => {
                const qrCalc = buildClientThaiQrPayload({
                    qr_mode: settings.qr_mode,
                    biller_id: settings.biller_id,
                    biller_suffix: settings.biller_suffix,
                    promptpay_id: settings.promptpay_id,
                    ref1: lt.qr_ref1 || lt.hn,
                    ref2: lt.qr_ref2 || lt.letter_ref_no,
                    amount: lt.total_debt_amount,
                    merchant_name: settings.merchant_name,
                });
                return {
                    ...lt,
                    header_emblem_type: emblemType,
                    signer_name: lt.signer_name ?? signerName,
                    signer_position: lt.signer_position ?? signerPosition,
                    signer_acting_for: lt.signer_acting_for ?? signerActingFor,
                    baht_text: lt.baht_text || toThaiBahtText(lt.total_debt_amount),
                    qr_payload: qrCalc.valid ? qrCalc.payload : lt.qr_payload || '',
                    qr_error: qrCalc.error || lt.qr_error || null,
                };
            });
        }

        const liveAmt = Math.max(0, parseFloat(totalAmountStr) || 0);
        const qrCalc = buildClientThaiQrPayload({
            qr_mode: settings.qr_mode,
            biller_id: settings.biller_id,
            biller_suffix: settings.biller_suffix,
            promptpay_id: settings.promptpay_id,
            ref1: first.qr_ref1 || first.hn,
            ref2: first.qr_ref2 || first.letter_ref_no,
            amount: liveAmt,
            merchant_name: settings.merchant_name,
        });

        return [
            {
                ...first,
                official_doc_no: docNo,
                issue_date: issueDate,
                due_date: dueDate,
                followup_round: round,
                recipient_name: recipientName,
                recipient_address: recipientAddress,
                postal_code: postalCode,
                total_debt_amount: liveAmt,
                baht_text: toThaiBahtText(liveAmt),
                header_emblem_type: emblemType,
                custom_subject: customSubject || null,
                custom_body: customBody || null,
                signer_name: signerName,
                signer_position: signerPosition,
                signer_acting_for: signerActingFor,
                qr_payload: qrCalc.valid ? qrCalc.payload : '',
                qr_error: qrCalc.error || null,
            },
        ];
    }, [
        isSingle,
        letters,
        first,
        settings,
        emblemType,
        docNo,
        issueDate,
        dueDate,
        round,
        recipientName,
        recipientAddress,
        postalCode,
        totalAmountStr,
        signerName,
        signerPosition,
        signerActingFor,
        customSubject,
        customBody,
    ]);

    const handleSaveSingleChanges = () => {
        if (!isSingle || !first) return;
        setSaving(true);
        router.post(
            `/debt-collections/letters/${first.id}/update`,
            {
                official_doc_no: docNo,
                issue_date: issueDate,
                due_date: dueDate || null,
                followup_round: round,
                recipient_name: recipientName,
                recipient_address: recipientAddress,
                postal_code: postalCode,
                total_debt_amount: parseFloat(totalAmountStr) || first.total_debt_amount,
                header_emblem_type: emblemType,
                custom_subject: customSubject,
                custom_body: customBody,
                signer_name: signerName,
                signer_position: signerPosition,
                signer_acting_for: signerActingFor,
            },
            {
                preserveScroll: true,
                onFinish: () => setSaving(false),
            }
        );
    };

    return (
        <MainLayout>
            <Head
                title={
                    isSingle
                        ? `พิมพ์หนังสือติดตามหนี้ ${first.official_doc_no}`
                        : `พิมพ์หนังสือติดตามหนี้แบบกลุ่ม (${letters.length} ฉบับ)`
                }
            />

            <style>{`
                @media print {
                    @page {
                        size: ${viewMode === 'envelope' ? 'A4 landscape' : 'A4 portrait'};
                        margin: ${viewMode === 'envelope' ? '12mm 15mm' : '11mm 15mm 11mm 20mm'};
                    }
                    .app-topbar,
                    .sidenav-menu,
                    .page-title-head,
                    .no-print,
                    footer,
                    .footer {
                        display: none !important;
                    }
                    .page-content,
                    .container-fluid,
                    .page-container {
                        margin: 0 !important;
                        padding: 0 !important;
                    }
                    body {
                        background: #ffffff !important;
                        -webkit-print-color-adjust: exact !important;
                        print-color-adjust: exact !important;
                    }
                    .official-a4-sheet,
                    .official-envelope-sheet {
                        box-shadow: none !important;
                        border: none !important;
                        margin: 0 !important;
                        padding: 0 !important;
                        max-width: 100% !important;
                        width: 100% !important;
                    }
                    .sheet-page-break {
                        page-break-after: always !important;
                        break-after: page !important;
                    }
                }

                .official-a4-sheet {
                    background: #ffffff;
                    color: #000000;
                    max-width: 210mm;
                    min-height: 282mm;
                    margin: 0 auto 24px auto;
                    padding: 13mm 15mm 12mm 20mm;
                    border: 1px solid #d1d5db;
                    box-shadow: 0 4px 18px rgba(0, 0, 0, 0.08);
                    font-family: "Sarabun", "TH Sarabun New", "Tahoma", sans-serif;
                    font-size: 13.5px;
                    line-height: 1.55;
                    display: flex;
                    flex-direction: column;
                    justify-content: space-between;
                }

                .official-envelope-sheet {
                    background: #ffffff;
                    color: #000000;
                    max-width: 235mm;
                    min-height: 115mm;
                    margin: 0 auto 24px auto;
                    padding: 12mm 15mm;
                    border: 1px solid #d1d5db;
                    box-shadow: 0 4px 18px rgba(0, 0, 0, 0.08);
                    font-family: "Sarabun", "TH Sarabun New", "Tahoma", sans-serif;
                    position: relative;
                }

                .debt-items-table {
                    width: 100%;
                    border-collapse: collapse;
                    margin: 8px 0 10px 0;
                    font-size: 12.5px;
                }
                .debt-items-table th,
                .debt-items-table td {
                    border: 1px solid #222222;
                    padding: 4px 7px;
                    vertical-align: middle;
                }
                .debt-items-table th {
                    background-color: #f3f4f6;
                    font-weight: 700;
                    text-align: center;
                }
            `}</style>

            {/* ── แถบควบคุมด้านบน (ซ่อนเวลาพิมพ์) ── */}
            <div className="no-print">
                <PageTitle
                    title={
                        isSingle
                            ? `พิมพ์หนังสือติดตามหนี้: ${first.official_doc_no}`
                            : `พิมพ์หนังสือติดตามหนี้แบบกลุ่ม (${letters.length} ฉบับ)`
                    }
                    subTitle="หนังสือราชการขนาด A4 พร้อม Thai QR Payment สแกนชำระเงินทันที และโหมดพิมพ์ซองจดหมาย"
                    rightContent={
                        <div className="d-flex flex-wrap align-items-center gap-2">
                            {viewMode === 'letter' && (
                                <Form.Check
                                    type="switch"
                                    id="toggle-debt-signature"
                                    className="me-1 mb-0"
                                    label={<span className="small fw-semibold">แสดงลายเซ็นโปรไฟล์</span>}
                                    checked={showSignature}
                                    onChange={(e) => setShowSignature(e.target.checked)}
                                />
                            )}
                            <div className="btn-group btn-group-sm" role="group">
                                <Button
                                    variant={viewMode === 'letter' ? 'dark' : 'outline-dark'}
                                    onClick={() => setViewMode('letter')}
                                >
                                    <IconifyIcon icon="tabler:file-text" className="me-1" />
                                    หนังสือราชการ (A4)
                                </Button>
                                <Button
                                    variant={viewMode === 'envelope' ? 'dark' : 'outline-dark'}
                                    onClick={() => setViewMode('envelope')}
                                >
                                    <IconifyIcon icon="tabler:mail" className="me-1" />
                                    จ่าหน้าซองจดหมาย
                                </Button>
                            </div>

                            {isSingle && (
                                <Button
                                    size="sm"
                                    variant="outline-info"
                                    onClick={() => setShowEditor((v) => !v)}
                                >
                                    <IconifyIcon icon="tabler:edit" className="me-1" />
                                    {showEditor ? 'ซ่อนแผงแก้ไข' : 'แก้ไขข้อมูลก่อนพิมพ์'}
                                </Button>
                            )}

                            <Button
                                size="sm"
                                variant="primary"
                                className="fw-bold px-3"
                                onClick={() => window.print()}
                            >
                                <IconifyIcon icon="tabler:printer" className="me-1 fs-16" />
                                สั่งพิมพ์ / บันทึก PDF ({letters.length}{' '}
                                {viewMode === 'envelope' ? 'ซอง' : 'ฉบับ'})
                            </Button>

                            <Link
                                href="/debt-collections/letters"
                                className="btn btn-outline-secondary btn-sm d-inline-flex align-items-center gap-1"
                            >
                                <IconifyIcon icon="tabler:books" className="fs-15" />
                                ทะเบียนคุมหนังสือ
                            </Link>
                            <Link
                                href="/debt-collections"
                                className="btn btn-outline-secondary btn-sm d-inline-flex align-items-center gap-1"
                            >
                                <IconifyIcon icon="tabler:arrow-left" className="fs-15" />
                                หน้าตรวจสอบหนี้
                            </Link>
                        </div>
                    }
                />

                {/* แผงปรับแต่งก่อนสั่งพิมพ์ */}
                {isSingle && showEditor && (
                    <Card className="border-0 shadow-sm mb-3">
                        <CardBody className="py-3">
                            <div className="d-flex flex-wrap align-items-center justify-content-between mb-2">
                                <h6 className="mb-0 fw-bold text-primary">
                                    <IconifyIcon icon="tabler:adjustments" className="me-1" />
                                    ปรับแต่งข้อความ ผู้รับหนังสือ ผู้ลงนาม และยอดใน QR Code ก่อนพิมพ์
                                </h6>
                                <div className="d-flex align-items-center gap-2">
                                    <Badge bg="info-subtle" className="text-info">
                                        แก้ไขตัวเลขยอดค้างแล้ว QR Code จะคำนวณรหัสใหม่ทันที
                                    </Badge>
                                    <Button
                                        size="sm"
                                        variant="success"
                                        disabled={saving}
                                        onClick={handleSaveSingleChanges}
                                    >
                                        <IconifyIcon icon="tabler:device-floppy" className="me-1" />
                                        {saving ? 'กำลังบันทึก...' : 'บันทึกการแก้ไขลงทะเบียน'}
                                    </Button>
                                </div>
                            </div>

                            <Row className="g-2">
                                <Col md={3}>
                                    <Form.Label className="small fw-semibold mb-1">ตราสัญลักษณ์หัวหนังสือ</Form.Label>
                                    <Form.Select
                                        size="sm"
                                        value={emblemType}
                                        onChange={(e) =>
                                            setEmblemType(
                                                e.target.value as 'garuda' | 'hospital_logo' | 'none'
                                            )
                                        }
                                    >
                                        <option value="hospital_logo">ตราสัญลักษณ์ รพร.ตะพานหิน</option>
                                        <option value="garuda">ตราครุฑราชการ</option>
                                        <option value="none">ไม่แสดงตราสัญลักษณ์</option>
                                    </Form.Select>
                                </Col>
                                <Col md={3}>
                                    <Form.Label className="small fw-semibold mb-1">เลขที่หนังสือราชการ</Form.Label>
                                    <Form.Control
                                        size="sm"
                                        value={docNo}
                                        onChange={(e) => setDocNo(e.target.value)}
                                    />
                                </Col>
                                <Col md={2}>
                                    <Form.Label className="small fw-semibold mb-1">ครั้งที่ติดตาม</Form.Label>
                                    <Form.Select
                                        size="sm"
                                        value={round}
                                        onChange={(e) => setRound(parseInt(e.target.value, 10) || 1)}
                                    >
                                        <option value={1}>ครั้งที่ 1</option>
                                        <option value={2}>ครั้งที่ 2</option>
                                        <option value={3}>ครั้งที่ 3 (สุดท้าย)</option>
                                    </Form.Select>
                                </Col>
                                <Col md={2}>
                                    <Form.Label className="small fw-semibold mb-1">วันที่ออกหนังสือ</Form.Label>
                                    <ThaiDatePicker
                                        size="sm"
                                        value={issueDate}
                                        onChange={setIssueDate}
                                    />
                                </Col>
                                <Col md={2}>
                                    <Form.Label className="small fw-semibold mb-1">กำหนดชำระภายใน</Form.Label>
                                    <ThaiDatePicker size="sm" value={dueDate} onChange={setDueDate} />
                                </Col>

                                <Col md={4}>
                                    <Form.Label className="small fw-semibold mb-1">
                                        เรียน (ชื่อผู้รับหนังสือ / ต้นสังกัด)
                                    </Form.Label>
                                    <Form.Control
                                        size="sm"
                                        value={recipientName}
                                        onChange={(e) => setRecipientName(e.target.value)}
                                    />
                                </Col>
                                <Col md={6}>
                                    <Form.Label className="small fw-semibold mb-1">ที่อยู่ผู้รับจัดส่งไปรษณีย์</Form.Label>
                                    <Form.Control
                                        size="sm"
                                        value={recipientAddress}
                                        onChange={(e) => setRecipientAddress(e.target.value)}
                                    />
                                </Col>
                                <Col md={2}>
                                    <Form.Label className="small fw-semibold mb-1 text-danger">
                                        ยอดชำระใน QR (บาท)
                                    </Form.Label>
                                    <Form.Control
                                        size="sm"
                                        type="number"
                                        step="0.01"
                                        value={totalAmountStr}
                                        onChange={(e) => setTotalAmountStr(e.target.value)}
                                    />
                                </Col>

                                <Col md={4}>
                                    <Form.Label className="small fw-semibold mb-1">ชื่อผู้ลงนาม</Form.Label>
                                    <Form.Control
                                        size="sm"
                                        list="debt-print-signers"
                                        value={signerName}
                                        onChange={(e) => setSignerName(e.target.value)}
                                        placeholder="เว้นว่างเพื่อแสดงเส้นประ"
                                    />
                                    <datalist id="debt-print-signers">
                                        {signableUsers.map((u) => (
                                            <option key={u.id} value={u.name} />
                                        ))}
                                    </datalist>
                                </Col>
                                <Col md={4}>
                                    <Form.Label className="small fw-semibold mb-1">ตำแหน่งผู้ลงนาม</Form.Label>
                                    <Form.Control
                                        size="sm"
                                        value={signerPosition}
                                        onChange={(e) => setSignerPosition(e.target.value)}
                                    />
                                </Col>
                                <Col md={4}>
                                    <Form.Label className="small fw-semibold mb-1">ปฏิบัติราชการแทน (ถ้ามี)</Form.Label>
                                    <Form.Control
                                        size="sm"
                                        value={signerActingFor}
                                        onChange={(e) => setSignerActingFor(e.target.value)}
                                    />
                                </Col>

                                <Col md={12}>
                                    <Form.Label className="small fw-semibold mb-1">
                                        ข้อความเนื้อหาหนังสือเพิ่มเติม / ปรับแก้เอง (เว้นว่างเพื่อใช้ข้อความมาตรฐานตามครั้งที่ติดตามอัตโนมัติ)
                                    </Form.Label>
                                    <Form.Control
                                        as="textarea"
                                        rows={2}
                                        size="sm"
                                        value={customBody}
                                        onChange={(e) => setCustomBody(e.target.value)}
                                        placeholder="เว้นว่างไว้เพื่อให้ระบบเรียบเรียงข้อความราชการตามลำดับครั้งที่ 1, 2 หรือ 3 อัตโนมัติ..."
                                    />
                                </Col>
                            </Row>
                        </CardBody>
                    </Card>
                )}

                {!settings.biller_id && !settings.promptpay_id && (
                    <Alert variant="warning" className="py-2 mb-3">
                        <IconifyIcon icon="tabler:alert-triangle" className="me-1 fs-18" />
                        ยังไม่ได้ระบุรหัส <strong>Biller ID (15 หลัก)</strong> หรือ{' '}
                        <strong>PromptPay</strong> ใน{' '}
                        <Link href="/debt-collections/settings" className="fw-bold">
                            หน้าตั้งค่าระบบติดตามหนี้
                        </Link>{' '}
                        เมื่อตั้งค่าแล้ว QR Code ด้านล่างจะพร้อมให้ผู้ป่วยสแกนจ่ายเงินได้ทันที
                    </Alert>
                )}
            </div>

            {/* ════════════════════════════════════════════════════════════════════════
                โหมดที่ 1: แผ่นกระดาษ A4 หนังสือติดตามหนี้ราชการ + กรอบสแกน QR ชำระเงินทันที
               ════════════════════════════════════════════════════════════════════════ */}
            {viewMode === 'letter' &&
                effectiveLetters.map((lt, index) => {
                    const isLast = index === effectiveLetters.length - 1;
                    const subjectText =
                        lt.custom_subject?.trim() || getDefaultSubject(lt.followup_round);
                    const prevDoc = lt.previous_letter;

                    return (
                        <div
                            key={lt.id}
                            className={`official-a4-sheet ${!isLast ? 'sheet-page-break' : ''}`}
                        >
                            {/* ส่วนบน + เนื้อหาหนังสือ */}
                            <div>
                                {/* 1. หัวหนังสือราชการภายนอก 3 คอลัมน์ */}
                                <div
                                    style={{
                                        display: 'grid',
                                        gridTemplateColumns: '1fr auto 1fr',
                                        alignItems: 'end',
                                        marginBottom: '6px',
                                    }}
                                >
                                    <div style={{ paddingBottom: '4px' }}>
                                        <strong>ที่</strong> {lt.official_doc_no}
                                    </div>

                                    <div style={{ textAlign: 'center', padding: '0 12px' }}>
                                        {lt.header_emblem_type === 'garuda' && (
                                            <OfficialGarudaEmblem heightPx={58} />
                                        )}
                                        {lt.header_emblem_type === 'hospital_logo' && (
                                            <img
                                                src={tphcpHospitalLogo}
                                                alt="ตราสัญลักษณ์โรงพยาบาลสมเด็จพระยุพราชตะพานหิน"
                                                style={{
                                                    height: '74px',
                                                    width: '74px',
                                                    objectFit: 'contain',
                                                }}
                                            />
                                        )}
                                    </div>

                                    <div
                                        style={{
                                            textAlign: 'left',
                                            paddingLeft: '24px',
                                            fontSize: '12.5px',
                                            lineHeight: 1.35,
                                        }}
                                    >
                                        <div style={{ fontWeight: 700 }}>{hospitalName}</div>
                                        <div>{settings.hospital_address}</div>
                                    </div>
                                </div>

                                {/* วันที่ออกหนังสือ (กึ่งกลางค่อนขวาตามระเบียบงานสารบรรณ) */}
                                <div
                                    style={{
                                        textAlign: 'center',
                                        paddingLeft: '55px',
                                        margin: '6px 0 10px 0',
                                    }}
                                >
                                    {formatThaiDateOfficial(lt.issue_date)}
                                </div>

                                {/* เรื่อง / เรียน / อ้างถึง / สิ่งที่ส่งมาด้วย */}
                                <div style={{ marginBottom: '4px' }}>
                                    <strong style={{ display: 'inline-block', width: '70px' }}>
                                        เรื่อง
                                    </strong>
                                    <span>{subjectText}</span>
                                </div>
                                <div style={{ marginBottom: '4px' }}>
                                    <strong style={{ display: 'inline-block', width: '70px' }}>
                                        เรียน
                                    </strong>
                                    <span>{lt.recipient_name}</span>
                                </div>

                                {(lt.followup_round >= 2 || prevDoc) && (
                                    <div style={{ marginBottom: '4px' }}>
                                        <strong style={{ display: 'inline-block', width: '70px' }}>
                                            อ้างถึง
                                        </strong>
                                        <span>
                                            {prevDoc
                                                ? `หนังสือ${hospitalName} ที่ ${prevDoc.official_doc_no} ลงวันที่ ${formatThaiDateOfficial(prevDoc.issue_date)}`
                                                : `หนังสือแจ้งยอดค่ารักษาพยาบาลค้างชำระของ${hospitalName} ครั้งก่อนหน้า`}
                                        </span>
                                    </div>
                                )}

                                <div style={{ marginBottom: '10px' }}>
                                    <strong style={{ display: 'inline-block', width: '105px' }}>
                                        สิ่งที่ส่งมาด้วย
                                    </strong>
                                    <span>
                                        รายการสรุปยอดค่ารักษาพยาบาลค้างชำระ (HN: {lt.hn}) จำนวน{' '}
                                        {lt.items?.length || 1} รายการ
                                    </span>
                                </div>

                                {/* ย่อหน้าเนื้อหาหนังสือตามลำดับครั้งที่ 1 / 2 / 3 */}
                                {lt.custom_body && lt.custom_body.trim() !== '' ? (
                                    <p
                                        style={{
                                            textIndent: '2.2cm',
                                            textAlign: 'justify',
                                            marginBottom: '8px',
                                            whiteSpace: 'pre-line',
                                        }}
                                    >
                                        {lt.custom_body}
                                    </p>
                                ) : lt.followup_round === 1 ? (
                                    <p
                                        style={{
                                            textIndent: '2.2cm',
                                            textAlign: 'justify',
                                            marginBottom: '8px',
                                        }}
                                    >
                                        ด้วย <strong>{lt.patient_name}</strong> (เลขประจำตัวผู้ป่วย HN:{' '}
                                        <strong>{lt.hn}</strong>) ได้เข้ารับบริการตรวจรักษาพยาบาล ณ{' '}
                                        {hospitalName} และได้ทำเรื่องค้างชำระค่ารักษาพยาบาลไว้กับทางโรงพยาบาล
                                        ซึ่งจากการตรวจสอบทะเบียนลูกหนี้ค่ารักษาพยาบาลปรากฏว่าปัจจุบันยังคงมียอดเงินค้างชำระจำนวนทั้งสิ้น{' '}
                                        <strong>{formatMoney(lt.total_debt_amount)} บาท</strong> (
                                        {lt.baht_text}) ดังรายละเอียดต่อไปนี้
                                    </p>
                                ) : lt.followup_round === 2 ? (
                                    <p
                                        style={{
                                            textIndent: '2.2cm',
                                            textAlign: 'justify',
                                            marginBottom: '8px',
                                        }}
                                    >
                                        ตามหนังสือที่อ้างถึง {hospitalName}{' '}
                                        ได้แจ้งยอดค่ารักษาพยาบาลค้างชำระของ{' '}
                                        <strong>{lt.patient_name}</strong> (HN: <strong>{lt.hn}</strong>)
                                        เพื่อให้ดำเนินการชำระเงินแก่โรงพยาบาลภายในระยะเวลาที่กำหนดแล้ว นั้น
                                        บัดนี้ได้ล่วงเลยกำหนดเวลาดังกล่าวแล้ว แต่ปรากฏว่าทางโรงพยาบาลยังไม่ได้รับการชำระเงินยอดค้างชำระจำนวนทั้งสิ้น{' '}
                                        <strong>{formatMoney(lt.total_debt_amount)} บาท</strong> (
                                        {lt.baht_text}) ตามรายละเอียดดังนี้
                                    </p>
                                ) : (
                                    <p
                                        style={{
                                            textIndent: '2.2cm',
                                            textAlign: 'justify',
                                            marginBottom: '8px',
                                        }}
                                    >
                                        ตามที่ {hospitalName}{' '}
                                        ได้มีหนังสือแจ้งเตือนและติดตามให้ชำระเงินค่ารักษาพยาบาลค้างชำระของ{' '}
                                        <strong>{lt.patient_name}</strong> (HN: <strong>{lt.hn}</strong>)
                                        มาแล้วรวม 2 ครั้ง แต่จนถึงปัจจุบันทางโรงพยาบาลยังไม่ได้รับการชำระเงินหรือการติดต่อเพื่อทำความตกลงชำระหนี้แต่อย่างใด
                                        ซึ่งมียอดค้างชำระคงเหลือทั้งสิ้น{' '}
                                        <strong>{formatMoney(lt.total_debt_amount)} บาท</strong> (
                                        {lt.baht_text}) ดังรายละเอียดต่อไปนี้
                                    </p>
                                )}

                                {/* ตารางสรุปรายการหนี้ค้างชำระ */}
                                <table className="debt-items-table">
                                    <thead>
                                        <tr>
                                            <th style={{ width: '38px' }}>ลำดับ</th>
                                            <th>วันที่รับบริการ / วันจำหน่าย</th>
                                            <th>เลขรับบริการ (VN/AN)</th>
                                            <th>ประเภท / สิทธิการรักษา</th>
                                            <th style={{ textAlign: 'right' }}>ค่ารักษาทั้งหมด</th>
                                            <th style={{ textAlign: 'right' }}>ชำระแล้ว</th>
                                            <th style={{ textAlign: 'right' }}>ยอดค้างชำระ</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {(lt.items || []).map((it, idx) => (
                                            <tr key={it.id || idx}>
                                                <td style={{ textAlign: 'center' }}>{idx + 1}</td>
                                                <td style={{ textAlign: 'center' }}>
                                                    {formatThaiDateBE(it.service_date)}
                                                    {it.discharge_date
                                                        ? ` - ${formatThaiDateBE(it.discharge_date)}`
                                                        : ''}
                                                </td>
                                                <td style={{ textAlign: 'center' }}>
                                                    {it.an ? `AN ${it.an}` : it.vn ? `VN ${it.vn}` : '-'}
                                                </td>
                                                <td>
                                                    {it.patient_type === 'IPD' ? 'ผู้ป่วยใน' : 'ผู้ป่วยนอก'}
                                                    {it.pttype_name ? ` (${it.pttype_name})` : ''}
                                                </td>
                                                <td style={{ textAlign: 'right' }}>
                                                    {formatMoney(it.total_income)}
                                                </td>
                                                <td style={{ textAlign: 'right' }}>
                                                    {formatMoney(it.paid_amount)}
                                                </td>
                                                <td style={{ textAlign: 'right', fontWeight: 700 }}>
                                                    {formatMoney(it.debt_amount)}
                                                </td>
                                            </tr>
                                        ))}
                                        <tr>
                                            <td
                                                colSpan={6}
                                                style={{
                                                    textAlign: 'right',
                                                    fontWeight: 700,
                                                    backgroundColor: '#f9fafb',
                                                }}
                                            >
                                                รวมยอดค่ารักษาพยาบาลค้างชำระสุทธิ ({lt.baht_text})
                                            </td>
                                            <td
                                                style={{
                                                    textAlign: 'right',
                                                    fontWeight: 700,
                                                    fontSize: '13.5px',
                                                    backgroundColor: '#f9fafb',
                                                }}
                                            >
                                                {formatMoney(lt.total_debt_amount)}
                                            </td>
                                        </tr>
                                    </tbody>
                                </table>

                                {/* ย่อหน้าสรุปกำหนดวันชำระ */}
                                <p
                                    style={{
                                        textIndent: '2.2cm',
                                        textAlign: 'justify',
                                        marginBottom: '12px',
                                    }}
                                >
                                    ในการนี้ {hospitalName}{' '}
                                    จึงขอให้ท่านดำเนินการชำระเงินค่ารักษาพยาบาลค้างชำระจำนวนดังกล่าว{' '}
                                    <strong>
                                        ภายในวันที่ {formatThaiDateOfficial(lt.due_date)}
                                    </strong>{' '}
                                    โดยท่านสามารถสแกน <strong>QR Code ชำระเงิน</strong> ด้านล่างหนังสือฉบับนี้ผ่านแอปพลิเคชันธนาคารได้ทุกธนาคารทันที
                                    หรือติดต่อชำระด้วยตนเอง ณ ห้องการเงิน {hospitalName} ในวันและเวลาราชการ
                                    {lt.followup_round >= 3
                                        ? ' ทั้งนี้ หากพ้นกำหนดเวลาดังกล่าว โรงพยาบาลมีความจำเป็นต้องดำเนินการตามระเบียบของทางราชการและกฎหมายที่เกี่ยวข้องต่อไป'
                                        : ' ทั้งนี้ หากท่านได้ชำระเงินเรียบร้อยแล้วก่อนได้รับหนังสือฉบับนี้ โรงพยาบาลต้องขออภัยมา ณ ที่นี้ และขอขอบพระคุณในความร่วมมือเป็นอย่างสูง'}
                                </p>

                                {/* ช่องลงนาม */}
                                {(() => {
                                    const matchedSigUrl = showSignature
                                        ? findSignatureUrlByName(lt.signer_name, signableUsers)
                                        : null;
                                    return (
                                        <div
                                            style={{
                                                width: '54%',
                                                marginLeft: 'auto',
                                                textAlign: 'center',
                                                marginTop: '10px',
                                                marginBottom: '12px',
                                                lineHeight: 1.5,
                                            }}
                                        >
                                            <div
                                                style={{
                                                    marginBottom: matchedSigUrl ? '2px' : '26px',
                                                }}
                                            >
                                                ขอแสดงความนับถือ
                                            </div>
                                            {matchedSigUrl && (
                                                <div
                                                    style={{
                                                        height: '44px',
                                                        display: 'flex',
                                                        alignItems: 'center',
                                                        justifyContent: 'center',
                                                        marginBottom: '2px',
                                                    }}
                                                >
                                                    <img
                                                        src={matchedSigUrl}
                                                        alt="ลายเซ็นผู้ลงนาม"
                                                        style={{
                                                            maxHeight: '44px',
                                                            maxWidth: '175px',
                                                            objectFit: 'contain',
                                                        }}
                                                    />
                                                </div>
                                            )}
                                            <div>
                                                (
                                                {lt.signer_name && lt.signer_name.trim() !== ''
                                                    ? lt.signer_name
                                                    : '........................................................'}
                                                )
                                            </div>
                                            <div>
                                                {lt.signer_position || `ผู้อำนวยการ${hospitalName}`}
                                            </div>
                                            {lt.signer_acting_for &&
                                                lt.signer_acting_for.trim() !== '' && (
                                                    <div>{lt.signer_acting_for}</div>
                                                )}
                                        </div>
                                    );
                                })()}
                            </div>

                            {/* 2. ส่วนท้ายกระดาษ: กรอบช่องทางชำระเงิน & Thai QR Payment สแกนจ่ายทันที */}
                            <div
                                style={{
                                    borderTop: '1.5px dashed #374151',
                                    paddingTop: '10px',
                                    marginTop: '4px',
                                }}
                            >
                                <div
                                    style={{
                                        display: 'grid',
                                        gridTemplateColumns: settings.qr_enabled
                                            ? '1fr auto'
                                            : '1fr',
                                        gap: '14px',
                                        alignItems: 'center',
                                    }}
                                >
                                    {/* รายละเอียดช่องทางการชำระเงินและการแจ้งหลักฐาน */}
                                    <div style={{ fontSize: '12px', lineHeight: 1.45 }}>
                                        <div
                                            style={{
                                                fontWeight: 700,
                                                fontSize: '13px',
                                                color: '#003D6B',
                                                marginBottom: '4px',
                                            }}
                                        >
                                            ช่องทางการชำระเงินค่ารักษาพยาบาลค้างชำระ (อ้างอิง HN:{' '}
                                            {lt.hn} • เลขที่ {lt.official_doc_no})
                                        </div>
                                        <div>
                                            <strong>1. สแกน QR Code ชำระเงินทันที:</strong>{' '}
                                            เปิดแอปพลิเคชันธนาคารได้ทุกธนาคาร สแกน QR Code ด้านขวา
                                            (ระบบระบุยอดเงิน <strong>{formatMoney(lt.total_debt_amount)} บาท</strong>{' '}
                                            อัตโนมัติ โปรดตรวจสอบชื่อบัญชี{' '}
                                            <strong>“{settings.bank_account_name}”</strong> ก่อนกดยืนยัน)
                                        </div>
                                        {(settings.bank_name || settings.bank_account_no) && (
                                            <div>
                                                <strong>2. โอนผ่านบัญชีธนาคาร:</strong>{' '}
                                                {settings.bank_name}{' '}
                                                {settings.bank_account_no
                                                    ? `เลขที่บัญชี ${settings.bank_account_no}`
                                                    : ''}{' '}
                                                ชื่อบัญชี “{settings.bank_account_name}”
                                            </div>
                                        )}
                                        <div>
                                            <strong>3. ชำระด้วยตนเอง:</strong> ณ งานการเงินและบัญชี{' '}
                                            {hospitalName} ในวันและเวลาราชการ (โปรดนำหนังสือฉบับนี้มาแสดง)
                                        </div>

                                        <div
                                            style={{
                                                marginTop: '6px',
                                                paddingTop: '5px',
                                                borderTop: '1px solid #E5E7EB',
                                                display: 'flex',
                                                alignItems: 'center',
                                                justifyContent: 'space-between',
                                                gap: '8px',
                                            }}
                                        >
                                            <div>
                                                <div>
                                                    <strong>{settings.hospital_department_name}</strong>
                                                </div>
                                                <div>
                                                    โทร. {settings.contact_phone}
                                                    {settings.contact_line_id
                                                        ? ` • LINE แจ้งสลิปโอนเงิน: ${settings.contact_line_id}`
                                                        : ''}
                                                </div>
                                            </div>

                                            {settings.slip_verify_url && (
                                                <div style={{ textAlign: 'center' }}>
                                                    <VectorQrSvg
                                                        value={settings.slip_verify_url}
                                                        size={50}
                                                    />
                                                    <div style={{ fontSize: '9px', color: '#4B5563' }}>
                                                        ส่งสลิปโอนเงิน
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    </div>

                                    {/* กรอบ Thai QR Payment สแกนชำระเงินทันที */}
                                    {settings.qr_enabled && (
                                        <div>
                                            <ThaiQrPaymentCard
                                                payload={lt.qr_payload || ''}
                                                qrMode={settings.qr_mode}
                                                accountName={settings.bank_account_name}
                                                ref1={lt.qr_ref1 || lt.hn}
                                                ref2={lt.qr_ref2 || lt.letter_ref_no}
                                                amount={lt.total_debt_amount}
                                                qrSize={114}
                                                compact
                                                errorText={lt.qr_error}
                                            />
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                    );
                })}

            {/* ════════════════════════════════════════════════════════════════════════
                โหมดที่ 2: พิมพ์จ่าหน้าซองจดหมายราชการ (Envelope Print Mode)
               ════════════════════════════════════════════════════════════════════════ */}
            {viewMode === 'envelope' &&
                effectiveLetters.map((lt, index) => {
                    const isLast = index === effectiveLetters.length - 1;
                    return (
                        <div
                            key={`env-${lt.id}`}
                            className={`official-envelope-sheet ${!isLast ? 'sheet-page-break' : ''}`}
                        >
                            {/* มุมซ้ายบน: ชื่อและที่อยู่ส่วนราชการผู้ส่ง + มุมขวาบน: ช่องไปรษณียากร */}
                            <div
                                style={{
                                    display: 'flex',
                                    justifyContent: 'space-between',
                                    alignItems: 'flex-start',
                                }}
                            >
                                <div style={{ maxWidth: '62%', fontSize: '13px', lineHeight: 1.45 }}>
                                    <div className="d-flex align-items-center gap-2 mb-1">
                                        {lt.header_emblem_type === 'garuda' ? (
                                            <OfficialGarudaEmblem heightPx={38} />
                                        ) : (
                                            <img
                                                src={tphcpHospitalLogo}
                                                alt="ตราสัญลักษณ์โรงพยาบาลสมเด็จพระยุพราชตะพานหิน"
                                                style={{
                                                    height: '44px',
                                                    width: '44px',
                                                    objectFit: 'contain',
                                                }}
                                            />
                                        )}
                                        <div>
                                            <div style={{ fontWeight: 700, fontSize: '14.5px' }}>
                                                ใช้ในราชการ {hospitalName}
                                            </div>
                                            <div style={{ fontSize: '12px' }}>
                                                {settings.hospital_department_name}
                                            </div>
                                        </div>
                                    </div>
                                    <div>{settings.hospital_address}</div>
                                    <div>โทร. {settings.contact_phone}</div>
                                    <div
                                        style={{
                                            marginTop: '4px',
                                            fontSize: '11.5px',
                                            color: '#374151',
                                        }}
                                    >
                                        (เอกสารที่ {lt.official_doc_no} • ครั้งที่ {lt.followup_round})
                                    </div>
                                </div>

                                <div
                                    style={{
                                        border: '1px solid #111111',
                                        padding: '8px 14px',
                                        textAlign: 'center',
                                        fontSize: '11.5px',
                                        lineHeight: 1.35,
                                    }}
                                >
                                    <div style={{ fontWeight: 700 }}>ชำระค่าฝากส่งเป็นรายเดือน</div>
                                    <div>ใบอนุญาตไปรษณีย์ / ติดแสตมป์</div>
                                </div>
                            </div>

                            {/* กึ่งกลางค่อนขวาล่าง: ชื่อและที่อยู่ผู้รับ */}
                            <div
                                style={{
                                    marginTop: '24mm',
                                    marginLeft: '72mm',
                                    padding: '10px 16px',
                                    fontSize: '16px',
                                    lineHeight: 1.65,
                                }}
                            >
                                <div style={{ fontWeight: 700, marginBottom: '2px' }}>
                                    กรุณาส่ง
                                </div>
                                <div style={{ paddingLeft: '18px' }}>
                                    <div style={{ fontWeight: 700, fontSize: '17.5px' }}>
                                        {lt.recipient_name}
                                    </div>
                                    <div>
                                        {lt.recipient_address || (
                                            <span style={{ color: '#dc2626' }}>
                                                (กรุณาระบุที่อยู่ผู้รับก่อนสั่งพิมพ์)
                                            </span>
                                        )}
                                    </div>
                                    {lt.postal_code &&
                                        !(lt.recipient_address || '').includes(lt.postal_code) && (
                                            <div
                                                style={{
                                                    fontWeight: 700,
                                                    fontSize: '19px',
                                                    letterSpacing: '2px',
                                                    marginTop: '4px',
                                                }}
                                            >
                                                {lt.postal_code}
                                            </div>
                                        )}
                                </div>
                            </div>
                        </div>
                    );
                })}
        </MainLayout>
    );
};

export default DebtCollectionPrintPage;
