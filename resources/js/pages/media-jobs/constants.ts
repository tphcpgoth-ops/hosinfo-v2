export interface MediaCategoryItem {
    id: number;
    code: string;
    name: string;
    description: string | null;
    work_mode: 'production' | 'event' | string;
    default_sla_days: number;
    icon: string;
    color: string;
}

export interface MediaAttachmentItem {
    id: number;
    job_id: number;
    attachment_type: 'request_file' | 'request_link' | 'delivery_file' | 'delivery_link' | string;
    revision_round: number;
    file_name: string;
    file_path_or_url: string;
    file_size: number | null;
    mime_type: string | null;
    created_at: string;
    uploader?: { id: number; name: string } | null;
}

export interface MediaLogItem {
    id: number;
    job_id: number;
    action: string;
    from_status: string | null;
    to_status: string | null;
    note: string | null;
    created_at: string;
    actor?: { id: number; name: string } | null;
}

export interface MediaEvaluationItem {
    id: number;
    job_id: number;
    rating_speed: number;
    rating_quality: number;
    rating_service: number;
    overall_rating: number;
    comment: string | null;
    created_at: string;
    evaluator?: { id: number; name: string } | null;
}

export interface MediaLineLogItem {
    id: number;
    job_id: number | null;
    target_type: 'user' | 'group' | string;
    target_line_id: string | null;
    event_type: string;
    message_summary: string | null;
    status: 'sent' | 'failed' | 'skipped' | string;
    error_message: string | null;
    created_at: string;
    job?: { id: number; job_number: string; title: string } | null;
    recipient?: { id: number; name: string } | null;
}

export interface MediaJobItem {
    id: number;
    job_number: string;
    requester_id: number;
    department_id: number | null;
    contact_phone: string | null;
    category_id: number;
    title: string;
    description: string | null;
    spec_details: Record<string, any> | null;
    requested_urgency: 'normal' | 'urgent' | 'critical' | string;
    approved_urgency: 'normal' | 'urgent' | 'critical' | string | null;
    urgency_reason: string | null;
    due_date: string;
    event_start_at: string | null;
    event_end_at: string | null;
    location: string | null;
    status: 'pending' | 'queued' | 'in_progress' | 'delivered' | 'revision' | 'completed' | 'cancelled' | string;
    queue_order: number;
    queue_rank?: number | null;
    assigned_to: number | null;
    staff_note: string | null;
    revision_count: number;
    accepted_by_staff_at: string | null;
    started_at: string | null;
    first_delivered_at: string | null;
    last_delivered_at: string | null;
    completed_at: string | null;
    created_at: string;
    updated_at: string;

    requester?: {
        id: number;
        name: string;
        signature_url?: string | null;
        line_user_id?: string | null;
        line_display_name?: string | null;
        department?: { id: number; dp_name: string } | null;
    } | null;
    department?: { id: number; dp_name: string } | null;
    category?: MediaCategoryItem | null;
    assignee?: { id: number; name: string; signature_url?: string | null } | null;
    attachments?: MediaAttachmentItem[];
    logs?: MediaLogItem[];
    evaluation?: MediaEvaluationItem | null;
    line_notifications?: MediaLineLogItem[];
    lineNotifications?: MediaLineLogItem[];
}

export interface LineStatusInfo {
    linked: boolean;
    display_name: string | null;
    linked_at: string | null;
    oa_configured: boolean;
    add_friend_url: string;
    bot_basic_id: string;
}

export const STATUS_CONFIG: Record<string, { label: string; color: string; icon: string }> = {
    pending: { label: 'รอรับเรื่อง', color: 'secondary', icon: 'tabler:inbox' },
    queued: { label: 'อยู่ในคิวรอดำเนินการ', color: 'info', icon: 'tabler:list-numbers' },
    in_progress: { label: 'กำลังดำเนินการ', color: 'primary', icon: 'tabler:progress-check' },
    delivered: { label: 'ส่งมอบแล้ว (รอผู้ขอตรวจรับ)', color: 'warning', icon: 'tabler:package-export' },
    revision: { label: 'รอแก้ไขชิ้นงาน', color: 'danger', icon: 'tabler:edit-circle' },
    completed: { label: 'รับมอบ & เสร็จสมบูรณ์', color: 'success', icon: 'tabler:circle-check-filled' },
    cancelled: { label: 'ยกเลิกใบงาน', color: 'dark', icon: 'tabler:circle-x' },
};

export const URGENCY_CONFIG: Record<string, { label: string; color: string; icon: string; desc: string }> = {
    normal: {
        label: 'ปกติ',
        color: 'success',
        icon: 'tabler:clock',
        desc: 'ล่วงหน้าตั้งแต่ 5 วันทำการขึ้นไป (จัดคิวตามลำดับปกติ)',
    },
    urgent: {
        label: 'ด่วน',
        color: 'warning',
        icon: 'tabler:bolt',
        desc: 'ต้องการใช้งานภายใน 2–4 วันทำการ (โปรดระบุเหตุผลความจำเป็น)',
    },
    critical: {
        label: 'ด่วนที่สุด',
        color: 'danger',
        icon: 'tabler:flame',
        desc: 'ภายใน 24–48 ชม. หรือภารกิจเร่งด่วนนโยบายผู้บริหาร (ต้องระบุเหตุผล)',
    },
};

export const getEffectiveUrgency = (job: Pick<MediaJobItem, 'approved_urgency' | 'requested_urgency'>): string => {
    return job.approved_urgency || job.requested_urgency || 'normal';
};

export const formatThaiDateBE = (dateStr?: string | null): string => {
    if (!dateStr) return '-';
    const clean = String(dateStr).split('T')[0].split(' ')[0];
    const parts = clean.split('-');
    if (parts.length !== 3) return dateStr;
    const y = parseInt(parts[0], 10);
    const m = parts[1];
    const d = parts[2];
    const beYear = y < 2400 ? y + 543 : y;
    return `${d}/${m}/${beYear}`;
};

export const formatThaiDateTimeBE = (dtStr?: string | null): string => {
    if (!dtStr) return '-';
    const d = new Date(dtStr);
    if (isNaN(d.getTime())) return String(dtStr);
    const pad = (n: number) => String(n).padStart(2, '0');
    const beYear = d.getFullYear() + 543;
    return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${beYear} ${pad(d.getHours())}:${pad(d.getMinutes())} น.`;
};

export const getDueCountdownInfo = (dueDateStr?: string | null, status?: string): { text: string; color: string } | null => {
    if (!dueDateStr || status === 'completed' || status === 'cancelled') return null;
    const clean = String(dueDateStr).split('T')[0];
    const due = new Date(`${clean}T00:00:00`);
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const diffDays = Math.round((due.getTime() - today.getTime()) / 86400000);

    if (diffDays < 0) {
        return { text: `เกินกำหนด ${Math.abs(diffDays)} วัน`, color: 'danger' };
    }
    if (diffDays === 0) {
        return { text: 'ครบกำหนดวันนี้', color: 'warning' };
    }
    if (diffDays <= 2) {
        return { text: `อีก ${diffDays} วัน`, color: 'warning' };
    }
    return { text: `อีก ${diffDays} วัน`, color: 'secondary' };
};
