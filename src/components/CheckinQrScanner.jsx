import React, { useEffect, useRef, useState, useCallback } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import jsQR from 'jsqr';
import {
  Camera,
  CameraOff,
  RefreshCw,
  AlertCircle,
  Zap,
  Upload,
  Image as ImageIcon,
  CheckCircle2,
  Sparkles,
  Maximize2,
  SwitchCamera,
  ShieldAlert
} from 'lucide-react';

export default function CheckinQrScanner({
  onScanSuccess,
  isScanningActive = true,
  disabled = false,
  onToggleCamera
}) {
  const [cameras, setCameras] = useState([]);
  const [selectedCameraId, setSelectedCameraId] = useState('');
  const [cameraError, setCameraError] = useState('');
  const [isInitializing, setIsInitializing] = useState(false);
  const [isRunning, setIsRunning] = useState(false);
  const [lastScannedText, setLastScannedText] = useState('');
  const [scanSuccessFlash, setScanSuccessFlash] = useState(false);

  // Tính năng phụ trợ
  const [torchAvailable, setTorchAvailable] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [isProcessingFile, setIsProcessingFile] = useState(false);
  const [fileMessage, setFileMessage] = useState(null);

  const scannerRef = useRef(null);
  const scannerContainerId = 'qr-reader-container';
  const lastScanTimeRef = useRef(0);
  const lastScannedTextRef = useRef('');
  const auxIntervalRef = useRef(null);
  const barcodeDetectorRef = useRef(null);
  const fileInputRef = useRef(null);
  const offscreenCanvasRef = useRef(null);

  // 0. Khởi tạo canvas ngầm & BarcodeDetector native nếu trình duyệt hỗ trợ
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const canvas = document.createElement('canvas');
      offscreenCanvasRef.current = canvas;

      if ('BarcodeDetector' in window) {
        try {
          barcodeDetectorRef.current = new window.BarcodeDetector({ formats: ['qr_code'] });
        } catch (e) {
          barcodeDetectorRef.current = null;
        }
      }
    }

    return () => {
      stopAuxiliaryEngine();
    };
  }, []);

  // Kích hoạt phản hồi thành công (rung máy & hiệu ứng thị giác)
  const triggerScanFeedback = useCallback((decodedText) => {
    if (!decodedText) return;
    const now = Date.now();
    // Debounce chống bắn lặp lại cùng 1 mã trong 5s để không bị nhảy loạn
    if (decodedText === lastScannedTextRef.current && now - lastScanTimeRef.current < 5000) {
      return;
    }
    lastScannedTextRef.current = decodedText;
    lastScanTimeRef.current = now;
    setLastScannedText(decodedText);

    // Rung phản hồi trên thiết bị di động nếu có hỗ trợ
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      try {
        navigator.vibrate([70, 40, 70]);
      } catch (e) {}
    }

    // Hiệu ứng chớp xanh
    setScanSuccessFlash(true);
    setTimeout(() => setScanSuccessFlash(false), 800);

    if (onScanSuccess) {
      onScanSuccess(decodedText);
    }
  }, [onScanSuccess]);

  // 1. Quét bổ trợ trực tiếp trên từng khung hình video bằng jsQR + BarcodeDetector
  // Giúp nhận diện mã QR trên màn hình điện thoại khách (chống chói lóa & góc nghiêng)
  const startAuxiliaryEngine = useCallback(() => {
    stopAuxiliaryEngine();

    auxIntervalRef.current = setInterval(async () => {
      if (!isScanningActive || disabled) return;

      const container = document.getElementById(scannerContainerId);
      if (!container) return;
      const video = container.querySelector('video');
      if (!video || video.readyState < 2 || video.paused || video.ended) return;

      const vw = video.videoWidth;
      const vh = video.videoHeight;
      if (!vw || !vh) return;

      const canvas = offscreenCanvasRef.current;
      if (!canvas) return;

      // Giới hạn độ phân giải canvas xử lý để giữ tốc độ 60fps mượt mà
      const maxDim = 800;
      let cw = vw;
      let ch = vh;
      if (cw > maxDim || ch > maxDim) {
        const ratio = Math.min(maxDim / cw, maxDim / ch);
        cw = Math.round(cw * ratio);
        ch = Math.round(ch * ratio);
      }

      if (canvas.width !== cw || canvas.height !== ch) {
        canvas.width = cw;
        canvas.height = ch;
      }

      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      ctx.drawImage(video, 0, 0, cw, ch);

      // Bước 1: Thử nghiệm giải mã bằng native BarcodeDetector của trình duyệt (cực nhanh <2ms)
      if (barcodeDetectorRef.current) {
        try {
          const detected = await barcodeDetectorRef.current.detect(canvas);
          if (detected && detected.length > 0 && detected[0].rawValue) {
            triggerScanFeedback(detected[0].rawValue);
            return;
          }
        } catch (e) {}
      }

      // Bước 2: Thử nghiệm giải mã bằng jsQR với hỗ trợ đảo màu (inversionAttempts: both)
      try {
        const imgData = ctx.getImageData(0, 0, cw, ch);
        const qrCode = jsQR(imgData.data, cw, ch, {
          inversionAttempts: 'both'
        });

        if (qrCode && qrCode.data) {
          triggerScanFeedback(qrCode.data);
          return;
        }

        // Bước 3: Lọc tương phản thích ứng (chống lóa sáng màn hình điện thoại)
        // Khi khách mở email trên điện thoại, nền trắng phát sáng làm nhạt các ô QR đen
        const d = imgData.data;
        const len = d.length;
        let sumLum = 0;
        const step = 24;
        let sampleCount = 0;
        for (let i = 0; i < len; i += step * 4) {
          sumLum += (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000;
          sampleCount++;
        }
        const avgLum = sumLum / (sampleCount || 1);

        // Chỉ chạy bộ lọc khi màn hình có độ sáng chênh lệch cao
        if (avgLum > 130) {
          const threshold = avgLum * 0.92;
          const enhanced = new Uint8ClampedArray(len);
          for (let i = 0; i < len; i += 4) {
            const lum = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000;
            const v = lum > threshold ? 255 : 0;
            enhanced[i] = v;
            enhanced[i + 1] = v;
            enhanced[i + 2] = v;
            enhanced[i + 3] = 255;
          }
          const glareCode = jsQR(enhanced, cw, ch, { inversionAttempts: 'both' });
          if (glareCode && glareCode.data) {
            triggerScanFeedback(glareCode.data);
          }
        }
      } catch (e) {}
    }, 200); // Kiểm tra mỗi 200ms (~5 lần/giây, tiết kiệm pin & CPU)
  }, [isScanningActive, disabled, triggerScanFeedback]);

  const stopAuxiliaryEngine = () => {
    if (auxIntervalRef.current) {
      clearInterval(auxIntervalRef.current);
      auxIntervalRef.current = null;
    }
  };

  const isSecure = typeof window !== 'undefined'
    ? (Boolean(window.isSecureContext) || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
    : true;

  // 2. Lấy danh sách camera khi mount
  useEffect(() => {
    let isMounted = true;

    if (!isSecure) {
      setCameraError(
        'Trình duyệt điện thoại bảo vệ an toàn bằng cách chặn camera qua HTTP nội bộ. Vui lòng bấm nút "Tải ảnh / Chụp ảnh vé" bên dưới để quét vé ngay, hoặc kết nối qua HTTPS.'
      );
      return;
    }

    Html5Qrcode.getCameras()
      .then((devices) => {
        if (!isMounted) return;
        if (devices && devices.length > 0) {
          setCameras(devices);
          // Ưu tiên camera sau (environment/back)
          const backCam = devices.find((d) =>
            d.label.toLowerCase().includes('back') ||
            d.label.toLowerCase().includes('environment') ||
            d.label.toLowerCase().includes('sau')
          );
          setSelectedCameraId(backCam ? backCam.id : devices[0].id);
        } else {
          // Trên thiết bị di động, chưa có quyền thì danh sách có thể trống -> Dùng 'environment'
          setSelectedCameraId('environment');
        }
      })
      .catch((err) => {
        if (!isMounted) return;
        console.warn('Lỗi lấy danh sách camera, fallback sang camera sau:', err);
        setSelectedCameraId('environment');
      });

    return () => {
      isMounted = false;
    };
  }, [isSecure]);

  // 3. Khởi động và dừng camera scanner
  useEffect(() => {
    if (!isScanningActive || disabled || !selectedCameraId) {
      stopScanner();
      return;
    }

    startScanner(selectedCameraId);

    return () => {
      stopScanner();
    };
  }, [selectedCameraId, isScanningActive, disabled]);

  const startScanner = async (targetCamera) => {
    if (isInitializing) return;
    setIsInitializing(true);
    setCameraError('');

    try {
      if (scannerRef.current) {
        try {
          if (scannerRef.current.isScanning) {
            await scannerRef.current.stop();
          }
        } catch (e) {}
      }

      // Khởi tạo Html5Qrcode với cờ BarcodeDetector native nếu có
      const html5QrCode = new Html5Qrcode(scannerContainerId, {
        experimentalFeatures: {
          useBarCodeDetectorIfSupported: true
        },
        verbose: false
      });
      scannerRef.current = html5QrCode;

      const isFacingStr = targetCamera === 'environment' || targetCamera === 'user';
      const isFacingObj = typeof targetCamera === 'object' && targetCamera !== null;
      const cameraTarget = isFacingObj
        ? targetCamera
        : isFacingStr
          ? { facingMode: targetCamera }
          : (targetCamera || { facingMode: 'environment' });

      const videoConstraints = typeof cameraTarget === 'string'
        ? { deviceId: { exact: cameraTarget } }
        : cameraTarget;

      // Cấu hình camera quét toàn khung hình để nhận diện nhanh mọi góc độ
      const config = {
        fps: 10,
        aspectRatio: 1.0,
        videoConstraints: {
          ...videoConstraints,
          width: { ideal: 1280, min: 640 },
          height: { ideal: 720, min: 480 }
        }
      };

      await html5QrCode.start(
        cameraTarget,
        config,
        (decodedText) => {
          triggerScanFeedback(decodedText);
        },
        () => {
          // Bỏ qua log từng frame không có mã
        }
      );

      setIsRunning(true);

      // Cập nhật lại danh sách camera sau khi đã được cấp quyền truy cập
      Html5Qrcode.getCameras()
        .then((devices) => {
          if (devices && devices.length > 0) {
            setCameras(devices);
          }
        })
        .catch(() => {});

      // Kiểm tra hỗ trợ đèn Flash (Torch)
      try {
        const videoEl = document.querySelector(`#${scannerContainerId} video`);
        if (videoEl && videoEl.srcObject) {
          const track = videoEl.srcObject.getVideoTracks()[0];
          const capabilities = track?.getCapabilities?.();
          if (capabilities && 'torch' in capabilities) {
            setTorchAvailable(true);
          } else {
            setTorchAvailable(false);
          }
        }
      } catch (e) {}

      // Khởi động động cơ song song jsQR + BarcodeDetector
      startAuxiliaryEngine();
    } catch (err) {
      console.warn('Lỗi khi khởi chạy máy quét QR:', err);
      const errMsg = typeof err === 'string' ? err : err?.message || '';
      if (!isSecure) {
        setCameraError(
          'Trình duyệt điện thoại bảo vệ an toàn bằng cách chặn camera qua HTTP. Hãy bấm nút "Tải ảnh / Chụp ảnh vé" bên dưới để quét vé ngay.'
        );
      } else if (errMsg.includes('NotAllowedError') || errMsg.includes('Permission')) {
        setCameraError('Chưa cấp quyền truy cập Camera trên thiết bị. Vui lòng cho phép quyền Camera trong cài đặt trình duyệt.');
      } else {
        setCameraError(
          errMsg || 'Không thể mở luồng camera. Hãy kiểm tra quyền truy cập webcam.'
        );
      }
      setIsRunning(false);
    } finally {
      setIsInitializing(false);
    }
  };

  const handleFlipCamera = () => {
    if (cameras.length > 1) {
      const currentIndex = cameras.findIndex((c) => c.id === selectedCameraId);
      const nextIndex = (currentIndex + 1) % cameras.length;
      setSelectedCameraId(cameras[nextIndex].id);
    } else {
      setSelectedCameraId((prev) => (prev === 'user' ? 'environment' : 'user'));
    }
  };

  const stopScanner = async () => {
    stopAuxiliaryEngine();
    if (scannerRef.current) {
      try {
        if (scannerRef.current.isScanning) {
          await scannerRef.current.stop();
        }
        await scannerRef.current.clear();
      } catch (e) {
        console.warn('Lỗi khi dừng camera:', e);
      } finally {
        scannerRef.current = null;
        setIsRunning(false);
        setTorchOn(false);
        setTorchAvailable(false);
      }
    }
  };

  // Bật/tắt đèn Flash nếu thiết bị hỗ trợ
  const handleToggleTorch = async () => {
    try {
      const videoEl = document.querySelector(`#${scannerContainerId} video`);
      if (!videoEl || !videoEl.srcObject) return;
      const track = videoEl.srcObject.getVideoTracks()[0];
      if (track) {
        const nextState = !torchOn;
        await track.applyConstraints({
          advanced: [{ torch: nextState }]
        });
        setTorchOn(nextState);
      }
    } catch (e) {
      console.warn('Không thể bật/tắt đèn flash:', e);
    }
  };

  // 4. Giải mã trực tiếp từ file ảnh tải lên hoặc dán từ clipboard (Ctrl + V)
  const processImageFile = async (file) => {
    if (!file || !file.type.startsWith('image/')) {
      setFileMessage({ type: 'error', text: 'Tệp tải lên không phải là ảnh hợp lệ' });
      return;
    }

    setIsProcessingFile(true);
    setFileMessage({ type: 'info', text: 'Đang đọc và phân tích mã QR từ ảnh...' });

    try {
      const img = new Image();
      const reader = new FileReader();

      reader.onload = (e) => {
        img.src = e.target.result;
      };

      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = reject;
        reader.readAsDataURL(file);
      });

      // Vẽ lên canvas để trích xuất ImageData
      const canvas = document.createElement('canvas');
      let w = img.naturalWidth || img.width;
      let h = img.naturalHeight || img.height;

      // Giới hạn max 1280px để tối ưu tốc độ phân tích
      const maxDim = 1280;
      if (w > maxDim || h > maxDim) {
        const ratio = Math.min(maxDim / w, maxDim / h);
        w = Math.round(w * ratio);
        h = Math.round(h * ratio);
      }

      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, w, h);

      let detectedCode = null;

      // Phương thức A: Native BarcodeDetector (nếu có)
      if (barcodeDetectorRef.current) {
        try {
          const barcodes = await barcodeDetectorRef.current.detect(canvas);
          if (barcodes && barcodes.length > 0 && barcodes[0].rawValue) {
            detectedCode = barcodes[0].rawValue;
          }
        } catch (e) {}
      }

      // Phương thức B: jsQR
      if (!detectedCode) {
        const imgData = ctx.getImageData(0, 0, w, h);
        const code = jsQR(imgData.data, w, h, { inversionAttempts: 'both' });
        if (code && code.data) {
          detectedCode = code.data;
        } else {
          // Thử lọc tương phản cao nếu là ảnh chụp màn hình bị chói sáng
          const d = imgData.data;
          const len = d.length;
          const enhanced = new Uint8ClampedArray(len);
          for (let i = 0; i < len; i += 4) {
            const lum = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000;
            const v = lum > 140 ? 255 : 0;
            enhanced[i] = v;
            enhanced[i + 1] = v;
            enhanced[i + 2] = v;
            enhanced[i + 3] = 255;
          }
          const filteredCode = jsQR(enhanced, w, h, { inversionAttempts: 'both' });
          if (filteredCode && filteredCode.data) {
            detectedCode = filteredCode.data;
          }
        }
      }

      if (detectedCode) {
        setFileMessage({ type: 'success', text: `Nhận diện thành công mã: ${detectedCode}` });
        triggerScanFeedback(detectedCode);
      } else {
        setFileMessage({
          type: 'error',
          text: 'Không tìm thấy mã QR nào trong ảnh. Hãy chụp rõ nét mã QR hoặc nhập tay mã tra cứu.'
        });
      }
    } catch (err) {
      console.warn('Lỗi đọc ảnh QR:', err);
      setFileMessage({ type: 'error', text: 'Có lỗi xảy ra khi xử lý file ảnh.' });
    } finally {
      setIsProcessingFile(false);
      // Xóa thông báo file sau 4s
      setTimeout(() => {
        setFileMessage(null);
      }, 4000);
    }
  };

  // 5. Lắng nghe phím tắt Ctrl + V (Paste ảnh vé trực tiếp từ clipboard)
  useEffect(() => {
    const handleGlobalPaste = (e) => {
      if (!isScanningActive || disabled) return;
      if (!e.clipboardData) return;
      const items = e.clipboardData.items;
      for (let i = 0; i < items.length; i++) {
        if (items[i].type && items[i].type.startsWith('image/')) {
          const blob = items[i].getAsFile();
          if (blob) {
            e.preventDefault();
            processImageFile(blob);
            break;
          }
        }
      }
    };

    window.addEventListener('paste', handleGlobalPaste);
    return () => window.removeEventListener('paste', handleGlobalPaste);
  }, [isScanningActive, disabled]);

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      processImageFile(file);
      e.target.value = '';
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    if (disabled) return;
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('image/')) {
      processImageFile(file);
    }
  };

  const handleDragOver = (e) => {
    e.preventDefault();
  };

  return (
    <div className={`checkin-scanner-card ${scanSuccessFlash ? 'scan-flash-active' : ''}`}>
      <div className="scanner-card-header">
        <div className="scanner-header-title">
          <Camera size={18} className="scanner-icon" />
          <span className="scanner-title-text">
            <span className="hide-mobile">Camera Quét Mã QR</span>
            <span className="show-mobile">Quét QR</span>
          </span>
          {isRunning && <span className="scanner-live-badge">Trực tiếp</span>}
          {scanSuccessFlash && (
            <span className="scanner-success-badge">
              <CheckCircle2 size={12} /> Đã quét!
            </span>
          )}
        </div>

        <div className="scanner-controls-right">
          <button
            type="button"
            className="scanner-cam-power-btn"
            onClick={handleFlipCamera}
            title="Đổi camera trước / sau"
          >
            <SwitchCamera size={14} />
            <span className="hide-mobile">Đổi Camera</span>
          </button>

          {onToggleCamera && (
            <button
              type="button"
              className="scanner-cam-power-btn"
              onClick={onToggleCamera}
              title="Thu gọn Camera để tiết kiệm hiệu năng hoặc tra cứu vé thủ công"
            >
              <CameraOff size={14} />
              <span className="hide-mobile">Tắt Camera</span>
            </button>
          )}

          {torchAvailable && isRunning && (
            <button
              type="button"
              className={`scanner-torch-btn ${torchOn ? 'active' : ''}`}
              onClick={handleToggleTorch}
              title={torchOn ? 'Tắt đèn Flash' : 'Bật đèn Flash trợ sáng'}
            >
              <Zap size={14} />
              <span className="hide-mobile">{torchOn ? 'Tắt Flash' : 'Bật Flash'}</span>
            </button>
          )}

          {cameras.length > 1 && (
            <div className="camera-selector-box hide-mobile">
              <select
                value={selectedCameraId}
                onChange={(e) => setSelectedCameraId(e.target.value)}
                className="camera-select-dropdown"
                disabled={isInitializing}
              >
                {cameras.map((c, i) => (
                  <option key={c.id || i} value={c.id}>
                    {c.label || `Camera ${i + 1}`}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      {/* Vùng hiển thị camera viewport */}
      <div
        className="scanner-viewport-wrapper"
        onDrop={handleDrop}
        onDragOver={handleDragOver}
      >
        <div id={scannerContainerId} className="scanner-viewport" />

        {isRunning && (
          <div className="scanner-overlay-reticle" pointerEvents="none">
            <div className="reticle-corner top-left" />
            <div className="reticle-corner top-right" />
            <div className="reticle-corner bottom-left" />
            <div className="reticle-corner bottom-right" />
            <div className="scanner-laser-line" />
            <div className="reticle-hint">
              Giữ vé cách camera 15-20cm • Hỗ trợ cả màn hình điện thoại
            </div>
          </div>
        )}

        {isInitializing && (
          <div className="scanner-state-placeholder">
            <div className="scanner-spinner" />
            <span>Đang kết nối camera độ nét cao...</span>
          </div>
        )}

        {!isRunning && !isInitializing && cameraError && (
          <div className="scanner-error-state">
            <AlertCircle size={32} className="error-icon" />
            <p className="error-text">{cameraError}</p>
            <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap', justifyContent: 'center' }}>
              <button
                type="button"
                className="btn-retry-camera"
                style={{ background: 'var(--primary, #a82518)', color: '#ffffff', border: 'none' }}
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload size={14} />
                <span>Chụp / Tải ảnh vé ngay</span>
              </button>
              <button
                type="button"
                className="btn-retry-camera"
                onClick={() => startScanner(selectedCameraId)}
              >
                <RefreshCw size={14} />
                <span>Thử lại camera</span>
              </button>
            </div>
            <span className="error-subtext">
              {!isSecure
                ? 'Để camera mở trực tiếp trên điện thoại, hãy chạy với HTTPS (npm run dev:https) hoặc deploy Vercel.'
                : 'Bạn cũng có thể tải ảnh chụp vé bên dưới hoặc dán ảnh (Ctrl + V).'}
            </span>
          </div>
        )}

        {!isRunning && !isInitializing && !cameraError && (
          <div className="scanner-paused-state">
            <CameraOff size={32} />
            <span>Camera đang tạm dừng</span>
            <button
              type="button"
              className="btn-resume-camera"
              onClick={() => startScanner(selectedCameraId)}
            >
              Bật lại camera
            </button>
          </div>
        )}
      </div>

      {/* Thông báo phân tích file ảnh */}
      {fileMessage && (
        <div className={`scanner-file-toast ${fileMessage.type}`}>
          {fileMessage.type === 'success' && <CheckCircle2 size={15} />}
          {fileMessage.type === 'error' && <AlertCircle size={15} />}
          {fileMessage.type === 'info' && <RefreshCw size={15} className="spin-icon" />}
          <span>{fileMessage.text}</span>
        </div>
      )}

      {/* Thanh công cụ phụ: Tải ảnh vé / Dán ảnh / Súng quét */}
      <div className="scanner-quick-tools">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handleFileChange}
          style={{ display: 'none' }}
        />

        <button
          type="button"
          className="btn-tool-action upload-photo-btn"
          onClick={() => fileInputRef.current?.click()}
          disabled={isProcessingFile}
        >
          <Upload size={14} />
          <span>Tải ảnh / Chụp ảnh vé</span>
        </button>

        <div className="scanner-paste-hint">
          <ImageIcon size={13} />
          <span>Dán ảnh vé (<strong>Ctrl + V</strong>) hoặc kéo thả ảnh vào khung</span>
        </div>
      </div>

      <div className="scanner-footer-tips">
        <div className="tip-item">
          <Zap size={14} />
          <span>Hệ thống nhận diện song song: BarcodeDetector + jsQR (Độ nhạy &lt; 5ms)</span>
        </div>
      </div>
    </div>
  );
}
