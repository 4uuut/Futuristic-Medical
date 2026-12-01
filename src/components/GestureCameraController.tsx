import React, { useEffect, useRef, useState } from 'react';
import { Camera, CameraOff } from 'lucide-react';
import { triggerHaptic } from '../utils/haptics';
import { HapticButton } from './HapticButton';

interface GestureCameraControllerProps {
  enabled: boolean;
  onToggle: () => void;
  onGestureDetected: (gesture: 'left' | 'right' | 'center-hold') => void;
  labels: {
    cameraOn: string;
    cameraOff: string;
    cameraGuide: string;
  };
}

export const GestureCameraController: React.FC<GestureCameraControllerProps> = ({
  enabled,
  onToggle,
  onGestureDetected,
  labels,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const prevFrameRef = useRef<Uint8ClampedArray | null>(null);
  const lastTriggerRef = useRef<number>(0);
  const centerDwellRef = useRef<number>(0);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [activeZone, setActiveZone] = useState<'left' | 'center' | 'right' | null>(null);

  useEffect(() => {
    if (!enabled) {
      setCameraError(null);
      setActiveZone(null);
      prevFrameRef.current = null;
      return;
    }

    let stream: MediaStream | null = null;
    let rafId = 0;
    let cancelled = false;

    const startCamera = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          setCameraError('Camera API unavailable in this browser.');
          return;
        }
        stream = await navigator.mediaDevices.getUserMedia({
          video: { width: 160, height: 120, facingMode: 'user' },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }

        const analyze = () => {
          if (cancelled) return;
          const video = videoRef.current;
          const canvas = canvasRef.current;
          if (video && canvas && video.readyState >= 2) {
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            if (ctx) {
              const w = 96;
              const h = 72;
              ctx.save();
              ctx.scale(-1, 1);
              ctx.drawImage(video, -w, 0, w, h);
              ctx.restore();
              const frame = ctx.getImageData(0, 0, w, h).data;

              if (prevFrameRef.current) {
                let leftMotion = 0;
                let centerMotion = 0;
                let rightMotion = 0;

                for (let y = 8; y < h - 8; y += 2) {
                  for (let x = 0; x < w; x += 2) {
                    const idx = (y * w + x) * 4;
                    const diff =
                      Math.abs(frame[idx] - prevFrameRef.current[idx]) +
                      Math.abs(frame[idx + 1] - prevFrameRef.current[idx + 1]) +
                      Math.abs(frame[idx + 2] - prevFrameRef.current[idx + 2]);
                    if (diff > 75) {
                      if (x < w * 0.33) leftMotion++;
                      else if (x > w * 0.67) rightMotion++;
                      else centerMotion++;
                    }
                  }
                }

                const now = Date.now();
                if (now - lastTriggerRef.current > 1100) {
                  if (leftMotion > 48 && leftMotion > rightMotion * 1.6) {
                    lastTriggerRef.current = now;
                    centerDwellRef.current = 0;
                    setActiveZone('left');
                    triggerHaptic('gesture');
                    onGestureDetected('left');
                  } else if (rightMotion > 48 && rightMotion > leftMotion * 1.6) {
                    lastTriggerRef.current = now;
                    centerDwellRef.current = 0;
                    setActiveZone('right');
                    triggerHaptic('gesture');
                    onGestureDetected('right');
                  } else if (centerMotion > 55) {
                    centerDwellRef.current += 1;
                    setActiveZone('center');
                    if (centerDwellRef.current > 14) {
                      lastTriggerRef.current = now + 900;
                      centerDwellRef.current = 0;
                      triggerHaptic('scan');
                      onGestureDetected('center-hold');
                    }
                  } else {
                    centerDwellRef.current = Math.max(0, centerDwellRef.current - 1);
                    setActiveZone(null);
                  }
                }
              }
              prevFrameRef.current = new Uint8ClampedArray(frame);
            }
          }
          rafId = requestAnimationFrame(analyze);
        };

        rafId = requestAnimationFrame(analyze);
      } catch (err) {
        setCameraError(err instanceof Error ? err.message : 'Camera permission denied.');
      }
    };

    startCamera();

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
      }
    };
  }, [enabled, onGestureDetected]);

  return (
    <div className="flex flex-col gap-2">
      <HapticButton
        haptic="confirm"
        onClick={onToggle}
        className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium border whitespace-nowrap ${
          enabled
            ? 'bg-cyan-600 text-white border-cyan-600'
            : 'bg-white text-slate-700 border-slate-300 hover:border-slate-400'
        }`}
      >
        {enabled ? <Camera className="w-3.5 h-3.5" /> : <CameraOff className="w-3.5 h-3.5" />}
        <span>{enabled ? labels.cameraOn : labels.cameraOff}</span>
      </HapticButton>

      {enabled && (
        <div className="rounded-lg border border-slate-200 bg-slate-900 p-2.5 text-white">
          {cameraError ? (
            <p className="text-xs text-amber-300">{cameraError}</p>
          ) : (
            <div className="flex items-center gap-3">
              <div className="relative w-24 h-18 rounded overflow-hidden border border-slate-700 shrink-0 bg-black">
                <video ref={videoRef} muted playsInline className="hidden" />
                <canvas ref={canvasRef} width={96} height={72} className="w-full h-full object-cover" />
                <div className="absolute inset-0 grid grid-cols-3 pointer-events-none">
                  <div
                    className={`border-r border-white/20 ${
                      activeZone === 'left' ? 'bg-cyan-400/35' : ''
                    }`}
                  />
                  <div
                    className={`border-r border-white/20 ${
                      activeZone === 'center' ? 'bg-emerald-400/35' : ''
                    }`}
                  />
                  <div className={activeZone === 'right' ? 'bg-cyan-400/35' : ''} />
                </div>
              </div>
              <p className="text-[11px] leading-relaxed text-slate-300">{labels.cameraGuide}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
