export interface DebtSettings {
    header_emblem_type: 'garuda' | 'hospital_logo' | 'none';
    doc_prefix: string;
    doc_next_number: number;
    hospital_department_name: string;
    hospital_address: string;
    contact_phone: string;
    contact_line_id: string;
    signer_name: string;
    signer_position: string;
    signer_acting_for: string;
    due_days_round_1: number;
    due_days_round_2: number;
    due_days_round_3: number;
    qr_enabled: boolean;
    qr_mode: 'bill_payment_tag30' | 'promptpay_tag29';
    biller_id: string;
    biller_suffix: string;
    promptpay_id: string;
    merchant_name: string;
    bank_name: string;
    bank_account_no: string;
    bank_account_name: string;
    slip_verify_url: string;
    allowed_department_ids: number[];
    allowed_user_ids: number[];
}

export interface LetterHistorySummary {
    letter_id: number;
    official_doc_no: string;
    letter_ref_no: string;
    issue_date: string;
    due_date: string | null;
    followup_round: number;
    status: string;
    due_passed: boolean;
    suggested_next_round: number;
    postal_tracking_no?: string | null;
}

export interface HosxpDebtItem {
    item_key: string;
    source_type: 'rcpt_arrear' | 'vn_stat' | 'an_stat' | 'manual';
    arrear_id?: string | null;
    hn: string;
    cid: string;
    patient_name: string;
    age?: number | null;
    is_deceased: boolean;
    vn: string;
    an: string;
    patient_type: 'OPD' | 'IPD';
    service_date: string;
    discharge_date: string;
    arrear_date: string;
    aging_days: number;
    aging_bucket: string;
    pttype_code: string;
    pttype_name: string;
    paidst?: string;
    total_income: number;
    paid_amount: number;
    debt_amount: number;
    phone: string;
    inform_name?: string;
    inform_phone?: string;
    address_line1?: string;
    address_line2?: string;
    postal_code: string;
    full_address: string;
    note?: string;
    staff?: string;
    letter_history?: LetterHistorySummary | null;
}

export interface ExpenseCategoryRow {
    income_code: string;
    income_name: string;
    item_count: number;
    total_price: number;
}

export interface DebtLetterItem {
    id: number;
    letter_id: number;
    source_type: string;
    arrear_id?: string | null;
    vn?: string | null;
    an?: string | null;
    patient_type: 'OPD' | 'IPD';
    service_date?: string | null;
    discharge_date?: string | null;
    pttype_code?: string | null;
    pttype_name?: string | null;
    total_income: number;
    paid_amount: number;
    debt_amount: number;
    expense_breakdown?: ExpenseCategoryRow[] | null;
    is_cleared_in_hosxp: boolean;
    hosxp_rcpt_no?: string | null;
    last_checked_at?: string | null;
}

export interface DebtLetterRecord {
    id: number;
    letter_ref_no: string;
    official_doc_no: string;
    issue_date: string;
    due_date?: string | null;
    followup_round: number;
    previous_letter_id?: number | null;
    previous_letter?: {
        id: number;
        official_doc_no: string;
        issue_date: string;
        followup_round: number;
    } | null;
    hn: string;
    cid?: string | null;
    patient_name: string;
    recipient_name: string;
    recipient_address?: string | null;
    postal_code?: string | null;
    patient_phone?: string | null;
    total_debt_amount: number;
    baht_text?: string;
    qr_mode?: string | null;
    qr_ref1?: string | null;
    qr_ref2?: string | null;
    qr_payload?: string | null;
    qr_valid?: boolean;
    qr_error?: string | null;
    header_emblem_type: 'garuda' | 'hospital_logo' | 'none';
    custom_subject?: string | null;
    custom_body?: string | null;
    signer_name?: string | null;
    signer_position?: string | null;
    signer_acting_for?: string | null;
    status: string;
    postal_tracking_no?: string | null;
    sent_post_date?: string | null;
    paid_at?: string | null;
    paid_amount: number;
    hosxp_rcpt_no?: string | null;
    note?: string | null;
    creator?: { id: number; name: string } | null;
    items: DebtLetterItem[];
    created_at?: string;
}

export const LETTER_STATUS_CONFIG: Record<
    string,
    { label: string; color: string; icon: string }
> = {
    printed: { label: 'พิมพ์หนังสือแล้ว', color: 'info', icon: 'tabler:printer' },
    sent_post: { label: 'ส่งไปรษณีย์แล้ว', color: 'primary', icon: 'tabler:mail-forward' },
    delivered: { label: 'ผู้รับได้รับแล้ว', color: 'indigo', icon: 'tabler:mail-check' },
    returned_mail: { label: 'จดหมายตีกลับ', color: 'danger', icon: 'tabler:mail-cancel' },
    contacted: { label: 'ติดต่อได้ / รอชำระ', color: 'warning', icon: 'tabler:phone-check' },
    installment: { label: 'ผ่อนชำระ', color: 'secondary', icon: 'tabler:calendar-dollar' },
    paid: { label: 'ชำระเสร็จสิ้น', color: 'success', icon: 'tabler:circle-check-filled' },
    written_off: { label: 'จำหน่ายหนี้สูญ', color: 'dark', icon: 'tabler:file-off' },
    cancelled: { label: 'ยกเลิกฉบับนี้', color: 'secondary', icon: 'tabler:ban' },
};

export const AGING_BUCKET_CONFIG: Record<
    string,
    { label: string; color: string; minDays: number }
> = {
    '0_30': { label: 'ไม่เกิน 30 วัน', color: 'info', minDays: 0 },
    '31_60': { label: '31 - 60 วัน', color: 'primary', minDays: 31 },
    '61_90': { label: '61 - 90 วัน', color: 'warning', minDays: 61 },
    '91_180': { label: '91 - 180 วัน', color: 'orange', minDays: 91 },
    '181_365': { label: '181 - 365 วัน', color: 'danger', minDays: 181 },
    over_365: { label: 'มากกว่า 1 ปี', color: 'dark', minDays: 366 },
};

const THAI_MONTHS_FULL = [
    'มกราคม',
    'กุมภาพันธ์',
    'มีนาคม',
    'เมษายน',
    'พฤษภาคม',
    'มิถุนายน',
    'กรกฎาคม',
    'สิงหาคม',
    'กันยายน',
    'ตุลาคม',
    'พฤศจิกายน',
    'ธันวาคม',
];

export function formatMoney(val?: number | string | null): string {
    const num = Number(val ?? 0);
    if (Number.isNaN(num)) return '0.00';
    return num.toLocaleString('th-TH', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    });
}

export function formatThaiDateBE(iso?: string | null): string {
    if (!iso) return '-';
    const clean = String(iso).split('T')[0].trim();
    const parts = clean.split('-');
    if (parts.length !== 3) return clean;
    const y = parseInt(parts[0], 10);
    const m = parts[1];
    const d = parts[2];
    if (!y) return clean;
    const be = y < 2400 ? y + 543 : y;
    return `${d}/${m}/${be}`;
}

export function formatThaiDateOfficial(iso?: string | null): string {
    if (!iso) return '........................................';
    const clean = String(iso).split('T')[0].trim();
    const parts = clean.split('-');
    if (parts.length !== 3) return clean;
    const y = parseInt(parts[0], 10);
    const m = parseInt(parts[1], 10);
    const d = parseInt(parts[2], 10);
    if (!y || !m || !d) return clean;
    const be = y < 2400 ? y + 543 : y;
    const monthName = THAI_MONTHS_FULL[m - 1] || '';
    return `${d} ${monthName} ${be}`;
}

function readThaiSixDigits(numStr: string): string {
    const digits = ['', 'หนึ่ง', 'สอง', 'สาม', 'สี่', 'ห้า', 'หก', 'เจ็ด', 'แปด', 'เก้า'];
    const positions = ['', 'สิบ', 'ร้อย', 'พัน', 'หมื่น', 'แสน'];
    const trimmed = numStr.replace(/^0+/, '');
    if (!trimmed) return '';
    let out = '';
    const len = trimmed.length;
    for (let i = 0; i < len; i++) {
        const d = parseInt(trimmed[i], 10);
        const pos = len - i - 1;
        if (d === 0) continue;
        if (pos === 1 && d === 1) out += 'สิบ';
        else if (pos === 1 && d === 2) out += 'ยี่สิบ';
        else if (pos === 0 && d === 1 && len > 1) out += 'เอ็ด';
        else out += digits[d] + positions[pos];
    }
    return out;
}

function readThaiInteger(numStr: string): string {
    const trimmed = numStr.replace(/^0+/, '');
    if (!trimmed) return '';
    if (trimmed.length > 6) {
        const millions = trimmed.slice(0, trimmed.length - 6);
        const rest = trimmed.slice(-6);
        return readThaiInteger(millions) + 'ล้าน' + readThaiSixDigits(rest);
    }
    return readThaiSixDigits(trimmed);
}

export function toThaiBahtText(amount: number): string {
    if (!amount || amount <= 0) return 'ศูนย์บาทถ้วน';
    const fixed = Number(amount).toFixed(2);
    const [bahtStr, satangStr] = fixed.split('.');
    const bahtWords = readThaiInteger(bahtStr) || 'ศูนย์';
    if (satangStr === '00') {
        return `${bahtWords}บาทถ้วน`;
    }
    return `${bahtWords}บาท${readThaiInteger(satangStr)}สตางค์`;
}

function tlv(tag: string, value: string): string {
    const len = String(value.length).padStart(2, '0');
    return `${tag}${len}${value}`;
}

export function crc16CcittFalse(data: string): string {
    let crc = 0xffff;
    for (let i = 0; i < data.length; i++) {
        crc ^= data.charCodeAt(i) << 8;
        for (let b = 0; b < 8; b++) {
            if ((crc & 0x8000) !== 0) {
                crc = ((crc << 1) ^ 0x1021) & 0xffff;
            } else {
                crc = (crc << 1) & 0xffff;
            }
        }
    }
    return crc.toString(16).toUpperCase().padStart(4, '0');
}

/**
 * สร้างรหัส EMVCo Thai QR Payment ฝั่งเบราว์เซอร์ (ตรงกับ ThaiQrPayloadService ฝั่ง PHP ทุกไบต์)
 */
export function buildClientThaiQrPayload(params: {
    qr_mode: 'bill_payment_tag30' | 'promptpay_tag29';
    biller_id?: string;
    biller_suffix?: string;
    promptpay_id?: string;
    ref1?: string;
    ref2?: string;
    amount?: number;
    merchant_name?: string;
}): { valid: boolean; payload: string; error?: string; ref1: string; ref2: string } {
    const amount = Math.round(Number(params.amount ?? 0) * 100) / 100;
    const ref1 = String(params.ref1 ?? '')
        .replace(/[^A-Za-z0-9]/g, '')
        .toUpperCase()
        .slice(0, 20);
    const ref2 = String(params.ref2 ?? '')
        .replace(/[^A-Za-z0-9]/g, '')
        .toUpperCase()
        .slice(0, 20);
    const merchant = String(params.merchant_name ?? '')
        .replace(/[^A-Za-z0-9 .\-]/g, '')
        .trim()
        .toUpperCase()
        .slice(0, 25);

    if (params.qr_mode === 'bill_payment_tag30') {
        const rawBiller = String(params.biller_id ?? '').replace(/\D/g, '');
        const suffix = String(params.biller_suffix ?? '00').replace(/\D/g, '') || '00';
        const billerId =
            rawBiller.length === 13 ? rawBiller + suffix.slice(0, 2).padStart(2, '0') : rawBiller;

        if (billerId.length !== 15) {
            return {
                valid: false,
                payload: '',
                ref1,
                ref2,
                error: 'ยังไม่ได้ตั้งค่ารหัส Biller ID 15 หลัก',
            };
        }

        const safeRef1 = ref1 || '000000000';
        let sub = tlv('00', 'A000000677010112') + tlv('01', billerId) + tlv('02', safeRef1);
        if (ref2) sub += tlv('03', ref2);

        let body =
            tlv('00', '01') +
            tlv('01', amount > 0 ? '12' : '11') +
            tlv('30', sub) +
            tlv('53', '764');
        if (amount > 0) body += tlv('54', amount.toFixed(2));
        body += tlv('58', 'TH');
        if (merchant) body += tlv('59', merchant);

        const rawCrc = `${body}6304`;
        return {
            valid: true,
            payload: rawCrc + crc16CcittFalse(rawCrc),
            ref1: safeRef1,
            ref2,
        };
    }

    const pp = String(params.promptpay_id ?? '').replace(/\D/g, '');
    let targetTag = '';
    if (pp.length === 10) {
        targetTag = tlv('01', '0066' + pp.slice(1));
    } else if (pp.length === 13) {
        targetTag = tlv('02', pp);
    } else if (pp.length === 15) {
        targetTag = tlv('03', pp);
    } else {
        return {
            valid: false,
            payload: '',
            ref1,
            ref2,
            error: 'ยังไม่ได้ตั้งค่ารหัส PromptPay (10, 13 หรือ 15 หลัก)',
        };
    }

    const sub = tlv('00', 'A000000677010111') + targetTag;
    let body =
        tlv('00', '01') +
        tlv('01', amount > 0 ? '12' : '11') +
        tlv('29', sub) +
        tlv('58', 'TH') +
        tlv('53', '764');
    if (amount > 0) body += tlv('54', amount.toFixed(2));

    const rawCrc = `${body}6304`;
    return {
        valid: true,
        payload: rawCrc + crc16CcittFalse(rawCrc),
        ref1,
        ref2,
    };
}
