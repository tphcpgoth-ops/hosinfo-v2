import React, { useCallback, useEffect, useMemo, useState } from 'react';
import PageTitle from '@/components/PageTitle';
import ThaiDatePicker from '@/components/ThaiDatePicker';
import IconifyIcon from '@/components/wrappers/IconifyIcon';
import MainLayout from '@/layouts/MainLayout';
import { Alert, Badge, Button, Card, CardBody, Col, Form, Nav, Row, Spinner, Table } from 'react-bootstrap';
import { Link, router, usePage } from '@inertiajs/react';
import axios from 'axios';
import ReactSelect from 'react-select';
import Swal from 'sweetalert2';
import * as XLSX from 'xlsx';
import {
    ACTION_TAKEN_OPTIONS,
    APPOINTMENT_OPTIONS,
    CONTACT_RESULT_OPTIONS,
    DischargedPatientItem,
    DischargeFollowupRecord,
    formatThaiSlashDate,
    getOptionLabel,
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

interface DepartmentItem {
    id: number;
    dp_name: string;
}

interface IndexProps {
    followups: DischargeFollowupRecord[];
    stats: {
        total: number;
        contacted: number;
        unreachable: number;
        no_problem: number;
        problem_found: number;
        urgent: number;
        ongoing_issue: number;
        referred_quality: number;
    };
    departments: DepartmentItem[];
    recordedWards: string[];
    dischargeWindow: {
        min_date: string;
        max_date: string;
    };
    filters: {
        ward_department: string;
        summary_result: string;
        contact_result: string;
        start_date: string;
        end_date: string;
    };
}

const DischargeFollowupIndexPage: React.FC<IndexProps> = ({
    followups = [],
    stats,
    departments = [],
    recordedWards = [],
    dischargeWindow,
    filters,
}) => {
    const { props } = usePage() as any;
    const hosxpWards: { ward: string; name: string }[] = props.wards || [];

    // ตรวจสอบ query parameter ?tab=records
    const initialTab = useMemo(() => {
        if (typeof window !== 'undefined') {
            const params = new URLSearchParams(window.location.search);
            if (params.get('tab') === 'records') return 'records';
        }
        return 'discharged';
    }, []);

    const [activeTab, setActiveTab] = useState<'discharged' | 'records'>(initialTab);

    // ── State สำหรับแท็บ 1: รายชื่อผู้ป่วยในที่จำหน่ายแล้วย้อนหลังไม่เกิน 1 เดือน ──
    const [dischargedList, setDischargedList] = useState<DischargedPatientItem[]>([]);
    const [isLoadingDischarged, setIsLoadingDischarged] = useState<boolean>(false);
    const [dischargedError, setDischargedError] = useState<string>('');
    const [dchStartDate, setDchStartDate] = useState<string>(dischargeWindow?.min_date || '');
    const [dchEndDate, setDchEndDate] = useState<string>(dischargeWindow?.max_date || '');
    const [dchWardFilter, setDchWardFilter] = useState<string>('');
    const [dchVisitStatus, setDchVisitStatus] = useState<'all' | 'pending' | 'visited'>('all');
    const [dchSearchTerm, setDchSearchTerm] = useState<string>('');
    const [dchPage, setDchPage] = useState<number>(1);
    const dchPageSize = 15;

    // ── State สำหรับแท็บ 2: ประวัติบันทึกการโทรติดตาม ─────────────────────────
    const [wardFilter, setWardFilter] = useState<string>(filters?.ward_department || '');
    const [contactFilter, setContactFilter] = useState<string>(filters?.contact_result || '');
    const [summaryFilter, setSummaryFilter] = useState<string>(filters?.summary_result || '');
    const [startDate, setStartDate] = useState<string>(filters?.start_date || '');
    const [endDate, setEndDate] = useState<string>(filters?.end_date || '');
    const [searchTerm, setSearchTerm] = useState<string>('');
    const [currentPage, setCurrentPage] = useState<number>(1);
    const pageSize = 15;

    const fetchDischargedPatients = useCallback(
        async (start = dchStartDate, end = dchEndDate, ward = dchWardFilter) => {
            setIsLoadingDischarged(true);
            setDischargedError('');
            try {
                const res = await axios.get('/discharge-followups/discharged-patients', {
                    params: {
                        start_date: start,
                        end_date: end,
                        ward: ward || undefined,
                    },
                });
                if (res.data?.success) {
                    setDischargedList(res.data.data || []);
                } else {
                    setDischargedList([]);
                    setDischargedError(res.data?.message || 'ไม่สามารถดึงข้อมูลผู้ป่วยในที่จำหน่ายจาก HOSxP ได้');
                }
            } catch (err: any) {
                setDischargedList([]);
                setDischargedError(
                    err.response?.data?.message || 'ไม่สามารถเชื่อมต่อ HOSxP API เพื่อดึงรายชื่อผู้ป่วยในที่จำหน่ายแล้วได้'
                );
            } finally {
                setIsLoadingDischarged(false);
            }
        },
        [dchStartDate, dchEndDate, dchWardFilter]
    );

    useEffect(() => {
        fetchDischargedPatients(dchStartDate, dchEndDate, dchWardFilter);
    }, []);

    // ตัวเลือกตึกผู้ป่วยใน (สำหรับแท็บ 1)
    const ipdWardOptions = useMemo(() => {
        const map = new Map<string, string>();
        hosxpWards.forEach((w) => {
            if (w?.name) map.set(w.name, w.name);
        });
        dischargedList.forEach((d) => {
            if (d.ward_name) map.set(d.ward_name, d.ward_name);
        });
        return [
            { value: '', label: 'ทุกหอผู้ป่วยใน (ทั้งหมด)' },
            ...Array.from(map.values())
                .sort((a, b) => a.localeCompare(b, 'th'))
                .map((name) => ({ value: name, label: name })),
        ];
    }, [hosxpWards, dischargedList]);

    // ตัวเลือกหอผู้ป่วย/หน่วยงาน (สำหรับแท็บ 2)
    const wardOptions = useMemo(() => {
        const names = new Set<string>();
        recordedWards.forEach((w) => w && names.add(w));
        hosxpWards.forEach((w) => w?.name && names.add(w.name));
        departments.forEach((d) => d?.dp_name && names.add(d.dp_name));
        return [
            { value: '', label: 'ทุกหอผู้ป่วย / ทุกหน่วยงาน' },
            ...Array.from(names)
                .sort((a, b) => a.localeCompare(b, 'th'))
                .map((name) => ({ value: name, label: name })),
        ];
    }, [recordedWards, hosxpWards, departments]);

    // กรองรายชื่อผู้ป่วยในจำหน่ายแล้ว (แท็บ 1)
    const filteredDischarged = useMemo(() => {
        let list = dischargedList;
        if (dchWardFilter) {
            list = list.filter((p) => p.ward_name === dchWardFilter || p.ward === dchWardFilter);
        }
        if (dchVisitStatus === 'pending') {
            list = list.filter((p) => !p.followup_count || p.followup_count === 0);
        } else if (dchVisitStatus === 'visited') {
            list = list.filter((p) => (p.followup_count || 0) > 0);
        }
        if (dchSearchTerm.trim()) {
            const q = dchSearchTerm.trim().toLowerCase();
            list = list.filter(
                (p) =>
                    (p.patient_name || '').toLowerCase().includes(q) ||
                    (p.hn || '').toLowerCase().includes(q) ||
                    (p.an || '').toLowerCase().includes(q) ||
                    (p.diagnosis || '').toLowerCase().includes(q) ||
                    (p.admit_reason || '').toLowerCase().includes(q) ||
                    (p.phone || '').toLowerCase().includes(q) ||
                    (p.ward_name || '').toLowerCase().includes(q)
            );
        }
        return list;
    }, [dischargedList, dchWardFilter, dchVisitStatus, dchSearchTerm]);

    const dchTotalPages = Math.max(1, Math.ceil(filteredDischarged.length / dchPageSize));
    const paginatedDischarged = useMemo(() => {
        const start = (dchPage - 1) * dchPageSize;
        return filteredDischarged.slice(start, start + dchPageSize);
    }, [filteredDischarged, dchPage]);

    const dischargedStats = useMemo(() => {
        const total = dischargedList.length;
        const visited = dischargedList.filter((p) => (p.followup_count || 0) > 0).length;
        return {
            total,
            visited,
            pending: Math.max(0, total - visited),
        };
    }, [dischargedList]);

    // ส่งข้อมูลผู้ป่วยที่เลือกไปยังหน้าฟอร์มบันทึกการเยี่ยมทันที
    const handleSelectPatientToVisit = (patient: DischargedPatientItem) => {
        if (typeof window !== 'undefined') {
            sessionStorage.setItem('selected_discharged_patient', JSON.stringify(patient));
        }
        router.get('/discharge-followups/create', { an: patient.an });
    };

    // ── ฟังก์ชันสำหรับแท็บ 2 (ประวัติบันทึกการโทรติดตาม) ────────────────────────
    const applyServerFilters = (next: Partial<typeof filters>) => {
        const merged = {
            tab: 'records',
            ward_department: next.ward_department !== undefined ? next.ward_department : wardFilter,
            contact_result: next.contact_result !== undefined ? next.contact_result : contactFilter,
            summary_result: next.summary_result !== undefined ? next.summary_result : summaryFilter,
            start_date: next.start_date !== undefined ? next.start_date : startDate,
            end_date: next.end_date !== undefined ? next.end_date : endDate,
        };
        const cleanParams: Record<string, string> = {};
        Object.entries(merged).forEach(([k, v]) => {
            if (v) cleanParams[k] = v;
        });
        router.get('/discharge-followups', cleanParams, { preserveState: true, replace: true });
    };

    const resetAllFilters = () => {
        setWardFilter('');
        setContactFilter('');
        setSummaryFilter('');
        setStartDate('');
        setEndDate('');
        setSearchTerm('');
        setCurrentPage(1);
        router.get('/discharge-followups', { tab: 'records' }, { preserveState: true, replace: true });
    };

    const filteredRows = useMemo(() => {
        if (!searchTerm.trim()) return followups;
        const q = searchTerm.trim().toLowerCase();
        return followups.filter((item) => {
            return (
                (item.patient_name || '').toLowerCase().includes(q) ||
                (item.hn || '').toLowerCase().includes(q) ||
                (item.an || '').toLowerCase().includes(q) ||
                (item.phone || '').toLowerCase().includes(q) ||
                (item.ward_department || '').toLowerCase().includes(q) ||
                (item.diagnosis || '').toLowerCase().includes(q) ||
                (item.admit_reason || '').toLowerCase().includes(q) ||
                (item.recorder_name || '').toLowerCase().includes(q)
            );
        });
    }, [followups, searchTerm]);

    const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
    const paginatedRows = useMemo(() => {
        const start = (currentPage - 1) * pageSize;
        return filteredRows.slice(start, start + pageSize);
    }, [filteredRows, currentPage]);

    const handleDelete = (item: DischargeFollowupRecord) => {
        Swal.fire({
            title: 'ยืนยันการลบข้อมูล?',
            html: `ต้องการลบบันทึกการโทรติดตามของ <strong>${item.patient_name}</strong> ${item.hn ? `(HN: ${item.hn})` : ''} ใช่หรือไม่?`,
            icon: 'warning',
            showCancelButton: true,
            confirmButtonColor: '#d33',
            cancelButtonColor: '#6c757d',
            confirmButtonText: 'ใช่, ลบข้อมูล',
            cancelButtonText: 'ยกเลิก',
        }).then((result) => {
            if (result.isConfirmed) {
                router.delete(`/discharge-followups/${item.id}`, {
                    onSuccess: () => {
                        Swal.fire({
                            icon: 'success',
                            title: 'ลบข้อมูลเรียบร้อยแล้ว',
                            timer: 1500,
                            showConfirmButton: false,
                        });
                    },
                });
            }
        });
    };

    const handleExportExcel = () => {
        if (filteredRows.length === 0) {
            Swal.fire({ icon: 'info', title: 'ไม่มีข้อมูลสำหรับส่งออก' });
            return;
        }

        const rows = filteredRows.map((r, idx) => ({
            ลำดับ: idx + 1,
            วันที่โทร: formatThaiSlashDate(r.call_date),
            เวลาโทร: r.call_time || '',
            ครั้งที่: r.call_attempt || 1,
            'ชื่อ-สกุลผู้ป่วย': r.patient_name,
            HN: r.hn || '',
            AN: r.an || '',
            'อายุ (ปี)': r.age ?? '',
            'หอผู้ป่วย/หน่วยงาน': r.ward_department || '',
            'วันที่รับไว้ (วันนอน)': formatThaiSlashDate(r.admit_date),
            วันที่จำหน่าย: formatThaiSlashDate(r.discharge_date),
            'จำนวนวันนอน (วัน)': r.los_days ?? '',
            'โรค/การวินิจฉัย': r.diagnosis || '',
            'อาการ/สาเหตุที่นอน รพ.': r.admit_reason || '',
            เบอร์โทรศัพท์: r.phone || '',
            ความเสี่ยง: getOptionLabel(RISK_LEVEL_OPTIONS, r.risk_level, ''),
            ผู้ให้ข้อมูล: getOptionLabel(INFORMANT_OPTIONS, r.informant, ''),
            ผลการติดต่อ:
                r.contact_result === 'other' && r.contact_result_other
                    ? `อื่น ๆ (${r.contact_result_other})`
                    : getOptionLabel(CONTACT_RESULT_OPTIONS, r.contact_result, ''),
            นัดโทรซ้ำวันที่: formatThaiSlashDate(r.repeat_call_date),
            อาการโดยรวม: getOptionLabel(OVERALL_SYMPTOM_OPTIONS, r.overall_symptom, ''),
            การใช้ยา: getOptionLabel(MEDICATION_USE_OPTIONS, r.medication_use, ''),
            การดูแลตนเอง: getOptionLabel(SELF_CARE_OPTIONS, r.self_care, ''),
            การมาตามนัด: getOptionLabel(APPOINTMENT_OPTIONS, r.appointment_adherence, ''),
            สรุปผล: getOptionLabel(SUMMARY_RESULT_OPTIONS, r.summary_result, ''),
            ปัญหาที่พบ: r.problem_found_detail || '',
            การแก้ไขเบื้องต้น: (r.actions_taken || [])
                .map((code) => {
                    const label = getOptionLabel(ACTION_TAKEN_OPTIONS, code, code);
                    return code === 'other' && r.action_other_detail ? `${label} (${r.action_other_detail})` : label;
                })
                .join(', '),
            'รายละเอียด/ผลหลังแก้ไข': r.resolution_detail || '',
            สถานะการแก้ไข: getOptionLabel(RESOLUTION_STATUS_OPTIONS, r.resolution_status, ''),
            ผู้รับผิดชอบ: r.responsible_person || '',
            นัดติดตาม: formatThaiSlashDate(r.next_followup_date),
            การส่งต่อศูนย์คุณภาพ: getOptionLabel(QUALITY_REFERRAL_OPTIONS, r.quality_center_referral, ''),
            ประเด็นส่งต่อ: r.referral_issue || '',
            วันที่ส่งศูนย์คุณภาพ: formatThaiSlashDate(r.referral_date),
            เวลาส่ง: r.referral_time || '',
            ผู้รับข้อมูล: r.information_receiver || '',
            ผลรับข้อมูล: getOptionLabel(RECEIVE_STATUS_OPTIONS, r.receive_status, ''),
            'ผลดำเนินการ/ติดตาม': r.quality_followup_result || '',
            ผู้บันทึก: r.recorder_name || '',
            'ตำแหน่ง/หน่วยงานผู้บันทึก': r.recorder_position_department || '',
        }));

        const ws = XLSX.utils.json_to_sheet(rows);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'DischargeFollowup');
        const dateStr = new Date().toISOString().slice(0, 10);
        XLSX.writeFile(wb, `discharge_followups_${dateStr}.xlsx`);
    };

    const renderRiskBadge = (risk: string | null) => {
        if (!risk) return <span className="text-muted">-</span>;
        const found = RISK_LEVEL_OPTIONS.find((o) => o.value === risk);
        if (!found) return <span>{risk}</span>;
        return (
            <Badge bg={`${found.badgeBg}-subtle`} className={`text-${found.badgeBg} border border-${found.badgeBg}-subtle`}>
                {found.label}
            </Badge>
        );
    };

    const renderContactBadge = (item: DischargeFollowupRecord) => {
        if (item.contact_result === 'contacted') {
            return (
                <Badge bg="success-subtle" className="text-success border border-success-subtle">
                    <IconifyIcon icon="tabler:phone-check" className="me-1" />
                    ติดต่อได้
                </Badge>
            );
        }
        if (item.contact_result === 'unreachable') {
            return (
                <div>
                    <Badge bg="warning-subtle" className="text-warning border border-warning-subtle">
                        <IconifyIcon icon="tabler:phone-x" className="me-1" />
                        ติดต่อไม่ได้
                    </Badge>
                    {item.repeat_call_date && (
                        <div className="small text-muted mt-1">นัดโทรซ้ำ: {formatThaiSlashDate(item.repeat_call_date)}</div>
                    )}
                </div>
            );
        }
        if (item.contact_result === 'other') {
            return (
                <div>
                    <Badge bg="secondary-subtle" className="text-secondary border border-secondary-subtle">
                        อื่น ๆ
                    </Badge>
                    {item.contact_result_other && <div className="small text-muted mt-1">{item.contact_result_other}</div>}
                </div>
            );
        }
        return <span className="text-muted">-</span>;
    };

    const renderSummaryBadge = (item: DischargeFollowupRecord) => {
        const found = SUMMARY_RESULT_OPTIONS.find((o) => o.value === item.summary_result);
        if (!found) return <span className="text-muted">-</span>;
        return (
            <div>
                <Badge bg={`${found.badgeBg}-subtle`} className={`text-${found.badgeBg} border border-${found.badgeBg}-subtle`}>
                    {found.value === 'urgent_evaluation' && <IconifyIcon icon="tabler:alert-triangle-filled" className="me-1" />}
                    {found.label}
                </Badge>
                {item.resolution_status === 'ongoing' && (
                    <div className="small text-danger mt-1">
                        <IconifyIcon icon="tabler:clock-exclamation" className="me-1" />
                        ยังไม่สิ้นสุด
                    </div>
                )}
            </div>
        );
    };

    return (
        <MainLayout>
            <PageTitle
                title="บันทึกการโทรติดตามผู้ป่วยหลังจำหน่าย"
                subTitle="แบบบันทึกการโทรติดตามเยี่ยมผู้ป่วยหลังจำหน่าย"
                rightContent={
                    <div className="d-flex align-items-center gap-2">
                        <Button
                            variant="outline-success"
                            size="sm"
                            onClick={handleExportExcel}
                            className="d-inline-flex align-items-center gap-1 shadow-xs"
                        >
                            <IconifyIcon icon="tabler:file-spreadsheet" className="fs-16" />
                            ส่งออก Excel ({followups.length})
                        </Button>
                        <Link
                            href="/discharge-followups/create"
                            className="btn btn-primary btn-sm d-inline-flex align-items-center gap-1 shadow-sm"
                        >
                            <IconifyIcon icon="tabler:phone-plus" className="fs-16" />
                            บันทึกการโทรติดตามใหม่
                        </Link>
                    </div>
                }
            />

            {/* ── Summary Cards ─────────────────────────────────────────────── */}
            <Row className="g-3 mb-3">
                <Col xl={3} sm={6}>
                    <Card className="border-0 shadow-sm h-100">
                        <CardBody className="d-flex align-items-center justify-content-between">
                            <div>
                                <div className="text-muted small fw-semibold">ผู้ป่วยจำหน่าย (ย้อนหลัง 1 เดือน)</div>
                                <h3 className="fw-bold mb-1 mt-1 text-info">
                                    {isLoadingDischarged ? '...' : dischargedStats.total.toLocaleString()}
                                </h3>
                                <div className="small text-muted">
                                    รอเยี่ยม <strong className="text-warning">{dischargedStats.pending}</strong> | เยี่ยมแล้ว{' '}
                                    <strong className="text-success">{dischargedStats.visited}</strong>
                                </div>
                            </div>
                            <div className="avatar-md bg-info-subtle text-info rounded-circle d-flex align-items-center justify-content-center">
                                <IconifyIcon icon="tabler:bed-flat" className="fs-24" />
                            </div>
                        </CardBody>
                    </Card>
                </Col>

                <Col xl={3} sm={6}>
                    <Card className="border-0 shadow-sm h-100">
                        <CardBody className="d-flex align-items-center justify-content-between">
                            <div>
                                <div className="text-muted small fw-semibold">บันทึกการโทรติดตามทั้งหมด</div>
                                <h3 className="fw-bold mb-1 mt-1 text-primary">{(stats?.total ?? 0).toLocaleString()}</h3>
                                <div className="small text-muted">
                                    ติดต่อได้ <strong className="text-success">{stats?.contacted ?? 0}</strong> | ติดต่อไม่ได้{' '}
                                    <strong className="text-warning">{stats?.unreachable ?? 0}</strong>
                                </div>
                            </div>
                            <div className="avatar-md bg-primary-subtle text-primary rounded-circle d-flex align-items-center justify-content-center">
                                <IconifyIcon icon="tabler:phone-call" className="fs-24" />
                            </div>
                        </CardBody>
                    </Card>
                </Col>

                <Col xl={3} sm={6}>
                    <Card className="border-0 shadow-sm h-100">
                        <CardBody className="d-flex align-items-center justify-content-between">
                            <div>
                                <div className="text-muted small fw-semibold">ไม่พบปัญหาหลังจำหน่าย</div>
                                <h3 className="fw-bold mb-1 mt-1 text-success">{(stats?.no_problem ?? 0).toLocaleString()}</h3>
                                <div className="small text-muted">อาการคงที่ / ดูแลตนเองได้ตามแผน</div>
                            </div>
                            <div className="avatar-md bg-success-subtle text-success rounded-circle d-flex align-items-center justify-content-center">
                                <IconifyIcon icon="tabler:circle-check" className="fs-24" />
                            </div>
                        </CardBody>
                    </Card>
                </Col>

                <Col xl={3} sm={6}>
                    <Card className="border-0 shadow-sm h-100">
                        <CardBody className="d-flex align-items-center justify-content-between">
                            <div>
                                <div className="text-muted small fw-semibold">พบปัญหา / ประเมินเร่งด่วน</div>
                                <h3 className="fw-bold mb-1 mt-1 text-danger">{(stats?.problem_found ?? 0).toLocaleString()}</h3>
                                <div className="small text-muted">
                                    เร่งด่วน <strong className="text-danger">{stats?.urgent ?? 0}</strong> | ส่งศูนย์คุณภาพ{' '}
                                    <strong className="text-info">{stats?.referred_quality ?? 0}</strong>
                                </div>
                            </div>
                            <div className="avatar-md bg-danger-subtle text-danger rounded-circle d-flex align-items-center justify-content-center">
                                <IconifyIcon icon="tabler:alert-triangle" className="fs-24" />
                            </div>
                        </CardBody>
                    </Card>
                </Col>
            </Row>

            {/* ── Navigation Tabs ───────────────────────────────────────────── */}
            <Nav variant="tabs" className="nav-bordered mb-3 bg-white px-3 pt-2 rounded-top shadow-xs border-bottom">
                <Nav.Item>
                    <Nav.Link
                        active={activeTab === 'discharged'}
                        onClick={() => setActiveTab('discharged')}
                        className="d-inline-flex align-items-center gap-2 fw-semibold cursor-pointer"
                    >
                        <IconifyIcon icon="tabler:hospital-user" className="fs-18" />
                        <span>1. เลือกผู้ป่วยในที่จำหน่ายแล้ว (ย้อนหลังไม่เกิน 1 เดือน)</span>
                        <Badge bg="info" pill>
                            {dischargedList.length}
                        </Badge>
                    </Nav.Link>
                </Nav.Item>
                <Nav.Item>
                    <Nav.Link
                        active={activeTab === 'records'}
                        onClick={() => setActiveTab('records')}
                        className="d-inline-flex align-items-center gap-2 fw-semibold cursor-pointer"
                    >
                        <IconifyIcon icon="tabler:clipboard-check" className="fs-18" />
                        <span>2. ประวัติบันทึกการโทรติดตามเยี่ยม</span>
                        <Badge bg="primary" pill>
                            {followups.length}
                        </Badge>
                    </Nav.Link>
                </Nav.Item>
            </Nav>

            {/* ══════════════════════════════════════════════════════════════════
                TAB 1: รายชื่อผู้ป่วยในที่จำหน่ายแล้วย้อนหลังไม่เกิน 1 เดือน (ดึงจาก HOSxP)
            ══════════════════════════════════════════════════════════════════ */}
            {activeTab === 'discharged' && (
                <>
                    <Card className="border-0 shadow-sm mb-3">
                        <CardBody className="py-3">
                            <Row className="g-2 align-items-end">
                                <Col lg={3} md={6}>
                                    <Form.Label className="small fw-semibold text-muted mb-1">หอผู้ป่วยใน (ตึก)</Form.Label>
                                    <ReactSelect
                                        isClearable
                                        isSearchable
                                        classNamePrefix="react-select"
                                        placeholder="ทุกหอผู้ป่วยใน (ทั้งหมด)"
                                        options={ipdWardOptions}
                                        value={ipdWardOptions.find((o) => o.value === dchWardFilter) || ipdWardOptions[0]}
                                        onChange={(opt) => {
                                            const val = opt ? opt.value : '';
                                            setDchWardFilter(val);
                                            setDchPage(1);
                                        }}
                                        styles={{
                                            control: (base) => ({ ...base, minHeight: '36px', fontSize: '0.875rem' }),
                                            menu: (base) => ({ ...base, zIndex: 9999, fontSize: '0.875rem' }),
                                        }}
                                    />
                                </Col>

                                <Col lg={2} md={3} sm={6}>
                                    <Form.Label className="small fw-semibold text-muted mb-1">
                                        จำหน่ายตั้งแต่ <span className="badge bg-primary-subtle text-primary fs-10">พ.ศ.</span>
                                    </Form.Label>
                                    <ThaiDatePicker
                                        size="sm"
                                        showThaiDatePreview={false}
                                        minDate={dischargeWindow?.min_date}
                                        maxDate={dchEndDate || dischargeWindow?.max_date}
                                        value={dchStartDate}
                                        onChange={(val) => setDchStartDate(val)}
                                    />
                                </Col>

                                <Col lg={2} md={3} sm={6}>
                                    <Form.Label className="small fw-semibold text-muted mb-1">
                                        ถึงวันที่จำหน่าย <span className="badge bg-primary-subtle text-primary fs-10">พ.ศ.</span>
                                    </Form.Label>
                                    <ThaiDatePicker
                                        size="sm"
                                        showThaiDatePreview={false}
                                        minDate={dchStartDate || dischargeWindow?.min_date}
                                        maxDate={dischargeWindow?.max_date}
                                        value={dchEndDate}
                                        onChange={(val) => setDchEndDate(val)}
                                    />
                                </Col>

                                <Col lg={2} md={6}>
                                    <Form.Label className="small fw-semibold text-muted mb-1">สถานะการโทรเยี่ยม</Form.Label>
                                    <Form.Select
                                        size="sm"
                                        style={{ minHeight: '36px' }}
                                        value={dchVisitStatus}
                                        onChange={(e) => {
                                            setDchVisitStatus(e.target.value as any);
                                            setDchPage(1);
                                        }}
                                    >
                                        <option value="all">ทั้งหมด</option>
                                        <option value="pending">ยังไม่ได้โทรเยี่ยม ({dischargedStats.pending})</option>
                                        <option value="visited">โทรเยี่ยมแล้ว ({dischargedStats.visited})</option>
                                    </Form.Select>
                                </Col>

                                <Col lg={3} md={6}>
                                    <div className="d-flex gap-2">
                                        <Button
                                            variant="primary"
                                            size="sm"
                                            style={{ minHeight: '36px' }}
                                            className="flex-grow-1 d-inline-flex align-items-center justify-content-center gap-1"
                                            disabled={isLoadingDischarged}
                                            onClick={() => {
                                                setDchPage(1);
                                                fetchDischargedPatients(dchStartDate, dchEndDate, '');
                                            }}
                                        >
                                            {isLoadingDischarged ? (
                                                <Spinner size="sm" animation="border" />
                                            ) : (
                                                <IconifyIcon icon="tabler:refresh" className="fs-16" />
                                            )}
                                            <span>ดึงข้อมูลจาก HOSxP</span>
                                        </Button>
                                        <Button
                                            variant="outline-secondary"
                                            size="sm"
                                            style={{ minHeight: '36px' }}
                                            onClick={() => {
                                                const minD = dischargeWindow?.min_date || '';
                                                const maxD = dischargeWindow?.max_date || '';
                                                setDchStartDate(minD);
                                                setDchEndDate(maxD);
                                                setDchWardFilter('');
                                                setDchVisitStatus('all');
                                                setDchSearchTerm('');
                                                setDchPage(1);
                                                fetchDischargedPatients(minD, maxD, '');
                                            }}
                                        >
                                            รีเซ็ต
                                        </Button>
                                    </div>
                                </Col>
                            </Row>
                        </CardBody>
                    </Card>

                    {dischargedError && (
                        <Alert variant="warning" className="d-flex align-items-center justify-content-between flex-wrap gap-2">
                            <div className="d-flex align-items-center gap-2">
                                <IconifyIcon icon="tabler:plug-connected-x" className="fs-22 flex-shrink-0" />
                                <span>{dischargedError}</span>
                            </div>
                            <Link href="/discharge-followups/create" className="btn btn-sm btn-primary">
                                บันทึกข้อมูลผู้ป่วยด้วยตนเอง
                            </Link>
                        </Alert>
                    )}

                    <Card className="border-0 shadow-sm">
                        <Card.Header className="bg-light-subtle py-3 d-flex flex-wrap justify-content-between align-items-center gap-2">
                            <div>
                                <h5 className="card-title mb-0 d-flex align-items-center gap-2">
                                    <IconifyIcon icon="tabler:bed" className="text-info fs-20" />
                                    <span>
                                        รายชื่อผู้ป่วยในที่จำหน่ายแล้ว ({filteredDischarged.length.toLocaleString()} ราย)
                                    </span>
                                </h5>
                                <small className="text-muted">
                                    ช่วงวันจำหน่าย {formatThaiSlashDate(dchStartDate)} ถึง {formatThaiSlashDate(dchEndDate)} (ย้อนหลังไม่เกิน 1 เดือน) — คลิกปุ่ม <strong>"บันทึกการเยี่ยม"</strong> เพื่อนำข้อมูลเข้าสู่แบบฟอร์ม
                                </small>
                            </div>

                            <div style={{ minWidth: '300px' }}>
                                <div className="input-group input-group-sm">
                                    <span className="input-group-text bg-white">
                                        <IconifyIcon icon="tabler:search" />
                                    </span>
                                    <Form.Control
                                        type="text"
                                        placeholder="ค้นหาชื่อ-สกุล, HN, AN, โรค, อาการสาเหตุที่นอน รพ...."
                                        value={dchSearchTerm}
                                        onChange={(e) => {
                                            setDchSearchTerm(e.target.value);
                                            setDchPage(1);
                                        }}
                                    />
                                    {dchSearchTerm && (
                                        <Button variant="outline-secondary" onClick={() => setDchSearchTerm('')}>
                                            <IconifyIcon icon="tabler:x" />
                                        </Button>
                                    )}
                                </div>
                            </div>
                        </Card.Header>

                        <CardBody className="p-0">
                            <div className="table-responsive">
                                <Table hover className="align-middle mb-0">
                                    <thead className="bg-light text-muted">
                                        <tr>
                                            <th className="ps-3">ผู้ป่วย (HN / AN)</th>
                                            <th>หอผู้ป่วย</th>
                                            <th>วันนอน - วันจำหน่าย</th>
                                            <th style={{ minWidth: '210px' }}>โรค / การวินิจฉัย</th>
                                            <th style={{ minWidth: '230px' }}>อาการ / สาเหตุที่นอน รพ. ครั้งนั้น</th>
                                            <th>สถานะการเยี่ยม</th>
                                            <th className="text-center pe-3">บันทึกการเยี่ยม</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {isLoadingDischarged ? (
                                            <tr>
                                                <td colSpan={7} className="text-center py-5">
                                                    <Spinner animation="border" variant="primary" className="mb-2" />
                                                    <div className="text-muted">กำลังดึงรายชื่อผู้ป่วยในที่จำหน่ายแล้วจากฐานข้อมูล HOSxP...</div>
                                                </td>
                                            </tr>
                                        ) : paginatedDischarged.length === 0 ? (
                                            <tr>
                                                <td colSpan={7} className="text-center py-5 text-muted">
                                                    <IconifyIcon icon="tabler:user-search" className="fs-42 d-block mx-auto mb-2 opacity-50" />
                                                    <div className="fw-medium">ไม่พบรายชื่อผู้ป่วยในที่จำหน่ายตามเงื่อนไขที่เลือก</div>
                                                </td>
                                            </tr>
                                        ) : (
                                            paginatedDischarged.map((p) => {
                                                const visitedCount = p.followup_count || 0;
                                                const latestSummary = p.latest_followup?.summary_result
                                                    ? SUMMARY_RESULT_OPTIONS.find((o) => o.value === p.latest_followup?.summary_result)
                                                    : null;

                                                return (
                                                    <tr key={p.an}>
                                                        <td className="ps-3">
                                                            <div className="fw-semibold text-dark">{p.patient_name || '-'}</div>
                                                            <div className="small text-muted d-flex flex-wrap gap-2">
                                                                <span>
                                                                    HN: <strong className="text-dark">{p.hn}</strong>
                                                                </span>
                                                                <span>
                                                                    AN: <strong className="text-primary">{p.an}</strong>
                                                                </span>
                                                                {p.age !== null && <span>อายุ {p.age} ปี</span>}
                                                            </div>
                                                            {p.phone && (
                                                                <div className="small text-success mt-1">
                                                                    <IconifyIcon icon="tabler:phone" className="me-1" />
                                                                    {p.phone}
                                                                </div>
                                                            )}
                                                        </td>

                                                        <td>
                                                            {p.ward_name ? (
                                                                <Badge bg="info-subtle" className="text-info border border-info-subtle">
                                                                    {p.ward_name}
                                                                </Badge>
                                                            ) : (
                                                                <span className="text-muted">-</span>
                                                            )}
                                                        </td>

                                                        <td className="text-nowrap">
                                                            <div className="small">
                                                                <span className="text-muted">วันนอน:</span>{' '}
                                                                <strong className="text-dark">{formatThaiSlashDate(p.admit_date) || '-'}</strong>
                                                            </div>
                                                            <div className="small">
                                                                <span className="text-muted">วันจำหน่าย:</span>{' '}
                                                                <strong className="text-primary">{formatThaiSlashDate(p.discharge_date) || '-'}</strong>
                                                            </div>
                                                            <div className="mt-1 d-flex align-items-center gap-1">
                                                                <Badge bg="light" text="dark" className="border">
                                                                    นอน {p.los_days ?? 0} วัน
                                                                </Badge>
                                                                {p.dchstts_name && (
                                                                    <span className="small text-muted">({p.dchstts_name})</span>
                                                                )}
                                                            </div>
                                                        </td>

                                                        <td>
                                                            <div className="fw-medium text-dark small">{p.diagnosis || '-'}</div>
                                                            {(p.dx0 || p.dx1) && (
                                                                <div className="small text-muted mt-1">
                                                                    โรคร่วม: {[p.dx0, p.dx1].filter(Boolean).join(', ')}
                                                                </div>
                                                            )}
                                                        </td>

                                                        <td>
                                                            {p.admit_reason ? (
                                                                <div className="small text-dark" style={{ whiteSpace: 'normal', lineHeight: 1.4 }}>
                                                                    {p.admit_reason}
                                                                </div>
                                                            ) : (
                                                                <span className="text-muted small">- ไม่ได้ระบุอาการแรกรับ -</span>
                                                            )}
                                                        </td>

                                                        <td>
                                                            {visitedCount > 0 ? (
                                                                <div>
                                                                    <Badge bg="success-subtle" className="text-success border border-success-subtle">
                                                                        <IconifyIcon icon="tabler:check" className="me-1" />
                                                                        เยี่ยมแล้ว ({visitedCount} ครั้ง)
                                                                    </Badge>
                                                                    {latestSummary && (
                                                                        <div className={`small text-${latestSummary.badgeBg} mt-1 fw-medium`}>
                                                                            ล่าสุด: {latestSummary.label}
                                                                        </div>
                                                                    )}
                                                                </div>
                                                            ) : (
                                                                <Badge bg="warning-subtle" className="text-warning border border-warning-subtle">
                                                                    <IconifyIcon icon="tabler:clock" className="me-1" />
                                                                    รอโทรเยี่ยม
                                                                </Badge>
                                                            )}
                                                        </td>

                                                        <td className="text-center pe-3 text-nowrap">
                                                            <div className="d-inline-flex align-items-center gap-1">
                                                                <Button
                                                                    size="sm"
                                                                    variant={visitedCount > 0 ? 'outline-primary' : 'primary'}
                                                                    onClick={() => handleSelectPatientToVisit(p)}
                                                                    className="d-inline-flex align-items-center gap-1 shadow-xs"
                                                                >
                                                                    <IconifyIcon icon="tabler:phone-plus" className="fs-15" />
                                                                    <span>{visitedCount > 0 ? 'โทรเยี่ยมซ้ำ' : 'บันทึกการเยี่ยม'}</span>
                                                                </Button>
                                                                {p.latest_followup?.id && (
                                                                    <Link
                                                                        href={`/discharge-followups/${p.latest_followup.id}`}
                                                                        className="btn btn-sm btn-light border btn-icon"
                                                                        title="ดู/พิมพ์ฟอร์มครั้งล่าสุด"
                                                                    >
                                                                        <IconifyIcon icon="tabler:printer" className="fs-15" />
                                                                    </Link>
                                                                )}
                                                            </div>
                                                        </td>
                                                    </tr>
                                                );
                                            })
                                        )}
                                    </tbody>
                                </Table>
                            </div>

                            {filteredDischarged.length > dchPageSize && (
                                <div className="px-3 py-2 border-top d-flex flex-wrap justify-content-between align-items-center gap-2">
                                    <span className="small text-muted">
                                        แสดง {(dchPage - 1) * dchPageSize + 1} - {Math.min(dchPage * dchPageSize, filteredDischarged.length)} จาก{' '}
                                        {filteredDischarged.length.toLocaleString()} ราย
                                    </span>
                                    <div className="d-flex align-items-center gap-1">
                                        <Button
                                            size="sm"
                                            variant="outline-secondary"
                                            disabled={dchPage === 1}
                                            onClick={() => setDchPage((p) => Math.max(1, p - 1))}
                                        >
                                            ก่อนหน้า
                                        </Button>
                                        <span className="px-2 small fw-semibold">
                                            หน้า {dchPage} / {dchTotalPages}
                                        </span>
                                        <Button
                                            size="sm"
                                            variant="outline-secondary"
                                            disabled={dchPage >= dchTotalPages}
                                            onClick={() => setDchPage((p) => Math.min(dchTotalPages, p + 1))}
                                        >
                                            ถัดไป
                                        </Button>
                                    </div>
                                </div>
                            )}
                        </CardBody>
                    </Card>
                </>
            )}

            {/* ══════════════════════════════════════════════════════════════════
                TAB 2: ประวัติบันทึกการโทรติดตามเยี่ยมที่บันทึกไว้แล้ว
            ══════════════════════════════════════════════════════════════════ */}
            {activeTab === 'records' && (
                <>
                    <Card className="border-0 shadow-sm mb-3">
                        <CardBody className="py-3">
                            <Row className="g-2 align-items-end">
                                <Col lg={3} md={6}>
                                    <Form.Label className="small fw-semibold text-muted mb-1">หอผู้ป่วย / หน่วยงาน</Form.Label>
                                    <ReactSelect
                                        isClearable
                                        isSearchable
                                        classNamePrefix="react-select"
                                        placeholder="ทุกหอผู้ป่วย / ทุกหน่วยงาน"
                                        options={wardOptions}
                                        value={wardOptions.find((o) => o.value === wardFilter) || wardOptions[0]}
                                        onChange={(opt) => {
                                            const val = opt ? opt.value : '';
                                            setWardFilter(val);
                                            setCurrentPage(1);
                                            applyServerFilters({ ward_department: val });
                                        }}
                                        styles={{
                                            control: (base) => ({ ...base, minHeight: '36px', fontSize: '0.875rem' }),
                                            menu: (base) => ({ ...base, zIndex: 9999, fontSize: '0.875rem' }),
                                        }}
                                    />
                                </Col>

                                <Col lg={2} md={6}>
                                    <Form.Label className="small fw-semibold text-muted mb-1">ผลการติดต่อ</Form.Label>
                                    <Form.Select
                                        size="sm"
                                        style={{ minHeight: '36px' }}
                                        value={contactFilter}
                                        onChange={(e) => {
                                            const val = e.target.value;
                                            setContactFilter(val);
                                            setCurrentPage(1);
                                            applyServerFilters({ contact_result: val });
                                        }}
                                    >
                                        <option value="">ทั้งหมด</option>
                                        {CONTACT_RESULT_OPTIONS.map((opt) => (
                                            <option key={opt.value} value={opt.value}>
                                                {opt.label}
                                            </option>
                                        ))}
                                    </Form.Select>
                                </Col>

                                <Col lg={2} md={6}>
                                    <Form.Label className="small fw-semibold text-muted mb-1">สรุปผลการติดตาม</Form.Label>
                                    <Form.Select
                                        size="sm"
                                        style={{ minHeight: '36px' }}
                                        value={summaryFilter}
                                        onChange={(e) => {
                                            const val = e.target.value;
                                            setSummaryFilter(val);
                                            setCurrentPage(1);
                                            applyServerFilters({ summary_result: val });
                                        }}
                                    >
                                        <option value="">ทั้งหมด</option>
                                        {SUMMARY_RESULT_OPTIONS.map((opt) => (
                                            <option key={opt.value} value={opt.value}>
                                                {opt.label}
                                            </option>
                                        ))}
                                    </Form.Select>
                                </Col>

                                <Col lg={2} md={3} sm={6}>
                                    <Form.Label className="small fw-semibold text-muted mb-1">
                                        วันที่โทร (เริ่มต้น) <span className="badge bg-primary-subtle text-primary fs-10">พ.ศ.</span>
                                    </Form.Label>
                                    <ThaiDatePicker
                                        size="sm"
                                        showThaiDatePreview={false}
                                        value={startDate}
                                        onChange={(val) => {
                                            setStartDate(val);
                                            setCurrentPage(1);
                                            applyServerFilters({ start_date: val });
                                        }}
                                    />
                                </Col>

                                <Col lg={2} md={3} sm={6}>
                                    <Form.Label className="small fw-semibold text-muted mb-1">
                                        ถึงวันที่ <span className="badge bg-primary-subtle text-primary fs-10">พ.ศ.</span>
                                    </Form.Label>
                                    <ThaiDatePicker
                                        size="sm"
                                        showThaiDatePreview={false}
                                        value={endDate}
                                        onChange={(val) => {
                                            setEndDate(val);
                                            setCurrentPage(1);
                                            applyServerFilters({ end_date: val });
                                        }}
                                    />
                                </Col>

                                <Col lg={1} md={12}>
                                    <Button
                                        variant="outline-secondary"
                                        size="sm"
                                        style={{ minHeight: '36px' }}
                                        className="w-100"
                                        onClick={resetAllFilters}
                                        title="ล้างตัวกรองทั้งหมด"
                                    >
                                        ล้างค่า
                                    </Button>
                                </Col>
                            </Row>
                        </CardBody>
                    </Card>

                    <Card className="border-0 shadow-sm">
                        <Card.Header className="bg-light-subtle py-3 d-flex flex-wrap justify-content-between align-items-center gap-2">
                            <h5 className="card-title mb-0 d-flex align-items-center gap-2">
                                <IconifyIcon icon="tabler:clipboard-heart" className="text-primary fs-20" />
                                <span>รายการบันทึกการโทรติดตามเยี่ยมผู้ป่วยหลังจำหน่าย ({filteredRows.length.toLocaleString()} รายการ)</span>
                            </h5>

                            <div style={{ minWidth: '280px' }}>
                                <div className="input-group input-group-sm">
                                    <span className="input-group-text bg-white">
                                        <IconifyIcon icon="tabler:search" />
                                    </span>
                                    <Form.Control
                                        type="text"
                                        placeholder="ค้นหาชื่อ-สกุล, HN, AN, โรค, อาการ, ผู้บันทึก..."
                                        value={searchTerm}
                                        onChange={(e) => {
                                            setSearchTerm(e.target.value);
                                            setCurrentPage(1);
                                        }}
                                    />
                                    {searchTerm && (
                                        <Button variant="outline-secondary" onClick={() => setSearchTerm('')}>
                                            <IconifyIcon icon="tabler:x" />
                                        </Button>
                                    )}
                                </div>
                            </div>
                        </Card.Header>

                        <CardBody className="p-0">
                            <div className="table-responsive">
                                <Table hover className="align-middle mb-0">
                                    <thead className="bg-light text-muted">
                                        <tr>
                                            <th className="ps-3">วันที่โทร / ครั้งที่</th>
                                            <th>ข้อมูลผู้ป่วย / โรค & อาการที่นอน รพ.</th>
                                            <th>หอผู้ป่วย / วันนอน-จำหน่าย</th>
                                            <th className="text-center">ความเสี่ยง</th>
                                            <th>ผลการติดต่อ</th>
                                            <th>สรุปผลการติดตาม</th>
                                            <th>ผู้บันทึก</th>
                                            <th className="text-center pe-3">จัดการ / พิมพ์ฟอร์ม</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {paginatedRows.length === 0 ? (
                                            <tr>
                                                <td colSpan={8} className="text-center py-5 text-muted">
                                                    <IconifyIcon icon="tabler:clipboard-off" className="fs-42 d-block mx-auto mb-2 opacity-50" />
                                                    <div className="fw-medium">ยังไม่มีรายการบันทึกการโทรติดตามผู้ป่วยหลังจำหน่าย</div>
                                                    <div className="small mt-1">
                                                        เลือกผู้ป่วยจากแท็บ <strong>"1. เลือกผู้ป่วยในที่จำหน่ายแล้ว"</strong> หรือคลิกปุ่ม{' '}
                                                        <strong>"บันทึกการโทรติดตามใหม่"</strong>
                                                    </div>
                                                </td>
                                            </tr>
                                        ) : (
                                            paginatedRows.map((item) => (
                                                <tr key={item.id}>
                                                    <td className="ps-3 text-nowrap">
                                                        <div className="fw-semibold text-dark">{formatThaiSlashDate(item.call_date) || '-'}</div>
                                                        <div className="small text-muted">
                                                            {item.call_time ? `${item.call_time} น. ` : ''}
                                                            <Badge bg="light" text="dark" className="border ms-1">
                                                                ครั้งที่ {item.call_attempt || 1}
                                                            </Badge>
                                                        </div>
                                                    </td>

                                                    <td>
                                                        <div className="fw-semibold text-dark">{item.patient_name}</div>
                                                        <div className="small text-muted d-flex flex-wrap gap-2">
                                                            {item.hn && (
                                                                <span>
                                                                    HN: <strong>{item.hn}</strong>
                                                                </span>
                                                            )}
                                                            {item.an && (
                                                                <span>
                                                                    AN: <strong className="text-primary">{item.an}</strong>
                                                                </span>
                                                            )}
                                                            {item.age !== null && item.age !== undefined && <span>อายุ {item.age} ปี</span>}
                                                            {item.phone && (
                                                                <span className="text-success">
                                                                    <IconifyIcon icon="tabler:phone" className="me-1" />
                                                                    {item.phone}
                                                                </span>
                                                            )}
                                                        </div>
                                                        {item.diagnosis && (
                                                            <div className="small text-dark mt-1" style={{ maxWidth: '300px' }}>
                                                                <strong>โรค:</strong> {item.diagnosis}
                                                            </div>
                                                        )}
                                                        {item.admit_reason && (
                                                            <div className="small text-muted" style={{ maxWidth: '300px' }}>
                                                                <strong>สาเหตุที่นอน:</strong> {item.admit_reason}
                                                            </div>
                                                        )}
                                                    </td>

                                                    <td className="text-nowrap">
                                                        <div>
                                                            {item.ward_department ? (
                                                                <Badge bg="info-subtle" className="text-info border border-info-subtle">
                                                                    {item.ward_department}
                                                                </Badge>
                                                            ) : (
                                                                <span className="text-muted">-</span>
                                                            )}
                                                        </div>
                                                        {item.admit_date && (
                                                            <div className="small text-muted mt-1">
                                                                วันนอน: {formatThaiSlashDate(item.admit_date)}
                                                            </div>
                                                        )}
                                                        {item.discharge_date && (
                                                            <div className="small text-muted">
                                                                จำหน่าย: {formatThaiSlashDate(item.discharge_date)}
                                                                {item.los_days !== null && item.los_days !== undefined ? ` (${item.los_days} วัน)` : ''}
                                                            </div>
                                                        )}
                                                    </td>

                                                    <td className="text-center">{renderRiskBadge(item.risk_level)}</td>

                                                    <td>{renderContactBadge(item)}</td>

                                                    <td>
                                                        {renderSummaryBadge(item)}
                                                        {item.quality_center_referral === 'refer_quality_center' && (
                                                            <div className="mt-1">
                                                                <Badge bg="primary-subtle" className="text-primary border border-primary-subtle">
                                                                    ส่งต่อศูนย์คุณภาพ
                                                                </Badge>
                                                            </div>
                                                        )}
                                                    </td>

                                                    <td>
                                                        <div className="small fw-medium text-dark">{item.recorder_name || '-'}</div>
                                                        {item.recorder_position_department && (
                                                            <div className="small text-muted">{item.recorder_position_department}</div>
                                                        )}
                                                    </td>

                                                    <td className="text-center pe-3 text-nowrap">
                                                        <div className="d-inline-flex align-items-center gap-1">
                                                            <Link
                                                                href={`/discharge-followups/${item.id}`}
                                                                className="btn btn-sm btn-outline-primary d-inline-flex align-items-center gap-1"
                                                                title="ดูและพิมพ์แบบฟอร์ม PDF"
                                                            >
                                                                <IconifyIcon icon="tabler:printer" className="fs-15" />
                                                                <span>พิมพ์ฟอร์ม</span>
                                                            </Link>
                                                            <Link
                                                                href={`/discharge-followups/create?from=${item.id}`}
                                                                className="btn btn-sm btn-soft-info btn-icon"
                                                                title="บันทึกการโทรติดตามครั้งถัดไปของผู้ป่วยรายนี้"
                                                            >
                                                                <IconifyIcon icon="tabler:phone-outgoing" className="fs-16" />
                                                            </Link>
                                                            <Link
                                                                href={`/discharge-followups/${item.id}/edit`}
                                                                className="btn btn-sm btn-soft-warning btn-icon"
                                                                title="แก้ไขข้อมูล"
                                                            >
                                                                <IconifyIcon icon="tabler:edit" className="fs-16" />
                                                            </Link>
                                                            <button
                                                                type="button"
                                                                onClick={() => handleDelete(item)}
                                                                className="btn btn-sm btn-soft-danger btn-icon"
                                                                title="ลบข้อมูล"
                                                            >
                                                                <IconifyIcon icon="tabler:trash" className="fs-16" />
                                                            </button>
                                                        </div>
                                                    </td>
                                                </tr>
                                            ))
                                        )}
                                    </tbody>
                                </Table>
                            </div>

                            {filteredRows.length > pageSize && (
                                <div className="px-3 py-2 border-top d-flex flex-wrap justify-content-between align-items-center gap-2">
                                    <span className="small text-muted">
                                        แสดง {(currentPage - 1) * pageSize + 1} - {Math.min(currentPage * pageSize, filteredRows.length)} จาก{' '}
                                        {filteredRows.length.toLocaleString()} รายการ
                                    </span>
                                    <div className="d-flex align-items-center gap-1">
                                        <Button
                                            size="sm"
                                            variant="outline-secondary"
                                            disabled={currentPage === 1}
                                            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                                        >
                                            ก่อนหน้า
                                        </Button>
                                        <span className="px-2 small fw-semibold">
                                            หน้า {currentPage} / {totalPages}
                                        </span>
                                        <Button
                                            size="sm"
                                            variant="outline-secondary"
                                            disabled={currentPage >= totalPages}
                                            onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                                        >
                                            ถัดไป
                                        </Button>
                                    </div>
                                </div>
                            )}
                        </CardBody>
                    </Card>
                </>
            )}
        </MainLayout>
    );
};

export default DischargeFollowupIndexPage;
