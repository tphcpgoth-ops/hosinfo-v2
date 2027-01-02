export interface SignableUserItem {
    id: number;
    name: string;
    role?: string;
    department_id?: number | null;
    signature_url?: string | null;
}

const THAI_PREFIXES = [
    'นายแพทย์',
    'แพทย์หญิง',
    'ทันตแพทย์หญิง',
    'ทันตแพทย์',
    'เภสัชกรหญิง',
    'เภสัชกร',
    'พยาบาลวิชาชีพ',
    'ว่าที่ร้อยตรี',
    'ว่าที่ ร.ต.',
    'นพ.',
    'พญ.',
    'ทพญ.',
    'ทพ.',
    'ภญ.',
    'ภก.',
    'นางสาว',
    'น.ส.',
    'นาย',
    'นาง',
    'ดร.',
];

function stripThaiPrefix(raw: string): string {
    let s = raw.trim().replace(/\s+/g, ' ');
    for (const p of THAI_PREFIXES) {
        if (s.startsWith(p)) {
            s = s.slice(p.length).trim();
            break;
        }
    }
    return s;
}

/**
 * ค้นหา URL ภาพลายเซ็นจากชื่อผู้ลงนาม (รองรับทั้งชื่อตรงกันเป๊ะ และกรณีมี/ไม่มีคำนำหน้าชื่อ)
 */
export function findSignatureUrlByName(
    targetName: string | null | undefined,
    users: SignableUserItem[] = []
): string | null {
    const clean = (targetName || '').trim().replace(/\s+/g, ' ');
    if (!clean) return null;

    const exact = users.find(
        (u) => u.signature_url && u.name.trim().replace(/\s+/g, ' ') === clean
    );
    if (exact?.signature_url) return exact.signature_url;

    const strippedTarget = stripThaiPrefix(clean);
    if (!strippedTarget) return null;

    const byStripped = users.find(
        (u) => u.signature_url && stripThaiPrefix(u.name) === strippedTarget
    );
    return byStripped?.signature_url || null;
}
