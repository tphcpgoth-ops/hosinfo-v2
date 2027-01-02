import React, { useEffect, useRef, useState } from 'react';
import { Badge, Button, Card, CardBody, Col, Form, Row } from 'react-bootstrap';
import { router } from '@inertiajs/react';
import Swal from 'sweetalert2';
import IconifyIcon from '@/components/wrappers/IconifyIcon';

interface SignatureManagerCardProps {
    userId: number;
    userName: string;
    signatureUrl?: string | null;
    isSelf?: boolean;
}

/**
 * ตัดขอบโปร่งใสส่วนเกินรอบรูปลายเซ็นออก (Auto-trim transparent bounding box)
 * เพื่อให้ขนาดลายเซ็นเวลาวางลงในเอกสาร A4 มีสัดส่วนพอดีสวยงาม ไม่เหลือพื้นที่ว่างรอบข้างมากเกินไป
 */
function cropTransparentCanvas(sourceCanvas: HTMLCanvasElement, padding = 10): HTMLCanvasElement {
    const ctx = sourceCanvas.getContext('2d');
    if (!ctx) return sourceCanvas;

    const { width, height } = sourceCanvas;
    const imgData = ctx.getImageData(0, 0, width, height);
    const data = imgData.data;

    let minX = width;
    let minY = height;
    let maxX = -1;
    let maxY = -1;

    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const alpha = data[(y * width + x) * 4 + 3];
            if (alpha > 12) {
                if (x < minX) minX = x;
                if (y < minY) minY = y;
                if (x > maxX) maxX = x;
                if (y > maxY) maxY = y;
            }
        }
    }

    if (maxX < minX || maxY < minY) {
        return sourceCanvas;
    }

    const cropX = Math.max(0, minX - padding);
    const cropY = Math.max(0, minY - padding);
    const cropW = Math.min(width - cropX, maxX - minX + 1 + padding * 2);
    const cropH = Math.min(height - cropY, maxY - minY + 1 + padding * 2);

    const out = document.createElement('canvas');
    out.width = cropW;
    out.height = cropH;
    const outCtx = out.getContext('2d');
    if (outCtx) {
        outCtx.drawImage(sourceCanvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);
    }
    return out;
}

/**
 * แปลงรูปภาพที่อัปโหลดให้พื้นหลังสีขาว/เทาอ่อนกลายเป็นพื้นหลังโปร่งใส (Transparent PNG)
 */
async function processUploadedSignatureImage(
    file: File,
    removeWhiteBg: boolean
): Promise<{ dataUrl: string; hasContent: boolean }> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์รูปภาพได้'));
        reader.onload = () => {
            const img = new Image();
            img.onerror = () => reject(new Error('รูปแบบไฟล์รูปภาพไม่ถูกต้อง'));
            img.onload = () => {
                const maxDim = 900;
                let w = img.width;
                let h = img.height;
                if (w > maxDim || h > maxDim) {
                    const scale = Math.min(maxDim / w, maxDim / h);
                    w = Math.round(w * scale);
                    h = Math.round(h * scale);
                }

                const canvas = document.createElement('canvas');
                canvas.width = w;
                canvas.height = h;
                const ctx = canvas.getContext('2d');
                if (!ctx) {
                    reject(new Error('เบราว์เซอร์ไม่รองรับการประมวลผลภาพ'));
                    return;
                }

                ctx.drawImage(img, 0, 0, w, h);

                if (removeWhiteBg) {
                    const imgData = ctx.getImageData(0, 0, w, h);
                    const d = imgData.data;
                    for (let i = 0; i < d.length; i += 4) {
                        const r = d[i];
                        const g = d[i + 1];
                        const b = d[i + 2];
                        const a = d[i + 3];
                        if (a === 0) continue;

                        const maxC = Math.max(r, g, b);
                        const minC = Math.min(r, g, b);
                        const luminance = 0.299 * r + 0.587 * g + 0.114 * b;
                        const colorSpread = maxC - minC;

                        // พื้นกระดาษขาวหรือเงาเทาอ่อน (สว่างสูงและไม่มีสีหมึกชัดเจน)
                        if (luminance > 235 && colorSpread < 26) {
                            d[i + 3] = 0;
                        } else if (luminance > 205 && colorSpread < 32) {
                            // ไล่ขอบนุ่ม (Anti-aliasing) ไม่ให้ขอบหมึกหยัก
                            const ratio = (235 - luminance) / 30;
                            d[i + 3] = Math.round(a * Math.max(0, Math.min(1, ratio)));
                        }
                    }
                    ctx.putImageData(imgData, 0, 0);
                }

                const cropped = cropTransparentCanvas(canvas, 10);
                resolve({
                    dataUrl: cropped.toDataURL('image/png'),
                    hasContent: cropped.width > 5 && cropped.height > 5,
                });
            };
            img.src = String(reader.result);
        };
        reader.readAsDataURL(file);
    });
}

const SignatureManagerCard: React.FC<SignatureManagerCardProps> = ({
    userId,
    userName,
    signatureUrl,
    isSelf = true,
}) => {
    const [tab, setTab] = useState<'draw' | 'upload'>('draw');
    const [saving, setSaving] = useState<boolean>(false);

    // ── State สำหรับโหมดวาดลายเซ็นบนหน้าจอ (Signature Pad) ────────────────────
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const isDrawingRef = useRef<boolean>(false);
    const lastPointRef = useRef<{ x: number; y: number } | null>(null);
    const [hasDrawn, setHasDrawn] = useState<boolean>(false);
    const [inkColor, setInkColor] = useState<string>('#003399'); // น้ำเงินราชการ
    const [penWidth, setPenWidth] = useState<number>(2.8);

    // ── State สำหรับโหมดอัปโหลดรูปภาพลายเซ็น ──────────────────────────────────
    const uploadInputRef = useRef<HTMLInputElement | null>(null);
    const [selectedFile, setSelectedFile] = useState<File | null>(null);
    const [removeWhiteBg, setRemoveWhiteBg] = useState<boolean>(true);
    const [processedPreviewUrl, setProcessedPreviewUrl] = useState<string>('');
    const [processingImg, setProcessingImg] = useState<boolean>(false);

    // ตั้งค่าความละเอียด Canvas รองรับจอ Retina / HiDPI
    const initCanvas = () => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const cssWidth = 520;
        const cssHeight = 175;
        canvas.width = cssWidth * dpr;
        canvas.height = cssHeight * dpr;
        const ctx = canvas.getContext('2d');
        if (ctx) {
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx.clearRect(0, 0, cssWidth, cssHeight);
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
        }
        setHasDrawn(false);
    };

    useEffect(() => {
        if (tab === 'draw') {
            initCanvas();
        }
    }, [tab]);

    const getCanvasCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
        const canvas = canvasRef.current!;
        const rect = canvas.getBoundingClientRect();
        const scaleX = 520 / rect.width;
        const scaleY = 175 / rect.height;
        return {
            x: (e.clientX - rect.left) * scaleX,
            y: (e.clientY - rect.top) * scaleY,
        };
    };

    const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        e.preventDefault();
        canvas.setPointerCapture(e.pointerId);
        const pt = getCanvasCoords(e);
        isDrawingRef.current = true;
        lastPointRef.current = pt;

        const ctx = canvas.getContext('2d');
        if (ctx) {
            ctx.fillStyle = inkColor;
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, penWidth / 2, 0, Math.PI * 2);
            ctx.fill();
        }
        setHasDrawn(true);
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
        if (!isDrawingRef.current || !canvasRef.current || !lastPointRef.current) return;
        e.preventDefault();
        const ctx = canvasRef.current.getContext('2d');
        if (!ctx) return;

        const pt = getCanvasCoords(e);
        const prev = lastPointRef.current;
        const midX = (prev.x + pt.x) / 2;
        const midY = (prev.y + pt.y) / 2;

        ctx.strokeStyle = inkColor;
        ctx.lineWidth = penWidth;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(prev.x, prev.y);
        ctx.quadraticCurveTo(prev.x, prev.y, midX, midY);
        ctx.lineTo(pt.x, pt.y);
        ctx.stroke();

        lastPointRef.current = pt;
    };

    const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
        if (!isDrawingRef.current) return;
        isDrawingRef.current = false;
        lastPointRef.current = null;
        try {
            canvasRef.current?.releasePointerCapture(e.pointerId);
        } catch {
            // ignore
        }
    };

    // ประมวลผลภาพตัวอย่างอัตโนมัติเมื่อเลือกไฟล์หรือสลับสวิตช์ตัดพื้นหลังขาว
    useEffect(() => {
        if (!selectedFile) {
            setProcessedPreviewUrl('');
            return;
        }
        let cancelled = false;
        setProcessingImg(true);
        processUploadedSignatureImage(selectedFile, removeWhiteBg)
            .then((res) => {
                if (!cancelled) {
                    setProcessedPreviewUrl(res.dataUrl);
                }
            })
            .catch((err) => {
                if (!cancelled) {
                    Swal.fire({ icon: 'error', title: 'อ่านไฟล์ภาพไม่สำเร็จ', text: err.message });
                    setSelectedFile(null);
                }
            })
            .finally(() => {
                if (!cancelled) setProcessingImg(false);
            });

        return () => {
            cancelled = true;
        };
    }, [selectedFile, removeWhiteBg]);

    const saveEndpoint = isSelf ? '/users/profile/signature' : `/users/profile/signature/${userId}`;
    const deleteEndpoint = isSelf
        ? '/users/profile/signature-delete'
        : `/users/profile/signature-delete/${userId}`;

    const handleSaveDrawnSignature = () => {
        if (!canvasRef.current || !hasDrawn) {
            Swal.fire({ icon: 'warning', title: 'กรุณาวาดลายเซ็นลงในกรอบก่อนบันทึก' });
            return;
        }

        const cropped = cropTransparentCanvas(canvasRef.current, 12);
        const dataUrl = cropped.toDataURL('image/png');

        setSaving(true);
        router.post(
            saveEndpoint,
            { signature_data: dataUrl },
            {
                preserveScroll: true,
                onSuccess: () => {
                    initCanvas();
                    Swal.fire({
                        icon: 'success',
                        title: 'บันทึกลายเซ็นเรียบร้อยแล้ว',
                        timer: 1500,
                        showConfirmButton: false,
                    });
                },
                onFinish: () => setSaving(false),
            }
        );
    };

    const handleSaveUploadedSignature = () => {
        if (!selectedFile) {
            Swal.fire({ icon: 'warning', title: 'กรุณาเลือกไฟล์รูปภาพลายเซ็น' });
            return;
        }

        setSaving(true);
        if (removeWhiteBg && processedPreviewUrl) {
            router.post(
                saveEndpoint,
                { signature_data: processedPreviewUrl },
                {
                    preserveScroll: true,
                    onSuccess: () => {
                        setSelectedFile(null);
                        setProcessedPreviewUrl('');
                        if (uploadInputRef.current) uploadInputRef.current.value = '';
                        Swal.fire({
                            icon: 'success',
                            title: 'บันทึกไฟล์ภาพลายเซ็นเรียบร้อยแล้ว',
                            timer: 1500,
                            showConfirmButton: false,
                        });
                    },
                    onFinish: () => setSaving(false),
                }
            );
        } else {
            router.post(
                saveEndpoint,
                { signature: selectedFile },
                {
                    forceFormData: true,
                    preserveScroll: true,
                    onSuccess: () => {
                        setSelectedFile(null);
                        setProcessedPreviewUrl('');
                        if (uploadInputRef.current) uploadInputRef.current.value = '';
                        Swal.fire({
                            icon: 'success',
                            title: 'บันทึกไฟล์ภาพลายเซ็นเรียบร้อยแล้ว',
                            timer: 1500,
                            showConfirmButton: false,
                        });
                    },
                    onFinish: () => setSaving(false),
                }
            );
        }
    };

    const handleDeleteSignature = () => {
        Swal.fire({
            title: 'ลบภาพลายเซ็นออกจากโปรไฟล์?',
            text: 'เมื่อลบแล้ว เอกสารสำหรับพิมพ์ในระบบจะกลับไปแสดงเส้นประสำหรับเซ็นด้วยปากกาตามปกติ',
            icon: 'warning',
            showCancelButton: true,
            confirmButtonColor: '#d33',
            confirmButtonText: 'ยืนยันลบลายเซ็น',
            cancelButtonText: 'ยกเลิก',
        }).then((res) => {
            if (res.isConfirmed) {
                setSaving(true);
                router.post(
                    deleteEndpoint,
                    {},
                    {
                        preserveScroll: true,
                        onSuccess: () => {
                            Swal.fire({
                                icon: 'success',
                                title: 'ลบภาพลายเซ็นแล้ว',
                                timer: 1300,
                                showConfirmButton: false,
                            });
                        },
                        onFinish: () => setSaving(false),
                    }
                );
            }
        });
    };

    return (
        <Card id="signature" className="shadow-sm border-0 mb-3">
            <Card.Header className="bg-primary-subtle border-bottom border-primary-subtle py-3 d-flex flex-wrap align-items-center justify-content-between gap-2">
                <div className="d-flex align-items-center gap-2">
                    <IconifyIcon icon="tabler:signature" className="fs-24 text-primary" />
                    <div>
                        <h5 className="mb-0 fw-bold text-dark">
                            ภาพลายเซ็นอิเล็กทรอนิกส์ (สำหรับเอกสารพิมพ์ในระบบ)
                        </h5>
                        <div className="small text-muted">
                            ใช้แสดงในช่องลงชื่อบนเอกสาร A4 เช่น ใบรับงานโสตศิลป์ หนังสือติดตามหนี้ และแบบติดตามผู้ป่วยหลังจำหน่าย
                        </div>
                    </div>
                </div>
                <Badge bg={signatureUrl ? 'success' : 'secondary'} className="px-2 py-1">
                    {signatureUrl ? 'มีลายเซ็นพร้อมใช้งาน' : 'ยังไม่ได้ตั้งค่าลายเซ็น'}
                </Badge>
            </Card.Header>

            <CardBody>
                <Row className="g-3 align-items-stretch">
                    {/* ── คอลัมน์ซ้าย: ตัวอย่างลายเซ็นปัจจุบันเมื่อวางบนเอกสาร A4 ── */}
                    <Col md={5}>
                        <div className="h-100 p-3 rounded-3 border bg-light-subtle d-flex flex-column justify-content-between">
                            <div>
                                <div className="d-flex align-items-center justify-content-between mb-2">
                                    <span className="small fw-bold text-dark">
                                        <IconifyIcon icon="tabler:file-certificate" className="me-1 text-primary" />
                                        ตัวอย่างเมื่อพิมพ์ลงเอกสาร A4
                                    </span>
                                    {signatureUrl && (
                                        <Button
                                            variant="outline-danger"
                                            size="sm"
                                            className="py-0 px-2"
                                            disabled={saving}
                                            onClick={handleDeleteSignature}
                                        >
                                            <IconifyIcon icon="tabler:trash" className="me-1" />
                                            ลบออก
                                        </Button>
                                    )}
                                </div>

                                <div
                                    className="bg-white border rounded-2 p-3 text-center shadow-xs"
                                    style={{ color: '#000', minHeight: '148px' }}
                                >
                                    <div
                                        style={{
                                            height: '62px',
                                            display: 'flex',
                                            alignItems: 'flex-end',
                                            justifyContent: 'center',
                                            marginBottom: '-6px',
                                        }}
                                    >
                                        {signatureUrl ? (
                                            <img
                                                src={signatureUrl}
                                                alt={`ลายเซ็น ${userName}`}
                                                style={{
                                                    maxHeight: '58px',
                                                    maxWidth: '185px',
                                                    objectFit: 'contain',
                                                }}
                                            />
                                        ) : (
                                            <span className="text-muted small fst-italic pb-2">
                                                (ยังไม่มีภาพลายเซ็น)
                                            </span>
                                        )}
                                    </div>
                                    <div style={{ fontSize: '13.5px' }}>
                                        ลงชื่อ{' '}
                                        <span
                                            style={{
                                                display: 'inline-block',
                                                minWidth: '160px',
                                                borderBottom: '1px dotted #333',
                                            }}
                                        >
                                            &nbsp;
                                        </span>
                                    </div>
                                    <div className="mt-1" style={{ fontSize: '13.5px', fontWeight: 600 }}>
                                        ( {userName} )
                                    </div>
                                </div>
                            </div>

                            <div className="small text-muted mt-2 pt-1">
                                <IconifyIcon icon="tabler:bulb" className="me-1 text-warning" />
                                สามารถเปิด/ปิดการแสดงลายเซ็นได้อีกครั้งในหน้าก่อนสั่งพิมพ์เอกสารแต่ละฉบับ
                            </div>
                        </div>
                    </Col>

                    {/* ── คอลัมน์ขวา: วาดลายเซ็นสด หรือ อัปโหลดไฟล์รูปภาพ ── */}
                    <Col md={7}>
                        <div className="d-flex gap-2 mb-2">
                            <Button
                                size="sm"
                                variant={tab === 'draw' ? 'primary' : 'outline-primary'}
                                className="fw-semibold"
                                onClick={() => setTab('draw')}
                            >
                                <IconifyIcon icon="tabler:ballpen" className="me-1" />
                                วาดลายเซ็นบนหน้าจอ
                            </Button>
                            <Button
                                size="sm"
                                variant={tab === 'upload' ? 'primary' : 'outline-primary'}
                                className="fw-semibold"
                                onClick={() => setTab('upload')}
                            >
                                <IconifyIcon icon="tabler:upload" className="me-1" />
                                อัปโหลดไฟล์ภาพลายเซ็น
                            </Button>
                        </div>

                        {tab === 'draw' ? (
                            <div className="p-3 rounded-3 border bg-white">
                                <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
                                    <div className="d-flex align-items-center gap-2">
                                        <span className="small text-muted">สีหมึก:</span>
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant={inkColor === '#003399' ? 'primary' : 'outline-secondary'}
                                            className="py-0 px-2"
                                            onClick={() => setInkColor('#003399')}
                                        >
                                            น้ำเงินราชการ
                                        </Button>
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant={inkColor === '#111827' ? 'dark' : 'outline-secondary'}
                                            className="py-0 px-2"
                                            onClick={() => setInkColor('#111827')}
                                        >
                                            หมึกดำ
                                        </Button>
                                    </div>

                                    <div className="d-flex align-items-center gap-1">
                                        <span className="small text-muted">เส้นปากกา:</span>
                                        {[
                                            { label: 'บาง', w: 1.9 },
                                            { label: 'ปกติ', w: 2.8 },
                                            { label: 'หนา', w: 4.0 },
                                        ].map((opt) => (
                                            <Button
                                                key={opt.label}
                                                type="button"
                                                size="sm"
                                                variant={penWidth === opt.w ? 'secondary' : 'outline-secondary'}
                                                className="py-0 px-2"
                                                onClick={() => setPenWidth(opt.w)}
                                            >
                                                {opt.label}
                                            </Button>
                                        ))}
                                    </div>
                                </div>

                                <div
                                    className="position-relative rounded-2 border border-2 border-dashed"
                                    style={{
                                        backgroundColor: '#fcfdff',
                                        overflow: 'hidden',
                                    }}
                                >
                                    {/* เส้นบรรทัดอ้างอิง (ไม่ถูกบันทึกลงในไฟล์ PNG) */}
                                    <div
                                        style={{
                                            position: 'absolute',
                                            left: '10%',
                                            right: '10%',
                                            bottom: '34px',
                                            borderBottom: '1px dashed #cbd5e1',
                                            pointerEvents: 'none',
                                        }}
                                    />
                                    {!hasDrawn && (
                                        <div
                                            className="text-muted small"
                                            style={{
                                                position: 'absolute',
                                                inset: 0,
                                                display: 'flex',
                                                alignItems: 'center',
                                                justifyContent: 'center',
                                                pointerEvents: 'none',
                                                opacity: 0.7,
                                            }}
                                        >
                                            ใช้นิ้ว ปากกา Stylus หรือเมาส์เซ็นชื่อในกรอบนี้
                                        </div>
                                    )}
                                    <canvas
                                        ref={canvasRef}
                                        onPointerDown={handlePointerDown}
                                        onPointerMove={handlePointerMove}
                                        onPointerUp={handlePointerUp}
                                        onPointerCancel={handlePointerUp}
                                        style={{
                                            width: '100%',
                                            height: '155px',
                                            display: 'block',
                                            cursor: 'crosshair',
                                            touchAction: 'none',
                                        }}
                                    />
                                </div>

                                <div className="d-flex justify-content-between align-items-center mt-2">
                                    <Button
                                        type="button"
                                        variant="outline-secondary"
                                        size="sm"
                                        onClick={initCanvas}
                                        disabled={saving || !hasDrawn}
                                    >
                                        <IconifyIcon icon="tabler:eraser" className="me-1" />
                                        ล้างกระดาน
                                    </Button>

                                    <Button
                                        type="button"
                                        variant="primary"
                                        size="sm"
                                        className="fw-semibold px-3"
                                        onClick={handleSaveDrawnSignature}
                                        disabled={saving || !hasDrawn}
                                    >
                                        <IconifyIcon icon="tabler:device-floppy" className="me-1" />
                                        {saving ? 'กำลังบันทึก...' : 'บันทึกลายเซ็นที่วาด'}
                                    </Button>
                                </div>
                            </div>
                        ) : (
                            <div className="p-3 rounded-3 border bg-white">
                                <Form.Group className="mb-2">
                                    <Form.Label className="small fw-semibold mb-1">
                                        เลือกไฟล์รูปภาพลายเซ็น (รองรับ PNG, JPG, WEBP ขนาดไม่เกิน 2 MB)
                                    </Form.Label>
                                    <Form.Control
                                        ref={uploadInputRef}
                                        type="file"
                                        size="sm"
                                        accept="image/png,image/jpeg,image/jpg,image/webp"
                                        onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
                                            const f = e.target.files?.[0] || null;
                                            setSelectedFile(f);
                                        }}
                                    />
                                </Form.Group>

                                <Form.Check
                                    type="switch"
                                    id={`remove-white-bg-${userId}`}
                                    className="mb-2 small fw-semibold"
                                    label="ตัดพื้นหลังสีขาวให้โปร่งใสอัตโนมัติ (เหมาะกับภาพถ่ายลายเซ็นบนกระดาษขาว)"
                                    checked={removeWhiteBg}
                                    onChange={(e) => setRemoveWhiteBg(e.target.checked)}
                                />

                                {selectedFile && (
                                    <div
                                        className="p-2 mb-2 rounded-2 border text-center"
                                        style={{
                                            backgroundImage:
                                                'repeating-conic-gradient(#f1f5f9 0% 25%, #ffffff 0% 50%)',
                                            backgroundSize: '16px 16px',
                                        }}
                                    >
                                        {processingImg ? (
                                            <div className="small text-muted py-3">กำลังประมวลผลพื้นหลังโปร่งใส...</div>
                                        ) : processedPreviewUrl ? (
                                            <img
                                                src={processedPreviewUrl}
                                                alt="ตัวอย่างลายเซ็นที่จะบันทึก"
                                                style={{ maxHeight: '72px', maxWidth: '240px', objectFit: 'contain' }}
                                            />
                                        ) : null}
                                    </div>
                                )}

                                <div className="d-flex justify-content-end mt-2">
                                    <Button
                                        type="button"
                                        variant="primary"
                                        size="sm"
                                        className="fw-semibold px-3"
                                        disabled={saving || processingImg || !selectedFile}
                                        onClick={handleSaveUploadedSignature}
                                    >
                                        <IconifyIcon icon="tabler:upload" className="me-1" />
                                        {saving ? 'กำลังบันทึก...' : 'บันทึกไฟล์ลายเซ็น'}
                                    </Button>
                                </div>
                            </div>
                        )}
                    </Col>
                </Row>
            </CardBody>
        </Card>
    );
};

export default SignatureManagerCard;
