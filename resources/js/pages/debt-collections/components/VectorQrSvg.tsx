import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { formatMoney } from '../constants';

interface VectorQrSvgProps {
    value: string;
    size?: number;
    className?: string;
}

/**
 * เรนเดอร์ Vector SVG QR Code ภายในเครื่อง 100% (Offline & คมชัดระดับ 300+ DPI สำหรับพิมพ์หนังสือราชการ A4)
 */
export const VectorQrSvg: React.FC<VectorQrSvgProps> = ({ value, size = 128, className = '' }) => {
    const [svgMarkup, setSvgMarkup] = useState<string>('');

    useEffect(() => {
        let active = true;
        if (!value || value.trim() === '') {
            setSvgMarkup('');
            return;
        }
        QRCode.toString(value, {
            type: 'svg',
            margin: 1,
            errorCorrectionLevel: 'M',
            color: {
                dark: '#000000',
                light: '#ffffff',
            },
        })
            .then((svg) => {
                if (active) setSvgMarkup(svg);
            })
            .catch(() => {
                if (active) setSvgMarkup('');
            });

        return () => {
            active = false;
        };
    }, [value]);

    if (!svgMarkup) {
        return (
            <div
                className={`d-inline-flex align-items-center justify-content-center border bg-light text-muted small text-center p-2 ${className}`}
                style={{ width: size, height: size, fontSize: '11px' }}
            >
                รอตั้งค่ารหัส Biller ID / PromptPay
            </div>
        );
    }

    return (
        <div
            className={`d-inline-block bg-white ${className}`}
            style={{ width: size, height: size, lineHeight: 0 }}
            dangerouslySetInnerHTML={{ __html: svgMarkup }}
        />
    );
};

interface ThaiQrPaymentCardProps {
    payload: string;
    qrMode?: string | null;
    accountName?: string;
    ref1?: string | null;
    ref2?: string | null;
    amount: number;
    qrSize?: number;
    compact?: boolean;
    errorText?: string | null;
}

/**
 * กรอบมาตรฐาน THAI QR PAYMENT สำหรับพิมพ์ลงท้ายหนังสือติดตามหนี้ หรือแสดงทดสอบสแกน
 */
export const ThaiQrPaymentCard: React.FC<ThaiQrPaymentCardProps> = ({
    payload,
    qrMode = 'bill_payment_tag30',
    accountName = 'เงินบำรุงโรงพยาบาลสมเด็จพระยุพราชตะพานหิน',
    ref1,
    ref2,
    amount,
    qrSize = 116,
    compact = false,
    errorText,
}) => {
    const isBillPay = qrMode !== 'promptpay_tag29';

    return (
        <div
            style={{
                border: '1.5px solid #003D6B',
                borderRadius: '6px',
                overflow: 'hidden',
                background: '#ffffff',
                width: compact ? '176px' : '210px',
                margin: '0 auto',
                fontFamily: '"Sarabun", "TH Sarabun New", sans-serif',
            }}
        >
            {/* แถบหัวมาตรฐาน Thai QR Payment */}
            <div
                style={{
                    backgroundColor: '#003D6B',
                    color: '#ffffff',
                    padding: compact ? '4px 8px' : '5px 10px',
                    textAlign: 'center',
                    fontWeight: 700,
                    fontSize: compact ? '11px' : '12px',
                    letterSpacing: '0.4px',
                }}
            >
                THAI QR PAYMENT
            </div>

            <div style={{ padding: compact ? '6px 8px' : '8px 10px', textAlign: 'center' }}>
                <div
                    style={{
                        fontSize: '10px',
                        color: '#003D6B',
                        fontWeight: 700,
                        marginBottom: '4px',
                    }}
                >
                    {isBillPay ? 'สแกนชำระเงิน (Bill Payment)' : 'สแกนชำระเงิน (PromptPay)'}
                </div>

                {payload ? (
                    <VectorQrSvg value={payload} size={qrSize} />
                ) : (
                    <div
                        style={{
                            width: qrSize,
                            height: qrSize,
                            margin: '0 auto',
                            border: '1px dashed #dc3545',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            padding: '6px',
                            fontSize: '10px',
                            color: '#dc3545',
                        }}
                    >
                        {errorText || 'กรุณาตั้งค่ารหัส Biller ID / PromptPay ในเมนูตั้งค่า'}
                    </div>
                )}

                <div
                    style={{
                        marginTop: '4px',
                        fontSize: '10px',
                        color: '#111827',
                        lineHeight: 1.25,
                        fontWeight: 600,
                    }}
                >
                    {accountName}
                </div>

                {isBillPay && (ref1 || ref2) && (
                    <div style={{ fontSize: '9.5px', color: '#4B5563', marginTop: '2px', lineHeight: 1.2 }}>
                        {ref1 && <span>Ref.1 (HN): {ref1}</span>}
                        {ref1 && ref2 && <span> • </span>}
                        {ref2 && <span>Ref.2: {ref2}</span>}
                    </div>
                )}

                <div
                    style={{
                        marginTop: '4px',
                        paddingTop: '3px',
                        borderTop: '1px dashed #CBD5E1',
                        fontSize: compact ? '11.5px' : '12.5px',
                        fontWeight: 700,
                        color: '#003D6B',
                    }}
                >
                    ยอดชำระ {formatMoney(amount)} บาท
                </div>
            </div>
        </div>
    );
};

/**
 * ตราครุฑราชการแบบ Vector SVG สัดส่วนมาตรฐานหนังสือราชการไทย (ความสูง 1.5 - 1.8 ซม.)
 */
export const OfficialGarudaEmblem: React.FC<{ heightPx?: number }> = ({ heightPx = 58 }) => (
    <svg
        width={Math.round(heightPx * 0.96)}
        height={heightPx}
        viewBox="0 0 120 125"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-label="ตราครุฑราชการ"
    >
        {/* ยอดชฎาครุฑ */}
        <path
            d="M60 4 L64 18 L69 24 L51 24 L56 18 Z"
            fill="#111111"
        />
        <circle cx="60" cy="28" r="7" fill="#111111" />
        {/* ปีกครุฑซ้าย-ขวา กางสง่าตามสัดส่วนตราครุฑพ่าห์ */}
        <path
            d="M52 36 C38 28, 18 26, 6 38 C14 40, 20 44, 24 49 C14 48, 8 54, 5 61 C15 60, 23 61, 30 65 C20 67, 15 73, 13 79 C23 76, 32 74, 41 72 L47 56 Z"
            fill="#111111"
        />
        <path
            d="M68 36 C82 28, 102 26, 114 38 C106 40, 100 44, 96 49 C106 48, 112 54, 115 61 C105 60, 97 61, 90 65 C100 67, 105 73, 107 79 C97 76, 88 74, 79 72 L73 56 Z"
            fill="#111111"
        />
        {/* แขนและลำตัวครุฑ */}
        <path
            d="M49 36 L71 36 L76 58 L69 78 L51 78 L44 58 Z"
            fill="#111111"
        />
        {/* กรงเล็บและขาครุฑ */}
        <path
            d="M45 48 C34 48, 28 56, 32 65 L39 62 C37 57, 40 53, 46 53 Z"
            fill="#111111"
        />
        <path
            d="M75 48 C86 48, 92 56, 88 65 L81 62 C83 57, 80 53, 74 53 Z"
            fill="#111111"
        />
        {/* ขาและหางครุฑด้านล่าง */}
        <path
            d="M50 78 C40 84, 34 95, 39 105 L28 111 L34 115 L47 107 C45 97, 48 89, 55 85 L60 118 L65 85 C72 89, 75 97, 73 107 L86 115 L92 111 L81 105 C86 95, 80 84, 70 78 Z"
            fill="#111111"
        />
    </svg>
);
