/**
 * DPR-scaled HTML5 <canvas> sweep-bar waveform monitor reading directly
 * from SimulationRunner Float32Array ring buffers via requestAnimationFrame.
 */

import { useEffect, useRef } from 'react';
import { simRunner } from '../runtime/simulationRunner';

interface SweepCanvasProps {
  bufferKey: 'ecg' | 'art' | 'pleth' | 'capno' | 'paw' | 'flow' | 'volume';
  domain: 'monitor' | 'vent';
  label: string;
  unit: string;
  color: string;
  minVal: number;
  maxVal: number;
  gridLines?: number[];
  zeroLine?: boolean;
  rightHint?: string;
}

export function SweepCanvas({
  bufferKey,
  domain,
  label,
  unit,
  color,
  minVal,
  maxVal,
  gridLines,
  zeroLine = false,
  rightHint,
}: SweepCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    let width = 300;
    let height = 80;
    let dpr = Math.max(1, window.devicePixelRatio || 1);

    const resize = () => {
      const rect = container.getBoundingClientRect();
      width = Math.max(100, Math.floor(rect.width));
      height = Math.max(40, Math.floor(rect.height));
      dpr = Math.max(1, window.devicePixelRatio || 1);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(container);

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      ro.disconnect();
      return;
    }

    let rafId = 0;
    const range = Math.max(1e-6, maxVal - minVal);
    const padY = 6;

    const toY = (val: number) => {
      const norm = (val - minVal) / range;
      const clamped = Math.max(0, Math.min(1, norm));
      return height - padY - clamped * (height - padY * 2);
    };

    const draw = () => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      // Subtle background grid
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
      ctx.lineWidth = 1;
      const vCols = 8;
      ctx.beginPath();
      for (let i = 1; i < vCols; i++) {
        const x = Math.round((width * i) / vCols) + 0.5;
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
      }
      if (gridLines && gridLines.length > 0) {
        for (const gv of gridLines) {
          const y = Math.round(toY(gv)) + 0.5;
          ctx.moveTo(0, y);
          ctx.lineTo(width, y);
        }
      } else {
        const midY = Math.round(height / 2) + 0.5;
        ctx.moveTo(0, midY);
        ctx.lineTo(width, midY);
      }
      ctx.stroke();

      if (zeroLine && minVal < 0 && maxVal > 0) {
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
        ctx.beginPath();
        const zy = Math.round(toY(0)) + 0.5;
        ctx.moveTo(0, zy);
        ctx.lineTo(width, zy);
        ctx.stroke();
      }

      const b = simRunner.buffers;
      const arr = b[bufferKey];
      const len = arr.length;
      const head = domain === 'monitor' ? b.monitorHead : b.ventHead;
      const filled = domain === 'monitor' ? b.monitorFilled : b.ventFilled;
      const eraseSamples = Math.max(12, Math.floor(len * 0.032));

      if (filled > 1) {
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.75;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';

        const dx = width / (len - 1);

        // Render sweep trace with an erase gap ahead of write cursor `head`
        const drawSegment = (startIdx: number, endIdx: number) => {
          if (endIdx <= startIdx) return;
          ctx.beginPath();
          ctx.moveTo(startIdx * dx, toY(arr[startIdx]));
          for (let i = startIdx + 1; i <= endIdx; i++) {
            ctx.lineTo(i * dx, toY(arr[i]));
          }
          ctx.stroke();
        };

        if (filled < len) {
          // Filling first pass from left to right
          drawSegment(0, filled - 1);
        } else {
          // Full ring buffer sweep mode: draw behind cursor and ahead after erase gap
          const latestIdx = (head - 1 + len) % len;
          drawSegment(0, latestIdx);

          const resumeIdx = (head + eraseSamples) % len;
          if (resumeIdx > latestIdx) {
            drawSegment(resumeIdx, len - 1);
          }

          // Bright leading cursor dot
          const cx = latestIdx * dx;
          const cy = toY(arr[latestIdx]);
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(cx, cy, 2.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Subtle numeric scale marks along left edge
      ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = 'rgba(139, 153, 171, 0.7)';
      ctx.fillText(String(maxVal), 4, 11);
      ctx.fillText(String(minVal), 4, height - 3);

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [bufferKey, domain, color, minVal, maxVal, gridLines, zeroLine]);

  return (
    <div
      ref={containerRef}
      className="relative flex-1 min-h-0 w-full overflow-hidden border-b border-[#1a222d] last:border-b-0 bg-[#080b0f]"
    >
      <canvas ref={canvasRef} className="block w-full h-full" />
      <div className="pointer-events-none absolute top-1 left-12 flex items-baseline gap-1.5 text-[11px] leading-none">
        <span className="font-semibold tracking-wide" style={{ color }}>
          {label}
        </span>
        <span className="text-[10px] text-[#64748b]">{unit}</span>
      </div>
      {rightHint ? (
        <div className="pointer-events-none absolute top-1 right-2 text-[10px] font-mono tabular text-[#64748b]">
          {rightHint}
        </div>
      ) : null}
    </div>
  );
}
