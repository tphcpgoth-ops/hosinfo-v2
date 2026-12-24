import React, { useState, useEffect, useRef, useMemo } from 'react';
import IconifyIcon from '@/components/wrappers/IconifyIcon';

interface ThaiDatePickerProps {
    value?: string | null; // Format: "YYYY-MM-DD" (ค.ศ. เช่น "2026-12-24")
    onChange: (dateStr: string) => void; // Emits: "YYYY-MM-DD" (ค.ศ.)
    placeholder?: string;
    className?: string;
    size?: 'sm' | 'md';
    disabled?: boolean;
    isInvalid?: boolean;
    id?: string;
    name?: string;
    maxDate?: string; // "YYYY-MM-DD"
    minDate?: string; // "YYYY-MM-DD"
    showThaiDatePreview?: boolean;
}

const THAI_MONTHS_FULL = [
    'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน',
    'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม',
    'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม',
];

const THAI_DAYS_SHORT = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];

function normalizeIso(raw?: string | null): string {
    if (!raw) return '';
    const clean = String(raw).split('T')[0].trim();
    return /^\d{4}-\d{2}-\d{2}$/.test(clean) ? clean : '';
}

/**
 * แปลง ค.ศ. (YYYY-MM-DD) เป็น ข้อความ พ.ศ. (DD/MM/YYYY)
 */
function toThaiBEString(isoDate?: string | null): string {
    const clean = normalizeIso(isoDate);
    if (!clean) return '';
    const [y, m, d] = clean.split('-').map(Number);
    if (!y || !m || !d) return '';
    const beYear = y < 2400 ? y + 543 : y;
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${pad(d)}/${pad(m)}/${beYear}`;
}

/**
 * แปลง ข้อความ พ.ศ. (DD/MM/YYYY) เป็น ค.ศ. (YYYY-MM-DD)
 */
function parseThaiBEToISO(beStr: string): string | null {
    const cleaned = beStr.trim().replace(/\D/g, '');
    let d = 0, m = 0, beYear = 0;

    if (cleaned.length === 8) {
        d = parseInt(cleaned.substring(0, 2), 10);
        m = parseInt(cleaned.substring(2, 4), 10);
        beYear = parseInt(cleaned.substring(4, 8), 10);
    } else {
        const parts = beStr.split(/[\/\-\.]/).map((p) => p.trim());
        if (parts.length === 3) {
            d = parseInt(parts[0], 10);
            m = parseInt(parts[1], 10);
            beYear = parseInt(parts[2], 10);
        }
    }

    if (!d || !m || !beYear || beYear < 2400 || beYear > 2700 || m < 1 || m > 12) {
        return null;
    }

    const ceYear = beYear - 543;
    const daysInMonth = new Date(ceYear, m, 0).getDate();
    if (d < 1 || d > daysInMonth) return null;

    const pad = (n: number) => String(n).padStart(2, '0');
    return `${ceYear}-${pad(m)}-${pad(d)}`;
}

/**
 * ฟังก์ชันแสดงผลวันที่แบบไทยเต็ม เช่น "24 ธันวาคม 2569"
 */
function formatThaiFull(isoDate?: string | null): string {
    const clean = normalizeIso(isoDate);
    if (!clean) return '';
    const [y, m, d] = clean.split('-').map(Number);
    if (!y || !m || !d || m < 1 || m > 12) return '';
    const beYear = y < 2400 ? y + 543 : y;
    return `${d} ${THAI_MONTHS_FULL[m - 1]} ${beYear}`;
}

const ThaiDatePicker: React.FC<ThaiDatePickerProps> = ({
    value = '',
    onChange,
    placeholder = 'วว/ดด/ปปปป (พ.ศ.)',
    className = 'form-control',
    size = 'md',
    disabled = false,
    isInvalid = false,
    id,
    name,
    maxDate,
    minDate,
    showThaiDatePreview = true,
}) => {
    const cleanValue = normalizeIso(value);
    const [isOpen, setIsOpen] = useState(false);
    const [inputValue, setInputValue] = useState(toThaiBEString(cleanValue));

    const today = new Date();
    const [viewYear, setViewYear] = useState<number>(() => {
        if (cleanValue) {
            return parseInt(cleanValue.split('-')[0], 10);
        }
        return today.getFullYear();
    });

    const [viewMonth, setViewMonth] = useState<number>(() => {
        if (cleanValue) {
            return parseInt(cleanValue.split('-')[1], 10) - 1;
        }
        return today.getMonth();
    });

    const containerRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        setInputValue(toThaiBEString(cleanValue));
        if (cleanValue) {
            const [y, m] = cleanValue.split('-').map(Number);
            setViewYear(y);
            setViewMonth(m - 1);
        }
    }, [cleanValue]);

    useEffect(() => {
        const handleClickOutside = (e: MouseEvent) => {
            if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
                setIsOpen(false);
            }
        };
        if (isOpen) {
            document.addEventListener('mousedown', handleClickOutside);
        }
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
        };
    }, [isOpen]);

    const isDateOutOfRange = (iso: string) => {
        if (maxDate && iso > maxDate) return true;
        if (minDate && iso < minDate) return true;
        return false;
    };

    const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const text = e.target.value;
        setInputValue(text);

        if (!text.trim()) {
            onChange('');
            return;
        }

        const iso = parseThaiBEToISO(text);
        if (iso && !isDateOutOfRange(iso)) {
            onChange(iso);
            const [y, m] = iso.split('-').map(Number);
            setViewYear(y);
            setViewMonth(m - 1);
        }
    };

    const handleInputBlur = () => {
        if (!inputValue.trim()) {
            onChange('');
            return;
        }
        const iso = parseThaiBEToISO(inputValue);
        if (iso && !isDateOutOfRange(iso)) {
            setInputValue(toThaiBEString(iso));
            onChange(iso);
        } else {
            setInputValue(toThaiBEString(cleanValue));
        }
    };

    const handlePrevMonth = () => {
        if (viewMonth === 0) {
            setViewMonth(11);
            setViewYear((prev) => prev - 1);
        } else {
            setViewMonth((prev) => prev - 1);
        }
    };

    const handleNextMonth = () => {
        if (viewMonth === 11) {
            setViewMonth(0);
            setViewYear((prev) => prev + 1);
        } else {
            setViewMonth((prev) => prev + 1);
        }
    };

    const handleSelectDay = (targetIso: string) => {
        if (isDateOutOfRange(targetIso)) return;
        onChange(targetIso);
        setInputValue(toThaiBEString(targetIso));
        const [y, m] = targetIso.split('-').map(Number);
        setViewYear(y);
        setViewMonth(m - 1);
        setIsOpen(false);
    };

    const handleSetToday = () => {
        const pad = (n: number) => String(n).padStart(2, '0');
        const now = new Date();
        const iso = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
        if (isDateOutOfRange(iso)) return;
        onChange(iso);
        setInputValue(toThaiBEString(iso));
        setViewYear(now.getFullYear());
        setViewMonth(now.getMonth());
        setIsOpen(false);
    };

    const handleClear = () => {
        onChange('');
        setInputValue('');
        setIsOpen(false);
    };

    const calendarDays = useMemo(() => {
        const firstDayOfWeek = new Date(viewYear, viewMonth, 1).getDay();
        const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
        const daysInPrevMonth = new Date(viewYear, viewMonth, 0).getDate();

        const cells: Array<{
            day: number;
            monthOffset: number;
            dateStr: string;
            isToday: boolean;
            isSelected: boolean;
            isDisabled: boolean;
        }> = [];

        const pad = (n: number) => String(n).padStart(2, '0');
        const todayStr = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;

        for (let i = firstDayOfWeek - 1; i >= 0; i--) {
            const d = daysInPrevMonth - i;
            const prevMonthYear = viewMonth === 0 ? viewYear - 1 : viewYear;
            const prevMonthNum = viewMonth === 0 ? 12 : viewMonth;
            const dateStr = `${prevMonthYear}-${pad(prevMonthNum)}-${pad(d)}`;
            cells.push({
                day: d,
                monthOffset: -1,
                dateStr,
                isToday: dateStr === todayStr,
                isSelected: dateStr === cleanValue,
                isDisabled: Boolean((maxDate && dateStr > maxDate) || (minDate && dateStr < minDate)),
            });
        }

        for (let d = 1; d <= daysInMonth; d++) {
            const dateStr = `${viewYear}-${pad(viewMonth + 1)}-${pad(d)}`;
            cells.push({
                day: d,
                monthOffset: 0,
                dateStr,
                isToday: dateStr === todayStr,
                isSelected: dateStr === cleanValue,
                isDisabled: Boolean((maxDate && dateStr > maxDate) || (minDate && dateStr < minDate)),
            });
        }

        const totalFilled = cells.length;
        const totalNeeded = totalFilled <= 35 ? 35 : 42;
        for (let d = 1; d <= totalNeeded - totalFilled; d++) {
            const nextMonthYear = viewMonth === 11 ? viewYear + 1 : viewYear;
            const nextMonthNum = viewMonth === 11 ? 1 : viewMonth + 2;
            const dateStr = `${nextMonthYear}-${pad(nextMonthNum)}-${pad(d)}`;
            cells.push({
                day: d,
                monthOffset: 1,
                dateStr,
                isToday: dateStr === todayStr,
                isSelected: dateStr === cleanValue,
                isDisabled: Boolean((maxDate && dateStr > maxDate) || (minDate && dateStr < minDate)),
            });
        }

        return cells;
    }, [viewYear, viewMonth, cleanValue, maxDate, minDate]);

    const currentBEYear = today.getFullYear() + 543;
    const yearOptions = useMemo(() => {
        const years: number[] = [];
        const start = currentBEYear + 5;
        const end = 2470;
        for (let y = start; y >= end; y--) {
            years.push(y);
        }
        return years;
    }, [currentBEYear]);

    const thaiFullText = useMemo(() => formatThaiFull(cleanValue), [cleanValue]);
    const isSmall = size === 'sm';

    return (
        <div ref={containerRef} className="position-relative thai-date-picker-container">
            <div className={`input-group ${isSmall ? 'input-group-sm' : ''}`}>
                <input
                    type="text"
                    id={id}
                    name={name}
                    className={`${className} ${isSmall ? 'form-control-sm' : ''} ${isInvalid ? 'is-invalid' : ''}`}
                    style={isSmall ? { minHeight: '36px' } : undefined}
                    placeholder={placeholder}
                    value={inputValue}
                    disabled={disabled}
                    onChange={handleInputChange}
                    onBlur={handleInputBlur}
                    onFocus={() => !disabled && setIsOpen(true)}
                    autoComplete="off"
                />
                {cleanValue && !disabled && (
                    <button
                        type="button"
                        className="btn btn-outline-secondary px-2 border-start-0"
                        title="ล้างวันที่"
                        onClick={handleClear}
                    >
                        <IconifyIcon icon="tabler:x" className="fs-15" />
                    </button>
                )}
                <button
                    type="button"
                    className="btn btn-outline-primary"
                    disabled={disabled}
                    title="เปิดปฏิทิน พ.ศ."
                    onClick={() => !disabled && setIsOpen((prev) => !prev)}
                >
                    <IconifyIcon icon="solar:calendar-bold-duotone" className="fs-18 text-primary" />
                </button>
            </div>

            {/* Thai Date Preview badge */}
            {showThaiDatePreview && thaiFullText && (
                <div className="mt-1 d-flex align-items-center">
                    <span className="badge bg-primary-subtle text-primary fw-medium px-2 py-1 fs-11">
                        <IconifyIcon icon="solar:calendar-date-bold-duotone" className="me-1 fs-12 align-middle" />
                        {thaiFullText} (พ.ศ.)
                    </span>
                </div>
            )}

            {/* Calendar Popover */}
            {isOpen && (
                <div
                    className="card shadow-lg border position-absolute bg-white rounded-3 p-2 thai-calendar-popover"
                    style={{
                        zIndex: 1080,
                        top: '100%',
                        left: 0,
                        minWidth: '320px',
                        maxWidth: '360px',
                        marginTop: '4px',
                    }}
                >
                    {/* Header: Month & Year (พ.ศ.) Selectors */}
                    <div className="d-flex align-items-center justify-content-between mb-2 pb-2 border-bottom">
                        <button
                            type="button"
                            className="btn btn-sm btn-light p-1 rounded-circle d-flex align-items-center justify-content-center"
                            style={{ width: '28px', height: '28px' }}
                            onClick={handlePrevMonth}
                            title="เดือนก่อนหน้า"
                        >
                            <IconifyIcon icon="tabler:chevron-left" className="fs-16" />
                        </button>

                        <div className="d-flex gap-1 align-items-center">
                            <select
                                className="form-select form-select-sm py-1 px-2 fw-semibold border-0 bg-light text-primary"
                                style={{ width: 'auto', cursor: 'pointer' }}
                                value={viewMonth}
                                onChange={(e) => setViewMonth(parseInt(e.target.value, 10))}
                            >
                                {THAI_MONTHS_FULL.map((mName, idx) => (
                                    <option key={idx} value={idx}>
                                        {mName}
                                    </option>
                                ))}
                            </select>

                            <select
                                className="form-select form-select-sm py-1 px-2 fw-semibold border-0 bg-light text-primary"
                                style={{ width: 'auto', cursor: 'pointer' }}
                                value={viewYear + 543}
                                onChange={(e) => setViewYear(parseInt(e.target.value, 10) - 543)}
                            >
                                {yearOptions.map((beYear) => (
                                    <option key={beYear} value={beYear}>
                                        พ.ศ. {beYear}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <button
                            type="button"
                            className="btn btn-sm btn-light p-1 rounded-circle d-flex align-items-center justify-content-center"
                            style={{ width: '28px', height: '28px' }}
                            onClick={handleNextMonth}
                            title="เดือนถัดไป"
                        >
                            <IconifyIcon icon="tabler:chevron-right" className="fs-16" />
                        </button>
                    </div>

                    {/* Weekday Labels (อา - ส) */}
                    <div
                        className="d-grid mb-1 text-center"
                        style={{ gridTemplateColumns: 'repeat(7, 1fr)', fontSize: '12px' }}
                    >
                        {THAI_DAYS_SHORT.map((dayName, idx) => (
                            <div
                                key={idx}
                                className={`py-1 fw-bold ${idx === 0 || idx === 6 ? 'text-danger' : 'text-muted'}`}
                            >
                                {dayName}
                            </div>
                        ))}
                    </div>

                    {/* Days Grid */}
                    <div
                        className="d-grid text-center gap-1"
                        style={{ gridTemplateColumns: 'repeat(7, 1fr)' }}
                    >
                        {calendarDays.map((cell, idx) => {
                            const isOtherMonth = cell.monthOffset !== 0;

                            let btnClass = 'btn btn-sm p-0 d-flex align-items-center justify-content-center rounded-2';
                            const style: React.CSSProperties = {
                                height: '32px',
                                fontSize: '13px',
                                fontWeight: cell.isSelected ? 600 : 400,
                            };

                            if (cell.isSelected) {
                                btnClass += ' btn-primary text-white shadow-sm';
                            } else if (cell.isToday) {
                                btnClass += ' btn-outline-primary fw-bold';
                            } else if (isOtherMonth) {
                                btnClass += ' text-black-50 btn-light';
                                style.opacity = 0.45;
                            } else {
                                btnClass += ' btn-light text-dark';
                            }

                            return (
                                <button
                                    key={idx}
                                    type="button"
                                    className={btnClass}
                                    style={style}
                                    disabled={cell.isDisabled}
                                    onClick={() => handleSelectDay(cell.dateStr)}
                                >
                                    {cell.day}
                                </button>
                            );
                        })}
                    </div>

                    {/* Footer Controls */}
                    <div className="d-flex justify-content-between align-items-center mt-2 pt-2 border-top">
                        <button
                            type="button"
                            className="btn btn-sm btn-link text-decoration-none text-muted p-0 fs-12"
                            onClick={handleClear}
                        >
                            ล้างค่า
                        </button>
                        <div className="d-flex gap-1">
                            <button
                                type="button"
                                className="btn btn-sm btn-outline-primary py-0 px-2 fs-12"
                                onClick={handleSetToday}
                            >
                                วันนี้
                            </button>
                            <button
                                type="button"
                                className="btn btn-sm btn-light py-0 px-2 fs-12"
                                onClick={() => setIsOpen(false)}
                            >
                                ปิด
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default ThaiDatePicker;
