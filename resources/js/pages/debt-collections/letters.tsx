import React, { useMemo, useState } from 'react';
import MainLayout from '@/layouts/MainLayout';
import PageTitle from '@/components/PageTitle';
import ThaiDatePicker from '@/components/ThaiDatePicker';
import IconifyIcon from '@/components/wrappers/IconifyIcon';
import { Head, Link, router } from '@inertiajs/react';
import * as XLSX from 'xlsx';
import {
    Badge,
    Button,
    Card,
    CardBody,
    Col,
    Form,
    Modal,
    Row,
    Table,
} from 'react-bootstrap';
import {
    DebtLetterRecord,
    formatMoney,
    formatThaiDateBE,
    LETTER_STATUS_CONFIG,
} from './constants';

interface LettersPageProps {
    letters: DebtLetterRecord[];
    stats: {
        total: number;
        total_amount: number;
        printed: number;
        sent_post: number;
        returned_mail: number;
        paid: number;
        paid_amount: number;
    };
    filters: {
        search: string;
        followup_round: string;
        status: string;
        start_date: string;
        end_date: string;
    };
}

const DebtCollectionLettersPage: React.FC<LettersPageProps> = ({
    letters,
    stats,
    filters,
}) => {
    const [search, setSearch] = useState<string>(filters.search || '');
    const [roundFilter, setRoundFilter] = useState<string>(filters.followup_round || '');
    const [statusFilter, setStatusFilter] = useState<string>(filters.status || '');
    const [startDate, setStartDate] = useState<string>(filters.start_date || '');
    const [endDate, setEndDate] = useState<string>(filters.end_date || '');

    const [selectedIds, setSelectedIds] = useState<number[]>([]);
    const [reconciling, setReconciling] = useState<boolean>(false);

    // Modal บันทึกสถานะการจัดส่งไปรษณีย์ / เลข EMS / การชำระเงิน
    const [editTarget, setEditTarget] = useState<DebtLetterRecord | null>(null);
    const [editForm, setEditForm] = useState({
        status: 'printed',
        postal_tracking_no: '',
        sent_post_date: '',
        hosxp_rcpt_no: '',
        paid_amount: '0',
        note: '',
    });
    const [savingEdit, setSavingEdit] = useState<boolean>(false);

    const applyFilters = () => {
        router.get(
            '/debt-collections/letters',
            {
                search: search.trim() || undefined,
                followup_round: roundFilter || undefined,
                status: statusFilter || undefined,
                start_date: startDate || undefined,
                end_date: endDate || undefined,
            },
            { preserveState: true }
        );
    };

    const handleReconcileHosxp = () => {
        setReconciling(true);
        router.post(
            '/debt-collections/letters/reconcile',
            {},
            {
                preserveScroll: true,
                onFinish: () => setReconciling(false),
            }
        );
    };

    const openStatusModal = (lt: DebtLetterRecord) => {
        setEditTarget(lt);
        setEditForm({
            status: lt.status,
            postal_tracking_no: lt.postal_tracking_no || '',
            sent_post_date: lt.sent_post_date || new Date().toISOString().slice(0, 10),
            hosxp_rcpt_no: lt.hosxp_rcpt_no || '',
            paid_amount: String(lt.paid_amount || lt.total_debt_amount || 0),
            note: lt.note || '',
        });
    };

    const handleSaveStatus = (e: React.FormEvent) => {
        e.preventDefault();
        if (!editTarget) return;
        setSavingEdit(true);
        router.post(
            `/debt-collections/letters/${editTarget.id}/update`,
            {
                status: editForm.status,
                postal_tracking_no: editForm.postal_tracking_no,
                sent_post_date: editForm.sent_post_date || null,
                hosxp_rcpt_no: editForm.hosxp_rcpt_no,
                paid_amount: parseFloat(editForm.paid_amount) || 0,
                note: editForm.note,
            },
            {
                preserveScroll: true,
                onSuccess: () => setEditTarget(null),
                onFinish: () => setSavingEdit(false),
            }
        );
    };

    const handleExportRegistry = () => {
        if (letters.length === 0) return;
        const rows = letters.map((lt, idx) => ({
            ลำดับ: idx + 1,
            เลขที่หนังสือราชการ: lt.official_doc_no,
            'รหัสอ้างอิง (Ref.2)': lt.letter_ref_no,
            ครั้งที่ติดตาม: `ครั้งที่ ${lt.followup_round}`,
            วันที่ออกหนังสือ: formatThaiDateBE(lt.issue_date),
            ครบกำหนดชำระ: formatThaiDateBE(lt.due_date),
            HN: lt.hn,
            'ชื่อ-นามสกุลผู้ป่วย': lt.patient_name,
            ชื่อผู้รับหนังสือ: lt.recipient_name,
            ที่อยู่จัดส่ง: lt.recipient_address || '',
            ยอดหนี้ค้างชำระ: lt.total_debt_amount,
            สถานะ: LETTER_STATUS_CONFIG[lt.status]?.label || lt.status,
            เลขพัสดุไปรษณีย์: lt.postal_tracking_no || '',
            วันที่ส่งไปรษณีย์: formatThaiDateBE(lt.sent_post_date),
            เลขที่ใบเสร็จรับเงิน: lt.hosxp_rcpt_no || '',
            หมายเหตุ: lt.note || '',
        }));
        const ws = XLSX.utils.json_to_sheet(rows);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'ทะเบียนคุมหนังสือติดตามหนี้');
        XLSX.writeFile(wb, `Debt_Collection_Registry_${new Date().toISOString().slice(0, 10)}.xlsx`);
    };

    const batchIdsParam = useMemo(() => selectedIds.join(','), [selectedIds]);

    return (
        <MainLayout>
            <Head title="ทะเบียนคุมหนังสือติดตามหนี้ค้างชำระ" />

            <PageTitle
                title="ทะเบียนคุมหนังสือติดตามหนี้ & สถานะการจัดส่งไปรษณีย์"
                subTitle="ติดตามเลขที่หนังสือราชการ เลขพัสดุไปรษณีย์ลงทะเบียน และซิงค์ตรวจสอบใบเสร็จจาก HOSxP"
                rightContent={
                    <div className="d-flex flex-wrap gap-2">
                        <Button
                            size="sm"
                            variant="success"
                            className="fw-semibold d-inline-flex align-items-center gap-1"
                            disabled={reconciling}
                            onClick={handleReconcileHosxp}
                        >
                            <IconifyIcon icon="tabler:refresh" className="fs-16" />
                            {reconciling ? 'กำลังตรวจสอบกับ HOSxP...' : 'ซิงค์ตรวจสอบยอดชำระจาก HOSxP'}
                        </Button>
                        <Link
                            href="/debt-collections/settings"
                            className="btn btn-outline-secondary btn-sm d-inline-flex align-items-center gap-1"
                        >
                            <IconifyIcon icon="tabler:settings" className="fs-16" />
                            ตั้งค่าหนังสือ & QR
                        </Link>
                        <Link
                            href="/debt-collections"
                            className="btn btn-outline-primary btn-sm d-inline-flex align-items-center gap-1"
                        >
                            <IconifyIcon icon="tabler:arrow-left" className="fs-16" />
                            หน้าตรวจสอบหนี้ HOSxP
                        </Link>
                    </div>
                }
            />

            {/* สรุปสถานะทะเบียนหนังสือ */}
            <Row className="g-3 mb-3">
                <Col md={3}>
                    <Card className="border-0 shadow-sm">
                        <CardBody className="p-3">
                            <div className="text-muted small">หนังสือทั้งหมดตามตัวกรอง</div>
                            <h4 className="fw-bold text-dark mb-0 mt-1">{stats.total} ฉบับ</h4>
                            <div className="small text-muted">ยอดรวม ฿{formatMoney(stats.total_amount)}</div>
                        </CardBody>
                    </Card>
                </Col>
                <Col md={3}>
                    <Card className="border-0 shadow-sm">
                        <CardBody className="p-3">
                            <div className="text-muted small">ส่งไปรษณีย์ / ได้รับแล้ว</div>
                            <h4 className="fw-bold text-primary mb-0 mt-1">{stats.sent_post} ฉบับ</h4>
                            <div className="small text-muted">รอส่งไปรษณีย์ {stats.printed} ฉบับ</div>
                        </CardBody>
                    </Card>
                </Col>
                <Col md={3}>
                    <Card className="border-0 shadow-sm">
                        <CardBody className="p-3">
                            <div className="text-muted small">จดหมายตีกลับ</div>
                            <h4 className="fw-bold text-danger mb-0 mt-1">{stats.returned_mail} ฉบับ</h4>
                            <div className="small text-muted">ควรตรวจสอบที่อยู่หรือเบอร์โทรใหม่</div>
                        </CardBody>
                    </Card>
                </Col>
                <Col md={3}>
                    <Card className="border-0 shadow-sm">
                        <CardBody className="p-3">
                            <div className="text-muted small">ชำระเงินเสร็จสิ้นแล้ว</div>
                            <h4 className="fw-bold text-success mb-0 mt-1">{stats.paid} ฉบับ</h4>
                            <div className="small text-success fw-semibold">
                                ยอดรับชำระ ฿{formatMoney(stats.paid_amount)}
                            </div>
                        </CardBody>
                    </Card>
                </Col>
            </Row>

            {/* ตัวกรองค้นหาทะเบียนหนังสือ */}
            <Card className="border-0 shadow-sm mb-3">
                <CardBody>
                    <Row className="g-2 align-items-end">
                        <Col md={3}>
                            <Form.Label className="small fw-semibold mb-1">
                                ค้นหาเลขที่หนังสือ / HN / ชื่อผู้ป่วย / เลข EMS
                            </Form.Label>
                            <Form.Control
                                size="sm"
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter') applyFilters();
                                }}
                                placeholder="พิมพ์คำค้นหา..."
                            />
                        </Col>
                        <Col md={2}>
                            <Form.Label className="small fw-semibold mb-1">ครั้งที่ติดตาม</Form.Label>
                            <Form.Select
                                size="sm"
                                value={roundFilter}
                                onChange={(e) => setRoundFilter(e.target.value)}
                            >
                                <option value="">ทั้งหมด</option>
                                <option value="1">ครั้งที่ 1</option>
                                <option value="2">ครั้งที่ 2</option>
                                <option value="3">ครั้งที่ 3</option>
                            </Form.Select>
                        </Col>
                        <Col md={2}>
                            <Form.Label className="small fw-semibold mb-1">สถานะหนังสือ</Form.Label>
                            <Form.Select
                                size="sm"
                                value={statusFilter}
                                onChange={(e) => setStatusFilter(e.target.value)}
                            >
                                <option value="">ทุกสถานะ</option>
                                {Object.entries(LETTER_STATUS_CONFIG).map(([k, cfg]) => (
                                    <option key={k} value={k}>
                                        {cfg.label}
                                    </option>
                                ))}
                            </Form.Select>
                        </Col>
                        <Col md={2}>
                            <Form.Label className="small fw-semibold mb-1">วันที่ออกตั้งแต่</Form.Label>
                            <ThaiDatePicker size="sm" value={startDate} onChange={setStartDate} />
                        </Col>
                        <Col md={3} className="d-flex gap-2">
                            <Button size="sm" variant="primary" className="fw-semibold px-3" onClick={applyFilters}>
                                <IconifyIcon icon="tabler:filter" className="me-1" />
                                กรองข้อมูล
                            </Button>
                            <Button
                                size="sm"
                                variant="outline-success"
                                disabled={letters.length === 0}
                                onClick={handleExportRegistry}
                            >
                                <IconifyIcon icon="tabler:file-spreadsheet" className="me-1" />
                                Export Excel
                            </Button>
                        </Col>
                    </Row>
                </CardBody>
            </Card>

            {selectedIds.length > 0 && (
                <Card className="border-primary bg-primary-subtle shadow-sm mb-3">
                    <CardBody className="py-2 px-3 d-flex flex-wrap align-items-center justify-content-between gap-2">
                        <span className="fw-bold text-primary">
                            เลือกแล้ว {selectedIds.length} ฉบับ สำหรับสั่งพิมพ์ต่อเนื่อง
                        </span>
                        <div className="d-flex gap-2">
                            <Link
                                href={`/debt-collections/letters/batch-print?ids=${batchIdsParam}&mode=letter`}
                                className="btn btn-sm btn-primary fw-semibold"
                            >
                                <IconifyIcon icon="tabler:printer" className="me-1" />
                                พิมพ์หนังสือ A4 ({selectedIds.length} ฉบับ)
                            </Link>
                            <Link
                                href={`/debt-collections/letters/batch-print?ids=${batchIdsParam}&mode=envelope`}
                                className="btn btn-sm btn-dark fw-semibold"
                            >
                                <IconifyIcon icon="tabler:mail" className="me-1" />
                                พิมพ์หน้าซองจดหมาย ({selectedIds.length} ซอง)
                            </Link>
                        </div>
                    </CardBody>
                </Card>
            )}

            <Card className="border-0 shadow-sm">
                <CardBody className="p-0">
                    <div className="table-responsive">
                        <Table hover className="align-middle mb-0">
                            <thead className="bg-light text-muted small">
                                <tr>
                                    <th className="ps-3" style={{ width: '38px' }}>
                                        <Form.Check
                                            type="checkbox"
                                            checked={
                                                letters.length > 0 &&
                                                selectedIds.length === letters.length
                                            }
                                            onChange={(e) =>
                                                setSelectedIds(
                                                    e.target.checked
                                                        ? letters.map((l) => l.id)
                                                        : []
                                                )
                                            }
                                        />
                                    </th>
                                    <th>เลขที่หนังสือ / Ref.2</th>
                                    <th>วันที่ออก / กำหนดชำระ</th>
                                    <th>HN / ผู้ป่วย</th>
                                    <th className="text-center">ครั้งที่</th>
                                    <th className="text-end">ยอดค้างชำระ</th>
                                    <th>สถานะ / เลขพัสดุไปรษณีย์</th>
                                    <th className="text-center pe-3">จัดการ / พิมพ์</th>
                                </tr>
                            </thead>
                            <tbody>
                                {letters.length === 0 ? (
                                    <tr>
                                        <td colSpan={8} className="text-center py-5 text-muted">
                                            ยังไม่มีประวัติการออกหนังสือติดตามหนี้ตามเงื่อนไขที่เลือก
                                        </td>
                                    </tr>
                                ) : (
                                    letters.map((lt) => {
                                        const stCfg =
                                            LETTER_STATUS_CONFIG[lt.status] ||
                                            LETTER_STATUS_CONFIG.printed;
                                        return (
                                            <tr key={lt.id}>
                                                <td className="ps-3">
                                                    <Form.Check
                                                        type="checkbox"
                                                        checked={selectedIds.includes(lt.id)}
                                                        onChange={() =>
                                                            setSelectedIds((prev) =>
                                                                prev.includes(lt.id)
                                                                    ? prev.filter((x) => x !== lt.id)
                                                                    : [...prev, lt.id]
                                                            )
                                                        }
                                                    />
                                                </td>
                                                <td>
                                                    <Link
                                                        href={`/debt-collections/letters/${lt.id}/print`}
                                                        className="fw-bold text-primary text-decoration-none"
                                                    >
                                                        {lt.official_doc_no}
                                                    </Link>
                                                    <div className="small text-muted font-monospace">
                                                        Ref.2: {lt.letter_ref_no}
                                                    </div>
                                                </td>
                                                <td className="text-nowrap small">
                                                    <div>ออก: {formatThaiDateBE(lt.issue_date)}</div>
                                                    <div className="text-muted">
                                                        ครบกำหนด: {formatThaiDateBE(lt.due_date)}
                                                    </div>
                                                </td>
                                                <td>
                                                    <div className="fw-bold text-dark">
                                                        {lt.patient_name}{' '}
                                                        <span className="text-muted fw-normal small">
                                                            (HN {lt.hn})
                                                        </span>
                                                    </div>
                                                    <div
                                                        className="small text-muted text-truncate"
                                                        style={{ maxWidth: '240px' }}
                                                    >
                                                        {lt.recipient_address || '-'}
                                                    </div>
                                                </td>
                                                <td className="text-center">
                                                    <Badge
                                                        bg={
                                                            lt.followup_round === 3
                                                                ? 'danger'
                                                                : lt.followup_round === 2
                                                                  ? 'warning'
                                                                  : 'primary'
                                                        }
                                                    >
                                                        ครั้งที่ {lt.followup_round}
                                                    </Badge>
                                                </td>
                                                <td className="text-end fw-bold text-danger text-nowrap">
                                                    {formatMoney(lt.total_debt_amount)}
                                                </td>
                                                <td>
                                                    <Badge
                                                        bg={`${stCfg.color}-subtle`}
                                                        className={`text-${stCfg.color} border border-${stCfg.color}-subtle`}
                                                    >
                                                        <IconifyIcon icon={stCfg.icon} className="me-1" />
                                                        {stCfg.label}
                                                    </Badge>
                                                    {lt.postal_tracking_no && (
                                                        <div className="small text-dark font-monospace mt-1">
                                                            EMS/R: {lt.postal_tracking_no}
                                                        </div>
                                                    )}
                                                    {lt.hosxp_rcpt_no && (
                                                        <div className="small text-success fw-semibold mt-1">
                                                            ใบเสร็จ: {lt.hosxp_rcpt_no}
                                                        </div>
                                                    )}
                                                </td>
                                                <td className="text-center pe-3 text-nowrap">
                                                    <div className="d-inline-flex gap-1">
                                                        <Link
                                                            href={`/debt-collections/letters/${lt.id}/print`}
                                                            className="btn btn-sm btn-outline-primary"
                                                            title="พิมพ์หนังสือ A4 พร้อม QR"
                                                        >
                                                            <IconifyIcon icon="tabler:printer" className="me-1" />
                                                            พิมพ์ A4
                                                        </Link>
                                                        <Link
                                                            href={`/debt-collections/letters/${lt.id}/print?mode=envelope`}
                                                            className="btn btn-sm btn-outline-dark"
                                                            title="พิมพ์ซองจดหมาย"
                                                        >
                                                            <IconifyIcon icon="tabler:mail" />
                                                        </Link>
                                                        <Button
                                                            size="sm"
                                                            variant="outline-secondary"
                                                            title="บันทึกเลขไปรษณีย์ / อัปเดตสถานะ"
                                                            onClick={() => openStatusModal(lt)}
                                                        >
                                                            <IconifyIcon icon="tabler:edit" />
                                                        </Button>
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

            {/* Modal อัปเดตสถานะการจัดส่งไปรษณีย์ / การชำระเงิน */}
            <Modal show={!!editTarget} onHide={() => setEditTarget(null)} centered>
                <Form onSubmit={handleSaveStatus}>
                    <Modal.Header closeButton>
                        <Modal.Title className="fs-16 fw-bold">
                            บันทึกสถานะหนังสือ {editTarget?.official_doc_no} ({editTarget?.patient_name})
                        </Modal.Title>
                    </Modal.Header>
                    <Modal.Body>
                        <Row className="g-3">
                            <Col md={12}>
                                <Form.Label className="small fw-semibold">สถานะการติดตาม</Form.Label>
                                <Form.Select
                                    value={editForm.status}
                                    onChange={(e) =>
                                        setEditForm({ ...editForm, status: e.target.value })
                                    }
                                >
                                    {Object.entries(LETTER_STATUS_CONFIG).map(([k, cfg]) => (
                                        <option key={k} value={k}>
                                            {cfg.label}
                                        </option>
                                    ))}
                                </Form.Select>
                            </Col>
                            <Col md={6}>
                                <Form.Label className="small fw-semibold">
                                    เลขพัสดุไปรษณีย์ลงทะเบียน / EMS
                                </Form.Label>
                                <Form.Control
                                    type="text"
                                    value={editForm.postal_tracking_no}
                                    onChange={(e) =>
                                        setEditForm({
                                            ...editForm,
                                            postal_tracking_no: e.target.value,
                                        })
                                    }
                                    placeholder="เช่น RF123456789TH"
                                />
                            </Col>
                            <Col md={6}>
                                <Form.Label className="small fw-semibold">วันที่ส่งไปรษณีย์</Form.Label>
                                <ThaiDatePicker
                                    value={editForm.sent_post_date}
                                    onChange={(d) =>
                                        setEditForm({ ...editForm, sent_post_date: d })
                                    }
                                />
                            </Col>
                            <Col md={6}>
                                <Form.Label className="small fw-semibold">เลขที่ใบเสร็จรับเงิน (ถ้าชำระแล้ว)</Form.Label>
                                <Form.Control
                                    type="text"
                                    value={editForm.hosxp_rcpt_no}
                                    onChange={(e) =>
                                        setEditForm({
                                            ...editForm,
                                            hosxp_rcpt_no: e.target.value,
                                        })
                                    }
                                />
                            </Col>
                            <Col md={6}>
                                <Form.Label className="small fw-semibold">ยอดเงินที่ชำระแล้ว (บาท)</Form.Label>
                                <Form.Control
                                    type="number"
                                    step="0.01"
                                    value={editForm.paid_amount}
                                    onChange={(e) =>
                                        setEditForm({ ...editForm, paid_amount: e.target.value })
                                    }
                                />
                            </Col>
                            <Col md={12}>
                                <Form.Label className="small fw-semibold">หมายเหตุการติดตาม / การผ่อนชำระ</Form.Label>
                                <Form.Control
                                    as="textarea"
                                    rows={3}
                                    value={editForm.note}
                                    onChange={(e) =>
                                        setEditForm({ ...editForm, note: e.target.value })
                                    }
                                    placeholder="บันทึกผลการติดต่อหรือข้อตกลงการชำระเงิน..."
                                />
                            </Col>
                        </Row>
                    </Modal.Body>
                    <Modal.Footer>
                        <Button size="sm" variant="secondary" onClick={() => setEditTarget(null)}>
                            ยกเลิก
                        </Button>
                        <Button size="sm" type="submit" variant="primary" disabled={savingEdit}>
                            {savingEdit ? 'กำลังบันทึก...' : 'บันทึกข้อมูล'}
                        </Button>
                    </Modal.Footer>
                </Form>
            </Modal>
        </MainLayout>
    );
};

export default DebtCollectionLettersPage;
