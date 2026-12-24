import React, { useEffect, useMemo, useState } from 'react';
import PageTitle from '@/components/PageTitle';
import ThaiDatePicker from '@/components/ThaiDatePicker';
import IconifyIcon from '@/components/wrappers/IconifyIcon';
import MainLayout from '@/layouts/MainLayout';
import { Alert, Badge, Button, Card, CardBody, Col, Form, InputGroup, Modal, Row, Spinner, Table } from 'react-bootstrap';
import { Link, useForm, usePage } from '@inertiajs/react';
import axios from 'axios';
import Swal from 'sweetalert2';
import {
    ACTION_TAKEN_OPTIONS,
    APPOINTMENT_OPTIONS,
    DischargedPatientItem,
    DischargeFollowupRecord,
    formatThaiSlashDate,
    INFORMANT_OPTIONS,
    MEDICATION_USE_OPTIONS,
    OVERALL_SYMPTOM_OPTIONS,
    QUALITY_REFERRAL_OPTIONS,
    RECEIVE_STATUS_OPTIONS,
    RESOLUTION_STATUS_OPTIONS,
    RISK_LEVEL_OPTIONS,
    SELF_CARE_OPTIONS,
    SUMMARY_RESULT_OPTIONS,
} from './constants';

interface FormPageProps {
    mode: 'create' | 'edit';
    followup: DischargeFollowupRecord | null;
    prefill: Partial<DischargeFollowupRecord> | null;
    departments: { id: number; dp_name: string }[];
    dischargeWindow?: {
        min_date: string;
        max_date: string;
    };
    defaultRecorder: {
        name: string;
        department: string;
    };
}

const getNowDate = () => {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
};

const getNowTime = () => {
    const d = new Date();
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
};

const SECTION_HEADER_STYLE: React.CSSProperties = {
    backgroundColor: '#0d5c84',
    color: '#ffffff',
    padding: '9px 14px',
    fontWeight: 600,
    fontSize: '0.98rem',
    borderTopLeftRadius: '6px',
    borderTopRightRadius: '6px',
};

interface CheckOptionProps {
    checked: boolean;
    label: string;
    onClick: () => void;
    variant?: 'primary' | 'danger' | 'warning' | 'success';
}

const FormCheckTile: React.FC<CheckOptionProps> = ({ checked, label, onClick, variant = 'primary' }) => {
    const borderClass = checked ? `border-${variant} bg-${variant}-subtle text-dark fw-semibold` : 'border-secondary-subtle bg-white text-dark';
    return (
        <button
            type="button"
            onClick={onClick}
            className={`btn btn-sm d-inline-flex align-items-center gap-2 px-3 py-2 border rounded-2 text-start ${borderClass}`}
            style={{ transition: 'all 0.15s ease' }}
        >
            <IconifyIcon
                icon={checked ? 'tabler:square-check-filled' : 'tabler:square'}
                className={`fs-18 flex-shrink-0 ${checked ? `text-${variant}` : 'text-secondary'}`}
            />
            <span>{label}</span>
        </button>
    );
};

const DischargeFollowupFormPage: React.FC<FormPageProps> = ({
    mode,
    followup,
    prefill,
    departments = [],
    dischargeWindow,
    defaultRecorder,
}) => {
    const { props } = usePage() as any;
    const hosxpWards: { ward: string; name: string }[] = props.wards || [];
    const [isLookingUp, setIsLookingUp] = useState(false);

    // ── Modal เลือกรายชื่อผู้ป่วยในที่จำหน่ายแล้วย้อนหลังไม่เกิน 1 เดือน ────────
    const [showPickerModal, setShowPickerModal] = useState(false);
    const [dischargedPatients, setDischargedPatients] = useState<DischargedPatientItem[]>([]);
    const [isLoadingDischarged, setIsLoadingDischarged] = useState(false);
    const [dischargedError, setDischargedError] = useState('');
    const [pickerWard, setPickerWard] = useState('');
    const [pickerSearch, setPickerSearch] = useState('');
    const [pickerStartDate, setPickerStartDate] = useState(dischargeWindow?.min_date || '');
    const [pickerEndDate, setPickerEndDate] = useState(dischargeWindow?.max_date || '');

    const wardSuggestions = useMemo(() => {
        const set = new Set<string>();
        hosxpWards.forEach((w) => w?.name && set.add(w.name));
        departments.forEach((d) => d?.dp_name && set.add(d.dp_name));
        return Array.from(set).sort((a, b) => a.localeCompare(b, 'th'));
    }, [hosxpWards, departments]);

    const { data, setData, post, put, processing, errors } = useForm({
        // 1. ข้อมูลผู้ป่วย & ข้อมูลการนอน รพ. ครั้งนั้น
        patient_name: followup?.patient_name ?? prefill?.patient_name ?? '',
        hn: followup?.hn ?? prefill?.hn ?? '',
        an: followup?.an ?? prefill?.an ?? '',
        age: followup?.age ?? prefill?.age ?? ('' as number | ''),
        ward_department: followup?.ward_department ?? prefill?.ward_department ?? '',
        diagnosis: followup?.diagnosis ?? prefill?.diagnosis ?? '',
        admit_reason: followup?.admit_reason ?? prefill?.admit_reason ?? '',
        admit_date: followup?.admit_date ?? prefill?.admit_date ?? '',
        discharge_date: followup?.discharge_date ?? prefill?.discharge_date ?? '',
        los_days: followup?.los_days ?? prefill?.los_days ?? ('' as number | ''),
        phone: followup?.phone ?? prefill?.phone ?? '',
        risk_level: followup?.risk_level ?? prefill?.risk_level ?? '',

        call_date: followup?.call_date ?? getNowDate(),
        call_time: followup?.call_time ?? getNowTime(),
        call_attempt: followup?.call_attempt ?? prefill?.call_attempt ?? 1,
        informant: followup?.informant ?? '',

        contact_result: followup?.contact_result ?? 'contacted',
        repeat_call_date: followup?.repeat_call_date ?? '',
        contact_result_other: followup?.contact_result_other ?? '',

        // 2. ผลการติดตามเยี่ยม (กรณีติดต่อได้)
        overall_symptom: followup?.overall_symptom ?? '',
        medication_use: followup?.medication_use ?? '',
        self_care: followup?.self_care ?? '',
        appointment_adherence: followup?.appointment_adherence ?? '',
        summary_result: followup?.summary_result ?? '',

        // 3. ปัญหาที่พบและการแก้ไขเบื้องต้น (กรอกเมื่อพบปัญหา)
        problem_found_detail: followup?.problem_found_detail ?? '',
        actions_taken: (followup?.actions_taken ?? []) as string[],
        action_other_detail: followup?.action_other_detail ?? '',
        resolution_detail: followup?.resolution_detail ?? '',
        resolution_status: followup?.resolution_status ?? '',
        responsible_person: followup?.responsible_person ?? '',
        next_followup_date: followup?.next_followup_date ?? '',

        // 4. การส่งต่อข้อมูลสู่ศูนย์คุณภาพ
        quality_center_referral: followup?.quality_center_referral ?? 'not_applicable',
        referral_issue: followup?.referral_issue ?? '',
        referral_date: followup?.referral_date ?? '',
        referral_time: followup?.referral_time ?? '',
        information_receiver: followup?.information_receiver ?? '',
        receive_status: followup?.receive_status ?? '',
        quality_followup_result: followup?.quality_followup_result ?? '',

        recorder_name: followup?.recorder_name ?? defaultRecorder?.name ?? '',
        recorder_position_department: followup?.recorder_position_department ?? defaultRecorder?.department ?? '',
    });

    // รับข้อมูลจาก sessionStorage กรณีคลิกเลือกผู้ป่วยมาจากหน้ารายการหลัก
    useEffect(() => {
        if (mode === 'create' && typeof window !== 'undefined') {
            const raw = sessionStorage.getItem('selected_discharged_patient');
            if (raw) {
                try {
                    const p: DischargedPatientItem = JSON.parse(raw);
                    const urlParams = new URLSearchParams(window.location.search);
                    if (!urlParams.get('an') || urlParams.get('an') === p.an) {
                        applyDischargedPatient(p);
                    }
                } catch {
                    // ignore invalid JSON
                } finally {
                    sessionStorage.removeItem('selected_discharged_patient');
                }
            }
        }
    }, []);

    const applyDischargedPatient = (p: DischargedPatientItem) => {
        setData((prev) => ({
            ...prev,
            patient_name: p.patient_name || prev.patient_name,
            hn: p.hn || prev.hn,
            an: p.an || prev.an,
            age: p.age !== null && p.age !== undefined ? Number(p.age) : prev.age,
            ward_department: p.ward_name || prev.ward_department,
            diagnosis: p.diagnosis || prev.diagnosis,
            admit_reason: p.admit_reason || prev.admit_reason,
            admit_date: p.admit_date || prev.admit_date,
            discharge_date: p.discharge_date || prev.discharge_date,
            los_days: p.los_days !== null && p.los_days !== undefined ? Number(p.los_days) : prev.los_days,
            phone: p.phone || prev.phone,
            call_attempt: (p.followup_count ?? 0) + 1,
        }));
    };

    const loadDischargedForPicker = async (start = pickerStartDate, end = pickerEndDate) => {
        setIsLoadingDischarged(true);
        setDischargedError('');
        try {
            const res = await axios.get('/discharge-followups/discharged-patients', {
                params: { start_date: start, end_date: end },
            });
            if (res.data?.success) {
                setDischargedPatients(res.data.data || []);
            } else {
                setDischargedPatients([]);
                setDischargedError(res.data?.message || 'ไม่สามารถดึงข้อมูลผู้ป่วยในที่จำหน่ายจาก HOSxP ได้');
            }
        } catch (err: any) {
            setDischargedPatients([]);
            setDischargedError(err.response?.data?.message || 'ไม่สามารถเชื่อมต่อ HOSxP API ได้');
        } finally {
            setIsLoadingDischarged(false);
        }
    };

    const openDischargedPicker = () => {
        setShowPickerModal(true);
        if (dischargedPatients.length === 0) {
            loadDischargedForPicker(pickerStartDate, pickerEndDate);
        }
    };

    const filteredPickerPatients = useMemo(() => {
        let list = dischargedPatients;
        if (pickerWard) {
            list = list.filter((p) => p.ward_name === pickerWard || p.ward === pickerWard);
        }
        if (pickerSearch.trim()) {
            const q = pickerSearch.trim().toLowerCase();
            list = list.filter(
                (p) =>
                    (p.patient_name || '').toLowerCase().includes(q) ||
                    (p.hn || '').toLowerCase().includes(q) ||
                    (p.an || '').toLowerCase().includes(q) ||
                    (p.diagnosis || '').toLowerCase().includes(q) ||
                    (p.admit_reason || '').toLowerCase().includes(q)
            );
        }
        return list;
    }, [dischargedPatients, pickerWard, pickerSearch]);

    const pickerWardList = useMemo(() => {
        const s = new Set<string>();
        hosxpWards.forEach((w) => w?.name && s.add(w.name));
        dischargedPatients.forEach((p) => p.ward_name && s.add(p.ward_name));
        return Array.from(s).sort((a, b) => a.localeCompare(b, 'th'));
    }, [hosxpWards, dischargedPatients]);

    const toggleSingleChoice = (field: keyof typeof data, val: string, allowUncheck = true) => {
        const current = data[field];
        if (current === val && allowUncheck) {
            setData(field, '' as any);
        } else {
            setData(field, val as any);
        }
    };

    const toggleActionTaken = (actionVal: string) => {
        const list = Array.isArray(data.actions_taken) ? [...data.actions_taken] : [];
        if (list.includes(actionVal)) {
            setData(
                'actions_taken',
                list.filter((v) => v !== actionVal)
            );
        } else {
            setData('actions_taken', [...list, actionVal]);
        }
    };

    const handleLookupHn = async () => {
        const rawHn = String(data.hn || '').trim();
        if (!rawHn) {
            Swal.fire({ icon: 'warning', title: 'กรุณากรอกเลข HN', text: 'ระบุเลข HN ก่อนกดดึงข้อมูลจาก HOSxP' });
            return;
        }

        setIsLookingUp(true);
        try {
            const res = await axios.post('/discharge-followups/lookup-patient', { hn: rawHn });
            if (res.data?.success && res.data?.data) {
                const p = res.data.data;
                setData((prev) => ({
                    ...prev,
                    hn: p.hn || prev.hn,
                    an: p.an || prev.an,
                    patient_name: p.patient_name || prev.patient_name,
                    age: p.age !== null && p.age !== undefined ? Number(p.age) : prev.age,
                    phone: p.phone || prev.phone,
                    ward_department: p.ward_department || prev.ward_department,
                    admit_date: p.admit_date ? String(p.admit_date).split('T')[0] : prev.admit_date,
                    discharge_date: p.discharge_date ? String(p.discharge_date).split('T')[0] : prev.discharge_date,
                    los_days: p.los_days !== null && p.los_days !== undefined ? Number(p.los_days) : prev.los_days,
                    diagnosis: p.diagnosis || prev.diagnosis,
                    admit_reason: p.admit_reason || prev.admit_reason,
                    call_attempt: mode === 'create' && p.suggested_attempt ? p.suggested_attempt : prev.call_attempt,
                }));
                Swal.fire({
                    icon: 'success',
                    title: 'ดึงข้อมูลผู้ป่วยสำเร็จ',
                    text: `${p.patient_name} (HN: ${p.hn})`,
                    timer: 1600,
                    showConfirmButton: false,
                });
            }
        } catch (err: any) {
            Swal.fire({
                icon: 'info',
                title: 'ไม่พบข้อมูลหรือไม่ได้เชื่อมต่อ HOSxP API',
                text: err.response?.data?.message || 'ท่านสามารถกรอกข้อมูลผู้ป่วยลงในแบบฟอร์มได้โดยตรง',
            });
        } finally {
            setIsLookingUp(false);
        }
    };

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (mode === 'edit' && followup) {
            put(`/discharge-followups/${followup.id}`, {
                onSuccess: () => {
                    Swal.fire({
                        icon: 'success',
                        title: 'บันทึกการแก้ไขเรียบร้อยแล้ว',
                        timer: 1500,
                        showConfirmButton: false,
                    });
                },
            });
        } else {
            post('/discharge-followups', {
                onSuccess: () => {
                    Swal.fire({
                        icon: 'success',
                        title: 'บันทึกข้อมูลเรียบร้อยแล้ว',
                        timer: 1500,
                        showConfirmButton: false,
                    });
                },
            });
        }
    };

    const isEmergencyAlert =
        data.overall_symptom === 'warning_signs' ||
        data.summary_result === 'urgent_evaluation' ||
        data.actions_taken.includes('coordinate_emergency');

    return (
        <MainLayout>
            <PageTitle
                title={mode === 'edit' ? 'แก้ไขบันทึกการโทรติดตามผู้ป่วยหลังจำหน่าย' : 'บันทึกการโทรติดตามผู้ป่วยหลังจำหน่าย'}
                subTitle="ระบบติดตามเยี่ยมผู้ป่วยหลังจำหน่าย"
                rightContent={
                    <div className="d-flex flex-wrap align-items-center gap-2">
                        {mode === 'create' && (
                            <Button
                                variant="info"
                                size="sm"
                                onClick={openDischargedPicker}
                                className="text-white d-inline-flex align-items-center gap-1 shadow-sm"
                            >
                                <IconifyIcon icon="tabler:bed" className="fs-16" />
                                เลือกผู้ป่วยในที่จำหน่ายแล้ว (ย้อนหลัง 1 เดือน)
                            </Button>
                        )}
                        {mode === 'edit' && followup && (
                            <Link
                                href={`/discharge-followups/${followup.id}`}
                                className="btn btn-outline-primary btn-sm d-inline-flex align-items-center gap-1"
                            >
                                <IconifyIcon icon="tabler:printer" className="fs-16" />
                                ดูหน้าพิมพ์แบบฟอร์ม
                            </Link>
                        )}
                        <Link
                            href="/discharge-followups"
                            className="btn btn-outline-secondary btn-sm d-inline-flex align-items-center gap-1"
                        >
                            <IconifyIcon icon="tabler:arrow-left" className="fs-16" />
                            กลับหน้ารายการ
                        </Link>
                    </div>
                }
            />

            {/* ── แถบเลือกผู้ป่วยในที่จำหน่ายแล้ว (ย้อนหลังไม่เกิน 1 เดือน) ─────── */}
            {mode === 'create' && (
                <Card className="border-info border shadow-xs mb-3 bg-info-subtle">
                    <CardBody className="py-2 px-3 d-flex flex-wrap align-items-center justify-content-between gap-2">
                        <div className="d-flex align-items-center gap-2 text-dark">
                            <IconifyIcon icon="tabler:hospital-user" className="fs-22 text-info flex-shrink-0" />
                            <div className="small">
                                <strong>ดึงข้อมูลผู้ป่วยในที่จำหน่ายแล้ว (ย้อนหลังไม่เกิน 1 เดือน):</strong>{' '}
                                แสดงวันนอน วันจำหน่าย โรค และอาการ/สาเหตุที่นอน รพ. เพื่อนำมาบันทึกการเยี่ยมทันที
                            </div>
                        </div>
                        <Button
                            variant="info"
                            size="sm"
                            onClick={openDischargedPicker}
                            className="text-white fw-semibold d-inline-flex align-items-center gap-1"
                        >
                            <IconifyIcon icon="tabler:list-search" className="fs-16" />
                            คลิกเลือกผู้ป่วยจากรายชื่อจำหน่าย
                        </Button>
                    </CardBody>
                </Card>
            )}

            <Form onSubmit={handleSubmit}>
                <Card className="border-0 shadow-sm mb-4">
                    <CardBody className="p-3 p-md-4">
                        {/* ── หัวกระดาษแบบฟอร์ม ────────────────────────────────────────── */}
                        <div className="text-center pb-3 mb-3 border-bottom">
                            <h4 className="fw-bold text-dark mb-1">แบบบันทึกการโทรติดตามเยี่ยมผู้ป่วยหลังจำหน่าย</h4>
                            <h5 className="fw-semibold text-primary mb-2">โรงพยาบาลสมเด็จพระยุพราชตะพานหิน</h5>
                            <div className="text-muted small">
                                <strong>คำชี้แจง:</strong> ทำเครื่องหมาย ☑ ในช่องที่ตรงกับผลการติดตาม และบันทึกเฉพาะข้อมูลที่จำเป็น
                            </div>
                        </div>

                        {isEmergencyAlert && (
                            <Alert variant="danger" className="d-flex align-items-center gap-2 py-2 mb-3">
                                <IconifyIcon icon="tabler:ambulance" className="fs-24 flex-shrink-0" />
                                <div>
                                    <strong>แจ้งเตือนอาการฉุกเฉิน / อาการเตือน:</strong> หากพบอาการฉุกเฉิน ให้ประสานบริการฉุกเฉินทันที
                                    ไม่รอการรายงานศูนย์คุณภาพ
                                </div>
                            </Alert>
                        )}

                        {/* ── สรุปข้อมูลการนอน รพ. ครั้งนั้น (เมื่อดึงข้อมูลมาจากผู้ป่วยใน) ── */}
                        {(data.an || data.admit_date || data.admit_reason || data.phone) && (
                            <div className="p-3 mb-3 rounded-2 border border-primary-subtle bg-primary-subtle">
                                <Row className="g-3 align-items-center">
                                    <Col lg={8} md={7}>
                                        <div className="d-flex flex-wrap align-items-center gap-2 mb-2">
                                            <span className="fw-bold text-primary d-flex align-items-center gap-1">
                                                <IconifyIcon icon="tabler:clipboard-heart" className="fs-18" />
                                                ข้อมูลการนอนโรงพยาบาลครั้งที่จำหน่าย {data.an ? `(AN: ${data.an})` : ''}
                                            </span>
                                            {data.los_days !== '' && data.los_days !== null && (
                                                <Badge bg="primary">จำนวนวันนอน {data.los_days} วัน</Badge>
                                            )}
                                        </div>
                                        <Row className="g-2 small text-dark">
                                            <Col sm={4}>
                                                <strong>วันนอน (รับไว้):</strong> {formatThaiSlashDate(data.admit_date) || '-'}
                                            </Col>
                                            <Col sm={4}>
                                                <strong>วันจำหน่าย:</strong> {formatThaiSlashDate(data.discharge_date) || '-'}
                                            </Col>
                                            <Col sm={4}>
                                                <strong>โรค/การวินิจฉัย:</strong> {data.diagnosis || '-'}
                                            </Col>
                                            <Col xs={12}>
                                                <strong>อาการ / สาเหตุที่นอน รพ. ครั้งนั้น:</strong> {data.admit_reason || '-'}
                                            </Col>
                                        </Row>
                                    </Col>

                                    <Col lg={4} md={5}>
                                        <div
                                            className={`bg-white rounded-3 px-3 py-2 shadow-sm border ${
                                                data.phone ? 'border-success border-2' : 'border-warning'
                                            }`}
                                        >
                                            <div className="d-flex align-items-center justify-content-between">
                                                <div className="d-flex align-items-center gap-2">
                                                    <div
                                                        className={`rounded-circle d-flex align-items-center justify-content-center flex-shrink-0 ${
                                                            data.phone
                                                                ? 'bg-success-subtle text-success'
                                                                : 'bg-warning-subtle text-warning'
                                                        }`}
                                                        style={{ width: '42px', height: '42px' }}
                                                    >
                                                        <IconifyIcon
                                                            icon={data.phone ? 'tabler:phone-call' : 'tabler:phone-off'}
                                                            className="fs-22"
                                                        />
                                                    </div>
                                                    <div>
                                                        <div className="text-muted fw-semibold" style={{ fontSize: '11.5px' }}>
                                                            เบอร์โทรศัพท์ผู้ป่วย / ญาติ
                                                        </div>
                                                        {data.phone ? (
                                                            <a
                                                                href={`tel:${data.phone.replace(/[^0-9+]/g, '')}`}
                                                                className="fw-bold text-success text-decoration-none d-block"
                                                                style={{ fontSize: '1.3rem', letterSpacing: '0.5px', lineHeight: 1.2 }}
                                                                title="คลิกเพื่อโทรออก"
                                                            >
                                                                {data.phone}
                                                            </a>
                                                        ) : (
                                                            <div className="fw-semibold text-warning small">ไม่พบเบอร์โทรในระบบ</div>
                                                        )}
                                                    </div>
                                                </div>

                                                {data.phone && (
                                                    <Button
                                                        type="button"
                                                        variant="outline-success"
                                                        size="sm"
                                                        className="px-2 py-1"
                                                        title="คัดลอกเบอร์โทรศัพท์"
                                                        onClick={() => {
                                                            navigator.clipboard.writeText(data.phone);
                                                            Swal.fire({
                                                                icon: 'success',
                                                                title: 'คัดลอกเบอร์โทรศัพท์แล้ว',
                                                                text: data.phone,
                                                                timer: 1200,
                                                                showConfirmButton: false,
                                                                toast: true,
                                                                position: 'top-end',
                                                            });
                                                        }}
                                                    >
                                                        <IconifyIcon icon="tabler:copy" className="fs-16" />
                                                    </Button>
                                                )}
                                            </div>
                                        </div>
                                    </Col>
                                </Row>
                            </div>
                        )}

                        {/* ══════════════════════════════════════════════════════════════
                            หมวดที่ 1: ข้อมูลผู้ป่วย
                        ══════════════════════════════════════════════════════════════ */}
                        <div className="border rounded-2 mb-4">
                            <div style={SECTION_HEADER_STYLE} className="d-flex align-items-center justify-content-between flex-wrap gap-2">
                                <span className="d-flex align-items-center gap-2">
                                    <IconifyIcon icon="tabler:user-heart" className="fs-20" />
                                    <span>ข้อมูลผู้ป่วย</span>
                                </span>
                                <span className="small fw-normal opacity-75">เลือกจากรายชื่อผู้ป่วยจำหน่าย / ค้นหาด้วย HN / หรือกรอกด้วยตนเอง</span>
                            </div>

                            <div className="p-3 bg-white">
                                <Row className="g-3">
                                    {/* แถว 1: HN (พร้อมปุ่มค้นหา), AN, ชื่อ-สกุล, อายุ */}
                                    <Col lg={4} md={6}>
                                        <Form.Label className="fw-semibold mb-1">HN</Form.Label>
                                        <InputGroup>
                                            <Form.Control
                                                type="text"
                                                placeholder="เช่น 9622 หรือ 000009622"
                                                value={data.hn}
                                                onChange={(e) => setData('hn', e.target.value)}
                                                onKeyDown={(e) => {
                                                    if (e.key === 'Enter') {
                                                        e.preventDefault();
                                                        handleLookupHn();
                                                    }
                                                }}
                                                isInvalid={!!errors.hn}
                                            />
                                            <Button
                                                variant="outline-primary"
                                                type="button"
                                                onClick={handleLookupHn}
                                                disabled={isLookingUp}
                                                className="d-inline-flex align-items-center gap-1"
                                            >
                                                {isLookingUp ? (
                                                    <Spinner size="sm" animation="border" />
                                                ) : (
                                                    <IconifyIcon icon="tabler:database-search" className="fs-16" />
                                                )}
                                                <span>ค้นหา HN</span>
                                            </Button>
                                        </InputGroup>
                                        {errors.hn && <div className="invalid-feedback d-block">{errors.hn}</div>}
                                    </Col>

                                    <Col lg={2} md={6}>
                                        <Form.Label className="fw-semibold mb-1">AN (ผู้ป่วยใน)</Form.Label>
                                        <Form.Control
                                            type="text"
                                            placeholder="เลข AN"
                                            value={data.an}
                                            onChange={(e) => setData('an', e.target.value)}
                                        />
                                    </Col>

                                    <Col lg={4} md={8}>
                                        <Form.Label className="fw-semibold mb-1">
                                            ชื่อ–สกุล <span className="text-danger">*</span>
                                        </Form.Label>
                                        <Form.Control
                                            type="text"
                                            placeholder="ระบุคำนำหน้า ชื่อ-นามสกุลผู้ป่วย"
                                            value={data.patient_name}
                                            onChange={(e) => setData('patient_name', e.target.value)}
                                            isInvalid={!!errors.patient_name}
                                            required
                                        />
                                        <Form.Control.Feedback type="invalid">{errors.patient_name}</Form.Control.Feedback>
                                    </Col>

                                    <Col lg={2} md={4}>
                                        <Form.Label className="fw-semibold mb-1">อายุ (ปี)</Form.Label>
                                        <InputGroup>
                                            <Form.Control
                                                type="number"
                                                min={0}
                                                max={150}
                                                placeholder="อายุ"
                                                value={data.age}
                                                onChange={(e) => setData('age', e.target.value === '' ? '' : Number(e.target.value))}
                                                isInvalid={!!errors.age}
                                            />
                                            <InputGroup.Text>ปี</InputGroup.Text>
                                        </InputGroup>
                                    </Col>

                                    {/* แถว 2: หอผู้ป่วย/หน่วยงาน, โรค/การวินิจฉัย, อาการ/สาเหตุที่นอน รพ. */}
                                    <Col md={4}>
                                        <Form.Label className="fw-semibold mb-1">หอผู้ป่วย/หน่วยงาน</Form.Label>
                                        <Form.Control
                                            type="text"
                                            list="ward-department-suggestions"
                                            placeholder="เลือกหรือพิมพ์ชื่อหอผู้ป่วย/หน่วยงาน"
                                            value={data.ward_department}
                                            onChange={(e) => setData('ward_department', e.target.value)}
                                            isInvalid={!!errors.ward_department}
                                        />
                                        <datalist id="ward-department-suggestions">
                                            {wardSuggestions.map((name) => (
                                                <option key={name} value={name} />
                                            ))}
                                        </datalist>
                                    </Col>

                                    <Col md={8}>
                                        <Form.Label className="fw-semibold mb-1">โรค/การวินิจฉัย (เมื่อจำหน่าย)</Form.Label>
                                        <Form.Control
                                            type="text"
                                            placeholder="ระบุโรคหลัก หรือรหัส/ชื่อการวินิจฉัย"
                                            value={data.diagnosis}
                                            onChange={(e) => setData('diagnosis', e.target.value)}
                                            isInvalid={!!errors.diagnosis}
                                        />
                                    </Col>

                                    <Col xs={12}>
                                        <Form.Label className="fw-semibold mb-1">อาการ / สาเหตุที่นอน รพ. ครั้งนั้น</Form.Label>
                                        <Form.Control
                                            type="text"
                                            placeholder="อาการสำคัญ / การวินิจฉัยแรกรับที่เป็นสาเหตุให้นอนโรงพยาบาลครั้งนี้"
                                            value={data.admit_reason}
                                            onChange={(e) => setData('admit_reason', e.target.value)}
                                        />
                                    </Col>

                                    {/* แถว 3: วันนอน, วันที่จำหน่าย, จำนวนวันนอน, เบอร์โทรศัพท์ */}
                                    <Col lg={3} md={4}>
                                        <Form.Label className="fw-semibold mb-1">
                                            วันที่รับไว้ (วันนอน) <span className="badge bg-primary-subtle text-primary fs-11">พ.ศ.</span>
                                        </Form.Label>
                                        <ThaiDatePicker
                                            value={data.admit_date}
                                            onChange={(val) => setData('admit_date', val)}
                                        />
                                    </Col>

                                    <Col lg={3} md={4}>
                                        <Form.Label className="fw-semibold mb-1">
                                            วันที่จำหน่าย <span className="badge bg-primary-subtle text-primary fs-11">พ.ศ.</span>
                                        </Form.Label>
                                        <ThaiDatePicker
                                            value={data.discharge_date}
                                            onChange={(val) => setData('discharge_date', val)}
                                            isInvalid={!!errors.discharge_date}
                                        />
                                    </Col>

                                    <Col lg={2} md={4}>
                                        <Form.Label className="fw-semibold mb-1">จำนวนวันนอน</Form.Label>
                                        <InputGroup>
                                            <Form.Control
                                                type="number"
                                                min={0}
                                                placeholder="0"
                                                value={data.los_days}
                                                onChange={(e) => setData('los_days', e.target.value === '' ? '' : Number(e.target.value))}
                                            />
                                            <InputGroup.Text>วัน</InputGroup.Text>
                                        </InputGroup>
                                    </Col>

                                    <Col lg={4} md={6}>
                                        <Form.Label className="fw-semibold mb-1">เบอร์โทรศัพท์</Form.Label>
                                        <InputGroup>
                                            <InputGroup.Text>
                                                <IconifyIcon icon="tabler:phone" />
                                            </InputGroup.Text>
                                            <Form.Control
                                                type="text"
                                                placeholder="เบอร์โทรศัพท์ผู้ป่วย/ญาติ"
                                                value={data.phone}
                                                onChange={(e) => setData('phone', e.target.value)}
                                                isInvalid={!!errors.phone}
                                            />
                                        </InputGroup>
                                    </Col>

                                    <Col lg={12} md={6}>
                                        <Form.Label className="fw-semibold mb-1 d-block">ความเสี่ยง</Form.Label>
                                        <div className="d-flex flex-wrap gap-2">
                                            {RISK_LEVEL_OPTIONS.map((opt) => (
                                                <FormCheckTile
                                                    key={opt.value}
                                                    label={opt.label}
                                                    checked={data.risk_level === opt.value}
                                                    variant={opt.badgeBg as any}
                                                    onClick={() => toggleSingleChoice('risk_level', opt.value)}
                                                />
                                            ))}
                                        </div>
                                    </Col>

                                    {/* แถว 4: วันที่โทร, เวลา, ครั้งที่, ผู้ให้ข้อมูล */}
                                    <Col lg={3} md={4}>
                                        <Form.Label className="fw-semibold mb-1">
                                            วันที่โทร <span className="badge bg-primary-subtle text-primary fs-11">พ.ศ.</span>{' '}
                                            <span className="text-danger">*</span>
                                        </Form.Label>
                                        <ThaiDatePicker
                                            value={data.call_date}
                                            onChange={(val) => setData('call_date', val)}
                                            isInvalid={!!errors.call_date}
                                        />
                                        {errors.call_date && <div className="invalid-feedback d-block">{errors.call_date}</div>}
                                    </Col>

                                    <Col lg={2} md={4}>
                                        <Form.Label className="fw-semibold mb-1">เวลา (น.)</Form.Label>
                                        <Form.Control
                                            type="time"
                                            value={data.call_time}
                                            onChange={(e) => setData('call_time', e.target.value)}
                                            isInvalid={!!errors.call_time}
                                        />
                                    </Col>

                                    <Col lg={2} md={4}>
                                        <Form.Label className="fw-semibold mb-1">ครั้งที่</Form.Label>
                                        <Form.Control
                                            type="number"
                                            min={1}
                                            max={99}
                                            value={data.call_attempt}
                                            onChange={(e) => setData('call_attempt', Number(e.target.value) || 1)}
                                        />
                                    </Col>

                                    <Col lg={5} md={12}>
                                        <Form.Label className="fw-semibold mb-1 d-block">ผู้ให้ข้อมูล</Form.Label>
                                        <div className="d-flex flex-wrap gap-2">
                                            {INFORMANT_OPTIONS.map((opt) => (
                                                <FormCheckTile
                                                    key={opt.value}
                                                    label={opt.label}
                                                    checked={data.informant === opt.value}
                                                    onClick={() => toggleSingleChoice('informant', opt.value)}
                                                />
                                            ))}
                                        </div>
                                    </Col>

                                    {/* แถว 5: ผลการติดต่อ */}
                                    <Col xs={12} className="pt-2 border-top">
                                        <Form.Label className="fw-semibold mb-2 d-block">
                                            ผลการติดต่อ <span className="text-danger">*</span>
                                        </Form.Label>
                                        <Row className="g-2 align-items-center">
                                            <Col xs="auto">
                                                <FormCheckTile
                                                    label="ติดต่อได้"
                                                    checked={data.contact_result === 'contacted'}
                                                    variant="success"
                                                    onClick={() => setData('contact_result', 'contacted')}
                                                />
                                            </Col>
                                            <Col xs="auto">
                                                <FormCheckTile
                                                    label="ติดต่อไม่ได้"
                                                    checked={data.contact_result === 'unreachable'}
                                                    variant="warning"
                                                    onClick={() => {
                                                        setData((prev) => ({
                                                            ...prev,
                                                            contact_result: 'unreachable',
                                                            summary_result: prev.summary_result || 'unable_to_follow',
                                                        }));
                                                    }}
                                                />
                                            </Col>
                                            <Col sm={5} md={4}>
                                                <div className="d-flex align-items-start gap-2">
                                                    <span className="small text-muted text-nowrap pt-2">นัดโทรซ้ำวันที่:</span>
                                                    <div className="flex-grow-1">
                                                        <ThaiDatePicker
                                                            size="sm"
                                                            value={data.repeat_call_date}
                                                            onChange={(val) => setData('repeat_call_date', val)}
                                                            placeholder="วว/ดด/ปปปป (พ.ศ.)"
                                                        />
                                                    </div>
                                                </div>
                                            </Col>
                                            <Col xs="auto">
                                                <FormCheckTile
                                                    label="อื่น ๆ"
                                                    checked={data.contact_result === 'other'}
                                                    onClick={() => setData('contact_result', 'other')}
                                                />
                                            </Col>
                                            <Col sm={4} md={3}>
                                                <Form.Control
                                                    size="sm"
                                                    type="text"
                                                    placeholder="ระบุผลการติดต่ออื่น ๆ..."
                                                    value={data.contact_result_other}
                                                    onChange={(e) => {
                                                        const val = e.target.value;
                                                        setData((prev) => ({
                                                            ...prev,
                                                            contact_result_other: val,
                                                            contact_result: val ? 'other' : prev.contact_result,
                                                        }));
                                                    }}
                                                />
                                            </Col>
                                        </Row>
                                    </Col>
                                </Row>
                            </div>
                        </div>

                        {/* ══════════════════════════════════════════════════════════════
                            หมวดที่ 2: ผลการติดตามเยี่ยม (กรณีติดต่อได้)
                        ══════════════════════════════════════════════════════════════ */}
                        <div className="border rounded-2 mb-4">
                            <div style={SECTION_HEADER_STYLE} className="d-flex align-items-center gap-2">
                                <IconifyIcon icon="tabler:stethoscope" className="fs-20" />
                                <span>ผลการติดตามเยี่ยม (กรณีติดต่อได้)</span>
                            </div>

                            <div className="p-3 bg-white">
                                <div className="d-flex flex-column gap-3">
                                    <Row className="align-items-center g-2 pb-2 border-bottom">
                                        <Col md={3} className="fw-semibold text-dark">
                                            อาการโดยรวม
                                        </Col>
                                        <Col md={9} className="d-flex flex-wrap gap-2">
                                            {OVERALL_SYMPTOM_OPTIONS.map((opt) => (
                                                <FormCheckTile
                                                    key={opt.value}
                                                    label={opt.label}
                                                    checked={data.overall_symptom === opt.value}
                                                    variant={opt.value === 'warning_signs' ? 'danger' : opt.value === 'worsened' ? 'warning' : 'success'}
                                                    onClick={() => toggleSingleChoice('overall_symptom', opt.value)}
                                                />
                                            ))}
                                        </Col>
                                    </Row>

                                    <Row className="align-items-center g-2 pb-2 border-bottom">
                                        <Col md={3} className="fw-semibold text-dark">
                                            การใช้ยา
                                        </Col>
                                        <Col md={9} className="d-flex flex-wrap gap-2">
                                            {MEDICATION_USE_OPTIONS.map((opt) => (
                                                <FormCheckTile
                                                    key={opt.value}
                                                    label={opt.label}
                                                    checked={data.medication_use === opt.value}
                                                    variant={opt.value === 'problem' ? 'warning' : opt.value === 'correct' ? 'success' : 'primary'}
                                                    onClick={() => toggleSingleChoice('medication_use', opt.value)}
                                                />
                                            ))}
                                        </Col>
                                    </Row>

                                    <Row className="align-items-center g-2 pb-2 border-bottom">
                                        <Col md={3} className="fw-semibold text-dark">
                                            การดูแลตนเอง
                                        </Col>
                                        <Col md={9} className="d-flex flex-wrap gap-2">
                                            {SELF_CARE_OPTIONS.map((opt) => (
                                                <FormCheckTile
                                                    key={opt.value}
                                                    label={opt.label}
                                                    checked={data.self_care === opt.value}
                                                    variant={opt.value === 'problem' ? 'warning' : opt.value === 'able' ? 'success' : 'primary'}
                                                    onClick={() => toggleSingleChoice('self_care', opt.value)}
                                                />
                                            ))}
                                        </Col>
                                    </Row>

                                    <Row className="align-items-center g-2 pb-2 border-bottom">
                                        <Col md={3} className="fw-semibold text-dark">
                                            การมาตามนัด
                                        </Col>
                                        <Col md={9} className="d-flex flex-wrap gap-2">
                                            {APPOINTMENT_OPTIONS.map((opt) => (
                                                <FormCheckTile
                                                    key={opt.value}
                                                    label={opt.label}
                                                    checked={data.appointment_adherence === opt.value}
                                                    variant={opt.value === 'problem' ? 'warning' : opt.value === 'ready' ? 'success' : 'primary'}
                                                    onClick={() => toggleSingleChoice('appointment_adherence', opt.value)}
                                                />
                                            ))}
                                        </Col>
                                    </Row>

                                    <Row className="align-items-center g-2">
                                        <Col md={3} className="fw-bold text-primary">
                                            สรุปผล
                                        </Col>
                                        <Col md={9} className="d-flex flex-wrap gap-2">
                                            {SUMMARY_RESULT_OPTIONS.map((opt) => (
                                                <FormCheckTile
                                                    key={opt.value}
                                                    label={opt.label}
                                                    checked={data.summary_result === opt.value}
                                                    variant={opt.badgeBg === 'secondary' ? 'primary' : (opt.badgeBg as any)}
                                                    onClick={() => toggleSingleChoice('summary_result', opt.value)}
                                                />
                                            ))}
                                        </Col>
                                    </Row>
                                </div>
                            </div>
                        </div>

                        {/* ══════════════════════════════════════════════════════════════
                            หมวดที่ 3: ปัญหาที่พบและการแก้ไขเบื้องต้น (กรอกเมื่อพบปัญหา)
                        ══════════════════════════════════════════════════════════════ */}
                        <div className="border rounded-2 mb-4">
                            <div style={SECTION_HEADER_STYLE} className="d-flex align-items-center gap-2">
                                <IconifyIcon icon="tabler:first-aid-kit" className="fs-20" />
                                <span>ปัญหาที่พบและการแก้ไขเบื้องต้น (กรอกเมื่อพบปัญหา)</span>
                            </div>

                            <div className="p-3 bg-white">
                                <Row className="g-3">
                                    <Col xs={12}>
                                        <Form.Label className="fw-semibold mb-1">ปัญหาที่พบ</Form.Label>
                                        <Form.Control
                                            as="textarea"
                                            rows={2}
                                            placeholder="ระบุอาการ/ปัญหาการใช้ยา/การดูแลตนเอง หรือข้อกังวลที่พบจากการติดตาม..."
                                            value={data.problem_found_detail}
                                            onChange={(e) => setData('problem_found_detail', e.target.value)}
                                        />
                                    </Col>

                                    <Col xs={12}>
                                        <Form.Label className="fw-semibold mb-2 d-block">การแก้ไข (เลือกได้มากกว่า 1 ข้อ)</Form.Label>
                                        <div className="d-flex flex-wrap align-items-center gap-2">
                                            {ACTION_TAKEN_OPTIONS.map((opt) => (
                                                <FormCheckTile
                                                    key={opt.value}
                                                    label={opt.label}
                                                    checked={data.actions_taken.includes(opt.value)}
                                                    variant={opt.value === 'coordinate_emergency' ? 'danger' : 'primary'}
                                                    onClick={() => toggleActionTaken(opt.value)}
                                                />
                                            ))}
                                            <div style={{ minWidth: '240px', flex: '1 1 240px', maxWidth: '360px' }}>
                                                <Form.Control
                                                    size="sm"
                                                    type="text"
                                                    placeholder="ระบุการแก้ไขอื่น ๆ (ถ้ามี)..."
                                                    value={data.action_other_detail}
                                                    onChange={(e) => {
                                                        const val = e.target.value;
                                                        setData((prev) => {
                                                            const nextActions = new Set(prev.actions_taken);
                                                            if (val) nextActions.add('other');
                                                            return {
                                                                ...prev,
                                                                action_other_detail: val,
                                                                actions_taken: Array.from(nextActions),
                                                            };
                                                        });
                                                    }}
                                                />
                                            </div>
                                        </div>
                                    </Col>

                                    <Col xs={12}>
                                        <Form.Label className="fw-semibold mb-1">รายละเอียด/ผลหลังแก้ไข</Form.Label>
                                        <Form.Control
                                            type="text"
                                            placeholder="ระบุรายละเอียดการให้คำแนะนำ/การประสานงาน และผลลัพธ์หลังแก้ไขเบื้องต้น..."
                                            value={data.resolution_detail}
                                            onChange={(e) => setData('resolution_detail', e.target.value)}
                                        />
                                    </Col>

                                    <Col lg={4} md={12}>
                                        <Form.Label className="fw-semibold mb-1 d-block">สถานะ</Form.Label>
                                        <div className="d-flex flex-wrap gap-2">
                                            {RESOLUTION_STATUS_OPTIONS.map((opt) => (
                                                <FormCheckTile
                                                    key={opt.value}
                                                    label={opt.label}
                                                    checked={data.resolution_status === opt.value}
                                                    variant={opt.badgeBg as any}
                                                    onClick={() => toggleSingleChoice('resolution_status', opt.value)}
                                                />
                                            ))}
                                        </div>
                                    </Col>

                                    <Col lg={5} md={7}>
                                        <Form.Label className="fw-semibold mb-1">ผู้รับผิดชอบ</Form.Label>
                                        <Form.Control
                                            type="text"
                                            placeholder="ระบุชื่อผู้รับผิดชอบติดตามเคส..."
                                            value={data.responsible_person}
                                            onChange={(e) => setData('responsible_person', e.target.value)}
                                        />
                                    </Col>

                                    <Col lg={3} md={5}>
                                        <Form.Label className="fw-semibold mb-1">
                                            นัดติดตาม <span className="badge bg-primary-subtle text-primary fs-11">พ.ศ.</span>
                                        </Form.Label>
                                        <ThaiDatePicker
                                            value={data.next_followup_date}
                                            onChange={(val) => setData('next_followup_date', val)}
                                        />
                                    </Col>
                                </Row>
                            </div>
                        </div>

                        {/* ══════════════════════════════════════════════════════════════
                            หมวดที่ 4: การส่งต่อข้อมูลสู่ศูนย์คุณภาพ
                        ══════════════════════════════════════════════════════════════ */}
                        <div className="border rounded-2 mb-3">
                            <div style={SECTION_HEADER_STYLE} className="d-flex align-items-center gap-2">
                                <IconifyIcon icon="tabler:shield-check" className="fs-20" />
                                <span>การส่งต่อข้อมูลสู่ศูนย์คุณภาพ</span>
                            </div>

                            <div className="p-3 bg-white">
                                <Row className="g-3">
                                    <Col xs={12}>
                                        <div className="d-flex flex-wrap gap-2">
                                            {QUALITY_REFERRAL_OPTIONS.map((opt) => (
                                                <FormCheckTile
                                                    key={opt.value}
                                                    label={opt.label}
                                                    checked={data.quality_center_referral === opt.value}
                                                    variant={opt.value === 'refer_quality_center' ? 'warning' : 'primary'}
                                                    onClick={() => toggleSingleChoice('quality_center_referral', opt.value)}
                                                />
                                            ))}
                                        </div>
                                    </Col>

                                    <Col xs={12}>
                                        <Form.Label className="fw-semibold mb-1">ประเด็นส่งต่อ</Form.Label>
                                        <Form.Control
                                            type="text"
                                            placeholder="ระบุประเด็นความเสี่ยง / ข้อร้องเรียน / โอกาสพัฒนา..."
                                            value={data.referral_issue}
                                            onChange={(e) => setData('referral_issue', e.target.value)}
                                        />
                                    </Col>

                                    <Col lg={3} md={4}>
                                        <Form.Label className="fw-semibold mb-1">
                                            วันที่ส่ง <span className="badge bg-primary-subtle text-primary fs-11">พ.ศ.</span>
                                        </Form.Label>
                                        <ThaiDatePicker
                                            value={data.referral_date}
                                            onChange={(val) => setData('referral_date', val)}
                                        />
                                    </Col>

                                    <Col lg={2} md={3}>
                                        <Form.Label className="fw-semibold mb-1">เวลา (น.)</Form.Label>
                                        <Form.Control
                                            type="time"
                                            value={data.referral_time}
                                            onChange={(e) => setData('referral_time', e.target.value)}
                                        />
                                    </Col>

                                    <Col lg={7} md={5}>
                                        <Form.Label className="fw-semibold mb-1">ผู้รับข้อมูล</Form.Label>
                                        <Form.Control
                                            type="text"
                                            placeholder="ระบุชื่อผู้รับข้อมูล / เจ้าหน้าที่ศูนย์คุณภาพ..."
                                            value={data.information_receiver}
                                            onChange={(e) => setData('information_receiver', e.target.value)}
                                        />
                                    </Col>

                                    <Col lg={5} md={12}>
                                        <Form.Label className="fw-semibold mb-1 d-block">ผลรับข้อมูล</Form.Label>
                                        <div className="d-flex flex-wrap gap-2">
                                            {RECEIVE_STATUS_OPTIONS.map((opt) => (
                                                <FormCheckTile
                                                    key={opt.value}
                                                    label={opt.label}
                                                    checked={data.receive_status === opt.value}
                                                    variant={opt.value === 'acknowledged' ? 'success' : 'warning'}
                                                    onClick={() => toggleSingleChoice('receive_status', opt.value)}
                                                />
                                            ))}
                                        </div>
                                    </Col>

                                    <Col lg={7} md={12}>
                                        <Form.Label className="fw-semibold mb-1">ผลดำเนินการ/ติดตาม</Form.Label>
                                        <Form.Control
                                            type="text"
                                            placeholder="ระบุผลการดำเนินการหรือการติดตามจากศูนย์คุณภาพ..."
                                            value={data.quality_followup_result}
                                            onChange={(e) => setData('quality_followup_result', e.target.value)}
                                        />
                                    </Col>

                                    <Col md={6} className="pt-2 border-top">
                                        <Form.Label className="fw-semibold mb-1">ผู้บันทึก</Form.Label>
                                        <Form.Control
                                            type="text"
                                            placeholder="ชื่อ-สกุลผู้บันทึกการโทรติดตาม"
                                            value={data.recorder_name}
                                            onChange={(e) => setData('recorder_name', e.target.value)}
                                        />
                                    </Col>

                                    <Col md={6} className="pt-2 border-top">
                                        <Form.Label className="fw-semibold mb-1">ตำแหน่ง/หน่วยงาน</Form.Label>
                                        <Form.Control
                                            type="text"
                                            list="ward-department-suggestions"
                                            placeholder="ระบุตำแหน่ง / หอผู้ป่วย / หน่วยงานของผู้บันทึก"
                                            value={data.recorder_position_department}
                                            onChange={(e) => setData('recorder_position_department', e.target.value)}
                                        />
                                    </Col>
                                </Row>
                            </div>
                        </div>

                        {/* ── หมายเหตุท้ายแบบฟอร์มตามต้นฉบับ PDF ────────────────────────── */}
                        <div className="p-3 rounded-2 bg-warning-subtle border border-warning-subtle text-dark small mb-4">
                            <strong>หมายเหตุ:</strong> หากพบอาการฉุกเฉิน ให้ประสานบริการฉุกเฉินทันที ไม่รอการรายงานศูนย์คุณภาพ
                            และส่งข้อมูลผ่านช่องทางที่โรงพยาบาลกำหนด โดยจำกัดข้อมูลส่วนบุคคลเท่าที่จำเป็น
                        </div>

                        {/* ── ปุ่มบันทึก ────────────────────────────────────────────────── */}
                        <div className="d-flex justify-content-end align-items-center gap-2 pt-2 border-top">
                            <Link href="/discharge-followups" className="btn btn-light border px-4">
                                ยกเลิก
                            </Link>
                            <Button
                                type="submit"
                                variant="primary"
                                disabled={processing}
                                className="px-4 d-inline-flex align-items-center gap-2 shadow-sm"
                            >
                                {processing ? (
                                    <>
                                        <Spinner size="sm" animation="border" />
                                        <span>กำลังบันทึก...</span>
                                    </>
                                ) : (
                                    <>
                                        <IconifyIcon icon="tabler:device-floppy" className="fs-18" />
                                        <span>{mode === 'edit' ? 'บันทึกการแก้ไข' : 'บันทึกแบบฟอร์ม'}</span>
                                    </>
                                )}
                            </Button>
                        </div>
                    </CardBody>
                </Card>
            </Form>

            {/* ══════════════════════════════════════════════════════════════════
                MODAL: เลือกผู้ป่วยในที่จำหน่ายแล้วย้อนหลังไม่เกิน 1 เดือน
            ══════════════════════════════════════════════════════════════════ */}
            <Modal show={showPickerModal} onHide={() => setShowPickerModal(false)} size="xl" scrollable centered>
                <Modal.Header closeButton className="bg-primary text-white">
                    <Modal.Title className="fs-16 d-flex align-items-center gap-2">
                        <IconifyIcon icon="tabler:bed" className="fs-20" />
                        <span>เลือกรายชื่อผู้ป่วยในที่จำหน่ายแล้ว (ย้อนหลังไม่เกิน 1 เดือน)</span>
                    </Modal.Title>
                </Modal.Header>
                <Modal.Body style={{ minHeight: '460px' }}>
                    <Row className="g-2 mb-3 align-items-end">
                        <Col md={3}>
                            <Form.Label className="small fw-semibold mb-1">หอผู้ป่วยใน (ตึก)</Form.Label>
                            <Form.Select size="sm" value={pickerWard} onChange={(e) => setPickerWard(e.target.value)}>
                                <option value="">ทุกหอผู้ป่วยใน</option>
                                {pickerWardList.map((w) => (
                                    <option key={w} value={w}>
                                        {w}
                                    </option>
                                ))}
                            </Form.Select>
                        </Col>
                        <Col md={2}>
                            <Form.Label className="small fw-semibold mb-1">
                                จำหน่ายตั้งแต่ <span className="badge bg-primary-subtle text-primary fs-10">พ.ศ.</span>
                            </Form.Label>
                            <ThaiDatePicker
                                size="sm"
                                showThaiDatePreview={false}
                                minDate={dischargeWindow?.min_date}
                                maxDate={pickerEndDate || dischargeWindow?.max_date}
                                value={pickerStartDate}
                                onChange={(val) => setPickerStartDate(val)}
                            />
                        </Col>
                        <Col md={2}>
                            <Form.Label className="small fw-semibold mb-1">
                                ถึงวันที่ <span className="badge bg-primary-subtle text-primary fs-10">พ.ศ.</span>
                            </Form.Label>
                            <ThaiDatePicker
                                size="sm"
                                showThaiDatePreview={false}
                                minDate={pickerStartDate || dischargeWindow?.min_date}
                                maxDate={dischargeWindow?.max_date}
                                value={pickerEndDate}
                                onChange={(val) => setPickerEndDate(val)}
                            />
                        </Col>
                        <Col md={3}>
                            <Form.Label className="small fw-semibold mb-1">ค้นหาผู้ป่วย / โรค / อาการ</Form.Label>
                            <Form.Control
                                type="text"
                                size="sm"
                                placeholder="ชื่อ-สกุล, HN, AN, โรค, อาการ..."
                                value={pickerSearch}
                                onChange={(e) => setPickerSearch(e.target.value)}
                            />
                        </Col>
                        <Col md={2}>
                            <Button
                                variant="primary"
                                size="sm"
                                className="w-100"
                                disabled={isLoadingDischarged}
                                onClick={() => loadDischargedForPicker(pickerStartDate, pickerEndDate)}
                            >
                                {isLoadingDischarged ? <Spinner size="sm" animation="border" /> : 'ค้นหา HOSxP'}
                            </Button>
                        </Col>
                    </Row>

                    {dischargedError && <Alert variant="warning" className="py-2 small">{dischargedError}</Alert>}

                    <div className="table-responsive border rounded">
                        <Table hover size="sm" className="align-middle mb-0">
                            <thead className="bg-light">
                                <tr>
                                    <th className="ps-2">ผู้ป่วย (HN / AN)</th>
                                    <th>หอผู้ป่วย</th>
                                    <th>วันนอน - วันจำหน่าย</th>
                                    <th>โรค / การวินิจฉัย</th>
                                    <th>อาการ / สาเหตุที่นอน รพ.</th>
                                    <th className="text-center pe-2">เลือก</th>
                                </tr>
                            </thead>
                            <tbody>
                                {isLoadingDischarged ? (
                                    <tr>
                                        <td colSpan={6} className="text-center py-4">
                                            <Spinner animation="border" size="sm" variant="primary" className="me-2" />
                                            กำลังดึงข้อมูลจาก HOSxP...
                                        </td>
                                    </tr>
                                ) : filteredPickerPatients.length === 0 ? (
                                    <tr>
                                        <td colSpan={6} className="text-center py-4 text-muted">
                                            ไม่พบรายชื่อผู้ป่วยในที่จำหน่ายในช่วงเวลาที่เลือก
                                        </td>
                                    </tr>
                                ) : (
                                    filteredPickerPatients.slice(0, 200).map((p) => (
                                        <tr key={p.an}>
                                            <td className="ps-2">
                                                <div className="fw-semibold">{p.patient_name}</div>
                                                <div className="small text-muted">
                                                    HN: {p.hn} | AN: <strong className="text-primary">{p.an}</strong>
                                                    {p.age !== null ? ` | ${p.age} ปี` : ''}
                                                </div>
                                            </td>
                                            <td>
                                                <Badge bg="info-subtle" className="text-info border border-info-subtle">
                                                    {p.ward_name || '-'}
                                                </Badge>
                                            </td>
                                            <td className="text-nowrap small">
                                                <div>นอน: {formatThaiSlashDate(p.admit_date)}</div>
                                                <div>จำหน่าย: <strong>{formatThaiSlashDate(p.discharge_date)}</strong> ({p.los_days} วัน)</div>
                                            </td>
                                            <td className="small">{p.diagnosis || '-'}</td>
                                            <td className="small">{p.admit_reason || '-'}</td>
                                            <td className="text-center pe-2">
                                                <Button
                                                    size="sm"
                                                    variant="primary"
                                                    onClick={() => {
                                                        applyDischargedPatient(p);
                                                        setShowPickerModal(false);
                                                    }}
                                                >
                                                    เลือก
                                                </Button>
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </Table>
                    </div>
                </Modal.Body>
            </Modal>
        </MainLayout>
    );
};

export default DischargeFollowupFormPage;
