export interface DischargeFollowupRecord {
    id: number;
    patient_name: string;
    hn: string | null;
    an: string | null;
    age: number | null;
    ward_department: string | null;
    diagnosis: string | null;
    admit_reason: string | null;
    admit_date: string | null;
    discharge_date: string | null;
    los_days: number | null;
    phone: string | null;
    risk_level: 'high' | 'medium' | 'low' | string | null;

    call_date: string | null;
    call_time: string | null;
    call_attempt: number;
    informant: 'patient' | 'relative_caregiver' | string | null;

    contact_result: 'contacted' | 'unreachable' | 'other' | string | null;
    repeat_call_date: string | null;
    contact_result_other: string | null;

    overall_symptom: 'improved' | 'worsened' | 'warning_signs' | string | null;
    medication_use: 'correct' | 'problem' | 'not_assessed' | string | null;
    self_care: 'able' | 'problem' | 'not_assessed' | string | null;
    appointment_adherence: 'ready' | 'problem' | 'no_appointment' | string | null;
    summary_result: 'no_problem' | 'problem_found' | 'urgent_evaluation' | 'unable_to_follow' | string | null;

    problem_found_detail: string | null;
    actions_taken: string[] | null;
    action_other_detail: string | null;
    resolution_detail: string | null;
    resolution_status: 'resolved' | 'ongoing' | string | null;
    responsible_person: string | null;
    next_followup_date: string | null;

    quality_center_referral: 'not_applicable' | 'refer_quality_center' | string | null;
    referral_issue: string | null;
    referral_date: string | null;
    referral_time: string | null;
    information_receiver: string | null;
    receive_status: 'acknowledged' | 'pending_reply' | string | null;
    quality_followup_result: string | null;

    recorder_name: string | null;
    recorder_position_department: string | null;
    created_at?: string;
    updated_at?: string;
}

export interface DischargedPatientItem {
    an: string;
    hn: string;
    patient_name: string;
    age: number | null;
    phone: string;
    ward: string;
    ward_name: string;
    admit_date: string;
    admit_time?: string;
    discharge_date: string;
    discharge_time?: string;
    los_days: number;
    pdx: string;
    pdx_name: string;
    dx0?: string;
    dx1?: string;
    diagnosis: string;
    prediag: string;
    cc: string;
    admit_reason: string;
    dchtype_name?: string;
    dchstts_name?: string;
    followup_count?: number;
    latest_followup?: {
        id: number;
        call_date: string | null;
        call_attempt: number;
        contact_result: string | null;
        summary_result: string | null;
        resolution_status: string | null;
    } | null;
}

export const RISK_LEVEL_OPTIONS = [
    { value: 'high', label: 'สูง', badgeBg: 'danger' },
    { value: 'medium', label: 'ปานกลาง', badgeBg: 'warning' },
    { value: 'low', label: 'ต่ำ', badgeBg: 'success' },
] as const;

export const INFORMANT_OPTIONS = [
    { value: 'patient', label: 'ผู้ป่วย' },
    { value: 'relative_caregiver', label: 'ญาติ/ผู้ดูแล' },
] as const;

export const CONTACT_RESULT_OPTIONS = [
    { value: 'contacted', label: 'ติดต่อได้', badgeBg: 'success' },
    { value: 'unreachable', label: 'ติดต่อไม่ได้', badgeBg: 'warning' },
    { value: 'other', label: 'อื่น ๆ', badgeBg: 'secondary' },
] as const;

export const OVERALL_SYMPTOM_OPTIONS = [
    { value: 'improved', label: 'ดีขึ้น/คงที่ตามคาด' },
    { value: 'worsened', label: 'ไม่ดีขึ้น/แย่ลง' },
    { value: 'warning_signs', label: 'มีอาการเตือน' },
] as const;

export const MEDICATION_USE_OPTIONS = [
    { value: 'correct', label: 'ถูกต้อง' },
    { value: 'problem', label: 'มีปัญหา' },
    { value: 'not_assessed', label: 'ไม่ได้ประเมิน/ไม่เกี่ยวข้อง' },
] as const;

export const SELF_CARE_OPTIONS = [
    { value: 'able', label: 'ทำได้' },
    { value: 'problem', label: 'มีปัญหา' },
    { value: 'not_assessed', label: 'ไม่ได้ประเมิน/ไม่เกี่ยวข้อง' },
] as const;

export const APPOINTMENT_OPTIONS = [
    { value: 'ready', label: 'ทราบ/พร้อมมาตามนัด' },
    { value: 'problem', label: 'มีปัญหา' },
    { value: 'no_appointment', label: 'ไม่มีนัด/ไม่ทราบ' },
] as const;

export const SUMMARY_RESULT_OPTIONS = [
    { value: 'no_problem', label: 'ไม่พบปัญหา', badgeBg: 'success' },
    { value: 'problem_found', label: 'พบปัญหา', badgeBg: 'warning' },
    { value: 'urgent_evaluation', label: 'ต้องประเมินเร่งด่วน', badgeBg: 'danger' },
    { value: 'unable_to_follow', label: 'ติดตามไม่ได้', badgeBg: 'secondary' },
] as const;

export const ACTION_TAKEN_OPTIONS = [
    { value: 'advice', label: 'ให้คำแนะนำ' },
    { value: 'coordinate_doctor_nurse', label: 'ประสานแพทย์/พยาบาล' },
    { value: 'schedule_appointment', label: 'นัดตรวจ' },
    { value: 'refer_coc', label: 'ส่งต่อทีม COC' },
    { value: 'refer_pcu', label: 'ส่งต่อ รพ.สต.' },
    { value: 'coordinate_emergency', label: 'ประสานบริการฉุกเฉิน' },
    { value: 'other', label: 'อื่น ๆ' },
] as const;

export const RESOLUTION_STATUS_OPTIONS = [
    { value: 'resolved', label: 'แก้ไขแล้ว', badgeBg: 'success' },
    { value: 'ongoing', label: 'ยังไม่สิ้นสุด', badgeBg: 'warning' },
] as const;

export const QUALITY_REFERRAL_OPTIONS = [
    { value: 'not_applicable', label: 'ไม่เข้าเกณฑ์ส่งต่อ' },
    { value: 'refer_quality_center', label: 'ส่งต่อศูนย์คุณภาพ (ปัญหาความเสี่ยง/ข้อร้องเรียน/โอกาสพัฒนา/อื่น ๆ)' },
] as const;

export const RECEIVE_STATUS_OPTIONS = [
    { value: 'acknowledged', label: 'รับทราบแล้ว' },
    { value: 'pending_reply', label: 'รอการตอบกลับ' },
] as const;

export const getOptionLabel = (
    options: readonly { value: string; label: string }[],
    val: string | null | undefined,
    fallback = '-'
): string => {
    if (!val) return fallback;
    return options.find((o) => o.value === val)?.label || fallback;
};

/**
 * แปลงวันที่ YYYY-MM-DD เป็น วัน/เดือน/ปี (พ.ศ.) เช่น 24/12/2569
 */
export const formatThaiSlashDate = (dateStr: string | null | undefined): string => {
    if (!dateStr) return '';
    const clean = String(dateStr).split('T')[0];
    const parts = clean.split('-');
    if (parts.length !== 3) return dateStr;
    const y = parseInt(parts[0], 10);
    const m = parts[1];
    const d = parts[2];
    const buddhistYear = y < 2400 ? y + 543 : y;
    return `${d}/${m}/${buddhistYear}`;
};
