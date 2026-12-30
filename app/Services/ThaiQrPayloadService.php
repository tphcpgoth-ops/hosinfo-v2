<?php

namespace App\Services;

class ThaiQrPayloadService
{
    /**
     * สร้างรหัส EMVCo Thai QR Payment มาตรฐานธนาคารแห่งประเทศไทย (ธปท.)
     * รองรับทั้ง:
     * 1) Cross-Bank Bill Payment (Tag 30 - AID A000000677010112) พร้อม Biller ID 15 หลัก + Ref.1 + Ref.2 + ยอดเงิน
     * 2) PromptPay Credit Transfer (Tag 29 - AID A000000677010111) พร้อมเบอร์โทร 10 หลัก / เลขผู้เสียภาษี 13 หลัก / e-Wallet 15 หลัก + ยอดเงิน
     */
    public function generatePayload(array $params): array
    {
        $mode = ($params['qr_mode'] ?? 'bill_payment_tag30') === 'promptpay_tag29'
            ? 'promptpay_tag29'
            : 'bill_payment_tag30';

        $amount = isset($params['amount']) ? round((float) $params['amount'], 2) : 0.0;
        $ref1 = $this->sanitizeReference((string) ($params['ref1'] ?? ''));
        $ref2 = $this->sanitizeReference((string) ($params['ref2'] ?? ''));
        $merchantName = $this->sanitizeAsciiMerchant((string) ($params['merchant_name'] ?? ''));

        if ($mode === 'bill_payment_tag30') {
            $billerRaw = preg_replace('/\D/', '', (string) ($params['biller_id'] ?? ''));
            $suffix = preg_replace('/\D/', '', (string) ($params['biller_suffix'] ?? '00'));
            if (strlen($billerRaw) === 13) {
                $billerId = $billerRaw . str_pad(substr($suffix ?: '00', 0, 2), 2, '0', STR_PAD_LEFT);
            } else {
                $billerId = $billerRaw;
            }

            if (strlen($billerId) !== 15) {
                return [
                    'valid' => false,
                    'mode' => $mode,
                    'payload' => '',
                    'ref1' => $ref1,
                    'ref2' => $ref2,
                    'error' => 'รหัส Biller ID ต้องเป็นตัวเลข 15 หลัก (หรือเลขผู้เสียภาษี 13 หลัก + Suffix 2 หลัก)',
                ];
            }

            if ($ref1 === '') {
                $ref1 = '000000000';
            }

            $subTags = $this->tlv('00', 'A000000677010112')
                . $this->tlv('01', $billerId)
                . $this->tlv('02', $ref1);

            if ($ref2 !== '') {
                $subTags .= $this->tlv('03', $ref2);
            }

            $body = $this->tlv('00', '01')
                . $this->tlv('01', $amount > 0 ? '12' : '11')
                . $this->tlv('30', $subTags)
                . $this->tlv('53', '764');

            if ($amount > 0) {
                $body .= $this->tlv('54', number_format($amount, 2, '.', ''));
            }

            $body .= $this->tlv('58', 'TH');

            if ($merchantName !== '') {
                $body .= $this->tlv('59', $merchantName);
            }

            $rawForCrc = $body . '6304';
            $payload = $rawForCrc . $this->crc16CcittFalse($rawForCrc);

            return [
                'valid' => true,
                'mode' => $mode,
                'biller_id' => $billerId,
                'ref1' => $ref1,
                'ref2' => $ref2,
                'amount' => $amount,
                'payload' => $payload,
                'error' => null,
            ];
        }

        // โหมด PromptPay (Tag 29)
        $ppDigits = preg_replace('/\D/', '', (string) ($params['promptpay_id'] ?? ''));
        if (strlen($ppDigits) === 10) {
            // เบอร์มือถือ 08xxxxxxxx -> 00668xxxxxxxx (Sub-tag 01)
            $targetTag = $this->tlv('01', '0066' . substr($ppDigits, 1));
        } elseif (strlen($ppDigits) === 13) {
            // เลขบัตรประชาชน / เลขประจำตัวผู้เสียภาษีนิติบุคคล 13 หลัก (Sub-tag 02)
            $targetTag = $this->tlv('02', $ppDigits);
        } elseif (strlen($ppDigits) === 15) {
            // e-Wallet ID 15 หลัก (Sub-tag 03)
            $targetTag = $this->tlv('03', $ppDigits);
        } else {
            return [
                'valid' => false,
                'mode' => $mode,
                'payload' => '',
                'ref1' => $ref1,
                'ref2' => $ref2,
                'error' => 'รหัส PromptPay ต้องเป็นเบอร์โทรศัพท์ 10 หลัก, เลขประจำตัวผู้เสียภาษี/บัตรประชาชน 13 หลัก หรือ e-Wallet 15 หลัก',
            ];
        }

        $subTags = $this->tlv('00', 'A000000677010111') . $targetTag;

        $body = $this->tlv('00', '01')
            . $this->tlv('01', $amount > 0 ? '12' : '11')
            . $this->tlv('29', $subTags)
            . $this->tlv('58', 'TH')
            . $this->tlv('53', '764');

        if ($amount > 0) {
            $body .= $this->tlv('54', number_format($amount, 2, '.', ''));
        }

        $rawForCrc = $body . '6304';
        $payload = $rawForCrc . $this->crc16CcittFalse($rawForCrc);

        return [
            'valid' => true,
            'mode' => $mode,
            'promptpay_id' => $ppDigits,
            'ref1' => $ref1,
            'ref2' => $ref2,
            'amount' => $amount,
            'payload' => $payload,
            'error' => null,
        ];
    }

    /**
     * แปลงจำนวนเงินตัวเลขเป็นคำอ่านภาษาไทย (เช่น 1250.00 -> หนึ่งพันสองร้อยห้าสิบบาทถ้วน)
     */
    public function bahtText(float $amount): string
    {
        if ($amount <= 0) {
            return 'ศูนย์บาทถ้วน';
        }

        $formatted = number_format($amount, 2, '.', '');
        [$bahtStr, $satangStr] = explode('.', $formatted);

        $bahtWords = $this->readThaiInteger($bahtStr);
        $result = ($bahtWords !== '' ? $bahtWords : 'ศูนย์') . 'บาท';

        if ($satangStr === '00') {
            $result .= 'ถ้วน';
        } else {
            $result .= $this->readThaiInteger($satangStr) . 'สตางค์';
        }

        return $result;
    }

    private function readThaiInteger(string $numStr): string
    {
        $numStr = ltrim($numStr, '0');
        if ($numStr === '') {
            return '';
        }

        // รองรับหลักล้านซ้อนกันโดยแบ่งทุก 6 หลักจากขวา
        $len = strlen($numStr);
        if ($len > 6) {
            $millionsPart = substr($numStr, 0, $len - 6);
            $restPart = substr($numStr, -6);
            return $this->readThaiInteger($millionsPart) . 'ล้าน' . $this->readThaiSixDigits($restPart);
        }

        return $this->readThaiSixDigits($numStr);
    }

    private function readThaiSixDigits(string $numStr): string
    {
        $digits = ['', 'หนึ่ง', 'สอง', 'สาม', 'สี่', 'ห้า', 'หก', 'เจ็ด', 'แปด', 'เก้า'];
        $positions = ['', 'สิบ', 'ร้อย', 'พัน', 'หมื่น', 'แสน'];

        $numStr = ltrim($numStr, '0');
        if ($numStr === '') {
            return '';
        }

        $len = strlen($numStr);
        $out = '';

        for ($i = 0; $i < $len; $i++) {
            $d = (int) $numStr[$i];
            $pos = $len - $i - 1;
            if ($d === 0) {
                continue;
            }
            if ($pos === 1 && $d === 1) {
                $out .= 'สิบ';
            } elseif ($pos === 1 && $d === 2) {
                $out .= 'ยี่สิบ';
            } elseif ($pos === 0 && $d === 1 && $len > 1) {
                $out .= 'เอ็ด';
            } else {
                $out .= $digits[$d] . $positions[$pos];
            }
        }

        return $out;
    }

    private function tlv(string $tag, string $value): string
    {
        $len = str_pad((string) strlen($value), 2, '0', STR_PAD_LEFT);
        return $tag . $len . $value;
    }

    private function sanitizeReference(string $ref): string
    {
        $clean = strtoupper((string) preg_replace('/[^A-Za-z0-9]/', '', $ref));
        return substr($clean, 0, 20);
    }

    private function sanitizeAsciiMerchant(string $name): string
    {
        $clean = strtoupper(trim((string) preg_replace('/[^A-Za-z0-9 .\-]/', '', $name)));
        return substr($clean, 0, 25);
    }

    /**
     * CRC-16/CCITT-FALSE (Polynomial 0x1021, Initial 0xFFFF, No reflection, XOR 0x0000)
     */
    public function crc16CcittFalse(string $data): string
    {
        $crc = 0xFFFF;
        $len = strlen($data);

        for ($i = 0; $i < $len; $i++) {
            $crc ^= (ord($data[$i]) << 8);
            for ($bit = 0; $bit < 8; $bit++) {
                if (($crc & 0x8000) !== 0) {
                    $crc = (($crc << 1) ^ 0x1021) & 0xFFFF;
                } else {
                    $crc = ($crc << 1) & 0xFFFF;
                }
            }
        }

        return strtoupper(str_pad(dechex($crc), 4, '0', STR_PAD_LEFT));
    }
}
