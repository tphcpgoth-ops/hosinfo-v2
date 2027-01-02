import React, { useState } from 'react';
import PageTitle from '@/components/PageTitle';
import IconifyIcon from '@/components/wrappers/IconifyIcon';
import MainLayout from '@/layouts/MainLayout';
import { Button, Form } from 'react-bootstrap';
import { Link } from '@inertiajs/react';
import { DischargeFollowupRecord, formatThaiSlashDate } from './constants';

interface ShowProps {
    followup: DischargeFollowupRecord;
    recorderSignatureUrl?: string | null;
}

const PrintCheck: React.FC<{ checked: boolean; label: string }> = ({ checked, label }) => (
    <span className="d-inline-flex align-items-center me-3" style={{ whiteSpace: 'nowrap' }}>
        <span
            style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: '14px',
                height: '14px',
                border: '1.3px solid #222',
                marginRight: '5px',
                fontSize: '11px',
                fontWeight: 700,
                lineHeight: 1,
            }}
        >
            {checked ? '✓' : ''}
        </span>
        <span>{label}</span>
    </span>
);

const DottedVal: React.FC<{ value?: string | number | null; minWidth?: string }> = ({ value, minWidth = '100px' }) => (
    <span
        style={{
            display: 'inline-block',
            minWidth,
            borderBottom: '1px dotted #333',
            padding: '0 6px',
            fontWeight: 600,
            color: '#0b2e46',
            lineHeight: 1.35,
        }}
    >
        {value !== null && value !== undefined && String(value).trim() !== '' ? value : '\u00A0'}
    </span>
);

const DischargeFollowupShowPage: React.FC<ShowProps> = ({ followup, recorderSignatureUrl }) => {
    const actions = Array.isArray(followup.actions_taken) ? followup.actions_taken : [];
    const [showSignature, setShowSignature] = useState<boolean>(true);

    return (
        <MainLayout>
            <style>{`
                @media print {
                    @page {
                        size: A4 portrait;
                        margin: 10mm 12mm;
                    }
                    .app-topbar,
                    .sidenav-menu,
                    .page-title-head,
                    .no-print,
                    footer,
                    .footer {
                        display: none !important;
                    }
                    .page-content {
                        margin: 0 !important;
                        padding: 0 !important;
                    }
                    .container-fluid,
                    .page-container {
                        padding: 0 !important;
                        margin: 0 !important;
                    }
                    body {
                        background: #fff !important;
                        -webkit-print-color-adjust: exact !important;
                        print-color-adjust: exact !important;
                    }
                    .a4-paper-sheet {
                        box-shadow: none !important;
                        border: none !important;
                        padding: 0 !important;
                        margin: 0 !important;
                        max-width: 100% !important;
                    }
                }
                .pdf-form-table {
                    width: 100%;
                    border-collapse: collapse;
                    border: 1.2px solid #222;
                    font-size: 13.5px;
                    color: #111;
                }
                .pdf-form-table td {
                    border: 1px solid #444;
                    padding: 6px 10px;
                    vertical-align: middle;
                }
                .pdf-section-bar {
                    background-color: #0d5c84 !important;
                    color: #ffffff !important;
                    font-weight: 700;
                    font-size: 14px;
                    padding: 6px 10px !important;
                }
            `}</style>

            <div className="no-print">
                <PageTitle
                    title="แบบบันทึกการโทรติดตามเยี่ยมผู้ป่วยหลังจำหน่าย"
                    subTitle="พิมพ์แบบฟอร์ม A4"
                    rightContent={
                        <div className="d-flex flex-wrap align-items-center gap-2">
                            {recorderSignatureUrl && (
                                <Form.Check
                                    type="switch"
                                    id="toggle-followup-signature"
                                    className="me-1 mb-0"
                                    label={<span className="small fw-semibold">แสดงลายเซ็นผู้บันทึก</span>}
                                    checked={showSignature}
                                    onChange={(e) => setShowSignature(e.target.checked)}
                                />
                            )}
                            <Link href="/discharge-followups" className="btn btn-outline-secondary btn-sm d-inline-flex align-items-center gap-1">
                                <IconifyIcon icon="tabler:arrow-left" className="fs-16" />
                                กลับหน้ารายการ
                            </Link>
                            <Link
                                href={`/discharge-followups/create?from=${followup.id}`}
                                className="btn btn-outline-info btn-sm d-inline-flex align-items-center gap-1"
                            >
                                <IconifyIcon icon="tabler:phone-outgoing" className="fs-16" />
                                โทรติดตามครั้งถัดไป
                            </Link>
                            <Link
                                href={`/discharge-followups/${followup.id}/edit`}
                                className="btn btn-outline-warning btn-sm d-inline-flex align-items-center gap-1"
                            >
                                <IconifyIcon icon="tabler:edit" className="fs-16" />
                                แก้ไขข้อมูล
                            </Link>
                            <Button
                                variant="primary"
                                size="sm"
                                onClick={() => window.print()}
                                className="d-inline-flex align-items-center gap-1 shadow-sm"
                            >
                                <IconifyIcon icon="tabler:printer" className="fs-16" />
                                พิมพ์แบบฟอร์ม / บันทึก PDF
                            </Button>
                        </div>
                    }
                />

                {(followup.an || followup.admit_date || followup.admit_reason) && (
                    <div
                        className="mx-auto mb-3 p-3 rounded-2 border border-info-subtle bg-info-subtle text-dark small"
                        style={{ maxWidth: '850px' }}
                    >
                        <div className="fw-bold text-primary mb-1 d-flex align-items-center gap-1">
                            <IconifyIcon icon="tabler:bed" className="fs-18" />
                            <span>ข้อมูลการนอนโรงพยาบาลครั้งที่ติดตาม {followup.an ? `(AN: ${followup.an})` : ''}</span>
                        </div>
                        <div className="d-flex flex-wrap gap-3">
                            <span>
                                <strong>วันนอน:</strong> {formatThaiSlashDate(followup.admit_date) || '-'}
                            </span>
                            <span>
                                <strong>วันจำหน่าย:</strong> {formatThaiSlashDate(followup.discharge_date) || '-'}
                            </span>
                            {followup.los_days !== null && followup.los_days !== undefined && (
                                <span>
                                    <strong>จำนวนวันนอน:</strong> {followup.los_days} วัน
                                </span>
                            )}
                            {followup.diagnosis && (
                                <span>
                                    <strong>โรค:</strong> {followup.diagnosis}
                                </span>
                            )}
                        </div>
                        {followup.admit_reason && (
                            <div className="mt-1">
                                <strong>อาการ / สาเหตุที่นอน รพ. ครั้งนั้น:</strong> {followup.admit_reason}
                            </div>
                        )}
                    </div>
                )}
            </div>

            {/* ── กระดาษ A4 ตามต้นฉบับไฟล์ PDF ───────────────────────────────── */}
            <div
                className="a4-paper-sheet bg-white mx-auto mb-4 shadow-sm border rounded-2"
                style={{ maxWidth: '850px', padding: '28px 34px' }}
            >
                <div className="text-center mb-2">
                    <div style={{ fontSize: '18px', fontWeight: 700, color: '#000' }}>
                        แบบบันทึกการโทรติดตามเยี่ยมผู้ป่วยหลังจำหน่าย
                    </div>
                    <div style={{ fontSize: '16px', fontWeight: 700, color: '#000' }}>
                        โรงพยาบาลสมเด็จพระยุพราชตะพานหิน
                    </div>
                </div>

                <div className="mb-2" style={{ fontSize: '13px', color: '#111' }}>
                    คำชี้แจง: ทำเครื่องหมาย ☐ ในช่องที่ตรงกับผลการติดตาม และบันทึกเฉพาะข้อมูลที่จำเป็น
                </div>

                <table className="pdf-form-table">
                    <tbody>
                        {/* ── หมวด 1: ข้อมูลผู้ป่วย ──────────────────────────────── */}
                        <tr>
                            <td className="pdf-section-bar">ข้อมูลผู้ป่วย</td>
                        </tr>
                        <tr>
                            <td>
                                <div className="d-flex flex-wrap align-items-baseline justify-content-between gap-2">
                                    <span>
                                        ชื่อ–สกุล <DottedVal value={followup.patient_name} minWidth="300px" />
                                    </span>
                                    <span>
                                        HN <DottedVal value={followup.hn} minWidth="130px" />
                                    </span>
                                    <span>
                                        อายุ <DottedVal value={followup.age} minWidth="55px" /> ปี
                                    </span>
                                </div>
                            </td>
                        </tr>
                        <tr>
                            <td>
                                <div className="d-flex flex-wrap align-items-baseline justify-content-between gap-2">
                                    <span>
                                        หอผู้ป่วย/หน่วยงาน <DottedVal value={followup.ward_department} minWidth="230px" />
                                    </span>
                                    <span>
                                        โรค/การวินิจฉัย <DottedVal value={followup.diagnosis} minWidth="250px" />
                                    </span>
                                </div>
                            </td>
                        </tr>
                        <tr>
                            <td>
                                <div className="d-flex flex-wrap align-items-center justify-content-between gap-2">
                                    <span>
                                        วันที่จำหน่าย <DottedVal value={formatThaiSlashDate(followup.discharge_date)} minWidth="105px" />
                                    </span>
                                    <span>
                                        เบอร์โทรศัพท์ <DottedVal value={followup.phone} minWidth="150px" />
                                    </span>
                                    <span>
                                        <span className="me-2">ความเสี่ยง</span>
                                        <PrintCheck checked={followup.risk_level === 'high'} label="สูง" />
                                        <PrintCheck checked={followup.risk_level === 'medium'} label="ปานกลาง" />
                                        <PrintCheck checked={followup.risk_level === 'low'} label="ต่ำ" />
                                    </span>
                                </div>
                            </td>
                        </tr>
                        <tr>
                            <td>
                                <div className="d-flex flex-wrap align-items-center justify-content-between gap-2">
                                    <span>
                                        วันที่โทร <DottedVal value={formatThaiSlashDate(followup.call_date)} minWidth="105px" />
                                    </span>
                                    <span>
                                        เวลา <DottedVal value={followup.call_time} minWidth="65px" /> น.
                                    </span>
                                    <span>
                                        ครั้งที่ <DottedVal value={followup.call_attempt} minWidth="40px" />
                                    </span>
                                    <span>
                                        <span className="me-2">ผู้ให้ข้อมูล</span>
                                        <PrintCheck checked={followup.informant === 'patient'} label="ผู้ป่วย" />
                                        <PrintCheck checked={followup.informant === 'relative_caregiver'} label="ญาติ/ผู้ดูแล" />
                                    </span>
                                </div>
                            </td>
                        </tr>
                        <tr>
                            <td>
                                <div className="d-flex flex-wrap align-items-center gap-1">
                                    <span className="me-2">ผลการติดต่อ</span>
                                    <PrintCheck checked={followup.contact_result === 'contacted'} label="ติดต่อได้" />
                                    <span className="me-2">
                                        <PrintCheck checked={followup.contact_result === 'unreachable'} label="ติดต่อไม่ได้" />
                                        (นัดโทรซ้ำวันที่ <DottedVal value={formatThaiSlashDate(followup.repeat_call_date)} minWidth="110px" />)
                                    </span>
                                    <span>
                                        <PrintCheck checked={followup.contact_result === 'other'} label="อื่น ๆ" />
                                        <DottedVal value={followup.contact_result_other} minWidth="120px" />
                                    </span>
                                </div>
                            </td>
                        </tr>

                        {/* ── หมวด 2: ผลการติดตามเยี่ยม (กรณีติดต่อได้) ─────────── */}
                        <tr>
                            <td className="pdf-section-bar">ผลการติดตามเยี่ยม (กรณีติดต่อได้)</td>
                        </tr>
                        <tr>
                            <td>
                                <div className="d-flex flex-wrap align-items-center">
                                    <span style={{ minWidth: '125px', display: 'inline-block' }}>อาการโดยรวม</span>
                                    <PrintCheck checked={followup.overall_symptom === 'improved'} label="ดีขึ้น/คงที่ตามคาด" />
                                    <PrintCheck checked={followup.overall_symptom === 'worsened'} label="ไม่ดีขึ้น/แย่ลง" />
                                    <PrintCheck checked={followup.overall_symptom === 'warning_signs'} label="มีอาการเตือน" />
                                </div>
                            </td>
                        </tr>
                        <tr>
                            <td>
                                <div className="d-flex flex-wrap align-items-center">
                                    <span style={{ minWidth: '125px', display: 'inline-block' }}>การใช้ยา</span>
                                    <PrintCheck checked={followup.medication_use === 'correct'} label="ถูกต้อง" />
                                    <PrintCheck checked={followup.medication_use === 'problem'} label="มีปัญหา" />
                                    <PrintCheck checked={followup.medication_use === 'not_assessed'} label="ไม่ได้ประเมิน/ไม่เกี่ยวข้อง" />
                                </div>
                            </td>
                        </tr>
                        <tr>
                            <td>
                                <div className="d-flex flex-wrap align-items-center">
                                    <span style={{ minWidth: '125px', display: 'inline-block' }}>การดูแลตนเอง</span>
                                    <PrintCheck checked={followup.self_care === 'able'} label="ทำได้" />
                                    <PrintCheck checked={followup.self_care === 'problem'} label="มีปัญหา" />
                                    <PrintCheck checked={followup.self_care === 'not_assessed'} label="ไม่ได้ประเมิน/ไม่เกี่ยวข้อง" />
                                </div>
                            </td>
                        </tr>
                        <tr>
                            <td>
                                <div className="d-flex flex-wrap align-items-center">
                                    <span style={{ minWidth: '125px', display: 'inline-block' }}>การมาตามนัด</span>
                                    <PrintCheck checked={followup.appointment_adherence === 'ready'} label="ทราบ/พร้อมมาตามนัด" />
                                    <PrintCheck checked={followup.appointment_adherence === 'problem'} label="มีปัญหา" />
                                    <PrintCheck checked={followup.appointment_adherence === 'no_appointment'} label="ไม่มีนัด/ไม่ทราบ" />
                                </div>
                            </td>
                        </tr>
                        <tr>
                            <td>
                                <div className="d-flex flex-wrap align-items-center">
                                    <span style={{ minWidth: '80px', display: 'inline-block' }}>สรุปผล</span>
                                    <PrintCheck checked={followup.summary_result === 'no_problem'} label="ไม่พบปัญหา" />
                                    <PrintCheck checked={followup.summary_result === 'problem_found'} label="พบปัญหา" />
                                    <PrintCheck checked={followup.summary_result === 'urgent_evaluation'} label="ต้องประเมินเร่งด่วน" />
                                    <PrintCheck checked={followup.summary_result === 'unable_to_follow'} label="ติดตามไม่ได้" />
                                </div>
                            </td>
                        </tr>

                        {/* ── หมวด 3: ปัญหาที่พบและการแก้ไขเบื้องต้น ──────────────── */}
                        <tr>
                            <td className="pdf-section-bar">ปัญหาที่พบและการแก้ไขเบื้องต้น (กรอกเมื่อพบปัญหา)</td>
                        </tr>
                        <tr>
                            <td>
                                <div>
                                    ปัญหาที่พบ <DottedVal value={followup.problem_found_detail} minWidth="86%" />
                                </div>
                            </td>
                        </tr>
                        <tr>
                            <td>
                                <div className="mb-1">
                                    <span className="me-2">การแก้ไข</span>
                                    <PrintCheck checked={actions.includes('advice')} label="ให้คำแนะนำ" />
                                    <PrintCheck checked={actions.includes('coordinate_doctor_nurse')} label="ประสานแพทย์/พยาบาล" />
                                    <PrintCheck checked={actions.includes('schedule_appointment')} label="นัดตรวจ" />
                                    <PrintCheck checked={actions.includes('refer_coc')} label="ส่งต่อทีม COC" />
                                </div>
                                <div style={{ paddingLeft: '62px' }}>
                                    <PrintCheck checked={actions.includes('refer_pcu')} label="ส่งต่อ รพ.สต." />
                                    <PrintCheck checked={actions.includes('coordinate_emergency')} label="ประสานบริการฉุกเฉิน" />
                                    <PrintCheck checked={actions.includes('other')} label="อื่น ๆ" />
                                    <DottedVal value={followup.action_other_detail} minWidth="200px" />
                                </div>
                            </td>
                        </tr>
                        <tr>
                            <td>
                                รายละเอียด/ผลหลังแก้ไข <DottedVal value={followup.resolution_detail} minWidth="76%" />
                            </td>
                        </tr>
                        <tr>
                            <td>
                                <div className="d-flex flex-wrap align-items-center justify-content-between gap-2">
                                    <span>
                                        <span className="me-2">สถานะ</span>
                                        <PrintCheck checked={followup.resolution_status === 'resolved'} label="แก้ไขแล้ว" />
                                        <PrintCheck checked={followup.resolution_status === 'ongoing'} label="ยังไม่สิ้นสุด" />
                                    </span>
                                    <span>
                                        ผู้รับผิดชอบ <DottedVal value={followup.responsible_person} minWidth="160px" />
                                    </span>
                                    <span>
                                        นัดติดตาม <DottedVal value={formatThaiSlashDate(followup.next_followup_date)} minWidth="105px" />
                                    </span>
                                </div>
                            </td>
                        </tr>

                        {/* ── หมวด 4: การส่งต่อข้อมูลสู่ศูนย์คุณภาพ ──────────────── */}
                        <tr>
                            <td className="pdf-section-bar">การส่งต่อข้อมูลสู่ศูนย์คุณภาพ</td>
                        </tr>
                        <tr>
                            <td>
                                <PrintCheck checked={followup.quality_center_referral === 'not_applicable'} label="ไม่เข้าเกณฑ์ส่งต่อ" />
                                <PrintCheck
                                    checked={followup.quality_center_referral === 'refer_quality_center'}
                                    label="ส่งต่อศูนย์คุณภาพ (ปัญหาความเสี่ยง/ข้อร้องเรียน/โอกาสพัฒนา/อื่น ๆ)"
                                />
                            </td>
                        </tr>
                        <tr>
                            <td>
                                ประเด็นส่งต่อ <DottedVal value={followup.referral_issue} minWidth="85%" />
                            </td>
                        </tr>
                        <tr>
                            <td>
                                <div className="d-flex flex-wrap align-items-baseline justify-content-between gap-2">
                                    <span>
                                        วันที่ส่ง <DottedVal value={formatThaiSlashDate(followup.referral_date)} minWidth="105px" />
                                    </span>
                                    <span>
                                        เวลา <DottedVal value={followup.referral_time} minWidth="75px" /> น.
                                    </span>
                                    <span>
                                        ผู้รับข้อมูล <DottedVal value={followup.information_receiver} minWidth="280px" />
                                    </span>
                                </div>
                            </td>
                        </tr>
                        <tr>
                            <td>
                                <div className="d-flex flex-wrap align-items-center justify-content-between gap-2">
                                    <span>
                                        <span className="me-2">ผลรับข้อมูล</span>
                                        <PrintCheck checked={followup.receive_status === 'acknowledged'} label="รับทราบแล้ว" />
                                        <PrintCheck checked={followup.receive_status === 'pending_reply'} label="รอการตอบกลับ" />
                                    </span>
                                    <span>
                                        ผลดำเนินการ/ติดตาม <DottedVal value={followup.quality_followup_result} minWidth="260px" />
                                    </span>
                                </div>
                            </td>
                        </tr>
                        <tr>
                            <td>
                                <div className="d-flex flex-wrap align-items-end justify-content-between gap-2">
                                    <span className="d-inline-flex align-items-end flex-wrap">
                                        <span className="me-1">ผู้บันทึก</span>
                                        {showSignature && recorderSignatureUrl && (
                                            <span
                                                style={{
                                                    display: 'inline-flex',
                                                    flexDirection: 'column',
                                                    alignItems: 'center',
                                                    marginRight: '6px',
                                                }}
                                            >
                                                <img
                                                    src={recorderSignatureUrl}
                                                    alt="ลายเซ็นผู้บันทึก"
                                                    style={{
                                                        maxHeight: '36px',
                                                        maxWidth: '125px',
                                                        objectFit: 'contain',
                                                        marginBottom: '-3px',
                                                    }}
                                                />
                                            </span>
                                        )}
                                        <DottedVal value={followup.recorder_name} minWidth={showSignature && recorderSignatureUrl ? '180px' : '270px'} />
                                    </span>
                                    <span>
                                        ตำแหน่ง/หน่วยงาน <DottedVal value={followup.recorder_position_department} minWidth="230px" />
                                    </span>
                                </div>
                            </td>
                        </tr>
                    </tbody>
                </table>

                <div className="mt-2" style={{ fontSize: '12.5px', color: '#111', lineHeight: 1.55 }}>
                    หมายเหตุ: หากพบอาการฉุกเฉิน ให้ประสานบริการฉุกเฉินทันที ไม่รอการรายงานศูนย์คุณภาพ
                    <br />
                    และส่งข้อมูลผ่านช่องทางที่โรงพยาบาลกำหนด โดยจำกัดข้อมูลส่วนบุคคลเท่าที่จำเป็น
                </div>
            </div>
        </MainLayout>
    );
};

export default DischargeFollowupShowPage;
