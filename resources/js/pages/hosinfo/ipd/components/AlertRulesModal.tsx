import React, { useMemo, useState } from 'react';
import { Alert, Badge, Button, Col, Form, InputGroup, Modal, Nav, Row, Spinner, Table } from 'react-bootstrap';
import IconifyIcon from '@/components/wrappers/IconifyIcon';
import ReactSelect from 'react-select';
import axios from 'axios';
import Swal from 'sweetalert2';
import {
    AlertCategory,
    AlertOperator,
    AlertSeverity,
    MonitorRule,
    MonitorSetting,
    OPERATOR_LABELS,
    STATUS_FIELD_META,
    VITAL_FIELD_META,
} from './bedMonitorTypes';

interface AlertRulesModalProps {
    show: boolean;
    onHide: () => void;
    wardCode: string;
    wardName: string;
    rules: MonitorRule[];
    settings: MonitorSetting;
    lineOaConfigured: boolean;
    departments: Array<{ id: number; dp_name: string }>;
    lineLinkedUsers: Array<{
        id: number;
        name: string;
        role: string;
        department_id: number | null;
        line_display_name: string | null;
        department?: { id: number; dp_name: string };
    }>;
    apiUrl: string;
    apiToken: string;
    onUpdated: (nextRules: MonitorRule[], nextSettings?: MonitorSetting) => void;
}

const DEFAULT_FORM = {
    id: null as number | null,
    category: 'vital' as AlertCategory,
    rule_name: '',
    target_field: 'temp',
    lab_item_query: '',
    operator: 'gte' as AlertOperator,
    threshold_min: '' as string | number,
    threshold_max: '' as string | number,
    keyword_text: '',
    severity: 'warning' as AlertSeverity,
    badge_label: '',
    badge_icon: 'tabler:alert-triangle',
    play_sound: false,
    notify_line: false,
    is_active: true,
};

const AlertRulesModal: React.FC<AlertRulesModalProps> = ({
    show,
    onHide,
    wardCode,
    wardName,
    rules,
    settings,
    lineOaConfigured,
    departments,
    lineLinkedUsers,
    apiUrl,
    apiToken,
    onUpdated,
}) => {
    const [mainTab, setMainTab] = useState<'rules' | 'settings'>('rules');
    const [catFilter, setCatFilter] = useState<string>('all');
    const [showRuleEditor, setShowRuleEditor] = useState<boolean>(false);
    const [form, setForm] = useState(DEFAULT_FORM);
    const [saving, setSaving] = useState(false);

    // ค้นหารายการ Lab จริงจาก HOSxP
    const [labSearchInput, setLabSearchInput] = useState('');
    const [labSearchResults, setLabSearchResults] = useState<any[]>([]);
    const [searchingLabs, setSearchingLabs] = useState(false);

    // ฟอร์มตั้งค่าหน้าจอมอนิเตอร์ & LINE OA
    const [cfg, setCfg] = useState<MonitorSetting>(settings);
    const [testingLine, setTestingLine] = useState(false);

    React.useEffect(() => {
        setCfg(settings);
    }, [settings]);

    const filteredRules = useMemo(() => {
        if (catFilter === 'all') return rules;
        return rules.filter((r) => r.category === catFilter);
    }, [rules, catFilter]);

    const deptOptions = useMemo(
        () => departments.map((d) => ({ value: d.id, label: d.dp_name })),
        [departments]
    );

    const userOptions = useMemo(
        () =>
            lineLinkedUsers.map((u) => ({
                value: u.id,
                label: `${u.name} (${u.department?.dp_name || u.role}) — LINE: ${u.line_display_name || 'เชื่อมแล้ว'}`,
            })),
        [lineLinkedUsers]
    );

    const openNewRule = (presetCat: AlertCategory = 'vital') => {
        const defaultTarget =
            presetCat === 'vital'
                ? 'temp'
                : presetCat === 'lab'
                  ? 'custom_lab'
                  : presetCat === 'status'
                    ? 'long_los_days'
                    : 'clinical_text';
        const defaultOp: AlertOperator =
            presetCat === 'keyword'
                ? 'contains_any'
                : presetCat === 'status' && !STATUS_FIELD_META[defaultTarget]?.needsThreshold
                  ? 'boolean_true'
                  : 'gte';

        setForm({
            ...DEFAULT_FORM,
            category: presetCat,
            target_field: defaultTarget,
            operator: defaultOp,
        });
        setLabSearchResults([]);
        setShowRuleEditor(true);
    };

    const openEditRule = (r: MonitorRule) => {
        setForm({
            id: r.id,
            category: r.category,
            rule_name: r.rule_name,
            target_field: r.target_field,
            lab_item_query: r.lab_item_query || '',
            operator: r.operator,
            threshold_min: r.threshold_min ?? '',
            threshold_max: r.threshold_max ?? '',
            keyword_text: r.keyword_text || '',
            severity: r.severity,
            badge_label: r.badge_label || '',
            badge_icon: r.badge_icon || 'tabler:alert-triangle',
            play_sound: r.play_sound,
            notify_line: r.notify_line,
            is_active: r.is_active,
        });
        setShowRuleEditor(true);
    };

    const handleSearchHosxpLabs = async () => {
        setSearchingLabs(true);
        try {
            const res = await axios.get(
                `${apiUrl}/api/v1/ward/lab-items/search?q=${encodeURIComponent(labSearchInput)}`,
                { headers: { Authorization: `Bearer ${apiToken}` } }
            );
            setLabSearchResults(res.data?.data || []);
        } catch {
            Swal.fire({ icon: 'error', title: 'ไม่สามารถค้นหารายการ Lab จาก HOSxP ได้' });
        } finally {
            setSearchingLabs(false);
        }
    };

    const handleSaveRule = async (e: React.FormEvent) => {
        e.preventDefault();
        setSaving(true);
        try {
            const payload = {
                ward_code: wardCode,
                category: form.category,
                rule_name: form.rule_name,
                target_field: form.target_field,
                lab_item_query: form.category === 'lab' ? form.lab_item_query : null,
                operator: form.operator,
                threshold_min: form.threshold_min !== '' ? Number(form.threshold_min) : null,
                threshold_max: form.threshold_max !== '' ? Number(form.threshold_max) : null,
                keyword_text: form.keyword_text || null,
                severity: form.severity,
                badge_label: form.badge_label || form.rule_name.slice(0, 30),
                badge_icon: form.badge_icon || 'tabler:alert-triangle',
                play_sound: form.play_sound,
                notify_line: form.notify_line,
                is_active: form.is_active,
            };

            const res = form.id
                ? await axios.put(`/hosinfo/ipd/monitor/rules/${form.id}`, payload)
                : await axios.post('/hosinfo/ipd/monitor/rules', payload);

            onUpdated(res.data.rules);
            setShowRuleEditor(false);
            Swal.fire({
                icon: 'success',
                title: form.id ? 'อัปเดตกฎแจ้งเตือนแล้ว' : 'เพิ่มรายการแจ้งเตือนใหม่แล้ว',
                timer: 1300,
                showConfirmButton: false,
            });
        } catch (err: any) {
            Swal.fire({
                icon: 'error',
                title: 'บันทึกไม่สำเร็จ',
                text: err.response?.data?.message || 'กรุณาตรวจสอบข้อมูลที่กรอก',
            });
        } finally {
            setSaving(false);
        }
    };

    const handleQuickToggle = async (rule: MonitorRule, field: 'is_active' | 'play_sound' | 'notify_line') => {
        try {
            const res = await axios.post(`/hosinfo/ipd/monitor/rules/${rule.id}/toggle`, {
                ward_code: wardCode,
                field,
                value: !rule[field],
            });
            onUpdated(res.data.rules);
        } catch (err: any) {
            Swal.fire({ icon: 'error', title: err.response?.data?.message || 'ไม่สามารถเปลี่ยนสถานะได้' });
        }
    };

    const handleDeleteRule = (rule: MonitorRule) => {
        Swal.fire({
            title: 'ลบรายการแจ้งเตือนนี้?',
            text: rule.rule_name,
            icon: 'warning',
            showCancelButton: true,
            confirmButtonColor: '#dc2626',
            confirmButtonText: 'ลบรายการ',
            cancelButtonText: 'ยกเลิก',
        }).then(async (r) => {
            if (r.isConfirmed) {
                const res = await axios.delete(`/hosinfo/ipd/monitor/rules/${rule.id}?ward_code=${wardCode}`);
                onUpdated(res.data.rules);
            }
        });
    };

    const handleResetDefaults = () => {
        Swal.fire({
            title: `รีเซ็ตกฎของ ${wardName} กลับเป็นค่ามาตรฐาน รพ.?`,
            text: 'รายการแจ้งเตือนที่ปรับแต่งเฉพาะตึกนี้จะถูกรีเซ็ตกลับเป็นชุดมาตรฐานเริ่มต้น',
            icon: 'question',
            showCancelButton: true,
            confirmButtonText: 'ยืนยันรีเซ็ต',
            cancelButtonText: 'ยกเลิก',
        }).then(async (r) => {
            if (r.isConfirmed) {
                const res = await axios.post('/hosinfo/ipd/monitor/rules/reset', { ward_code: wardCode });
                onUpdated(res.data.rules);
                Swal.fire({ icon: 'success', title: 'รีเซ็ตเรียบร้อยแล้ว', timer: 1300, showConfirmButton: false });
            }
        });
    };

    const handleSaveSettings = async (e: React.FormEvent) => {
        e.preventDefault();
        setSaving(true);
        try {
            const res = await axios.post('/hosinfo/ipd/monitor/settings', {
                ...cfg,
                ward_code: wardCode,
            });
            onUpdated(rules, res.data.settings);
            Swal.fire({ icon: 'success', title: 'บันทึกการตั้งค่าจอมอนิเตอร์และ LINE OA แล้ว', timer: 1400, showConfirmButton: false });
        } catch (err: any) {
            Swal.fire({ icon: 'error', title: 'บันทึกไม่สำเร็จ', text: err.response?.data?.message || '' });
        } finally {
            setSaving(false);
        }
    };

    const handleTestLinePush = async () => {
        setTestingLine(true);
        try {
            // บันทึกค่าผู้รับล่าสุดก่อนทดสอบ
            await axios.post('/hosinfo/ipd/monitor/settings', { ...cfg, ward_code: wardCode });
            const res = await axios.post('/hosinfo/ipd/monitor/line-test', {
                ward_code: wardCode,
                ward_name: wardName,
            });
            Swal.fire({ icon: 'success', title: 'ส่งทดสอบสำเร็จ!', text: res.data?.message });
        } catch (err: any) {
            Swal.fire({
                icon: 'warning',
                title: 'ไม่สามารถส่งทดสอบ LINE OA ได้',
                text: err.response?.data?.message || 'กรุณาตรวจสอบการตั้งค่า LINE OA',
            });
        } finally {
            setTestingLine(false);
        }
    };

    return (
        <Modal show={show} onHide={onHide} size="xl" scrollable centered style={{ zIndex: 1070 }}>
            <Modal.Header closeButton className="bg-dark text-white py-3">
                <Modal.Title className="fs-18 fw-bold text-white d-flex align-items-center gap-2">
                    <IconifyIcon icon="tabler:adjustments-horizontal" className="fs-22 text-warning" />
                    <span>ตั้งค่าระบบเฝ้าระวังเตียง & เกณฑ์แจ้งเตือน ({wardName})</span>
                    <Badge bg="warning" text="dark" className="fs-11 ms-1">
                        สิทธิ์ Admin / Head
                    </Badge>
                </Modal.Title>
            </Modal.Header>

            <div className="bg-light px-3 pt-2 border-bottom">
                <Nav variant="tabs" className="nav-bordered border-0 mb-0 gap-2">
                    <Nav.Item>
                        <Nav.Link
                            as="button"
                            type="button"
                            active={mainTab === 'rules'}
                            onClick={() => setMainTab('rules')}
                            className={`py-2 px-3 fw-semibold d-inline-flex align-items-center gap-2 ${
                                mainTab === 'rules' ? 'text-primary border-bottom border-2 border-primary' : 'text-muted'
                            }`}
                        >
                            <IconifyIcon icon="tabler:bell-cog" className="fs-18" />
                            <span>1. กำหนดรายการแจ้งเตือน ({rules.filter((r) => r.is_active).length}/{rules.length} รายการ)</span>
                        </Nav.Link>
                    </Nav.Item>
                    <Nav.Item>
                        <Nav.Link
                            as="button"
                            type="button"
                            active={mainTab === 'settings'}
                            onClick={() => setMainTab('settings')}
                            className={`py-2 px-3 fw-semibold d-inline-flex align-items-center gap-2 ${
                                mainTab === 'settings' ? 'text-success border-bottom border-2 border-success' : 'text-muted'
                            }`}
                        >
                            <IconifyIcon icon="tabler:brand-line" className="fs-18" />
                            <span>2. ตั้งค่าหน้าจอเต็มจอ & แจ้งเตือนเข้า LINE OA</span>
                            {cfg.line_notify_enabled && <Badge bg="success">เปิดส่ง LINE</Badge>}
                        </Nav.Link>
                    </Nav.Item>
                </Nav>
            </div>

            <Modal.Body className="p-3">
                {mainTab === 'rules' ? (
                    <div>
                        {/* แถบเครื่องมือกรองหมวดหมู่ + ปุ่มเพิ่มกฎใหม่ */}
                        <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
                            <div className="d-flex flex-wrap gap-1">
                                {[
                                    { key: 'all', label: 'ทั้งหมด' },
                                    { key: 'vital', label: 'สัญญาณชีพ & MEWS' },
                                    { key: 'lab', label: 'ผลตรวจ Lab ผิดปกติ' },
                                    { key: 'status', label: 'สถานะคนไข้ & วันนอน' },
                                    { key: 'keyword', label: 'คำสำคัญอาการ/การรักษา' },
                                ].map((c) => (
                                    <Button
                                        key={c.key}
                                        size="sm"
                                        variant={catFilter === c.key ? 'primary' : 'outline-secondary'}
                                        onClick={() => setCatFilter(c.key)}
                                    >
                                        {c.label}
                                    </Button>
                                ))}
                            </div>

                            <div className="d-flex gap-2">
                                <Button size="sm" variant="outline-secondary" onClick={handleResetDefaults}>
                                    <IconifyIcon icon="tabler:restore" className="me-1" />
                                    คืนค่าเริ่มต้น รพ.
                                </Button>
                                <Button
                                    size="sm"
                                    variant="success"
                                    className="fw-semibold"
                                    onClick={() => openNewRule(catFilter !== 'all' ? (catFilter as AlertCategory) : 'vital')}
                                >
                                    <IconifyIcon icon="tabler:plus" className="me-1" />
                                    เพิ่มรายการแจ้งเตือนใหม่
                                </Button>
                            </div>
                        </div>

                        {/* ฟอร์มเพิ่ม / แก้ไขรายการแจ้งเตือน */}
                        {showRuleEditor && (
                            <div className="p-3 mb-3 rounded-3 border border-2 border-primary bg-primary-subtle bg-opacity-10">
                                <div className="d-flex align-items-center justify-content-between mb-2">
                                    <h6 className="fw-bold text-primary mb-0">
                                        {form.id ? 'แก้ไขรายการแจ้งเตือน' : '+ สร้างรายการแจ้งเตือนใหม่ด้วยตนเอง'}
                                    </h6>
                                    <Button size="sm" variant="light" onClick={() => setShowRuleEditor(false)}>
                                        ปิดฟอร์ม
                                    </Button>
                                </div>

                                <Form onSubmit={handleSaveRule}>
                                    <Row className="g-2">
                                        <Col md={3}>
                                            <Form.Label className="small fw-semibold mb-1">ประเภทสิ่งที่ต้องการตรวจจับ</Form.Label>
                                            <Form.Select
                                                size="sm"
                                                value={form.category}
                                                onChange={(e) => {
                                                    const nextCat = e.target.value as AlertCategory;
                                                    const nextTarget =
                                                        nextCat === 'vital'
                                                            ? 'temp'
                                                            : nextCat === 'lab'
                                                              ? 'custom_lab'
                                                              : nextCat === 'status'
                                                                ? 'long_los_days'
                                                                : 'clinical_text';
                                                    const nextOp: AlertOperator =
                                                        nextCat === 'keyword'
                                                            ? 'contains_any'
                                                            : nextCat === 'status' && !STATUS_FIELD_META[nextTarget]?.needsThreshold
                                                              ? 'boolean_true'
                                                              : 'gte';
                                                    setForm({ ...form, category: nextCat, target_field: nextTarget, operator: nextOp });
                                                }}
                                            >
                                                <option value="vital">1. สัญญาณชีพ & คะแนน MEWS</option>
                                                <option value="lab">2. ผลตรวจ Lab ผิดปกติ</option>
                                                <option value="status">3. สถานะผู้ป่วย / วันนอน</option>
                                                <option value="keyword">4. คำสำคัญในอาการ/วินิจฉัย</option>
                                            </Form.Select>
                                        </Col>

                                        <Col md={5}>
                                            <Form.Label className="small fw-semibold mb-1">ชื่อรายการแจ้งเตือน *</Form.Label>
                                            <Form.Control
                                                size="sm"
                                                type="text"
                                                required
                                                placeholder="เช่น Potassium สูงวิกฤต (Hyperkalemia) หรือ ไข้สูงเกิน 38.5"
                                                value={form.rule_name}
                                                onChange={(e) => setForm({ ...form, rule_name: e.target.value })}
                                            />
                                        </Col>

                                        <Col md={4}>
                                            <Form.Label className="small fw-semibold mb-1">ระดับความเร่งด่วนสีการ์ดเตียง</Form.Label>
                                            <Form.Select
                                                size="sm"
                                                value={form.severity}
                                                onChange={(e) => {
                                                    const sev = e.target.value as AlertSeverity;
                                                    setForm({
                                                        ...form,
                                                        severity: sev,
                                                        play_sound: sev === 'critical',
                                                        notify_line: sev === 'critical',
                                                    });
                                                }}
                                            >
                                                <option value="critical">🔴 วิกฤต (Critical — กรอบแดงกะพริบ)</option>
                                                <option value="warning">🟠 เฝ้าระวัง (Warning — กรอบสีส้ม)</option>
                                                <option value="info">🔵 ข้อมูลสถานะสำคัญ (Info — ป้ายสีฟ้า)</option>
                                            </Form.Select>
                                        </Col>

                                        {/* เงื่อนไขเฉพาะตามหมวดหมู่ */}
                                        {form.category === 'vital' && (
                                            <>
                                                <Col md={4}>
                                                    <Form.Label className="small fw-semibold mb-1">ค่าสัญญาณชีพ</Form.Label>
                                                    <Form.Select
                                                        size="sm"
                                                        value={form.target_field}
                                                        onChange={(e) => setForm({ ...form, target_field: e.target.value })}
                                                    >
                                                        {Object.entries(VITAL_FIELD_META).map(([k, m]) => (
                                                            <option key={k} value={k}>
                                                                {m.label} ({m.unit})
                                                            </option>
                                                        ))}
                                                    </Form.Select>
                                                </Col>
                                                <Col md={4}>
                                                    <Form.Label className="small fw-semibold mb-1">เงื่อนไขเปรียบเทียบ</Form.Label>
                                                    <Form.Select
                                                        size="sm"
                                                        value={form.operator}
                                                        onChange={(e) => setForm({ ...form, operator: e.target.value as AlertOperator })}
                                                    >
                                                        <option value="gte">{OPERATOR_LABELS.gte}</option>
                                                        <option value="gt">{OPERATOR_LABELS.gt}</option>
                                                        <option value="lte">{OPERATOR_LABELS.lte}</option>
                                                        <option value="lt">{OPERATOR_LABELS.lt}</option>
                                                        <option value="outside_range">{OPERATOR_LABELS.outside_range}</option>
                                                        <option value="between">{OPERATOR_LABELS.between}</option>
                                                    </Form.Select>
                                                </Col>
                                                <Col md={2}>
                                                    <Form.Label className="small fw-semibold mb-1">
                                                        {form.operator === 'outside_range' || form.operator === 'between' ? 'ค่าต่ำสุด (Min)' : 'ค่าเกณฑ์'}
                                                    </Form.Label>
                                                    <Form.Control
                                                        size="sm"
                                                        type="number"
                                                        step="any"
                                                        required
                                                        value={form.threshold_min}
                                                        onChange={(e) => setForm({ ...form, threshold_min: e.target.value })}
                                                    />
                                                </Col>
                                                {(form.operator === 'outside_range' || form.operator === 'between') && (
                                                    <Col md={2}>
                                                        <Form.Label className="small fw-semibold mb-1">ค่าสูงสุด (Max)</Form.Label>
                                                        <Form.Control
                                                            size="sm"
                                                            type="number"
                                                            step="any"
                                                            required
                                                            value={form.threshold_max}
                                                            onChange={(e) => setForm({ ...form, threshold_max: e.target.value })}
                                                        />
                                                    </Col>
                                                )}
                                            </>
                                        )}

                                        {form.category === 'lab' && (
                                            <>
                                                <Col md={3}>
                                                    <Form.Label className="small fw-semibold mb-1">รูปแบบการตรวจจับ Lab</Form.Label>
                                                    <Form.Select
                                                        size="sm"
                                                        value={form.target_field}
                                                        onChange={(e) => {
                                                            const tf = e.target.value;
                                                            setForm({
                                                                ...form,
                                                                target_field: tf,
                                                                operator: tf === 'custom_lab' ? 'gte' : 'boolean_true',
                                                            });
                                                        }}
                                                    >
                                                        <option value="custom_lab">ระบุชื่อ/รหัส Lab เฉพาะเจาะจง</option>
                                                        <option value="any_critical_lab">ทุกผล Lab ที่ HOSxP ตีธงวิกฤต</option>
                                                        <option value="any_abnormal_lab">ทุกผล Lab ที่ HOSxP ตีธงผิดปกติ</option>
                                                    </Form.Select>
                                                </Col>

                                                {form.target_field === 'custom_lab' && (
                                                    <>
                                                        <Col md={5}>
                                                            <Form.Label className="small fw-semibold mb-1">
                                                                ชื่อหรือรหัส Lab ที่ต้องการเฝ้าระวัง *
                                                            </Form.Label>
                                                            <InputGroup size="sm">
                                                                <Form.Control
                                                                    type="text"
                                                                    required
                                                                    placeholder="เช่น Potassium, Creatinine, Hct, Platelet, RSV"
                                                                    value={form.lab_item_query}
                                                                    onChange={(e) => {
                                                                        setForm({ ...form, lab_item_query: e.target.value });
                                                                        setLabSearchInput(e.target.value);
                                                                    }}
                                                                />
                                                                <Button
                                                                    variant="outline-primary"
                                                                    onClick={handleSearchHosxpLabs}
                                                                    disabled={searchingLabs}
                                                                >
                                                                    {searchingLabs ? '...' : 'ค้นจาก HOSxP'}
                                                                </Button>
                                                            </InputGroup>
                                                            {labSearchResults.length > 0 && (
                                                                <div
                                                                    className="border rounded bg-white mt-1 p-1 shadow-sm"
                                                                    style={{ maxHeight: '130px', overflowY: 'auto' }}
                                                                >
                                                                    {labSearchResults.map((li) => (
                                                                        <div
                                                                            key={li.lab_items_code}
                                                                            role="button"
                                                                            className="small px-2 py-1 rounded hover-bg-light d-flex justify-content-between"
                                                                            onClick={() => {
                                                                                setForm({
                                                                                    ...form,
                                                                                    lab_item_query: li.lab_items_name,
                                                                                    rule_name:
                                                                                        form.rule_name ||
                                                                                        `ผลตรวจ ${li.lab_items_name} ผิดปกติ`,
                                                                                    badge_label:
                                                                                        form.badge_label || li.lab_items_name,
                                                                                });
                                                                                setLabSearchResults([]);
                                                                            }}
                                                                        >
                                                                            <span>
                                                                                <strong>{li.lab_items_name}</strong> ({li.lab_items_code})
                                                                            </span>
                                                                            <span className="text-muted">
                                                                                ปกติ: {li.lab_items_normal_value || '-'} {li.lab_items_unit || ''}
                                                                            </span>
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            )}
                                                        </Col>

                                                        <Col md={4}>
                                                            <Form.Label className="small fw-semibold mb-1">เงื่อนไขผล Lab</Form.Label>
                                                            <Form.Select
                                                                size="sm"
                                                                value={form.operator}
                                                                onChange={(e) => setForm({ ...form, operator: e.target.value as AlertOperator })}
                                                            >
                                                                <option value="gte">ค่าตัวเลข ≥ (มากกว่าหรือเท่ากับ)</option>
                                                                <option value="lt">ค่าตัวเลข &lt; (น้อยกว่า)</option>
                                                                <option value="outside_range">อยู่นอกช่วงปกติ (&lt; Min หรือ &gt; Max)</option>
                                                                <option value="contains_any">ผลข้อความมีคำว่า (เช่น Positive)</option>
                                                            </Form.Select>
                                                        </Col>

                                                        {form.operator === 'contains_any' ? (
                                                            <Col md={6}>
                                                                <Form.Label className="small fw-semibold mb-1">
                                                                    คำในผลตรวจที่ให้แจ้งเตือน (คั่นด้วยลูกน้ำ ,)
                                                                </Form.Label>
                                                                <Form.Control
                                                                    size="sm"
                                                                    type="text"
                                                                    required
                                                                    placeholder="เช่น Positive, Detected, Reactive, 3+, 4+"
                                                                    value={form.keyword_text}
                                                                    onChange={(e) => setForm({ ...form, keyword_text: e.target.value })}
                                                                />
                                                            </Col>
                                                        ) : (
                                                            <>
                                                                <Col md={3}>
                                                                    <Form.Label className="small fw-semibold mb-1">
                                                                        {form.operator === 'outside_range' ? 'ค่าต่ำสุด (Min)' : 'ค่าตัวเลขเกณฑ์'}
                                                                    </Form.Label>
                                                                    <Form.Control
                                                                        size="sm"
                                                                        type="number"
                                                                        step="any"
                                                                        required
                                                                        value={form.threshold_min}
                                                                        onChange={(e) => setForm({ ...form, threshold_min: e.target.value })}
                                                                    />
                                                                </Col>
                                                                {form.operator === 'outside_range' && (
                                                                    <Col md={3}>
                                                                        <Form.Label className="small fw-semibold mb-1">ค่าสูงสุด (Max)</Form.Label>
                                                                        <Form.Control
                                                                            size="sm"
                                                                            type="number"
                                                                            step="any"
                                                                            required
                                                                            value={form.threshold_max}
                                                                            onChange={(e) => setForm({ ...form, threshold_max: e.target.value })}
                                                                        />
                                                                    </Col>
                                                                )}
                                                            </>
                                                        )}
                                                    </>
                                                )}
                                            </>
                                        )}

                                        {form.category === 'status' && (
                                            <>
                                                <Col md={5}>
                                                    <Form.Label className="small fw-semibold mb-1">สถานะผู้ป่วยที่ต้องการตรวจจับ</Form.Label>
                                                    <Form.Select
                                                        size="sm"
                                                        value={form.target_field}
                                                        onChange={(e) => {
                                                            const tf = e.target.value;
                                                            const needsNum = STATUS_FIELD_META[tf]?.needsThreshold;
                                                            setForm({
                                                                ...form,
                                                                target_field: tf,
                                                                operator: needsNum ? (tf === 'new_admit_hours' ? 'lte' : 'gt') : 'boolean_true',
                                                            });
                                                        }}
                                                    >
                                                        {Object.entries(STATUS_FIELD_META).map(([k, m]) => (
                                                            <option key={k} value={k}>
                                                                {m.label}
                                                            </option>
                                                        ))}
                                                    </Form.Select>
                                                </Col>

                                                {STATUS_FIELD_META[form.target_field]?.needsThreshold && (
                                                    <>
                                                        <Col md={4}>
                                                            <Form.Label className="small fw-semibold mb-1">เงื่อนไข</Form.Label>
                                                            <Form.Select
                                                                size="sm"
                                                                value={form.operator}
                                                                onChange={(e) => setForm({ ...form, operator: e.target.value as AlertOperator })}
                                                            >
                                                                <option value="gt">{OPERATOR_LABELS.gt}</option>
                                                                <option value="gte">{OPERATOR_LABELS.gte}</option>
                                                                <option value="lte">{OPERATOR_LABELS.lte}</option>
                                                            </Form.Select>
                                                        </Col>
                                                        <Col md={3}>
                                                            <Form.Label className="small fw-semibold mb-1">
                                                                ค่าตัวเลข ({STATUS_FIELD_META[form.target_field]?.unit || ''})
                                                            </Form.Label>
                                                            <Form.Control
                                                                size="sm"
                                                                type="number"
                                                                step="any"
                                                                required
                                                                value={form.threshold_min}
                                                                onChange={(e) => setForm({ ...form, threshold_min: e.target.value })}
                                                            />
                                                        </Col>
                                                    </>
                                                )}
                                            </>
                                        )}

                                        {form.category === 'keyword' && (
                                            <Col md={12}>
                                                <Form.Label className="small fw-semibold mb-1">
                                                    คำสำคัญในช่องอาการแรกรับ / วินิจฉัย / บันทึกพยาบาล (คั่นหลายคำด้วยเครื่องหมายลูกน้ำ ,) *
                                                </Form.Label>
                                                <Form.Control
                                                    size="sm"
                                                    type="text"
                                                    required
                                                    placeholder="เช่น Sepsis, Septic shock, Stroke, Fast track, Fall risk, Restraint"
                                                    value={form.keyword_text}
                                                    onChange={(e) => setForm({ ...form, keyword_text: e.target.value })}
                                                />
                                            </Col>
                                        )}

                                        <Col md={4}>
                                            <Form.Label className="small fw-semibold mb-1">ข้อความสั้นบนป้ายเตียง (Badge)</Form.Label>
                                            <Form.Control
                                                size="sm"
                                                type="text"
                                                placeholder="เช่น K+ สูงวิกฤต!, เสี่ยง Sepsis"
                                                value={form.badge_label}
                                                onChange={(e) => setForm({ ...form, badge_label: e.target.value })}
                                            />
                                        </Col>

                                        <Col md={8} className="d-flex flex-wrap align-items-end justify-content-between gap-3 pt-2">
                                            <div className="d-flex flex-wrap gap-3">
                                                <Form.Check
                                                    type="switch"
                                                    id="rule-sound-sw"
                                                    label={<span className="small fw-semibold">ส่งเสียงเตือนหน้าจอ</span>}
                                                    checked={form.play_sound}
                                                    onChange={(e) => setForm({ ...form, play_sound: e.target.checked })}
                                                />
                                                <Form.Check
                                                    type="switch"
                                                    id="rule-line-sw"
                                                    label={<span className="small fw-semibold text-success">ส่งแจ้งเตือนเข้า LINE OA</span>}
                                                    checked={form.notify_line}
                                                    onChange={(e) => setForm({ ...form, notify_line: e.target.checked })}
                                                />
                                            </div>

                                            <Button type="submit" size="sm" variant="primary" disabled={saving} className="px-3 fw-semibold">
                                                {saving ? <Spinner size="sm" animation="border" /> : 'บันทึกรายการแจ้งเตือน'}
                                            </Button>
                                        </Col>
                                    </Row>
                                </Form>
                            </div>
                        )}

                        {/* ตารางรายการกฎแจ้งเตือนทั้งหมด */}
                        <div className="table-responsive border rounded">
                            <Table hover size="sm" className="align-middle mb-0 fs-13">
                                <thead className="table-light">
                                    <tr>
                                        <th className="ps-3">หมวด / รายการแจ้งเตือน</th>
                                        <th>เงื่อนไขที่ตรวจจับ</th>
                                        <th className="text-center">ระดับสี</th>
                                        <th className="text-center">เสียงเตือน</th>
                                        <th className="text-center">ส่ง LINE OA</th>
                                        <th className="text-center">เปิดใช้งาน</th>
                                        <th className="text-center pe-3">จัดการ</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {filteredRules.map((r) => (
                                        <tr key={r.id} className={!r.is_active ? 'opacity-50 bg-light' : ''}>
                                            <td className="ps-3 py-2">
                                                <div className="fw-semibold text-dark d-flex align-items-center gap-1">
                                                    <IconifyIcon icon={r.badge_icon || 'tabler:bell'} className="fs-16 text-primary" />
                                                    <span>{r.rule_name}</span>
                                                </div>
                                                <div className="text-muted fs-11">
                                                    ป้ายแสดงบนเตียง: <code>{r.badge_label || r.rule_name}</code>
                                                </div>
                                            </td>
                                            <td className="small text-muted">
                                                {r.category === 'vital' && (
                                                    <span>
                                                        {VITAL_FIELD_META[r.target_field]?.label || r.target_field}:{' '}
                                                        <strong>
                                                            {r.operator === 'outside_range'
                                                                ? `< ${r.threshold_min} หรือ > ${r.threshold_max}`
                                                                : r.operator === 'between'
                                                                  ? `${r.threshold_min} – ${r.threshold_max}`
                                                                  : `${r.operator.toUpperCase()} ${r.threshold_min}`}
                                                        </strong>
                                                    </span>
                                                )}
                                                {r.category === 'lab' && (
                                                    <span>
                                                        {r.target_field === 'custom_lab'
                                                            ? `Lab "${r.lab_item_query}" (${
                                                                  r.operator === 'contains_any'
                                                                      ? `มีคำว่า ${r.keyword_text}`
                                                                      : r.operator === 'outside_range'
                                                                        ? `< ${r.threshold_min} หรือ > ${r.threshold_max}`
                                                                        : `${r.operator} ${r.threshold_min}`
                                                              })`
                                                            : r.target_field === 'any_critical_lab'
                                                              ? 'ผล Lab ค่าวิกฤตทุกชนิด'
                                                              : 'ผล Lab ผิดปกติทุกชนิด'}
                                                    </span>
                                                )}
                                                {r.category === 'status' && (
                                                    <span>
                                                        {STATUS_FIELD_META[r.target_field]?.label || r.target_field}
                                                        {r.threshold_min !== null ? ` (${r.threshold_min})` : ''}
                                                    </span>
                                                )}
                                                {r.category === 'keyword' && <span>คำค้น: {r.keyword_text}</span>}
                                            </td>
                                            <td className="text-center">
                                                <Badge
                                                    bg={
                                                        r.severity === 'critical'
                                                            ? 'danger'
                                                            : r.severity === 'warning'
                                                              ? 'warning'
                                                              : 'info'
                                                    }
                                                    text={r.severity === 'warning' ? 'dark' : undefined}
                                                >
                                                    {r.severity === 'critical' ? 'วิกฤต' : r.severity === 'warning' ? 'เฝ้าระวัง' : 'สถานะ'}
                                                </Badge>
                                            </td>
                                            <td className="text-center">
                                                <Form.Check
                                                    type="switch"
                                                    className="d-inline-block"
                                                    checked={r.play_sound}
                                                    onChange={() => handleQuickToggle(r, 'play_sound')}
                                                />
                                            </td>
                                            <td className="text-center">
                                                <Form.Check
                                                    type="switch"
                                                    className="d-inline-block"
                                                    checked={r.notify_line}
                                                    onChange={() => handleQuickToggle(r, 'notify_line')}
                                                />
                                            </td>
                                            <td className="text-center">
                                                <Form.Check
                                                    type="switch"
                                                    className="d-inline-block"
                                                    checked={r.is_active}
                                                    onChange={() => handleQuickToggle(r, 'is_active')}
                                                />
                                            </td>
                                            <td className="text-center pe-3 text-nowrap">
                                                <Button
                                                    size="sm"
                                                    variant="outline-primary"
                                                    className="py-0 px-2 me-1"
                                                    onClick={() => openEditRule(r)}
                                                >
                                                    แก้ไข
                                                </Button>
                                                <Button
                                                    size="sm"
                                                    variant="outline-danger"
                                                    className="py-0 px-2"
                                                    onClick={() => handleDeleteRule(r)}
                                                >
                                                    ลบ
                                                </Button>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </Table>
                        </div>
                    </div>
                ) : (
                    /* ── TAB 2: ตั้งค่าจอมอนิเตอร์เต็มจอ & ส่งแจ้งเตือนเข้า LINE OA ── */
                    <Form onSubmit={handleSaveSettings}>
                        <Row className="g-3">
                            <Col lg={6}>
                                <div className="p-3 rounded-3 border bg-light-subtle h-100">
                                    <h6 className="fw-bold text-dark mb-3 d-flex align-items-center gap-2">
                                        <IconifyIcon icon="tabler:device-tv" className="fs-20 text-primary" />
                                        <span>การแสดงผลหน้าจอ Live Bed Monitor ({wardName})</span>
                                    </h6>

                                    <Row className="g-3">
                                        <Col sm={6}>
                                            <Form.Label className="small fw-semibold mb-1">ความถี่รีเฟรชข้อมูลอัตโนมัติ</Form.Label>
                                            <Form.Select
                                                size="sm"
                                                value={cfg.refresh_interval_sec}
                                                onChange={(e) => setCfg({ ...cfg, refresh_interval_sec: Number(e.target.value) })}
                                            >
                                                <option value={15}>ทุก 15 วินาที (Real-time สูงสุด)</option>
                                                <option value={30}>ทุก 30 วินาที (แนะนำ)</option>
                                                <option value={60}>ทุก 1 นาที</option>
                                                <option value={120}>ทุก 2 นาที</option>
                                            </Form.Select>
                                        </Col>

                                        <Col sm={6}>
                                            <Form.Label className="small fw-semibold mb-1">โทนสีหน้าจอเต็มจอเริ่มต้น</Form.Label>
                                            <Form.Select
                                                size="sm"
                                                value={cfg.theme_mode}
                                                onChange={(e) => setCfg({ ...cfg, theme_mode: e.target.value as 'dark' | 'light' })}
                                            >
                                                <option value="dark">Clinical Dark (จอมืดถนอมสายตา)</option>
                                                <option value="light">Clean Light (จอสว่าง)</option>
                                            </Form.Select>
                                        </Col>

                                        <Col sm={6}>
                                            <Form.Label className="small fw-semibold mb-1">ขนาดการ์ดเตียงบนหน้าจอ</Form.Label>
                                            <Form.Select
                                                size="sm"
                                                value={cfg.grid_density}
                                                onChange={(e) => setCfg({ ...cfg, grid_density: e.target.value as any })}
                                            >
                                                <option value="compact">Compact (กระชับ สำหรับตึก 24–40 เตียง)</option>
                                                <option value="standard">Standard (มาตรฐาน สำหรับตึก 12–20 เตียง)</option>
                                                <option value="large">Large (ตัวอักษรใหญ่พิเศษ สำหรับ ICU)</option>
                                            </Form.Select>
                                        </Col>

                                        <Col sm={6}>
                                            <Form.Label className="small fw-semibold mb-1">สลับหน้าอัตโนมัติ (กรณีเตียงล้นจอ)</Form.Label>
                                            <Form.Select
                                                size="sm"
                                                value={cfg.auto_rotate_sec}
                                                onChange={(e) => setCfg({ ...cfg, auto_rotate_sec: Number(e.target.value) })}
                                            >
                                                <option value={0}>ปิด (แสดงทั้งหมดในหน้าเดียว)</option>
                                                <option value={15}>สลับหน้าทุก 15 วินาที</option>
                                                <option value={25}>สลับหน้าทุก 25 วินาที</option>
                                                <option value={45}>สลับหน้าทุก 45 วินาที</option>
                                            </Form.Select>
                                        </Col>

                                        <Col xs={12}>
                                            <div className="d-flex flex-column gap-2 pt-1">
                                                <Form.Check
                                                    type="switch"
                                                    id="cfg-sort-crit"
                                                    label={<span className="small fw-semibold">เรียงเตียงที่มีแจ้งเตือนวิกฤต (สีแดง) ขึ้นแถวบนสุดเสมอ</span>}
                                                    checked={cfg.sort_critical_first}
                                                    onChange={(e) => setCfg({ ...cfg, sort_critical_first: e.target.checked })}
                                                />
                                                <Form.Check
                                                    type="switch"
                                                    id="cfg-show-empty"
                                                    label={<span className="small fw-semibold">แสดงช่องเตียงว่างในผังมอนิเตอร์ด้วย</span>}
                                                    checked={cfg.show_empty_beds}
                                                    onChange={(e) => setCfg({ ...cfg, show_empty_beds: e.target.checked })}
                                                />
                                                <Form.Check
                                                    type="switch"
                                                    id="cfg-sound"
                                                    label={<span className="small fw-semibold">เปิดเสียงสัญญาณเตือนเมื่อพบเตียงวิกฤตใหม่</span>}
                                                    checked={cfg.sound_enabled}
                                                    onChange={(e) => setCfg({ ...cfg, sound_enabled: e.target.checked })}
                                                />
                                                <Form.Check
                                                    type="switch"
                                                    id="cfg-privacy"
                                                    label={
                                                        <span className="small fw-semibold">
                                                            ซ่อนนามสกุลผู้ป่วยบนจอ TV สาธารณะ (PDPA Privacy เช่น นายสมชาย ใจ***)
                                                        </span>
                                                    }
                                                    checked={cfg.privacy_mask_name}
                                                    onChange={(e) => setCfg({ ...cfg, privacy_mask_name: e.target.checked })}
                                                />
                                            </div>
                                        </Col>
                                    </Row>
                                </div>
                            </Col>

                            <Col lg={6}>
                                <div className="p-3 rounded-3 border border-success bg-success-subtle bg-opacity-10 h-100">
                                    <h6 className="fw-bold text-success mb-2 d-flex align-items-center gap-2">
                                        <IconifyIcon icon="tabler:brand-line" className="fs-22" />
                                        <span>การส่งแจ้งเตือนเข้า LINE OA ของแพทย์/พยาบาล</span>
                                    </h6>

                                    {!lineOaConfigured && (
                                        <Alert variant="warning" className="small py-2 mb-2">
                                            ระบบยังไม่ได้ตั้งค่า <strong>LINE OA Channel Access Token</strong> — สามารถตั้งค่าได้ที่เมนู{' '}
                                            <a href="/users/line-oa-settings" className="fw-bold">
                                                ตั้งค่า LINE OA สมาชิก
                                            </a>
                                        </Alert>
                                    )}

                                    <div className="mb-3 p-2 px-3 rounded bg-white border">
                                        <Form.Check
                                            type="switch"
                                            id="cfg-line-enabled"
                                            label={
                                                <span className="fw-bold text-success">
                                                    เปิดส่งแจ้งเตือนเตียงผู้ป่วยของ {wardName} เข้า LINE OA อัตโนมัติ
                                                </span>
                                            }
                                            checked={cfg.line_notify_enabled}
                                            onChange={(e) => setCfg({ ...cfg, line_notify_enabled: e.target.checked })}
                                        />
                                        <div className="text-muted fs-11 mt-1">
                                            จะส่งเฉพาะรายการแจ้งเตือนที่เปิดสวิตช์ <strong>"ส่ง LINE OA"</strong> ในแท็บที่ 1 เท่านั้น
                                        </div>
                                    </div>

                                    <div className="mb-3">
                                        <Form.Label className="small fw-semibold mb-1">
                                            1) เลือกหน่วยงานที่รับแจ้งเตือน (ส่งให้สมาชิกในแผนกที่ผูก LINE OA แล้วทุกคน)
                                        </Form.Label>
                                        <ReactSelect
                                            isMulti
                                            classNamePrefix="react-select"
                                            placeholder="เลือกหอผู้ป่วย / หน่วยงาน..."
                                            options={deptOptions}
                                            value={deptOptions.filter((o) => (cfg.line_notify_department_ids || []).includes(o.value))}
                                            onChange={(sel) =>
                                                setCfg({
                                                    ...cfg,
                                                    line_notify_department_ids: sel ? sel.map((s) => s.value) : [],
                                                })
                                            }
                                        />
                                    </div>

                                    <div className="mb-3">
                                        <Form.Label className="small fw-semibold mb-1">
                                            2) เลือกแพทย์ / พยาบาลที่ผูกบัญชี LINE OA รายบุคคลเพิ่มเติม ({lineLinkedUsers.length} คนที่ผูกแล้ว)
                                        </Form.Label>
                                        <ReactSelect
                                            isMulti
                                            classNamePrefix="react-select"
                                            placeholder="ค้นหาชื่อแพทย์ / หัวหน้าตึก / พยาบาลเวร..."
                                            options={userOptions}
                                            value={userOptions.filter((o) => (cfg.line_notify_user_ids || []).includes(o.value))}
                                            onChange={(sel) =>
                                                setCfg({
                                                    ...cfg,
                                                    line_notify_user_ids: sel ? sel.map((s) => s.value) : [],
                                                })
                                            }
                                        />
                                    </div>

                                    <div className="mb-3">
                                        <Form.Label className="small fw-semibold mb-1">
                                            ระยะเวลาหน่วงป้องกันการส่งเคสเดิมซ้ำ (Cooldown ต่อรายการผิดปกติ)
                                        </Form.Label>
                                        <Form.Select
                                            size="sm"
                                            value={cfg.line_cooldown_minutes}
                                            onChange={(e) => setCfg({ ...cfg, line_cooldown_minutes: Number(e.target.value) })}
                                        >
                                            <option value={30}>ทุก 30 นาที</option>
                                            <option value={60}>ทุก 1 ชั่วโมง</option>
                                            <option value={180}>ทุก 3 ชั่วโมง (แนะนำ)</option>
                                            <option value={360}>ทุก 6 ชั่วโมง (1 เวร)</option>
                                            <option value={720}>ทุก 12 ชั่วโมง</option>
                                        </Form.Select>
                                    </div>

                                    <div className="d-flex justify-content-between align-items-center pt-2 border-top">
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="outline-success"
                                            disabled={testingLine}
                                            onClick={handleTestLinePush}
                                        >
                                            {testingLine ? (
                                                <Spinner size="sm" animation="border" className="me-1" />
                                            ) : (
                                                <IconifyIcon icon="tabler:send" className="me-1" />
                                            )}
                                            ทดสอบส่งการ์ดแจ้งเตือนเข้า LINE OA
                                        </Button>

                                        <Button type="submit" variant="success" disabled={saving} className="fw-bold px-4">
                                            {saving ? <Spinner size="sm" animation="border" /> : 'บันทึกการตั้งค่าทั้งหมด'}
                                        </Button>
                                    </div>
                                </div>
                            </Col>
                        </Row>
                    </Form>
                )}
            </Modal.Body>
        </Modal>
    );
};

export default AlertRulesModal;
