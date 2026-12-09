import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Eraser, PenTool } from 'lucide-react';
import type { WhiteboardPoint, WhiteboardStroke } from '../types/study';

interface WhiteboardPanelProps {
  strokes: WhiteboardStroke[];
  onEmitStroke: (stroke: WhiteboardStroke) => void;
  onClearBoard: () => void;
}

const VIRTUAL_W = 1200;
const VIRTUAL_H = 700;

const COLORS = [
  { name: 'Ink', value: '#0F172A' },
  { name: 'Azure', value: '#0284C7' },
  { name: 'Emerald', value: '#059669' },
  { name: 'Coral', value: '#DC2626' },
];

export function WhiteboardPanel({
  strokes,
  onEmitStroke,
  onClearBoard,
}: WhiteboardPanelProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const currentPointsRef = useRef<WhiteboardPoint[]>([]);

  const [color, setColor] = useState('#0F172A');
  const [width, setWidth] = useState(3);

  const drawStroke = (ctx: CanvasRenderingContext2D, stroke: WhiteboardStroke) => {
    if (stroke.points.length === 0) return;
    ctx.strokeStyle = stroke.color;
    ctx.lineWidth = stroke.width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(stroke.points[0].x, stroke.points[0].y);
    for (let i = 1; i < stroke.points.length; i++) {
      ctx.lineTo(stroke.points[i].x, stroke.points[i].y);
    }
    if (stroke.points.length === 1) {
      ctx.lineTo(stroke.points[0].x + 0.1, stroke.points[0].y + 0.1);
    }
    ctx.stroke();
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, VIRTUAL_W, VIRTUAL_H);

    // Subtle study grid dots
    ctx.fillStyle = '#E2E8F0';
    for (let x = 30; x < VIRTUAL_W; x += 30) {
      for (let y = 30; y < VIRTUAL_H; y += 30) {
        ctx.fillRect(x, y, 1.5, 1.5);
      }
    }

    for (const stroke of strokes) {
      drawStroke(ctx, stroke);
    }
  }, [strokes]);

  const toVirtualPoint = (e: PointerEvent<HTMLCanvasElement>): WhiteboardPoint => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: Math.round(((e.clientX - rect.left) / rect.width) * VIRTUAL_W * 10) / 10,
      y: Math.round(((e.clientY - rect.top) / rect.height) * VIRTUAL_H * 10) / 10,
    };
  };

  const handlePointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    const pt = toVirtualPoint(e);
    currentPointsRef.current = [pt];

    const ctx = canvasRef.current?.getContext('2d');
    if (ctx) {
      drawStroke(ctx, { id: 'live', color, width, points: [pt] });
    }
  };

  const handlePointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const pt = toVirtualPoint(e);
    const pts = currentPointsRef.current;
    const prev = pts[pts.length - 1];
    pts.push(pt);

    const ctx = canvasRef.current?.getContext('2d');
    if (ctx && prev) {
      drawStroke(ctx, { id: 'live', color, width, points: [prev, pt] });
    }
  };

  const finishStroke = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    const pts = currentPointsRef.current;
    currentPointsRef.current = [];
    if (pts.length > 0) {
      onEmitStroke({
        id: `stk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
        color,
        width,
        points: pts.slice(0, 500),
      });
    }
  };

  return (
    <div className="p-4 flex flex-col gap-3 h-full">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
          <PenTool className="w-3.5 h-3.5 text-sky-600" />
          <span className="font-medium">Live Room Whiteboard</span>
          <span className="text-slate-400">·</span>
          <span className="text-slate-500 dark:text-slate-400">Synced across everyone in room</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
            {COLORS.map((c) => (
              <button
                key={c.value}
                type="button"
                onClick={() => setColor(c.value)}
                aria-label={`${c.name} pen`}
                className={`w-5 h-5 rounded-full transition-transform ${
                  color === c.value ? 'ring-2 ring-offset-2 ring-sky-500 scale-105' : ''
                }`}
                style={{ backgroundColor: c.value }}
              />
            ))}
          </div>

          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
            {[2, 4, 7].map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => setWidth(w)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                  width === w
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {w === 2 ? 'Fine' : w === 4 ? 'Medium' : 'Bold'}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onClearBoard}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <Eraser className="w-3.5 h-3.5" />
            Clear Board
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-[340px] rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-white">
        <canvas
          ref={canvasRef}
          width={VIRTUAL_W}
          height={VIRTUAL_H}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishStroke}
          onPointerCancel={finishStroke}
          className="w-full h-full object-contain touch-none cursor-crosshair block"
        />
      </div>
    </div>
  );
}
