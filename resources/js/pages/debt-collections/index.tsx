import React, { useCallback, useEffect, useMemo, useState } from 'react';
import MainLayout from '@/layouts/MainLayout';
import PageTitle from '@/components/PageTitle';
import ThaiDatePicker from '@/components/ThaiDatePicker';
import IconifyIcon from '@/components/wrappers/IconifyIcon';
import { Head, Link, router } from '@inertiajs/react';
import axios from 'axios';
import * as XLSX from 'xlsx';
import Swal from 'sweetalert2';
import {
    Alert,
    Badge,
    Button,
    Card,
    CardBody,
    Col,
    Form,
    Modal,
    Row,
    Spinner,
    Table,
} from 'react-bootstrap';
import {
    AGING_BUCKET_CONFIG,
    DebtSettings,
    ExpenseCategoryRow,
    formatMoney,
    formatThaiDateBE,
    HosxpDebtItem,
    LETTER_STATUS_CONFIG,
    LetterHistorySummary,
} from './constants';

interface DebtIndexProps {
    settings: DebtSettings;
    qrReady: boolean;
    letterStats: {
        total_letters: number;
        round_1_count: number;
        round_2_count: number;
        round_3_count: number;
        sent_post_count: number;
        paid_count: number;
        paid_total_amount: number;
        pending_letter_amount: number;
    };
    hospitalName: string;
    defaultFilters: {
        source_mode: string;
        patient_type: string;
        start_date: string;
        end_date: string;
        min_amount: number;
        min_aging_days: number;
        search: string;
    };
}

interface GroupedPatientRow {
    groupKey: string;
    hn: string;
    cid: string;
    patient_name: string;
    age?: number | null;
    is_deceased: boolean;
    phone: string;
    full_address: string;
    postal_code: string;
    max_aging_days: number;
    aging_bucket: string;
    total_income: number;
    paid_amount: number;
    debt_amount: number;
    items: HosxpDebtItem[];
    letter_history?: LetterHistorySummary | null;
}

const DebtCollectionsIndexPage: React.FC<DebtIndexProps> = ({
    settings,
    qrReady,
    letterStats,
    defaultFilters,
}) => {
    const [sourceMode, setSourceMode] = useState<string>(defaultFilters.source_mode || 'arrear');
    const [patientType, setPatientType] = useState<string>(defaultFilters.patient_type || 'ALL');
    const [startDate, setStartDate] = useState<string>(defaultFilters.start_date);
    const [endDate, setEndDate] = useState<string>(defaultFilters.end_date);
    const [minAmount, setMinAmount] = useState<string>(String(defaultFilters.min_amount ?? 1));
    const [searchKw, setSearchKw] = useState<string>(defaultFilters.search || '');
    const [groupByHn, setGroupByHn] = useState<boolean>(true);
    const [selectedBucket, setSelectedBucket] = useState<string>('ALL');
    const [followupFilter, setFollowupFilter] = useState<string>('ALL');

    const [loading, setLoading] = useState<boolean>(true);
    const [hosxpOffline, setHosxpOffline] = useState<boolean>(false);
    const [offlineMessage, setOfflineMessage] = useState<string>('');
    const [rawItems, setRawItems] = useState<HosxpDebtItem[]>([]);

    // รายการที่ติ๊กเลือกเพื่อออกหนังสือแบบกลุ่ม (Batch)
    const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
    const [issueDate, setIssueDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
    const [batchRoundMode, setBatchRoundMode] = useState<string>('auto'); // auto | 1 | 2 | 3
    const [issuing, setIssuing] = useState<boolean>(false);

    // Modal ดูรายละเอียดหมวดค่ารักษาพยาบาลราย VN/AN
    const [breakdownModalOpen, setBreakdownModalOpen] = useState<boolean>(false);
    const [breakdownTarget, setBreakdownTarget] = useState<HosxpDebtItem | null>(null);
    const [breakdownLoading, setBreakdownLoading] = useState<boolean>(false);
    const [breakdownRows, setBreakdownRows] = useState<ExpenseCategoryRow[]>([]);

    // Modal สร้างหนังสือติดตามหนี้แบบกรอกข้อมูลเอง (ใช้กรณีทดสอบพิมพ์/QR หรือเคสนอกช่วงเวลา)
    const [manualModalOpen, setManualModalOpen] = useState<boolean>(false);
    const [manualForm, setManualForm] = useState({
        hn: '',
        cid: '',
        patient_name: '',
        recipient_name: '',
        recipient_address: '',
        postal_code: '66110',
        patient_phone: '',
        patient_type: 'OPD' as 'OPD' | 'IPD',
        vn_or_an: '',
        service_date: new Date().toISOString().slice(0, 10),
        discharge_date: '',
        pttype_name: 'ชำระเงินเอง / ส่วนเกินสิทธิ',
        total_income: '',
        paid_amount: '0',
        debt_amount: '',
        followup_round: 1,
    });

    const loadOutstandingDebts = useCallback(async () => {
        setLoading(true);
        setSelectedKeys([]);
        try {
            const res = await axios.get('/debt-collections/api/outstanding', {
                params: {
                    source_mode: sourceMode,
                    patient_type: patientType,
                    start_date: startDate,
                    end_date: endDate,
                    min_amount: parseFloat(minAmount) || 1,
                    search: searchKw.trim(),
                },
            });
            if (res.data?.success) {
                setHosxpOffline(false);
                setOfflineMessage('');
                setRawItems(res.data.data || []);
            } else {
                setHosxpOffline(Boolean(res.data?.hosxp_offline));
                setOfflineMessage(res.data?.message || 'ไม่สามารถดึงข้อมูลจาก HOSxP ได้');
                setRawItems([]);
            }
        } catch (err: any) {
            setHosxpOffline(true);
            setOfflineMessage('ไม่สามารถเชื่อมต่อ HOSxP API ได้ในขณะนี้');
            setRawItems([]);
        } finally {
            setLoading(false);
        }
    }, [sourceMode, patientType, startDate, endDate, minAmount, searchKw]);

    useEffect(() => {
        loadOutstandingDebts();
    }, []);

    // จัดกลุ่มข้อมูลตามโหมด Group by HN หรือ แยกรายรายการ Visit/AN
    const displayRows: GroupedPatientRow[] = useMemo(() => {
        let rows: GroupedPatientRow[] = [];

        if (groupByHn) {
            const byHn = new Map<string, GroupedPatientRow>();
            for (const item of rawItems) {
                const key = item.hn || item.item_key;
                const existing = byHn.get(key);
                if (!existing) {
                    byHn.set(key, {
                        groupKey: `hn:${key}`,
                        hn: item.hn,
                        cid: item.cid,
                        patient_name: item.patient_name,
                        age: item.age,
                        is_deceased: item.is_deceased,
                        phone: item.phone,
                        full_address: item.full_address,
                        postal_code: item.postal_code,
                        max_aging_days: item.aging_days,
                        aging_bucket: item.aging_bucket,
                        total_income: item.total_income,
                        paid_amount: item.paid_amount,
                        debt_amount: item.debt_amount,
                        items: [item],
                        letter_history: item.letter_history || null,
                    });
                } else {
                    existing.items.push(item);
                    existing.total_income = Math.round((existing.total_income + item.total_income) * 100) / 100;
                    existing.paid_amount = Math.round((existing.paid_amount + item.paid_amount) * 100) / 100;
                    existing.debt_amount = Math.round((existing.debt_amount + item.debt_amount) * 100) / 100;
                    if (item.aging_days > existing.max_aging_days) {
                        existing.max_aging_days = item.aging_days;
                        existing.aging_bucket = item.aging_bucket;
                    }
                }
            }
            rows = Array.from(byHn.values());
        } else {
            rows = rawItems.map((item) => ({
                groupKey: item.item_key,
                hn: item.hn,
                cid: item.cid,
                patient_name: item.patient_name,
                age: item.age,
                is_deceased: item.is_deceased,
                phone: item.phone,
                full_address: item.full_address,
                postal_code: item.postal_code,
                max_aging_days: item.aging_days,
                aging_bucket: item.aging_bucket,
                total_income: item.total_income,
                paid_amount: item.paid_amount,
                debt_amount: item.debt_amount,
                items: [item],
                letter_history: item.letter_history || null,
            }));
        }

        // กรองตาม Aging Bucket และสถานะการออกหนังสือ
        return rows.filter((r) => {
            if (selectedBucket !== 'ALL' && r.aging_bucket !== selectedBucket) {
                return false;
            }
            if (followupFilter === 'NEVER_ISSUED' && r.letter_history) {
                return false;
            }
            if (followupFilter === 'OVERDUE_NEXT' && (!r.letter_history || !r.letter_history.due_passed || r.letter_history.status === 'paid')) {
                return false;
            }
            if (followupFilter === 'ROUND_1' && r.letter_history?.followup_round !== 1) {
                return false;
            }
            if (followupFilter === 'ROUND_2' && r.letter_history?.followup_round !== 2) {
                return false;
            }
            return true;
        });
    }, [rawItems, groupByHn, selectedBucket, followupFilter]);

    // คำนวณสถิติตามชุดข้อมูลทั้งหมดที่ดึงมา
    const liveSummary = useMemo(() => {
        const uniqueHns = new Set<string>();
        let totalAmt = 0;
        let opdAmt = 0;
        let ipdAmt = 0;
        const buckets: Record<string, { count: number; amount: number }> = {
            '0_30': { count: 0, amount: 0 },
            '31_60': { count: 0, amount: 0 },
            '61_90': { count: 0, amount: 0 },
            '91_180': { count: 0, amount: 0 },
            '181_365': { count: 0, amount: 0 },
            over_365: { count: 0, amount: 0 },
        };

        for (const it of rawItems) {
            uniqueHns.add(it.hn);
            totalAmt += it.debt_amount;
            if (it.patient_type === 'IPD') ipdAmt += it.debt_amount;
            else opdAmt += it.debt_amount;
            if (buckets[it.aging_bucket]) {
                buckets[it.aging_bucket].count += 1;
                buckets[it.aging_bucket].amount += it.debt_amount;
            }
        }
        return {
            totalPatients: uniqueHns.size,
            totalItems: rawItems.length,
            totalAmt,
            opdAmt,
            ipdAmt,
            buckets,
        };
    }, [rawItems]);

    const toggleSelectAll = (checked: boolean) => {
        if (checked) {
            setSelectedKeys(displayRows.map((r) => r.groupKey));
        } else {
            setSelectedKeys([]);
        }
    };

    const toggleRowKey = (key: string) => {
        setSelectedKeys((prev) =>
            prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
        );
    };

    const openExpenseBreakdown = async (item: HosxpDebtItem) => {
        setBreakdownTarget(item);
        setBreakdownRows([]);
        setBreakdownModalOpen(true);
        setBreakdownLoading(true);
        try {
            const res = await axios.get('/debt-collections/api/expense-breakdown', {
                params: { vn: item.vn || undefined, an: item.an || undefined },
            });
            setBreakdownRows(res.data?.categories || []);
        } catch {
            setBreakdownRows([]);
        } finally {
            setBreakdownLoading(false);
        }
    };

    const submitIssueForRows = (targetRows: GroupedPatientRow[], customRound?: number) => {
        if (targetRows.length === 0) return;

        const deceasedRows = targetRows.filter((r) => r.is_deceased);
        const proceedIssue = () => {
            setIssuing(true);
            const forcedRound =
                customRound !== undefined
                    ? customRound
                    : batchRoundMode !== 'auto'
                      ? parseInt(batchRoundMode, 10)
                      : undefined;

            const payload = {
                issue_date: issueDate,
                auto_increment_round: forcedRound === undefined,
                followup_round: forcedRound,
                header_emblem_type: settings.header_emblem_type,
                patients: targetRows.map((r) => ({
                    hn: r.hn,
                    cid: r.cid,
                    patient_name: r.patient_name,
                    recipient_name: r.is_deceased
                        ? `ทายาท/ผู้จัดการมรดกของ ${r.patient_name}`
                        : r.patient_name,
                    recipient_address: r.full_address,
                    postal_code: r.postal_code,
                    patient_phone: r.phone,
                    followup_round: forcedRound ?? (r.letter_history?.suggested_next_round || 1),
                    items: r.items.map((it) => ({
                        source_type: it.source_type,
                        arrear_id: it.arrear_id || null,
                        vn: it.vn || null,
                        an: it.an || null,
                        patient_type: it.patient_type,
                        service_date: it.service_date || null,
                        discharge_date: it.discharge_date || null,
                        pttype_code: it.pttype_code || null,
                        pttype_name: it.pttype_name || null,
                        total_income: it.total_income,
                        paid_amount: it.paid_amount,
                        debt_amount: it.debt_amount,
                    })),
                })),
            };

            router.post('/debt-collections/letters/issue', payload as any, {
                onFinish: () => setIssuing(false),
            });
        };

        if (deceasedRows.length > 0) {
            Swal.fire({
                icon: 'warning',
                title: 'ตรวจพบผู้ป่วยสถานะเสียชีวิตใน HOSxP',
                html: `มีผู้ป่วยสถานะเสียชีวิต ${deceasedRows.length} ราย ระบบจะปรับชื่อผู้รับหนังสือเป็น <b>"ทายาท/ผู้จัดการมรดกของ..."</b> อัตโนมัติ (สามารถแก้ไขเพิ่มเติมในหน้าก่อนพิมพ์ได้)`,
                showCancelButton: true,
                confirmButtonText: 'ดำเนินการออกหนังสือต่อ',
                cancelButtonText: 'ยกเลิก',
            }).then((res) => {
                if (res.isConfirmed) proceedIssue();
            });
        } else {
            proceedIssue();
        }
    };

    const handleManualIssueSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        const debtVal = parseFloat(manualForm.debt_amount);
        if (!manualForm.hn.trim() || !manualForm.patient_name.trim() || !debtVal || debtVal <= 0) {
            Swal.fire({
                icon: 'warning',
                title: 'กรุณากรอก HN ชื่อ-สกุลผู้ป่วย และยอดค้างชำระให้ครบถ้วน',
            });
            return;
        }

        setIssuing(true);
        const totalInc = parseFloat(manualForm.total_income) || debtVal;
        const paidVal = parseFloat(manualForm.paid_amount) || 0;

        router.post(
            '/debt-collections/letters/issue',
            {
                issue_date: issueDate,
                auto_increment_round: false,
                followup_round: manualForm.followup_round,
                header_emblem_type: settings.header_emblem_type,
                patients: [
                    {
                        hn: manualForm.hn.trim(),
                        cid: manualForm.cid.trim(),
                        patient_name: manualForm.patient_name.trim(),
                        recipient_name:
                            manualForm.recipient_name.trim() || manualForm.patient_name.trim(),
                        recipient_address: manualForm.recipient_address.trim(),
                        postal_code: manualForm.postal_code.trim(),
                        patient_phone: manualForm.patient_phone.trim(),
                        followup_round: manualForm.followup_round,
                        items: [
                            {
                                source_type: 'manual',
                                vn:
                                    manualForm.patient_type === 'OPD'
                                        ? manualForm.vn_or_an.trim()
                                        : null,
                                an:
                                    manualForm.patient_type === 'IPD'
                                        ? manualForm.vn_or_an.trim()
                                        : null,
                                patient_type: manualForm.patient_type,
                                service_date: manualForm.service_date || null,
                                discharge_date:
                                    manualForm.patient_type === 'IPD'
                                        ? manualForm.discharge_date || null
                                        : null,
                                pttype_name: manualForm.pttype_name.trim(),
                                total_income: totalInc,
                                paid_amount: paidVal,
                                debt_amount: debtVal,
                            },
                        ],
                    },
                ],
            } as any,
            {
                onFinish: () => {
                    setIssuing(false);
                    setManualModalOpen(false);
                },
            }
        );
    };

    const handleExportExcel = () => {
        if (displayRows.length === 0) return;
        const exportData = displayRows.map((r, idx) => ({
            ลำดับ: idx + 1,
            HN: r.hn,
            เลขบัตรประชาชน: r.cid,
            'ชื่อ-นามสกุล': r.patient_name,
            สถานะชีวิต: r.is_deceased ? 'เสียชีวิต' : 'ปกติ',
            เบอร์โทรศัพท์: r.phone,
            ที่อยู่จัดส่ง: r.full_address,
            จำนวนครั้งที่ค้าง: r.items.length,
            ประเภท: Array.from(new Set(r.items.map((i) => i.patient_type))).join(', '),
            วันที่รับบริการล่าสุด: formatThaiDateBE(r.items[0]?.service_date),
            'อายุหนี้สูงสุด (วัน)': r.max_aging_days,
            ค่ารักษาทั้งหมด: r.total_income,
            ชำระแล้ว: r.paid_amount,
            ยอดค้างชำระสุทธิ: r.debt_amount,
            หนังสือติดตามล่าสุด: r.letter_history
                ? `ครั้งที่ ${r.letter_history.followup_round} (${r.letter_history.official_doc_no})`
                : 'ยังไม่เคยออกหนังสือ',
        }));

        const ws = XLSX.utils.json_to_sheet(exportData);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'ลูกหนี้ค้างชำระ_HOSxP');
        XLSX.writeFile(wb, `HOSxP_Outstanding_Debts_${new Date().toISOString().slice(0, 10)}.xlsx`);
    };

    const selectedRowsObj = useMemo(
        () => displayRows.filter((r) => selectedKeys.includes(r.groupKey)),
        [displayRows, selectedKeys]
    );

    return (
        <MainLayout>
            <Head title="ตรวจสอบหนี้ค้างชำระผู้ป่วย HOSxP & ออกหนังสือติดตามหนี้" />

            <PageTitle
                title="ระบบตรวจสอบหนี้ค้างชำระผู้ป่วย (HOSxP) & พิมพ์หนังสือติดตามหนี้"
                subTitle="ตรวจสอบลูกหนี้ค่ารักษาพยาบาลค้างชำระ วิเคราะห์อายุหนี้ และพิมพ์หนังสือราชการพร้อม Thai QR Payment"
                rightContent={
                    <div className="d-flex flex-wrap gap-2">
                        <Button
                            size="sm"
                            variant="outline-success"
                            className="fw-semibold d-inline-flex align-items-center gap-1"
                            onClick={() => setManualModalOpen(true)}
                        >
                            <IconifyIcon icon="tabler:file-plus" className="fs-16" />
                            ออกหนังสือแบบกรอกข้อมูลเอง / ทดสอบพิมพ์
                        </Button>
                        <Link
                            href="/debt-collections/letters"
                            className="btn btn-primary btn-sm fw-semibold d-inline-flex align-items-center gap-1"
                        >
                            <IconifyIcon icon="tabler:books" className="fs-16" />
                            ทะเบียนคุมหนังสือ ({letterStats.total_letters})
                        </Link>
                        <Link
                            href="/debt-collections/settings"
                            className="btn btn-outline-secondary btn-sm d-inline-flex align-items-center gap-1"
                        >
                            <IconifyIcon icon="tabler:settings" className="fs-16" />
                            ตั้งค่าหนังสือ & QR
                        </Link>
                    </div>
                }
            />

            {!qrReady && (
                <Alert variant="warning" className="d-flex flex-wrap align-items-center justify-content-between gap-2 py-2 mb-3">
                    <div className="d-flex align-items-center gap-2">
                        <IconifyIcon icon="tabler:qrcode-off" className="fs-22" />
                        <span>
                            <strong>ยังไม่ได้ระบุรหัส Biller ID (15 หลัก) หรือ PromptPay ของโรงพยาบาล:</strong>{' '}
                            กรุณาตั้งค่าบัญชีรับชำระเงินเพื่อให้ระบบสร้าง QR Code สแกนจ่ายเงินลงในหนังสือติดตามหนี้อัตโนมัติ
                        </span>
                    </div>
                    <Link href="/debt-collections/settings" className="btn btn-warning btn-sm fw-semibold">
                        ไปตั้งค่ารหัส QR ทันที
                    </Link>
                </Alert>
            )}

            {/* ── การ์ดสรุปภาพรวมยอดหนี้ค้างชำระและผลการติดตาม ── */}
            <Row className="g-3 mb-3">
                <Col md={3}>
                    <Card className="border-0 shadow-sm h-100">
                        <CardBody className="p-3">
                            <div className="d-flex justify-content-between align-items-start">
                                <div>
                                    <div className="text-muted small fw-medium">ยอดค้างชำระที่พบ (บาท)</div>
                                    <h4 className="fw-bold text-danger mb-1 mt-1">
                                        ฿{formatMoney(liveSummary.totalAmt)}
                                    </h4>
                                    <div className="small text-muted">
                                        ผู้ป่วย <strong>{liveSummary.totalPatients}</strong> ราย ({liveSummary.totalItems} ครั้ง)
                                    </div>
                                </div>
                                <div className="avatar-sm bg-danger-subtle text-danger rounded d-flex align-items-center justify-content-center">
                                    <IconifyIcon icon="tabler:receipt-tax" className="fs-22" />
                                </div>
                            </div>
                        </CardBody>
                    </Card>
                </Col>

                <Col md={3}>
                    <Card className="border-0 shadow-sm h-100">
                        <CardBody className="p-3">
                            <div className="d-flex justify-content-between align-items-start">
                                <div>
                                    <div className="text-muted small fw-medium">แยกผู้ป่วยนอก / ผู้ป่วยใน</div>
                                    <div className="fw-bold text-dark mt-1">
                                        OPD: <span className="text-primary">฿{formatMoney(liveSummary.opdAmt)}</span>
                                    </div>
                                    <div className="fw-bold text-dark">
                                        IPD: <span className="text-warning">฿{formatMoney(liveSummary.ipdAmt)}</span>
                                    </div>
                                </div>
                                <div className="avatar-sm bg-primary-subtle text-primary rounded d-flex align-items-center justify-content-center">
                                    <IconifyIcon icon="tabler:bed" className="fs-22" />
                                </div>
                            </div>
                        </CardBody>
                    </Card>
                </Col>

                <Col md={3}>
                    <Card className="border-0 shadow-sm h-100">
                        <CardBody className="p-3">
                            <div className="d-flex justify-content-between align-items-start">
                                <div>
                                    <div className="text-muted small fw-medium">ออกหนังสือติดตามหนี้แล้ว</div>
                                    <h4 className="fw-bold text-primary mb-1 mt-1">
                                        {letterStats.total_letters} <span className="fs-14 fw-normal">ฉบับ</span>
                                    </h4>
                                    <div className="small text-muted">
                                        ครั้งที่ 1: {letterStats.round_1_count} • ครั้งที่ 2: {letterStats.round_2_count} • ครั้งที่ 3: {letterStats.round_3_count}
                                    </div>
                                </div>
                                <div className="avatar-sm bg-info-subtle text-info rounded d-flex align-items-center justify-content-center">
                                    <IconifyIcon icon="tabler:mail-fast" className="fs-22" />
                                </div>
                            </div>
                        </CardBody>
                    </Card>
                </Col>

                <Col md={3}>
                    <Card className="border-0 shadow-sm h-100">
                        <CardBody className="p-3">
                            <div className="d-flex justify-content-between align-items-start">
                                <div>
                                    <div className="text-muted small fw-medium">รับชำระคืนหลังติดตามแล้ว</div>
                                    <h4 className="fw-bold text-success mb-1 mt-1">
                                        ฿{formatMoney(letterStats.paid_total_amount)}
                                    </h4>
                                    <div className="small text-muted">
                                        ชำระเสร็จสิ้น <strong>{letterStats.paid_count}</strong> ฉบับ
                                    </div>
                                </div>
                                <div className="avatar-sm bg-success-subtle text-success rounded d-flex align-items-center justify-content-center">
                                    <IconifyIcon icon="tabler:cash-banknote" className="fs-22" />
                                </div>
                            </div>
                        </CardBody>
                    </Card>
                </Col>
            </Row>

            {/* ── แถบกรองด่วนตามช่วงอายุหนี้ (Debt Aging Quick Filter) ── */}
            <Card className="border-0 shadow-sm mb-3">
                <CardBody className="py-2 px-3">
                    <div className="d-flex flex-wrap align-items-center justify-content-between gap-2">
                        <span className="small fw-bold text-muted">
                            <IconifyIcon icon="tabler:clock-dollar" className="me-1 fs-16" />
                            ตัวกรองช่วงอายุหนี้ (Debt Aging):
                        </span>
                        <div className="d-flex flex-wrap gap-1">
                            <Button
                                size="sm"
                                variant={selectedBucket === 'ALL' ? 'dark' : 'outline-secondary'}
                                onClick={() => setSelectedBucket('ALL')}
                            >
                                ทั้งหมด ({liveSummary.totalItems})
                            </Button>
                            {Object.entries(AGING_BUCKET_CONFIG).map(([bKey, cfg]) => {
                                const stat = liveSummary.buckets[bKey] || { count: 0, amount: 0 };
                                const isActive = selectedBucket === bKey;
                                return (
                                    <Button
                                        key={bKey}
                                        size="sm"
                                        variant={isActive ? 'primary' : 'light'}
                                        className={`border ${isActive ? 'fw-bold' : 'text-dark'}`}
                                        onClick={() => setSelectedBucket(bKey)}
                                    >
                                        <span>{cfg.label}</span>{' '}
                                        <Badge bg={isActive ? 'light' : 'secondary'} text={isActive ? 'dark' : 'white'}>
                                            {stat.count}
                                        </Badge>
                                    </Button>
                                );
                            })}
                        </div>
                    </div>
                </CardBody>
            </Card>

            {/* ── แผงค้นหาและตัวกรองจากฐานข้อมูล HOSxP ── */}
            <Card className="border-0 shadow-sm mb-3">
                <CardBody>
                    <Row className="g-2 align-items-end">
                        <Col md={3}>
                            <Form.Label className="small fw-semibold mb-1">แหล่งข้อมูลหนี้ใน HOSxP</Form.Label>
                            <Form.Select
                                size="sm"
                                value={sourceMode}
                                onChange={(e) => setSourceMode(e.target.value)}
                            >
                                <option value="arrear">1. ทะเบียนลงค้างชำระ (rcpt_arrear)</option>
                                <option value="remain_money">2. ยอดค้างราย Visit/AN (remain_money)</option>
                                <option value="both">3. รวมทั้งสองแหล่งข้อมูล</option>
                            </Form.Select>
                        </Col>
                        <Col md={2}>
                            <Form.Label className="small fw-semibold mb-1">ประเภทผู้ป่วย</Form.Label>
                            <Form.Select
                                size="sm"
                                value={patientType}
                                onChange={(e) => setPatientType(e.target.value)}
                            >
                                <option value="ALL">ทั้งหมด (OPD + IPD)</option>
                                <option value="OPD">ผู้ป่วยนอก (OPD)</option>
                                <option value="IPD">ผู้ป่วยใน (IPD)</option>
                            </Form.Select>
                        </Col>
                        <Col md={2}>
                            <Form.Label className="small fw-semibold mb-1">ตั้งแต่วันที่ (พ.ศ.)</Form.Label>
                            <ThaiDatePicker
                                size="sm"
                                value={startDate}
                                onChange={(d) => setStartDate(d)}
                            />
                        </Col>
                        <Col md={2}>
                            <Form.Label className="small fw-semibold mb-1">ถึงวันที่ (พ.ศ.)</Form.Label>
                            <ThaiDatePicker
                                size="sm"
                                value={endDate}
                                onChange={(d) => setEndDate(d)}
                            />
                        </Col>
                        <Col md={3}>
                            <Form.Label className="small fw-semibold mb-1">ค้นหา HN / CID / ชื่อ-สกุล / VN / AN</Form.Label>
                            <Form.Control
                                size="sm"
                                type="text"
                                value={searchKw}
                                onChange={(e) => setSearchKw(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter') loadOutstandingDebts();
                                }}
                                placeholder="พิมพ์ HN, เลขบัตร หรือชื่อผู้ป่วย..."
                            />
                        </Col>

                        <Col md={2}>
                            <Form.Label className="small fw-semibold mb-1">ยอดค้างขั้นต่ำ (บาท)</Form.Label>
                            <Form.Control
                                size="sm"
                                type="number"
                                min={0}
                                value={minAmount}
                                onChange={(e) => setMinAmount(e.target.value)}
                            />
                        </Col>
                        <Col md={3}>
                            <Form.Label className="small fw-semibold mb-1">สถานะการออกหนังสือติดตาม</Form.Label>
                            <Form.Select
                                size="sm"
                                value={followupFilter}
                                onChange={(e) => setFollowupFilter(e.target.value)}
                            >
                                <option value="ALL">ทุกสถานะการติดตาม</option>
                                <option value="NEVER_ISSUED">ยังไม่เคยออกหนังสือติดตาม</option>
                                <option value="OVERDUE_NEXT">ออกหนังสือแล้ว & เกินกำหนดชำระ (ควรออกครั้งถัดไป)</option>
                                <option value="ROUND_1">ออกหนังสือ ครั้งที่ 1 แล้ว</option>
                                <option value="ROUND_2">ออกหนังสือ ครั้งที่ 2 แล้ว</option>
                            </Form.Select>
                        </Col>
                        <Col md={3}>
                            <Form.Check
                                type="switch"
                                id="group-by-hn-switch"
                                label="รวมยอดรายบุคคล (1 HN = 1 หนังสือ)"
                                className="small fw-semibold pt-2"
                                checked={groupByHn}
                                onChange={(e) => {
                                    setGroupByHn(e.target.checked);
                                    setSelectedKeys([]);
                                }}
                            />
                        </Col>
                        <Col md={4} className="d-flex justify-content-end gap-2">
                            <Button
                                size="sm"
                                variant="primary"
                                className="fw-semibold px-3"
                                disabled={loading}
                                onClick={loadOutstandingDebts}
                            >
                                <IconifyIcon icon="tabler:search" className="me-1" />
                                {loading ? 'กำลังค้นหา...' : 'ดึงข้อมูล HOSxP'}
                            </Button>
                            <Button
                                size="sm"
                                variant="outline-success"
                                disabled={displayRows.length === 0}
                                onClick={handleExportExcel}
                            >
                                <IconifyIcon icon="tabler:file-spreadsheet" className="me-1" />
                                Export Excel
                            </Button>
                        </Col>
                    </Row>
                </CardBody>
            </Card>

            {/* ── แถบคำสั่งออกหนังสือแบบกลุ่ม (Batch Issue Toolbar) เมื่อมีการติ๊กเลือกผู้ป่วย ── */}
            {selectedRowsObj.length > 0 && (
                <Card className="border-primary shadow-sm mb-3 bg-primary-subtle">
                    <CardBody className="py-2 px-3">
                        <div className="d-flex flex-wrap align-items-center justify-content-between gap-2">
                            <div className="fw-bold text-primary">
                                <IconifyIcon icon="tabler:checkbox" className="me-1 fs-18" />
                                เลือกออกหนังสือติดตามหนี้ {selectedRowsObj.length} ราย (ยอดรวม ฿
                                {formatMoney(
                                    selectedRowsObj.reduce((s, r) => s + r.debt_amount, 0)
                                )}
                                )
                            </div>
                            <div className="d-flex flex-wrap align-items-center gap-2">
                                <div className="d-flex align-items-center gap-1">
                                    <span className="small fw-semibold">วันที่ออกหนังสือ:</span>
                                    <div style={{ width: '165px' }}>
                                        <ThaiDatePicker
                                            size="sm"
                                            value={issueDate}
                                            onChange={(d) => setIssueDate(d)}
                                        />
                                    </div>
                                </div>
                                <Form.Select
                                    size="sm"
                                    style={{ width: '215px' }}
                                    value={batchRoundMode}
                                    onChange={(e) => setBatchRoundMode(e.target.value)}
                                >
                                    <option value="auto">ลำดับครั้งอัตโนมัติ (1 → 2 → 3)</option>
                                    <option value="1">บังคับออก ครั้งที่ 1 ทั้งหมด</option>
                                    <option value="2">บังคับออก ครั้งที่ 2 ทั้งหมด</option>
                                    <option value="3">บังคับออก ครั้งที่ 3 ทั้งหมด</option>
                                </Form.Select>
                                <Button
                                    size="sm"
                                    variant="primary"
                                    className="fw-bold"
                                    disabled={issuing}
                                    onClick={() => submitIssueForRows(selectedRowsObj)}
                                >
                                    <IconifyIcon icon="tabler:printer" className="me-1 fs-16" />
                                    {issuing
                                        ? 'กำลังสร้างหนังสือ...'
                                        : `ออกหนังสือ & พิมพ์ A4 พร้อม QR (${selectedRowsObj.length} ฉบับ)`}
                                </Button>
                            </div>
                        </div>
                    </CardBody>
                </Card>
            )}

            {/* ── ตารางแสดงรายชื่อลูกหนี้ค้างชำระจาก HOSxP ── */}
            <Card className="border-0 shadow-sm">
                <CardBody className="p-0">
                    {hosxpOffline && (
                        <Alert variant="info" className="m-3 d-flex flex-wrap align-items-center justify-content-between gap-2">
                            <div>
                                <IconifyIcon icon="tabler:plug-connected-x" className="me-2 fs-20" />
                                <span>{offlineMessage}</span>
                            </div>
                            <Button
                                size="sm"
                                variant="success"
                                className="fw-semibold"
                                onClick={() => setManualModalOpen(true)}
                            >
                                <IconifyIcon icon="tabler:file-plus" className="me-1" />
                                ทดลองออกหนังสือ & พิมพ์ QR แบบกรอกข้อมูลเอง
                            </Button>
                        </Alert>
                    )}

                    <div className="table-responsive">
                        <Table hover className="align-middle mb-0">
                            <thead className="bg-light text-muted small">
                                <tr>
                                    <th className="ps-3" style={{ width: '38px' }}>
                                        <Form.Check
                                            type="checkbox"
                                            checked={
                                                displayRows.length > 0 &&
                                                selectedKeys.length === displayRows.length
                                            }
                                            onChange={(e) => toggleSelectAll(e.target.checked)}
                                        />
                                    </th>
                                    <th>HN / ชื่อ-สกุลผู้ป่วย</th>
                                    <th>ที่อยู่จัดส่งไปรษณีย์ / เบอร์โทร</th>
                                    <th>รายละเอียดครั้งที่ค้าง (VN/AN)</th>
                                    <th className="text-center">อายุหนี้</th>
                                    <th className="text-end">ยอดค้างชำระ (บาท)</th>
                                    <th>ประวัติหนังสือติดตาม</th>
                                    <th className="text-center pe-3">จัดการ / พิมพ์หนังสือ</th>
                                </tr>
                            </thead>
                            <tbody>
                                {loading ? (
                                    <tr>
                                        <td colSpan={8} className="text-center py-5">
                                            <Spinner animation="border" variant="primary" size="sm" className="me-2" />
                                            <span className="text-muted">กำลังดึงข้อมูลลูกหนี้ค้างชำระจากฐานข้อมูล HOSxP...</span>
                                        </td>
                                    </tr>
                                ) : displayRows.length === 0 ? (
                                    <tr>
                                        <td colSpan={8} className="text-center py-5 text-muted">
                                            <IconifyIcon icon="tabler:receipt-off" className="fs-42 d-block mx-auto mb-2 opacity-50" />
                                            <div className="fw-semibold">ไม่พบรายการหนี้ค้างชำระตามเงื่อนไขที่เลือก</div>
                                            <div className="small mt-1">
                                                สามารถปรับช่วงวันที่ เปลี่ยนแหล่งข้อมูล หรือคลิกปุ่ม{' '}
                                                <strong>"ออกหนังสือแบบกรอกข้อมูลเอง / ทดสอบพิมพ์"</strong> ด้านบนได้
                                            </div>
                                        </td>
                                    </tr>
                                ) : (
                                    displayRows.map((row) => {
                                        const isChecked = selectedKeys.includes(row.groupKey);
                                        const hist = row.letter_history;
                                        const histStatusCfg = hist
                                            ? LETTER_STATUS_CONFIG[hist.status] || LETTER_STATUS_CONFIG.printed
                                            : null;
                                        const nextRound = hist?.suggested_next_round || 1;

                                        return (
                                            <tr key={row.groupKey} className={isChecked ? 'table-active' : ''}>
                                                <td className="ps-3">
                                                    <Form.Check
                                                        type="checkbox"
                                                        checked={isChecked}
                                                        onChange={() => toggleRowKey(row.groupKey)}
                                                    />
                                                </td>

                                                <td>
                                                    <div className="d-flex align-items-center gap-1 flex-wrap">
                                                        <Badge bg="dark" className="font-monospace">
                                                            HN {row.hn}
                                                        </Badge>
                                                        {row.is_deceased && (
                                                            <Badge bg="danger">เสียชีวิตใน HOSxP</Badge>
                                                        )}
                                                    </div>
                                                    <div className="fw-bold text-dark mt-1">{row.patient_name}</div>
                                                    {row.cid && (
                                                        <div className="small text-muted font-monospace">
                                                            CID: {row.cid}
                                                        </div>
                                                    )}
                                                </td>

                                                <td style={{ maxWidth: '250px' }}>
                                                    <div className="small text-dark">
                                                        {row.full_address || (
                                                            <span className="text-danger">ไม่พบข้อมูลที่อยู่ใน HOSxP</span>
                                                        )}
                                                    </div>
                                                    {row.phone && (
                                                        <div className="small text-success fw-semibold mt-1">
                                                            <IconifyIcon icon="tabler:phone" className="me-1" />
                                                            {row.phone}
                                                        </div>
                                                    )}
                                                </td>

                                                <td>
                                                    {row.items.map((it) => (
                                                        <div
                                                            key={it.item_key}
                                                            className="small mb-1 d-flex align-items-center flex-wrap gap-1"
                                                        >
                                                            <Badge
                                                                bg={
                                                                    it.patient_type === 'IPD'
                                                                        ? 'warning-subtle'
                                                                        : 'primary-subtle'
                                                                }
                                                                className={
                                                                    it.patient_type === 'IPD'
                                                                        ? 'text-warning border border-warning-subtle'
                                                                        : 'text-primary border border-primary-subtle'
                                                                }
                                                            >
                                                                {it.patient_type}
                                                            </Badge>
                                                            <span className="fw-medium text-dark">
                                                                {formatThaiDateBE(it.service_date)}
                                                                {it.discharge_date
                                                                    ? ` - ${formatThaiDateBE(it.discharge_date)}`
                                                                    : ''}
                                                            </span>
                                                            <span className="text-muted">
                                                                ({it.an ? `AN ${it.an}` : `VN ${it.vn}`})
                                                            </span>
                                                            {(it.vn || it.an) && (
                                                                <Button
                                                                    variant="link"
                                                                    size="sm"
                                                                    className="p-0 text-decoration-none small"
                                                                    title="ดูหมวดค่าใช้จ่าย"
                                                                    onClick={() => openExpenseBreakdown(it)}
                                                                >
                                                                    <IconifyIcon icon="tabler:list-search" />
                                                                </Button>
                                                            )}
                                                        </div>
                                                    ))}
                                                    {row.items[0]?.pttype_name && (
                                                        <div className="small text-muted">
                                                            สิทธิ: {row.items[0].pttype_name}
                                                        </div>
                                                    )}
                                                </td>

                                                <td className="text-center text-nowrap">
                                                    <div className="fw-bold text-dark">{row.max_aging_days} วัน</div>
                                                    <Badge
                                                        bg={
                                                            row.max_aging_days > 90
                                                                ? 'danger-subtle'
                                                                : row.max_aging_days > 30
                                                                  ? 'warning-subtle'
                                                                  : 'info-subtle'
                                                        }
                                                        className={
                                                            row.max_aging_days > 90
                                                                ? 'text-danger'
                                                                : row.max_aging_days > 30
                                                                  ? 'text-warning'
                                                                  : 'text-info'
                                                        }
                                                    >
                                                        {AGING_BUCKET_CONFIG[row.aging_bucket]?.label || ''}
                                                    </Badge>
                                                </td>

                                                <td className="text-end text-nowrap">
                                                    <div className="fw-bold text-danger fs-15">
                                                        {formatMoney(row.debt_amount)}
                                                    </div>
                                                    <div className="small text-muted">
                                                        จาก {formatMoney(row.total_income)}
                                                    </div>
                                                </td>

                                                <td>
                                                    {hist ? (
                                                        <div>
                                                            <Link
                                                                href={`/debt-collections/letters/${hist.letter_id}/print`}
                                                                className="fw-semibold text-primary text-decoration-none small"
                                                            >
                                                                ครั้งที่ {hist.followup_round}: {hist.official_doc_no}
                                                            </Link>
                                                            <div className="mt-1 d-flex flex-wrap gap-1">
                                                                {histStatusCfg && (
                                                                    <Badge bg={`${histStatusCfg.color}-subtle`} className={`text-${histStatusCfg.color}`}>
                                                                        {histStatusCfg.label}
                                                                    </Badge>
                                                                )}
                                                                {hist.due_passed && hist.status !== 'paid' && (
                                                                    <Badge bg="danger">เกินกำหนดชำระ</Badge>
                                                                )}
                                                            </div>
                                                        </div>
                                                    ) : (
                                                        <span className="small text-muted">ยังไม่เคยออกหนังสือ</span>
                                                    )}
                                                </td>

                                                <td className="text-center pe-3 text-nowrap">
                                                    <div className="d-inline-flex align-items-center gap-1">
                                                        <Button
                                                            size="sm"
                                                            variant="primary"
                                                            className="fw-semibold d-inline-flex align-items-center gap-1"
                                                            disabled={issuing}
                                                            onClick={() => submitIssueForRows([row], nextRound)}
                                                        >
                                                            <IconifyIcon icon="tabler:qrcode" className="fs-15" />
                                                            <span>ออกหนังสือ ครั้งที่ {nextRound}</span>
                                                        </Button>
                                                        {hist && (
                                                            <Link
                                                                href={`/debt-collections/letters/${hist.letter_id}/print`}
                                                                className="btn btn-sm btn-outline-secondary"
                                                                title="เปิดพิมพ์ฉบับล่าสุดซ้ำ"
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
                </CardBody>
            </Card>

            {/* ── Modal ดูรายละเอียดหมวดค่ารักษาพยาบาลจาก opitemrece ── */}
            <Modal show={breakdownModalOpen} onHide={() => setBreakdownModalOpen(false)} centered>
                <Modal.Header closeButton>
                    <Modal.Title className="fs-16 fw-bold">
                        รายละเอียดหมวดค่ารักษาพยาบาล ({breakdownTarget?.patient_name})
                    </Modal.Title>
                </Modal.Header>
                <Modal.Body>
                    {breakdownLoading ? (
                        <div className="text-center py-4">
                            <Spinner animation="border" size="sm" className="me-2" />
                            กำลังดึงรายการหมวดค่าใช้จ่ายจาก HOSxP...
                        </div>
                    ) : breakdownRows.length === 0 ? (
                        <div className="text-center text-muted py-3">
                            ไม่พบรายการแยกหมวดค่าใช้จ่ายใน opitemrece
                        </div>
                    ) : (
                        <Table size="sm" bordered className="mb-0">
                            <thead className="bg-light">
                                <tr>
                                    <th>หมวดค่าใช้จ่าย (income)</th>
                                    <th className="text-center">จำนวนรายการ</th>
                                    <th className="text-end">จำนวนเงิน (บาท)</th>
                                </tr>
                            </thead>
                            <tbody>
                                {breakdownRows.map((c) => (
                                    <tr key={c.income_code}>
                                        <td>{c.income_name}</td>
                                        <td className="text-center">{c.item_count}</td>
                                        <td className="text-end fw-semibold">{formatMoney(c.total_price)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </Table>
                    )}
                </Modal.Body>
            </Modal>

            {/* ── Modal ออกหนังสือติดตามหนี้แบบกรอกข้อมูลเอง / ทดสอบระบบพิมพ์ A4 & QR ── */}
            <Modal
                show={manualModalOpen}
                onHide={() => setManualModalOpen(false)}
                size="lg"
                centered
            >
                <Form onSubmit={handleManualIssueSubmit}>
                    <Modal.Header closeButton>
                        <Modal.Title className="fs-16 fw-bold">
                            <IconifyIcon icon="tabler:file-plus" className="me-1 text-success fs-20" />
                            สร้างหนังสือติดตามหนี้ & QR Code ชำระเงิน (กรอกข้อมูลด้วยตนเอง / ทดสอบพิมพ์)
                        </Modal.Title>
                    </Modal.Header>
                    <Modal.Body>
                        <Row className="g-3">
                            <Col md={4}>
                                <Form.Label className="small fw-semibold">HN ผู้ป่วย *</Form.Label>
                                <Form.Control
                                    size="sm"
                                    required
                                    value={manualForm.hn}
                                    onChange={(e) =>
                                        setManualForm({ ...manualForm, hn: e.target.value })
                                    }
                                    placeholder="เช่น 000256972"
                                />
                            </Col>
                            <Col md={4}>
                                <Form.Label className="small fw-semibold">เลขบัตรประชาชน (CID)</Form.Label>
                                <Form.Control
                                    size="sm"
                                    value={manualForm.cid}
                                    onChange={(e) =>
                                        setManualForm({ ...manualForm, cid: e.target.value })
                                    }
                                    placeholder="13 หลัก (ไม่บังคับ)"
                                />
                            </Col>
                            <Col md={4}>
                                <Form.Label className="small fw-semibold">ลำดับครั้งที่ติดตาม *</Form.Label>
                                <Form.Select
                                    size="sm"
                                    value={manualForm.followup_round}
                                    onChange={(e) =>
                                        setManualForm({
                                            ...manualForm,
                                            followup_round: parseInt(e.target.value, 10) || 1,
                                        })
                                    }
                                >
                                    <option value={1}>หนังสือติดตามหนี้ ครั้งที่ 1</option>
                                    <option value={2}>หนังสือติดตามหนี้ ครั้งที่ 2</option>
                                    <option value={3}>หนังสือติดตามหนี้ ครั้งที่ 3 (ครั้งสุดท้าย)</option>
                                </Form.Select>
                            </Col>

                            <Col md={6}>
                                <Form.Label className="small fw-semibold">ชื่อ-นามสกุลผู้ป่วย *</Form.Label>
                                <Form.Control
                                    size="sm"
                                    required
                                    value={manualForm.patient_name}
                                    onChange={(e) =>
                                        setManualForm({
                                            ...manualForm,
                                            patient_name: e.target.value,
                                        })
                                    }
                                    placeholder="เช่น นายสมชาย ใจดี"
                                />
                            </Col>
                            <Col md={6}>
                                <Form.Label className="small fw-semibold">
                                    เรียน (ผู้รับหนังสือ — เว้นว่างเพื่อใช้ชื่อผู้ป่วย)
                                </Form.Label>
                                <Form.Control
                                    size="sm"
                                    value={manualForm.recipient_name}
                                    onChange={(e) =>
                                        setManualForm({
                                            ...manualForm,
                                            recipient_name: e.target.value,
                                        })
                                    }
                                    placeholder="ชื่อผู้ป่วย หรือผู้รับผิดชอบ/ต้นสังกัด"
                                />
                            </Col>

                            <Col md={8}>
                                <Form.Label className="small fw-semibold">ที่อยู่จัดส่งไปรษณีย์</Form.Label>
                                <Form.Control
                                    size="sm"
                                    value={manualForm.recipient_address}
                                    onChange={(e) =>
                                        setManualForm({
                                            ...manualForm,
                                            recipient_address: e.target.value,
                                        })
                                    }
                                    placeholder="บ้านเลขที่ หมู่ ตำบล อำเภอ จังหวัด"
                                />
                            </Col>
                            <Col md={2}>
                                <Form.Label className="small fw-semibold">รหัสไปรษณีย์</Form.Label>
                                <Form.Control
                                    size="sm"
                                    value={manualForm.postal_code}
                                    onChange={(e) =>
                                        setManualForm({
                                            ...manualForm,
                                            postal_code: e.target.value,
                                        })
                                    }
                                />
                            </Col>
                            <Col md={2}>
                                <Form.Label className="small fw-semibold">เบอร์โทรศัพท์</Form.Label>
                                <Form.Control
                                    size="sm"
                                    value={manualForm.patient_phone}
                                    onChange={(e) =>
                                        setManualForm({
                                            ...manualForm,
                                            patient_phone: e.target.value,
                                        })
                                    }
                                />
                            </Col>

                            <Col md={3}>
                                <Form.Label className="small fw-semibold">ประเภทบริการ</Form.Label>
                                <Form.Select
                                    size="sm"
                                    value={manualForm.patient_type}
                                    onChange={(e) =>
                                        setManualForm({
                                            ...manualForm,
                                            patient_type: e.target.value as 'OPD' | 'IPD',
                                        })
                                    }
                                >
                                    <option value="OPD">ผู้ป่วยนอก (OPD)</option>
                                    <option value="IPD">ผู้ป่วยใน (IPD)</option>
                                </Form.Select>
                            </Col>
                            <Col md={3}>
                                <Form.Label className="small fw-semibold">เลข VN / AN</Form.Label>
                                <Form.Control
                                    size="sm"
                                    value={manualForm.vn_or_an}
                                    onChange={(e) =>
                                        setManualForm({
                                            ...manualForm,
                                            vn_or_an: e.target.value,
                                        })
                                    }
                                    placeholder="ระบุถ้ามี"
                                />
                            </Col>
                            <Col md={3}>
                                <Form.Label className="small fw-semibold">วันที่เข้ารับบริการ</Form.Label>
                                <ThaiDatePicker
                                    size="sm"
                                    value={manualForm.service_date}
                                    onChange={(d) =>
                                        setManualForm({ ...manualForm, service_date: d })
                                    }
                                />
                            </Col>
                            <Col md={3}>
                                <Form.Label className="small fw-semibold">วันที่จำหน่าย (กรณี IPD)</Form.Label>
                                <ThaiDatePicker
                                    size="sm"
                                    value={manualForm.discharge_date}
                                    disabled={manualForm.patient_type !== 'IPD'}
                                    onChange={(d) =>
                                        setManualForm({ ...manualForm, discharge_date: d })
                                    }
                                />
                            </Col>

                            <Col md={4}>
                                <Form.Label className="small fw-semibold">สิทธิการรักษา</Form.Label>
                                <Form.Control
                                    size="sm"
                                    value={manualForm.pttype_name}
                                    onChange={(e) =>
                                        setManualForm({
                                            ...manualForm,
                                            pttype_name: e.target.value,
                                        })
                                    }
                                />
                            </Col>
                            <Col md={4}>
                                <Form.Label className="small fw-semibold">ค่ารักษาพยาบาลทั้งหมด (บาท)</Form.Label>
                                <Form.Control
                                    size="sm"
                                    type="number"
                                    step="0.01"
                                    min="0"
                                    value={manualForm.total_income}
                                    onChange={(e) =>
                                        setManualForm({
                                            ...manualForm,
                                            total_income: e.target.value,
                                        })
                                    }
                                    placeholder="เช่น 1500.00"
                                />
                            </Col>
                            <Col md={4}>
                                <Form.Label className="small fw-semibold text-danger">
                                    ยอดค้างชำระสุทธิ (ล็อกใน QR) *
                                </Form.Label>
                                <Form.Control
                                    size="sm"
                                    type="number"
                                    step="0.01"
                                    min="0.01"
                                    required
                                    value={manualForm.debt_amount}
                                    onChange={(e) =>
                                        setManualForm({
                                            ...manualForm,
                                            debt_amount: e.target.value,
                                        })
                                    }
                                    placeholder="เช่น 1250.00"
                                />
                            </Col>
                        </Row>
                    </Modal.Body>
                    <Modal.Footer>
                        <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => setManualModalOpen(false)}
                        >
                            ยกเลิก
                        </Button>
                        <Button
                            size="sm"
                            type="submit"
                            variant="primary"
                            className="fw-semibold"
                            disabled={issuing}
                        >
                            <IconifyIcon icon="tabler:printer" className="me-1" />
                            สร้างหนังสือ & เปิดหน้าพิมพ์ A4 พร้อม QR
                        </Button>
                    </Modal.Footer>
                </Form>
            </Modal>
        </MainLayout>
    );
};

export default DebtCollectionsIndexPage;
