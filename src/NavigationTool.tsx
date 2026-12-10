import { useRef } from 'react';
import { Hand, ZoomIn } from 'lucide-react';
import type { Stage } from './stage';
import { Tip } from './ui';

export function NavigationTool({
  tool,
  stage,
}: {
  tool: 'pan' | 'zoom';
  stage: Stage;
}) {
  const last = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const label = tool === 'pan' ? '平移视图' : '缩放视图';
  return (
    <Tip label={label + ' · 拖动'} side="left" passive>
      <button
        className="icon-button nav-drag"
        aria-label={label}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          last.current = { x: e.clientX, y: e.clientY, moved: false };
        }}
        onPointerMove={(e) => {
          const p = last.current;
          if (!p || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
          const dx = e.clientX - p.x,
            dy = e.clientY - p.y;
          if (tool === 'pan') stage.panBy(dx, dy);
          else stage.zoomBy(Math.exp(-dy / 120));
          last.current = {
            x: e.clientX,
            y: e.clientY,
            moved: p.moved || !!(dx || dy),
          };
        }}
        onClick={() => {
          if (tool === 'zoom' && !last.current?.moved) stage.zoomBy(1.2);
          last.current = null;
        }}
        onKeyDown={(e) => {
          if (tool !== 'pan') return;
          const move: Record<string, [number, number]> = {
            ArrowLeft: [-20, 0],
            ArrowRight: [20, 0],
            ArrowUp: [0, -20],
            ArrowDown: [0, 20],
          };
          if (!move[e.key]) return;
          e.preventDefault();
          e.stopPropagation();
          stage.panBy(...move[e.key]);
        }}
      >
        {tool === 'pan' ? <Hand size={15} /> : <ZoomIn size={15} />}
      </button>
    </Tip>
  );
}
