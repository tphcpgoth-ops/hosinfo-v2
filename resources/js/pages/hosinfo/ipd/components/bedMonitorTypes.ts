export interface BedVitalPrev {
    temp?: number | null;
    pulse?: number | null;
    rr?: number | null;
    bps?: number | null;
    bpd?: number | null;
    spo2?: number | null;
}

export interface BedVitals {
    temp: number | null;
    pulse: number | null;
    rr: number | null;
    bps: number | null;
    bpd: number | null;
    map: number | null;
    spo2: number | null;
    fbs: number | null;
    urine: number | null;
    sedation: number | null;
    mews_score: number | null;
    prev?: BedVitalPrev;
    recorded_at: string | null;
    hours_since_recorded: number | null;
    source: string | null;
}

export interface BedLabItem {
    lab_code: string;
    lab_name: string;
    result: string;
    numeric_value: number | null;
    normal_ref: string;
    is_abnormal: boolean;
    is_critical: boolean;
    reported_at: string | null;
}

export interface BedPatientStatusFlags {
    severe_type_id: number | null;
    severe_name: string | null;
    npo: boolean;
    no_visit: boolean;
    confirm_discharge: boolean;
    estimate_discharge_date: string | null;
    home_leave: boolean;
    operation_status: string | null;
    emergency_admit: boolean;
}

export interface BedPatient {
    an: string;
    hn: string;
    vn: string;
    pname: string;
    fname: string;
    lname: string;
    full_name: string;
    sex: string;
    age_y: number;
    age_m: number;
    regdate: string | null;
    admit_datetime: string | null;
    admit_hours: number | null;
    is_new_admit_today: boolean;
    admdate: number;
    prediag: string;
    provision_dx: string;
    pdx: string;
    diag_text: string;
    clinical_search_text: string;
    drugallergy: string | null;
    doctorname: string | null;
    pttypename: string | null;
    income: number;
    weight_kg: number | null;
    image: string | null;
    status_flags: BedPatientStatusFlags;
    vitals: BedVitals;
    labs: BedLabItem[];
}

export interface BedSlot {
    bedno: string;
    bedname: string;
    roomno: string;
    room_name: string;
    is_occupied: boolean;
    is_locked: boolean;
    is_spare: boolean;
    is_extra_inactive?: boolean;
    bedtype: string;
    patient: BedPatient | null;
}

export interface MonitorSetting {
    ward_code: string;
    refresh_interval_sec: number;
    theme_mode: 'dark' | 'light';
    sound_enabled: boolean;
    sort_critical_first: boolean;
    show_empty_beds: boolean;
    privacy_mask_name: boolean;
    grid_density: 'compact' | 'standard' | 'large';
    auto_rotate_sec: number;
    line_notify_enabled: boolean;
    line_notify_department_ids: number[];
    line_notify_user_ids: number[];
    line_cooldown_minutes: number;
}

export type AlertCategory = 'vital' | 'lab' | 'status' | 'keyword';
export type AlertOperator = 'gte' | 'gt' | 'lte' | 'lt' | 'outside_range' | 'between' | 'contains_any' | 'boolean_true';
export type AlertSeverity = 'critical' | 'warning' | 'info';

export interface MonitorRule {
    id: number;
    ward_code: string | null;
    category: AlertCategory;
    rule_name: string;
    target_field: string;
    lab_item_query: string | null;
    operator: AlertOperator;
    threshold_min: number | null;
    threshold_max: number | null;
    keyword_text: string | null;
    severity: AlertSeverity;
    badge_label: string | null;
    badge_icon: string;
    play_sound: boolean;
    notify_line: boolean;
    is_active: boolean;
    sort_order: number;
}

export interface TriggeredAlert {
    rule_id: number;
    category: AlertCategory;
    target_field: string;
    severity: AlertSeverity;
    label: string;
    detail_text: string;
    icon: string;
    signature: string;
    is_acknowledged: boolean;
    play_sound: boolean;
    notify_line: boolean;
}

export interface EvaluatedBed {
    slot: BedSlot;
    alerts: TriggeredAlert[];
    highestSeverity: 'critical' | 'warning' | 'info' | 'normal';
    hasUnackedCritical: boolean;
    hasUnackedSound: boolean;
    fieldSeverity: Record<string, AlertSeverity>;
}

export const VITAL_FIELD_META: Record<string, { label: string; unit: string }> = {
    temp: { label: 'อุณหภูมิ (Temp)', unit: '°C' },
    pulse: { label: 'ชีพจร (Pulse / HR)', unit: 'bpm' },
    rr: { label: 'การหายใจ (RR)', unit: '/min' },
    bps: { label: 'ความดันตัวบน (SBP)', unit: 'mmHg' },
    bpd: { label: 'ความดันตัวล่าง (DBP)', unit: 'mmHg' },
    map: { label: 'ค่าเฉลี่ยความดัน (MAP)', unit: 'mmHg' },
    spo2: { label: 'ออกซิเจนปลายนิ้ว (SpO2)', unit: '%' },
    fbs: { label: 'น้ำตาลในเลือด (FBS/DTX)', unit: 'mg/dL' },
    mews_score: { label: 'คะแนนเตือนภัย (SOS / MEWS)', unit: 'คะแนน' },
    urine: { label: 'ปัสสาวะ (Urine Output)', unit: 'mL' },
    hours_since_recorded: { label: 'ระยะเวลาตั้งแต่ลง V/S ล่าสุด', unit: 'ชม.' },
};

export const STATUS_FIELD_META: Record<string, { label: string; needsThreshold: boolean; unit?: string }> = {
    drug_allergy: { label: 'มีประวัติแพ้ยา (Drug Allergy)', needsThreshold: false },
    severe_type: { label: 'ระดับความรุนแรงผู้ป่วย (Severity 1–4)', needsThreshold: true, unit: 'ระดับ' },
    new_admit_hours: { label: 'ผู้ป่วยรับใหม่ภายใน (ชั่วโมงแรก)', needsThreshold: true, unit: 'ชม.' },
    long_los_days: { label: 'จำนวนวันนอน รพ. สะสม (Long Stay)', needsThreshold: true, unit: 'วัน' },
    npo: { label: 'งดน้ำงดอาหาร (NPO)', needsThreshold: false },
    no_visit: { label: 'งดเยี่ยม (No Visit)', needsThreshold: false },
    confirm_discharge: { label: 'ยืนยัน/วางแผนจำหน่ายวันนี้ (Discharge Plan)', needsThreshold: false },
    high_income: { label: 'ค่าใช้จ่ายสะสมสูงเกินเกณฑ์', needsThreshold: true, unit: 'บาท' },
};

export const OPERATOR_LABELS: Record<AlertOperator, string> = {
    gte: 'มากกว่าหรือเท่ากับ (≥)',
    gt: 'มากกว่า (>)',
    lte: 'น้อยกว่าหรือเท่ากับ (≤)',
    lt: 'น้อยกว่า (<)',
    outside_range: 'อยู่นอกช่วงปกติ (< Min หรือ > Max)',
    between: 'อยู่ระหว่างช่วง (Min ถึง Max)',
    contains_any: 'มีคำสำคัญใดคำหนึ่งต่อไปนี้',
    boolean_true: 'เป็นจริง / มีข้อมูล',
};

function checkNumericCondition(
    val: number | null | undefined,
    op: AlertOperator,
    minVal: number | null,
    maxVal: number | null
): boolean {
    if (val === null || val === undefined || Number.isNaN(val)) return false;
    switch (op) {
        case 'gte':
            return minVal !== null && val >= minVal;
        case 'gt':
            return minVal !== null && val > minVal;
        case 'lte':
            return minVal !== null && val <= minVal;
        case 'lt':
            return minVal !== null && val < minVal;
        case 'outside_range':
            return (minVal !== null && val < minVal) || (maxVal !== null && val > maxVal);
        case 'between':
            return minVal !== null && maxVal !== null && val >= minVal && val <= maxVal;
        default:
            return false;
    }
}

const SEVERITY_RANK: Record<string, number> = {
    critical: 3,
    warning: 2,
    info: 1,
    normal: 0,
};

function upgradeFieldSeverity(map: Record<string, AlertSeverity>, key: string, sev: AlertSeverity) {
    if (!map[key] || SEVERITY_RANK[sev] > SEVERITY_RANK[map[key]]) {
        map[key] = sev;
    }
}

export function evaluateBedAlerts(
    slot: BedSlot,
    rules: MonitorRule[],
    ackMap: Record<string, string> = {}
): EvaluatedBed {
    if (!slot.is_occupied || !slot.patient) {
        return {
            slot,
            alerts: [],
            highestSeverity: 'normal',
            hasUnackedCritical: false,
            hasUnackedSound: false,
            fieldSeverity: {},
        };
    }

    const pt = slot.patient;
    const alerts: TriggeredAlert[] = [];
    const fieldSeverity: Record<string, AlertSeverity> = {};

    const activeRules = rules.filter((r) => r.is_active);

    for (const rule of activeRules) {
        const baseLabel = rule.badge_label || rule.rule_name;
        const icon = rule.badge_icon || 'tabler:alert-triangle';

        if (rule.category === 'vital') {
            const rawVal = (pt.vitals as any)?.[rule.target_field] as number | null | undefined;
            if (checkNumericCondition(rawVal, rule.operator, rule.threshold_min, rule.threshold_max)) {
                const unit = VITAL_FIELD_META[rule.target_field]?.unit || '';
                const formatted =
                    rule.target_field === 'temp'
                        ? Number(rawVal).toFixed(1)
                        : Number.isInteger(rawVal)
                          ? String(rawVal)
                          : Number(rawVal).toFixed(1);
                const sig = `${pt.an}:r${rule.id}:${formatted}`;
                const isAck = Boolean(ackMap[sig]);

                // หากมีกฎระดับ Critical ของฟิลด์เดียวกันทำงานแล้ว ไม่ต้องแสดงกฎ Warning ซ้ำในฟิลด์เดิม
                const existingSameFieldCrit = alerts.some(
                    (a) => a.category === 'vital' && a.target_field === rule.target_field && a.severity === 'critical'
                );
                if (rule.severity !== 'critical' && existingSameFieldCrit) {
                    continue;
                }

                const uiFieldKey = rule.target_field === 'bps' || rule.target_field === 'bpd' || rule.target_field === 'map' ? 'bp' : rule.target_field;
                upgradeFieldSeverity(fieldSeverity, uiFieldKey, rule.severity);

                alerts.push({
                    rule_id: rule.id,
                    category: 'vital',
                    target_field: rule.target_field,
                    severity: rule.severity,
                    label: `${baseLabel} ${formatted}${unit}`,
                    detail_text: `${rule.rule_name}: ค่าปัจจุบัน ${formatted} ${unit}`,
                    icon,
                    signature: sig,
                    is_acknowledged: isAck,
                    play_sound: rule.play_sound,
                    notify_line: rule.notify_line,
                });
            }
        } else if (rule.category === 'lab') {
            if (rule.target_field === 'any_critical_lab') {
                const critLabs = (pt.labs || []).filter((l) => l.is_critical);
                if (critLabs.length > 0) {
                    const summary = critLabs
                        .slice(0, 2)
                        .map((l) => `${l.lab_name} (${l.result})`)
                        .join(', ');
                    const sig = `${pt.an}:r${rule.id}:${critLabs.map((l) => `${l.lab_code}=${l.result}`).join('|')}`.slice(0, 180);
                    upgradeFieldSeverity(fieldSeverity, 'lab', rule.severity);
                    alerts.push({
                        rule_id: rule.id,
                        category: 'lab',
                        target_field: rule.target_field,
                        severity: rule.severity,
                        label: `${baseLabel}: ${summary}`,
                        detail_text: `ผลตรวจค่าวิกฤต: ${summary}`,
                        icon,
                        signature: sig,
                        is_acknowledged: Boolean(ackMap[sig]),
                        play_sound: rule.play_sound,
                        notify_line: rule.notify_line,
                    });
                }
            } else if (rule.target_field === 'any_abnormal_lab') {
                const abnLabs = (pt.labs || []).filter((l) => l.is_abnormal && !l.is_critical);
                if (abnLabs.length > 0) {
                    const summary = abnLabs
                        .slice(0, 2)
                        .map((l) => `${l.lab_name} (${l.result})`)
                        .join(', ');
                    const sig = `${pt.an}:r${rule.id}:${abnLabs.length}`;
                    upgradeFieldSeverity(fieldSeverity, 'lab', rule.severity);
                    alerts.push({
                        rule_id: rule.id,
                        category: 'lab',
                        target_field: rule.target_field,
                        severity: rule.severity,
                        label: `${baseLabel} (${abnLabs.length}): ${summary}`,
                        detail_text: `ผล Lab ผิดปกติ: ${summary}`,
                        icon,
                        signature: sig,
                        is_acknowledged: Boolean(ackMap[sig]),
                        play_sound: rule.play_sound,
                        notify_line: rule.notify_line,
                    });
                }
            } else if (rule.target_field === 'custom_lab' && rule.lab_item_query) {
                const q = rule.lab_item_query.trim().toLowerCase();
                const matchedLabs = (pt.labs || []).filter(
                    (l) => l.lab_code.toLowerCase() === q || l.lab_name.toLowerCase().includes(q)
                );

                for (const lab of matchedLabs) {
                    let hit = false;
                    if (rule.operator === 'contains_any' && rule.keyword_text) {
                        const kws = rule.keyword_text
                            .split(',')
                            .map((k) => k.trim().toLowerCase())
                            .filter(Boolean);
                        hit = kws.some((k) => lab.result.toLowerCase().includes(k));
                    } else {
                        hit = checkNumericCondition(lab.numeric_value, rule.operator, rule.threshold_min, rule.threshold_max);
                    }

                    if (hit) {
                        const sig = `${pt.an}:r${rule.id}:${lab.lab_code}=${lab.result}`.slice(0, 180);
                        upgradeFieldSeverity(fieldSeverity, 'lab', rule.severity);
                        alerts.push({
                            rule_id: rule.id,
                            category: 'lab',
                            target_field: 'custom_lab',
                            severity: rule.severity,
                            label: `${baseLabel}: ${lab.lab_name} = ${lab.result}`,
                            detail_text: `${rule.rule_name} (${lab.lab_name}: ${lab.result})`,
                            icon,
                            signature: sig,
                            is_acknowledged: Boolean(ackMap[sig]),
                            play_sound: rule.play_sound,
                            notify_line: rule.notify_line,
                        });
                        break;
                    }
                }
            }
        } else if (rule.category === 'status') {
            let hit = false;
            let extra = '';

            switch (rule.target_field) {
                case 'drug_allergy':
                    hit = Boolean(pt.drugallergy);
                    extra = pt.drugallergy ? ` (${pt.drugallergy.slice(0, 28)})` : '';
                    break;
                case 'severe_type':
                    hit = checkNumericCondition(pt.status_flags?.severe_type_id, rule.operator, rule.threshold_min, rule.threshold_max);
                    extra = pt.status_flags?.severe_name ? ` (${pt.status_flags.severe_name})` : '';
                    break;
                case 'new_admit_hours':
                    hit =
                        pt.admit_hours !== null &&
                        pt.admit_hours >= 0 &&
                        checkNumericCondition(pt.admit_hours, rule.operator, rule.threshold_min, rule.threshold_max);
                    extra = pt.admit_hours !== null ? ` (${pt.admit_hours} ชม.)` : '';
                    break;
                case 'long_los_days':
                    hit = checkNumericCondition(pt.admdate, rule.operator, rule.threshold_min, rule.threshold_max);
                    extra = ` (${pt.admdate} วัน)`;
                    break;
                case 'high_income':
                    hit = checkNumericCondition(pt.income, rule.operator, rule.threshold_min, rule.threshold_max);
                    extra = ` (${Math.round(pt.income).toLocaleString()} บ.)`;
                    break;
                case 'npo':
                    hit = Boolean(pt.status_flags?.npo);
                    break;
                case 'no_visit':
                    hit = Boolean(pt.status_flags?.no_visit);
                    break;
                case 'confirm_discharge':
                    hit = Boolean(pt.status_flags?.confirm_discharge);
                    break;
            }

            if (hit) {
                const sig = `${pt.an}:r${rule.id}:status`;
                alerts.push({
                    rule_id: rule.id,
                    category: 'status',
                    target_field: rule.target_field,
                    severity: rule.severity,
                    label: `${baseLabel}${extra}`,
                    detail_text: `${rule.rule_name}${extra}`,
                    icon,
                    signature: sig,
                    is_acknowledged: Boolean(ackMap[sig]),
                    play_sound: rule.play_sound,
                    notify_line: rule.notify_line,
                });
            }
        } else if (rule.category === 'keyword' && rule.keyword_text) {
            const haystack = (pt.clinical_search_text || pt.diag_text || '').toLowerCase();
            if (haystack) {
                const keywords = rule.keyword_text
                    .split(',')
                    .map((k) => k.trim())
                    .filter(Boolean);
                const found = keywords.find((kw) => haystack.includes(kw.toLowerCase()));
                if (found) {
                    const sig = `${pt.an}:r${rule.id}:${found.toLowerCase()}`;
                    alerts.push({
                        rule_id: rule.id,
                        category: 'keyword',
                        target_field: 'clinical_text',
                        severity: rule.severity,
                        label: `${baseLabel} (${found})`,
                        detail_text: `ตรวจพบคำสำคัญ "${found}" ในข้อมูลอาการ/การรักษา`,
                        icon,
                        signature: sig,
                        is_acknowledged: Boolean(ackMap[sig]),
                        play_sound: rule.play_sound,
                        notify_line: rule.notify_line,
                    });
                }
            }
        }
    }

    // เรียงรายการแจ้งเตือนบนเตียง: Critical -> Warning -> Info
    alerts.sort((a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity]);

    let highestSeverity: 'critical' | 'warning' | 'info' | 'normal' = 'normal';
    if (alerts.some((a) => a.severity === 'critical')) highestSeverity = 'critical';
    else if (alerts.some((a) => a.severity === 'warning')) highestSeverity = 'warning';
    else if (alerts.some((a) => a.severity === 'info')) highestSeverity = 'info';

    const hasUnackedCritical = alerts.some((a) => a.severity === 'critical' && !a.is_acknowledged);
    const hasUnackedSound = alerts.some((a) => a.play_sound && !a.is_acknowledged);

    return {
        slot,
        alerts,
        highestSeverity,
        hasUnackedCritical,
        hasUnackedSound,
        fieldSeverity,
    };
}

export function formatPatientDisplayName(pt: BedPatient, privacyMask: boolean): string {
    if (!privacyMask) {
        return pt.full_name || `${pt.pname}${pt.fname} ${pt.lname}`.trim();
    }
    const first = `${pt.pname || ''}${pt.fname || ''}`.trim();
    const lastInitial = pt.lname ? `${pt.lname.slice(0, 2)}***` : '';
    return `${first} ${lastInitial}`.trim();
}

export function formatThaiShortDateTime(isoStr: string | null | undefined): string {
    if (!isoStr) return '-';
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return '-';
    const months = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${d.getDate()} ${months[d.getMonth()]} ${hh}:${mm}`;
}

/**
 * สร้างเสียงสัญญาณเตือนสไตล์เครื่องมอนิเตอร์ทางการแพทย์ (IEC 60601 Clinical Chime) ผ่าน Web Audio API โดยไม่ต้องพึ่งพาไฟล์เสียงภายนอก
 */
export function playClinicalAlertChime(level: 'critical' | 'warning' = 'critical'): void {
    if (typeof window === 'undefined') return;
    try {
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const notes = level === 'critical' ? [880, 987.77, 880, 1174.66] : [659.25, 783.99];
        const spacing = level === 'critical' ? 0.16 : 0.22;

        notes.forEach((freq, idx) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(freq, ctx.currentTime + idx * spacing);

            gain.gain.setValueAtTime(0.001, ctx.currentTime + idx * spacing);
            gain.gain.exponentialRampToValueAtTime(0.16, ctx.currentTime + idx * spacing + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + idx * spacing + 0.13);

            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(ctx.currentTime + idx * spacing);
            osc.stop(ctx.currentTime + idx * spacing + 0.14);
        });

        setTimeout(() => {
            ctx.close().catch(() => {});
        }, 1200);
    } catch {
        // ข้ามกรณีเบราว์เซอร์บล็อก Autoplay ก่อนผู้ใช้คลิกหน้าจอครั้งแรก
    }
}
