import React, { useState } from 'react';
import PageTitle from '@/components/PageTitle';
import IconifyIcon from '@/components/wrappers/IconifyIcon';
import MainLayout from '@/layouts/MainLayout';
import { Button, Card, CardBody, Col, Form, Row } from 'react-bootstrap';
import { Head, Link } from '@inertiajs/react';
import { findSignatureUrlByName, SignableUserItem } from '@/utils/signatureMatch';
import {
    formatThaiDateBE,
    formatThaiDateTimeBE,
    getEffectiveUrgency,
    MediaJobItem,
    STATUS_CONFIG,
    URGENCY_CONFIG,
} from './constants';

interface PrintPageProps {
    job: MediaJobItem;
    hospitalName: string;
    defaultReceiverName: string;
    staffList: Array<{ id: number; name: string; signature_url?: string | null }>;
    signableUsers?: SignableUserItem[];
}

const DottedText: React.FC<{ value?: string | null; minWidth?: string; align?: 'left' | 'center' }> = ({
    value,
    minWidth = '150px',
    align = 'center',
}) => {
    const hasVal = value !== null && value !== undefined && String(value).trim() !== '';
    return (
        <span
            style={{
                display: 'inline-block',
                minWidth,
                borderBottom: '1px dotted #333',
                padding: '0 6px',
                fontWeight: hasVal ? 600 : 400,
                textAlign: align,
                color: '#000',
                lineHeight: 1.4,
            }}
        >
            {hasVal ? value : '\u00A0'}
        </span>
    );
};

const MediaJobPrintPage: React.FC<PrintPageProps> = ({
    job,
    hospitalName = 'โรงพยาบาลสมเด็จพระยุพราชตะพานหิน',
    defaultReceiverName = '',
    staffList = [],
    signableUsers = [],
}) => {
    const [receiverName, setReceiverName] = useState<string>(defaultReceiverName);
    const [receiverPosition, setReceiverPosition] = useState<string>('เจ้าหน้าที่งานโสตศิลป์');
    const [approverName, setApproverName] = useState<string>('');
    const [approverPosition, setApproverPosition] = useState<string>('หัวหน้ากลุ่มงานสุขภาพดิจิทัล');
    const [materialNotes, setMaterialNotes] = useState<string>(job.staff_note || '');
    const [showMaterialBox, setShowMaterialBox] = useState<boolean>(true);
    const [showSignatures, setShowSignatures] = useState<boolean>(true);

    const requesterSignatureUrl = showSignatures
        ? job.requester?.signature_url || findSignatureUrlByName(job.requester?.name, signableUsers)
        : null;
    const receiverSignatureUrl = showSignatures
        ? findSignatureUrlByName(receiverName, signableUsers) ||
          findSignatureUrlByName(receiverName, staffList)
        : null;
    const approverSignatureUrl = showSignatures
        ? findSignatureUrlByName(approverName, signableUsers)
        : null;

    const effUrgency = getEffectiveUrgency(job);
    const urgencyCfg = URGENCY_CONFIG[effUrgency] || URGENCY_CONFIG.normal;
    const statusCfg = STATUS_CONFIG[job.status] || STATUS_CONFIG.pending;

    const briefAttachments = (job.attachments || []).filter(
        (a) => a.attachment_type === 'request_file' || a.attachment_type === 'request_link'
    );

    const acceptedDateStr = job.accepted_by_staff_at
        ? formatThaiDateBE(job.accepted_by_staff_at)
        : job.status !== 'pending'
          ? formatThaiDateBE(job.updated_at || job.created_at)
          : '';

    const printedAtThai = (() => {
        const now = new Date();
        const dd = String(now.getDate()).padStart(2, '0');
        const mm = String(now.getMonth() + 1).padStart(2, '0');
        const yyyy = now.getFullYear() + 543;
        const hh = String(now.getHours()).padStart(2, '0');
        const mi = String(now.getMinutes()).padStart(2, '0');
        return `${dd}/${mm}/${yyyy} ${hh}:${mi} น.`;
    })();

    return (
        <MainLayout>
            <Head title={`พิมพ์เอกสารสรุปการรับงาน ${job.job_number}`} />

            <style>{`
                @media print {
                    @page {
                        size: A4 portrait;
                        margin: 10mm 13mm;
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
                    .a4-job-sheet {
                        box-shadow: none !important;
                        border: none !important;
                        padding: 0 !important;
                        margin: 0 !important;
                        max-width: 100% !important;
                        width: 100% !important;
                    }
                }

                .job-print-table {
                    width: 100%;
                    border-collapse: collapse;
                    border: 1.2px solid #1f2937;
                    font-size: 13.5px;
                    color: #111827;
                }
                .job-print-table th,
                .job-print-table td {
                    border: 1px solid #4b5563;
                    padding: 6px 10px;
                    vertical-align: top;
                    line-height: 1.45;
                }
                .job-print-section-head {
                    background-color: #e2e8f0 !important;
                    color: #0f172a !important;
                    font-weight: 700;
                    font-size: 13.5px;
                    padding: 5px 10px !important;
                }
                .job-print-label {
                    background-color: #f8fafc !important;
                    font-weight: 600;
                    color: #1e293b;
                    width: 155px;
                    white-space: nowrap;
                }
            `}</style>

            {/* ── ส่วนควบคุมและกรอกข้อมูลเสริมก่อนสั่งพิมพ์ (ไม่ถูกพิมพ์ลงกระดาษ) ── */}
            <div className="no-print">
                <PageTitle
                    title={`พิมพ์เอกสารสรุปการรับงาน ${job.job_number}`}
                    subTitle="แบบฟอร์มขนาด A4 สำหรับแนบประกอบการจัดซื้อวัสดุในการจัดทำงานโสตศิลป์"
                    rightContent={
                        <div className="d-flex flex-wrap align-items-center gap-2">
                            <Link
                                href={`/media-jobs/${job.id}`}
                                className="btn btn-outline-secondary btn-sm d-inline-flex align-items-center gap-1"
                            >
                                <IconifyIcon icon="tabler:arrow-left" className="fs-16" />
                                กลับหน้าใบงาน
                            </Link>
                            <Button
                                variant="primary"
                                size="sm"
                                onClick={() => window.print()}
                                className="fw-bold d-inline-flex align-items-center gap-1 shadow-sm px-3"
                            >
                                <IconifyIcon icon="tabler:printer" className="fs-18" />
                                พิมพ์ออกกระดาษ A4 / บันทึก PDF
                            </Button>
                        </div>
                    }
                />

                <Card className="border-0 shadow-sm mx-auto mb-3" style={{ maxWidth: '860px' }}>
                    <CardBody className="py-3">
                        <div className="d-flex align-items-center justify-content-between flex-wrap gap-2 mb-2">
                            <div className="fw-bold text-primary small d-flex align-items-center gap-1">
                                <IconifyIcon icon="tabler:edit" className="fs-18" />
                                <span>ปรับข้อความผู้รับงาน / ผู้อนุมัติ / รายการวัสดุก่อนสั่งพิมพ์ (เว้นว่างไว้หากต้องการเขียนด้วยลายมือ)</span>
                            </div>
                            <div className="d-flex flex-wrap align-items-center gap-3">
                                <Form.Check
                                    type="switch"
                                    id="toggle-signature-img"
                                    label={<span className="small fw-semibold">แสดงภาพลายเซ็นจากโปรไฟล์</span>}
                                    checked={showSignatures}
                                    onChange={(e) => setShowSignatures(e.target.checked)}
                                />
                                <Form.Check
                                    type="switch"
                                    id="toggle-material-box"
                                    label={<span className="small fw-semibold">แสดงช่องบันทึกวัสดุที่ใช้จัดทำงาน</span>}
                                    checked={showMaterialBox}
                                    onChange={(e) => setShowMaterialBox(e.target.checked)}
                                />
                            </div>
                        </div>

                        <Row className="g-2">
                            <Col md={3} sm={6}>
                                <Form.Label className="small fw-semibold mb-1">ชื่อผู้รับงาน (โสตศิลป์)</Form.Label>
                                <Form.Control
                                    size="sm"
                                    type="text"
                                    list="media-staff-datalist"
                                    placeholder="เว้นว่างเป็นเส้นประ..."
                                    value={receiverName}
                                    onChange={(e) => setReceiverName(e.target.value)}
                                />
                                <datalist id="media-staff-datalist">
                                    {staffList.map((st) => (
                                        <option key={st.id} value={st.name} />
                                    ))}
                                </datalist>
                            </Col>

                            <Col md={3} sm={6}>
                                <Form.Label className="small fw-semibold mb-1">ตำแหน่งผู้รับงาน</Form.Label>
                                <Form.Control
                                    size="sm"
                                    type="text"
                                    placeholder="เช่น เจ้าหน้าที่งานโสตศิลป์"
                                    value={receiverPosition}
                                    onChange={(e) => setReceiverPosition(e.target.value)}
                                />
                            </Col>

                            <Col md={3} sm={6}>
                                <Form.Label className="small fw-semibold mb-1">ชื่อผู้อนุมัติ</Form.Label>
                                <Form.Control
                                    size="sm"
                                    type="text"
                                    list="media-approver-datalist"
                                    placeholder="เว้นว่างเพื่อให้เซ็นและเขียนชื่อ..."
                                    value={approverName}
                                    onChange={(e) => setApproverName(e.target.value)}
                                />
                                <datalist id="media-approver-datalist">
                                    {signableUsers.map((u) => (
                                        <option key={u.id} value={u.name} />
                                    ))}
                                </datalist>
                            </Col>

                            <Col md={3} sm={6}>
                                <Form.Label className="small fw-semibold mb-1">ตำแหน่งผู้อนุมัติ</Form.Label>
                                <Form.Control
                                    size="sm"
                                    type="text"
                                    placeholder="เช่น หัวหน้ากลุ่มงาน..."
                                    value={approverPosition}
                                    onChange={(e) => setApproverPosition(e.target.value)}
                                />
                            </Col>

                            {showMaterialBox && (
                                <Col xs={12}>
                                    <Form.Label className="small fw-semibold mb-1">
                                        หมายเหตุ / รายการวัสดุอุปกรณ์ที่ต้องใช้ในการจัดทำงานนี้ (เว้นว่างได้เพื่อตีเส้นบรรทัดสำหรับเขียนด้วยมือ)
                                    </Form.Label>
                                    <Form.Control
                                        as="textarea"
                                        rows={2}
                                        size="sm"
                                        placeholder="เช่น ไวนิลขนาด 1.2 x 2.4 เมตร จำนวน 2 ผืน, สติ๊กเกอร์ PP เคลือบด้าน..."
                                        value={materialNotes}
                                        onChange={(e) => setMaterialNotes(e.target.value)}
                                    />
                                </Col>
                            )}
                        </Row>
                    </CardBody>
                </Card>
            </div>

            {/* ══════════════════════════════════════════════════════════════════════
                แผ่นกระดาษ A4 เอกสารสรุปการรับงานโสตศิลป์
            ══════════════════════════════════════════════════════════════════════ */}
            <div
                className="a4-job-sheet bg-white mx-auto mb-4 shadow-sm border rounded-2"
                style={{ maxWidth: '860px', padding: '28px 34px', color: '#000' }}
            >
                {/* ── หัวเอกสาร ────────────────────────────────────────────────── */}
                <div className="d-flex justify-content-between align-items-start border-bottom border-2 border-dark pb-2 mb-3">
                    <div>
                        <div style={{ fontSize: '20px', fontWeight: 700, color: '#000', lineHeight: 1.25 }}>
                            เอกสารสรุปการรับงานโสตศิลป์
                        </div>
                        <div style={{ fontSize: '15px', fontWeight: 600, color: '#1f2937', marginTop: '2px' }}>
                            งานโสตศิลป์ กลุ่มงานสุขภาพดิจิทัล {hospitalName}
                        </div>
                        <div style={{ fontSize: '12px', color: '#4b5563', marginTop: '2px' }}>
                            เอกสารอ้างอิงใบสั่งงานสำหรับแนบประกอบการดำเนินงานและการจัดซื้อวัสดุ
                        </div>
                    </div>

                    <div
                        className="text-end px-3 py-2 rounded-1"
                        style={{ border: '1.5px solid #1f2937', backgroundColor: '#f8fafc', minWidth: '215px' }}
                    >
                        <div style={{ fontSize: '11.5px', color: '#4b5563' }}>เลขที่ใบรับงาน</div>
                        <div style={{ fontSize: '17px', fontWeight: 700, color: '#000', letterSpacing: '0.3px' }}>
                            {job.job_number}
                        </div>
                        <div style={{ fontSize: '12px', color: '#111827' }}>
                            วันที่แจ้งขอ: <strong>{formatThaiDateBE(job.created_at)}</strong>
                        </div>
                        <div style={{ fontSize: '12px', color: '#111827' }}>
                            สถานะ: <strong>{statusCfg.label}</strong>
                        </div>
                    </div>
                </div>

                {/* ── ตารางข้อมูลหลัก: ผู้ขอ / เรื่อง / รายละเอียด ──────────────── */}
                <table className="job-print-table mb-3">
                    <tbody>
                        {/* 1. ข้อมูลผู้ขอรับบริการ */}
                        <tr>
                            <td colSpan={4} className="job-print-section-head">
                                1. ข้อมูลผู้ขอรับบริการ (ผู้ขอ)
                            </td>
                        </tr>
                        <tr>
                            <td className="job-print-label">ชื่อ–สกุล ผู้ขอรับบริการ</td>
                            <td style={{ width: '36%' }}>
                                <strong>{job.requester?.name || '-'}</strong>
                            </td>
                            <td className="job-print-label">หน่วยงาน / แผนก</td>
                            <td>
                                <strong>{job.department?.dp_name || job.requester?.department?.dp_name || '-'}</strong>
                            </td>
                        </tr>
                        <tr>
                            <td className="job-print-label">เบอร์โทรศัพท์ติดต่อ</td>
                            <td>{job.contact_phone || '-'}</td>
                            <td className="job-print-label">วันที่ต้องการใช้งาน</td>
                            <td>
                                <strong>{formatThaiDateBE(job.due_date)}</strong>{' '}
                                <span style={{ fontSize: '12.5px' }}>(ความเร่งด่วน: {urgencyCfg.label})</span>
                            </td>
                        </tr>

                        {/* 2. เรื่องและประเภทงาน */}
                        <tr>
                            <td colSpan={4} className="job-print-section-head">
                                2. เรื่องและประเภทงานที่ขอรับบริการ
                            </td>
                        </tr>
                        <tr>
                            <td className="job-print-label">เรื่อง / หัวข้องาน</td>
                            <td colSpan={3} style={{ fontSize: '15px', fontWeight: 700, color: '#000' }}>
                                {job.title}
                            </td>
                        </tr>
                        <tr>
                            <td className="job-print-label">ประเภทงานโสตศิลป์</td>
                            <td colSpan={3}>{job.category?.name || '-'}</td>
                        </tr>

                        {/* 3. รายละเอียดงานและข้อมูลจำเพาะ */}
                        <tr>
                            <td colSpan={4} className="job-print-section-head">
                                3. รายละเอียดงานและข้อมูลจำเพาะ (รายละเอียด)
                            </td>
                        </tr>

                        {(job.event_start_at || job.location) && (
                            <tr>
                                <td className="job-print-label">วัน–เวลาจัดกิจกรรม</td>
                                <td>
                                    {job.event_start_at ? (
                                        <>
                                            {formatThaiDateTimeBE(job.event_start_at)}
                                            {job.event_end_at ? ` - ${new Date(job.event_end_at).toTimeString().slice(0, 5)} น.` : ''}
                                        </>
                                    ) : (
                                        '-'
                                    )}
                                </td>
                                <td className="job-print-label">สถานที่ดำเนินการ</td>
                                <td>{job.location || '-'}</td>
                            </tr>
                        )}

                        {(job.spec_details?.artwork_size || job.spec_details?.quantity_or_duration) && (
                            <tr>
                                <td className="job-print-label">ขนาดชิ้นงาน</td>
                                <td>{job.spec_details?.artwork_size || '-'}</td>
                                <td className="job-print-label">จำนวน / ความยาว</td>
                                <td>{job.spec_details?.quantity_or_duration || '-'}</td>
                            </tr>
                        )}

                        {(job.spec_details?.usage_channel || job.spec_details?.equipment_needed) && (
                            <tr>
                                <td className="job-print-label">ช่องทางนำไปใช้งาน</td>
                                <td>{job.spec_details?.usage_channel || '-'}</td>
                                <td className="job-print-label">อุปกรณ์ที่ต้องการ</td>
                                <td>{job.spec_details?.equipment_needed || '-'}</td>
                            </tr>
                        )}

                        {job.urgency_reason && (
                            <tr>
                                <td className="job-print-label">เหตุผลความเร่งด่วน</td>
                                <td colSpan={3}>{job.urgency_reason}</td>
                            </tr>
                        )}

                        <tr>
                            <td className="job-print-label">รายละเอียดบรีฟงาน</td>
                            <td colSpan={3} style={{ minHeight: '72px', whiteSpace: 'pre-wrap' }}>
                                {job.description ? job.description : '-'}
                                {briefAttachments.length > 0 && (
                                    <div
                                        className="mt-2 pt-1"
                                        style={{ borderTop: '1px dashed #cbd5e1', fontSize: '12px', color: '#334155' }}
                                    >
                                        <strong>ไฟล์ต้นฉบับ / เอกสารแนบ ({briefAttachments.length} รายการ):</strong>{' '}
                                        {briefAttachments.map((a) => a.file_name).join(', ')}
                                    </div>
                                )}
                            </td>
                        </tr>

                        {/* 4. รายการวัสดุ/อุปกรณ์ที่ใช้ในการจัดทำงาน (สำหรับแนบจัดซื้อวัสดุ) */}
                        {showMaterialBox && (
                            <>
                                <tr>
                                    <td colSpan={4} className="job-print-section-head">
                                        4. บันทึกการรับงาน / รายการวัสดุที่ใช้ในการจัดทำงาน (สำหรับแนบประกอบการจัดซื้อวัสดุ)
                                    </td>
                                </tr>
                                <tr>
                                    <td colSpan={4} style={{ padding: '8px 12px' }}>
                                        {materialNotes.trim() !== '' ? (
                                            <div style={{ whiteSpace: 'pre-wrap', minHeight: '54px' }}>{materialNotes}</div>
                                        ) : (
                                            <div style={{ lineHeight: '26px', paddingTop: '2px', paddingBottom: '4px' }}>
                                                <div style={{ borderBottom: '1px dotted #64748b' }}>&nbsp;</div>
                                                <div style={{ borderBottom: '1px dotted #64748b' }}>&nbsp;</div>
                                                <div style={{ borderBottom: '1px dotted #64748b' }}>&nbsp;</div>
                                            </div>
                                        )}
                                    </td>
                                </tr>
                            </>
                        )}
                    </tbody>
                </table>

                {/* ── ส่วนลงนาม: ผู้ขอ / ผู้รับงาน / ผู้อนุมัติ ────────────────── */}
                <table className="job-print-table">
                    <tbody>
                        <tr>
                            <td colSpan={3} className="job-print-section-head">
                                {showMaterialBox ? '5.' : '4.'} การยืนยันรับงานและการอนุมัติ
                            </td>
                        </tr>
                        <tr>
                            {/* ช่องที่ 1: ผู้ขอรับบริการ */}
                            <td style={{ width: '33.33%', textAlign: 'center', padding: '14px 8px 12px' }}>
                                <div style={{ fontWeight: 700, marginBottom: requesterSignatureUrl ? '4px' : '26px', fontSize: '13.5px' }}>
                                    ผู้ขอรับบริการ (ผู้ขอ)
                                </div>
                                {requesterSignatureUrl && (
                                    <div
                                        style={{
                                            height: '44px',
                                            display: 'flex',
                                            alignItems: 'flex-end',
                                            justifyContent: 'center',
                                            marginBottom: '-6px',
                                        }}
                                    >
                                        <img
                                            src={requesterSignatureUrl}
                                            alt="ลายเซ็นผู้ขอ"
                                            style={{ maxHeight: '42px', maxWidth: '145px', objectFit: 'contain' }}
                                        />
                                    </div>
                                )}
                                <div className="mb-1">
                                    ลงชื่อ <DottedText value="" minWidth="145px" />
                                </div>
                                <div className="mb-1">
                                    ( <DottedText value={job.requester?.name || ''} minWidth="145px" /> )
                                </div>
                                <div style={{ fontSize: '12.5px', color: '#1f2937' }} className="mb-1">
                                    หน่วยงาน: {job.department?.dp_name || '-'}
                                </div>
                                <div style={{ fontSize: '12.5px' }}>
                                    วันที่ <DottedText value={formatThaiDateBE(job.created_at)} minWidth="105px" />
                                </div>
                            </td>

                            {/* ช่องที่ 2: ผู้รับงาน */}
                            <td style={{ width: '33.33%', textAlign: 'center', padding: '14px 8px 12px' }}>
                                <div style={{ fontWeight: 700, marginBottom: receiverSignatureUrl ? '4px' : '26px', fontSize: '13.5px' }}>
                                    ผู้รับงาน (งานโสตศิลป์)
                                </div>
                                {receiverSignatureUrl && (
                                    <div
                                        style={{
                                            height: '44px',
                                            display: 'flex',
                                            alignItems: 'flex-end',
                                            justifyContent: 'center',
                                            marginBottom: '-6px',
                                        }}
                                    >
                                        <img
                                            src={receiverSignatureUrl}
                                            alt="ลายเซ็นผู้รับงาน"
                                            style={{ maxHeight: '42px', maxWidth: '145px', objectFit: 'contain' }}
                                        />
                                    </div>
                                )}
                                <div className="mb-1">
                                    ลงชื่อ <DottedText value="" minWidth="145px" />
                                </div>
                                <div className="mb-1">
                                    ( <DottedText value={receiverName} minWidth="145px" /> )
                                </div>
                                <div style={{ fontSize: '12.5px', color: '#1f2937' }} className="mb-1">
                                    ตำแหน่ง <DottedText value={receiverPosition} minWidth="125px" />
                                </div>
                                <div style={{ fontSize: '12.5px' }}>
                                    วันที่{' '}
                                    {acceptedDateStr ? (
                                        <DottedText value={acceptedDateStr} minWidth="105px" />
                                    ) : (
                                        <span>........../........../..............</span>
                                    )}
                                </div>
                            </td>

                            {/* ช่องที่ 3: ผู้อนุมัติ */}
                            <td style={{ width: '33.34%', textAlign: 'center', padding: '14px 8px 12px' }}>
                                <div style={{ fontWeight: 700, marginBottom: '6px', fontSize: '13.5px' }}>ผู้อนุมัติ</div>
                                <div
                                    className="d-flex justify-content-center gap-3 mb-1"
                                    style={{ fontSize: '12.5px', fontWeight: 600 }}
                                >
                                    <span>☐ อนุมัติ</span>
                                    <span>☐ ไม่อนุมัติ</span>
                                </div>
                                {approverSignatureUrl && (
                                    <div
                                        style={{
                                            height: '40px',
                                            display: 'flex',
                                            alignItems: 'flex-end',
                                            justifyContent: 'center',
                                            marginBottom: '-6px',
                                        }}
                                    >
                                        <img
                                            src={approverSignatureUrl}
                                            alt="ลายเซ็นผู้อนุมัติ"
                                            style={{ maxHeight: '38px', maxWidth: '145px', objectFit: 'contain' }}
                                        />
                                    </div>
                                )}
                                <div className="mb-1" style={{ marginTop: approverSignatureUrl ? '0px' : '8px' }}>
                                    ลงชื่อ <DottedText value="" minWidth="145px" />
                                </div>
                                <div className="mb-1">
                                    ( <DottedText value={approverName} minWidth="145px" /> )
                                </div>
                                <div style={{ fontSize: '12.5px', color: '#1f2937' }} className="mb-1">
                                    ตำแหน่ง <DottedText value={approverPosition} minWidth="125px" />
                                </div>
                                <div style={{ fontSize: '12.5px' }}>
                                    วันที่ <span>........../........../..............</span>
                                </div>
                            </td>
                        </tr>
                    </tbody>
                </table>

                {/* ── ท้ายกระดาษอ้างอิงระบบ ───────────────────────────────────── */}
                <div
                    className="d-flex justify-content-between align-items-center mt-2 pt-1"
                    style={{ fontSize: '11px', color: '#6b7280' }}
                >
                    <span>ระบบบริหารจัดการงานโสตศิลป์ (HOS-info) • {hospitalName}</span>
                    <span>
                        อ้างอิงเลขใบงาน: {job.job_number} • พิมพ์เมื่อ: {printedAtThai}
                    </span>
                </div>
            </div>
        </MainLayout>
    );
};

export default MediaJobPrintPage;
