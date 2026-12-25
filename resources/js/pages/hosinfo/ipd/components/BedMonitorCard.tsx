import React from 'react';
import { Badge } from 'react-bootstrap';
import IconifyIcon from '@/components/wrappers/IconifyIcon';
import {
    EvaluatedBed,
    formatPatientDisplayName,
    formatThaiShortDateTime,
} from './bedMonitorTypes';

interface BedMonitorCardProps {
    evaluated: EvaluatedBed;
    isDark: boolean;
    density: 'compact' | 'standard' | 'large';
    privacyMask: boolean;
    showIncome?: boolean;
    onSelect: (bed: EvaluatedBed) => void;
    onAcknowledge: (e: React.MouseEvent, bed: EvaluatedBed) => void;
}

function renderTrendArrow(curr: number | null | undefined, prev: number | null | undefined) {
    if (curr === null || curr === undefined || prev === null || prev === undefined) return null;
    if (Math.abs(curr - prev) < 0.05) return null;
    return curr > prev ? (
        <span className="ms-1 text-danger fw-bold" title={`ก่อนหน้า: ${prev}`}>
            ↑
        </span>
    ) : (
        <span className="ms-1 text-info fw-bold" title={`ก่อนหน้า: ${prev}`}>
            ↓
        </span>
    );
}

const BedMonitorCard: React.FC<BedMonitorCardProps> = ({
    evaluated,
    isDark,
    density,
    privacyMask,
    showIncome = false,
    onSelect,
    onAcknowledge,
}) => {
    const { slot, alerts, highestSeverity, hasUnackedCritical, fieldSeverity } = evaluated;
    const pt = slot.patient;
    const isCompact = density === 'compact';

    // ── กรณีเตียงว่าง / ล็อกเตียง ───────────────────────────────────────────
    if (!slot.is_occupied || !pt) {
        return (
            <div
                className="h-100 rounded-3 d-flex flex-column justify-content-between p-2 transition-all"
                style={{
                    minHeight: isCompact ? '105px' : '155px',
                    border: slot.is_locked
                        ? '1px dashed rgba(245, 158, 11, 0.55)'
                        : isDark
                          ? '1px dashed rgba(148, 163, 184, 0.25)'
                          : '1px dashed #cbd5e1',
                    backgroundColor: isDark ? 'rgba(15, 23, 42, 0.45)' : '#f8fafc',
                    opacity: 0.85,
                }}
            >
                <div className="d-flex align-items-center justify-content-between">
                    <span
                        className="fw-bold px-2 py-1 rounded-2 font-monospace"
                        style={{
                            fontSize: isCompact ? '13px' : '15px',
                            backgroundColor: isDark ? 'rgba(51, 65, 85, 0.7)' : '#e2e8f0',
                            color: isDark ? '#cbd5e1' : '#334155',
                        }}
                    >
                        {slot.bedno}
                    </span>
                    <span className="small" style={{ color: isDark ? '#64748b' : '#94a3b8', fontSize: '11px' }}>
                        {slot.room_name}
                    </span>
                </div>

                <div className="text-center my-auto py-2">
                    <IconifyIcon
                        icon={slot.is_locked ? 'tabler:lock' : 'tabler:bed'}
                        className={isCompact ? 'fs-20' : 'fs-28'}
                        style={{ color: slot.is_locked ? '#f59e0b' : isDark ? '#475569' : '#94a3b8' }}
                    />
                    <div
                        className="fw-semibold mt-1"
                        style={{
                            fontSize: isCompact ? '11px' : '12.5px',
                            color: slot.is_locked ? '#f59e0b' : isDark ? '#64748b' : '#64748b',
                        }}
                    >
                        {slot.is_locked ? 'งดรับ / ล็อกเตียง' : 'เตียงว่าง'}
                    </div>
                </div>
            </div>
        );
    }

    // ── กรณีเตียงที่มีผู้ป่วยครองเตียง (Occupied Bed) ────────────────────────
    const borderColor =
        highestSeverity === 'critical'
            ? '#ef4444'
            : highestSeverity === 'warning'
              ? '#f59e0b'
              : highestSeverity === 'info'
                ? '#0ea5e9'
                : isDark
                  ? '#10b981'
                  : '#22c55e';

    const cardBg =
        highestSeverity === 'critical'
            ? isDark
                ? 'linear-gradient(180deg, rgba(69,10,10,0.92) 0%, rgba(30,41,59,0.96) 100%)'
                : '#fff5f5'
            : highestSeverity === 'warning'
              ? isDark
                  ? 'linear-gradient(180deg, rgba(69,26,3,0.75) 0%, rgba(30,41,59,0.96) 100%)'
                  : '#fffbeb'
              : isDark
                ? 'rgba(30, 41, 59, 0.95)'
                : '#ffffff';

    const isMale = pt.sex === '1';
    const isChild = pt.age_y <= 14;
    const vs = pt.vitals;

    const getVitalBoxStyle = (key: string) => {
        const sev = fieldSeverity[key];
        if (sev === 'critical') {
            return {
                backgroundColor: '#dc2626',
                color: '#ffffff',
                border: '1px solid #fca5a5',
            };
        }
        if (sev === 'warning') {
            return {
                backgroundColor: '#f59e0b',
                color: '#111827',
                border: '1px solid #fde68a',
            };
        }
        return {
            backgroundColor: isDark ? 'rgba(15, 23, 42, 0.72)' : '#f1f5f9',
            color: isDark ? '#f8fafc' : '#0f172a',
            border: isDark ? '1px solid rgba(148, 163, 184, 0.18)' : '1px solid #e2e8f0',
        };
    };

    const maxChips = isCompact ? 2 : 4;
    const visibleAlerts = alerts.slice(0, maxChips);
    const hiddenAlertsCount = Math.max(0, alerts.length - visibleAlerts.length);

    return (
        <div
            onClick={() => onSelect(evaluated)}
            role="button"
            tabIndex={0}
            className={`h-100 rounded-3 d-flex flex-column justify-content-between position-relative ${
                hasUnackedCritical ? 'ipd-bed-critical-pulse' : ''
            }`}
            style={{
                background: cardBg,
                border: `2px solid ${borderColor}`,
                padding: isCompact ? '8px 10px' : '11px 12px',
                cursor: 'pointer',
                color: isDark ? '#f1f5f9' : '#0f172a',
                boxShadow:
                    highestSeverity === 'critical'
                        ? '0 0 18px rgba(239, 68, 68, 0.42)'
                        : isDark
                          ? '0 4px 12px rgba(0, 0, 0, 0.25)'
                          : '0 2px 8px rgba(15, 23, 42, 0.07)',
                transition: 'transform 0.15s ease, box-shadow 0.2s ease',
            }}
        >
            {/* ── แถวบนสุด: หมายเลขเตียง + โซนห้อง + คะแนน MEWS + ปุ่ม Ack ── */}
            <div>
                <div className="d-flex align-items-center justify-content-between gap-1 mb-1">
                    <div className="d-flex align-items-center gap-1 flex-wrap">
                        <span
                            className="fw-bold rounded-2 px-2 py-0 font-monospace"
                            style={{
                                fontSize: density === 'large' ? '18px' : isCompact ? '14px' : '16px',
                                backgroundColor: borderColor,
                                color: highestSeverity === 'warning' ? '#111827' : '#ffffff',
                                letterSpacing: '0.3px',
                            }}
                        >
                            {slot.bedno}
                        </span>

                        {!isCompact && slot.room_name && (
                            <span
                                className="text-truncate"
                                style={{
                                    fontSize: '11px',
                                    maxWidth: '115px',
                                    color: isDark ? '#94a3b8' : '#64748b',
                                }}
                            >
                                {slot.room_name.replace(/ตึก\s*\d+/g, '').trim() || slot.room_name}
                            </span>
                        )}

                        {pt.drugallergy && (
                            <span
                                className="badge bg-danger text-white px-1"
                                style={{ fontSize: '10.5px' }}
                                title={`แพ้ยา: ${pt.drugallergy}`}
                            >
                                แพ้ยา!
                            </span>
                        )}
                    </div>

                    <div className="d-flex align-items-center gap-1">
                        {vs.mews_score !== null && (
                            <span
                                className="fw-bold rounded px-2 py-0"
                                style={{
                                    fontSize: '11.5px',
                                    backgroundColor:
                                        vs.mews_score >= 4
                                            ? '#dc2626'
                                            : vs.mews_score >= 2
                                              ? '#f59e0b'
                                              : isDark
                                                ? '#065f46'
                                                : '#dcfce7',
                                    color:
                                        vs.mews_score >= 4
                                            ? '#ffffff'
                                            : vs.mews_score >= 2
                                              ? '#111827'
                                              : isDark
                                                ? '#a7f3d0'
                                                : '#166534',
                                }}
                                title="คะแนนสัญญาณเตือนภัยล่วงหน้า (SOS / MEWS Score)"
                            >
                                MEWS {vs.mews_score}
                            </span>
                        )}

                        {hasUnackedCritical && (
                            <button
                                type="button"
                                onClick={(e) => onAcknowledge(e, evaluated)}
                                className="btn btn-xs btn-light text-danger fw-bold py-0 px-2 border-0 shadow-xs"
                                style={{ fontSize: '11px', lineHeight: '18px' }}
                                title="กดรับทราบเพื่อหยุดไฟกะพริบและเสียงเตือน 1 ชั่วโมง"
                            >
                                รับทราบ
                            </button>
                        )}
                    </div>
                </div>

                {/* ── แถวชื่อผู้ป่วย อายุ วันนอน อาการ ── */}
                <div className="d-flex align-items-center gap-2 mt-1">
                    {!isCompact && (
                        <div className="flex-shrink-0">
                            {pt.image ? (
                                <img
                                    src={`data:image/jpeg;base64,${pt.image}`}
                                    alt=""
                                    width={38}
                                    height={38}
                                    className="rounded-circle border"
                                    style={{ objectFit: 'cover' }}
                                />
                            ) : (
                                <div
                                    className="rounded-circle d-flex align-items-center justify-content-center"
                                    style={{
                                        width: '36px',
                                        height: '36px',
                                        backgroundColor: isMale
                                            ? 'rgba(59, 130, 246, 0.18)'
                                            : 'rgba(236, 72, 153, 0.18)',
                                        color: isMale ? '#60a5fa' : '#f472b6',
                                    }}
                                >
                                    <IconifyIcon icon={isChild ? 'tabler:mood-kid' : 'tabler:user-filled'} className="fs-20" />
                                </div>
                            )}
                        </div>
                    )}

                    <div className="flex-grow-1 overflow-hidden">
                        <div className="d-flex align-items-baseline justify-content-between gap-1">
                            <div
                                className="fw-bold text-truncate"
                                style={{ fontSize: density === 'large' ? '16px' : isCompact ? '13px' : '14.5px' }}
                            >
                                {formatPatientDisplayName(pt, privacyMask)}
                            </div>
                            <span
                                className="text-nowrap fw-semibold"
                                style={{ fontSize: '11.5px', color: isDark ? '#cbd5e1' : '#475569' }}
                            >
                                {pt.age_y > 0 ? `${pt.age_y} ปี` : `${pt.age_m} ด.`}
                            </span>
                        </div>

                        <div
                            className="d-flex align-items-center justify-content-between"
                            style={{ fontSize: '11px', color: isDark ? '#94a3b8' : '#64748b' }}
                        >
                            <span>AN {pt.an}</span>
                            <span>
                                นอน <strong className={pt.admdate > 14 ? 'text-warning' : ''}>{pt.admdate}</strong> วัน
                            </span>
                        </div>
                    </div>
                </div>

                {/* อาการแรกรับ / การวินิจฉัย */}
                {pt.diag_text && (
                    <div
                        className="mt-1 text-truncate"
                        style={{
                            fontSize: isCompact ? '11px' : '11.5px',
                            color: isDark ? '#cbd5e1' : '#334155',
                        }}
                        title={pt.diag_text}
                    >
                        <span style={{ opacity: 0.7 }}>Dx: </span>
                        {pt.diag_text}
                    </div>
                )}
            </div>

            {/* ── แผงสัญญาณชีพ 5 ช่อง (Live Vital Signs Strip) ── */}
            <div className="mt-2">
                <div
                    style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(5, minmax(0, 1fr))',
                        gap: '4px',
                    }}
                >
                    {/* Temp */}
                    <div className="rounded-2 text-center py-1 px-1" style={getVitalBoxStyle('temp')}>
                        <div style={{ fontSize: '9.5px', opacity: 0.8 }}>TEMP</div>
                        <div className="fw-bold font-monospace" style={{ fontSize: isCompact ? '11.5px' : '13px' }}>
                            {vs.temp ? vs.temp.toFixed(1) : '-'}
                            {renderTrendArrow(vs.temp, vs.prev?.temp)}
                        </div>
                    </div>

                    {/* Pulse */}
                    <div className="rounded-2 text-center py-1 px-1" style={getVitalBoxStyle('pulse')}>
                        <div style={{ fontSize: '9.5px', opacity: 0.8 }}>PR</div>
                        <div className="fw-bold font-monospace" style={{ fontSize: isCompact ? '11.5px' : '13px' }}>
                            {vs.pulse ? Math.round(vs.pulse) : '-'}
                            {renderTrendArrow(vs.pulse, vs.prev?.pulse)}
                        </div>
                    </div>

                    {/* BP */}
                    <div
                        className="rounded-2 text-center py-1 px-1"
                        style={{ ...getVitalBoxStyle('bp'), gridColumn: 'span 1' }}
                    >
                        <div style={{ fontSize: '9.5px', opacity: 0.8 }}>BP</div>
                        <div
                            className="fw-bold font-monospace text-nowrap"
                            style={{ fontSize: isCompact ? '10.5px' : '11.5px', letterSpacing: '-0.4px' }}
                        >
                            {vs.bps ? `${Math.round(vs.bps)}/${vs.bpd ? Math.round(vs.bpd) : '-'}` : '-'}
                        </div>
                    </div>

                    {/* RR */}
                    <div className="rounded-2 text-center py-1 px-1" style={getVitalBoxStyle('rr')}>
                        <div style={{ fontSize: '9.5px', opacity: 0.8 }}>RR</div>
                        <div className="fw-bold font-monospace" style={{ fontSize: isCompact ? '11.5px' : '13px' }}>
                            {vs.rr ? Math.round(vs.rr) : '-'}
                        </div>
                    </div>

                    {/* SpO2 */}
                    <div className="rounded-2 text-center py-1 px-1" style={getVitalBoxStyle('spo2')}>
                        <div style={{ fontSize: '9.5px', opacity: 0.8 }}>SpO2</div>
                        <div className="fw-bold font-monospace" style={{ fontSize: isCompact ? '11.5px' : '13px' }}>
                            {vs.spo2 ? `${Math.round(vs.spo2)}%` : '-'}
                        </div>
                    </div>
                </div>

                {/* ── ป้ายแจ้งเตือนความผิดปกติและสถานะ (Triggered Alert Chips) ── */}
                {visibleAlerts.length > 0 && (
                    <div className="d-flex flex-wrap gap-1 mt-2">
                        {visibleAlerts.map((al, i) => {
                            const chipBg =
                                al.severity === 'critical'
                                    ? al.is_acknowledged
                                        ? '#991b1b'
                                        : '#dc2626'
                                    : al.severity === 'warning'
                                      ? '#f59e0b'
                                      : '#0284c7';
                            const chipText = al.severity === 'warning' ? '#111827' : '#ffffff';
                            return (
                                <span
                                    key={i}
                                    className="rounded-pill px-2 fw-semibold d-inline-flex align-items-center gap-1 text-truncate"
                                    style={{
                                        backgroundColor: chipBg,
                                        color: chipText,
                                        fontSize: '10.5px',
                                        lineHeight: '18px',
                                        maxWidth: '100%',
                                    }}
                                    title={al.detail_text}
                                >
                                    <IconifyIcon icon={al.icon} className="fs-12 flex-shrink-0" />
                                    <span className="text-truncate">{al.label}</span>
                                </span>
                            );
                        })}
                        {hiddenAlertsCount > 0 && (
                            <Badge bg="secondary" pill style={{ fontSize: '10px' }}>
                                +{hiddenAlertsCount}
                            </Badge>
                        )}
                    </div>
                )}

                {/* แถบล่าง: แพทย์เจ้าของไข้ + เวลาวัด V/S ล่าสุด (หรือค่าใช้จ่ายในโหมดปกติ) */}
                {!isCompact && (
                    <div
                        className="d-flex align-items-center justify-content-between mt-2 pt-1"
                        style={{
                            fontSize: '10.5px',
                            color: isDark ? '#94a3b8' : '#64748b',
                            borderTop: isDark ? '1px solid rgba(148,163,184,0.14)' : '1px solid #f1f5f9',
                        }}
                    >
                        <span className="text-truncate" style={{ maxWidth: '58%' }}>
                            {pt.doctorname ? `พ.${pt.doctorname.replace(/^นพ\.|^พญ\./, '')}` : 'ไม่ระบุแพทย์'}
                        </span>
                        <span className="text-nowrap">
                            {showIncome
                                ? `${Math.round(pt.income).toLocaleString()} บ.`
                                : vs.recorded_at
                                  ? `V/S ${formatThaiShortDateTime(vs.recorded_at)}`
                                  : 'รอลง V/S'}
                        </span>
                    </div>
                )}
            </div>
        </div>
    );
};

export default BedMonitorCard;
