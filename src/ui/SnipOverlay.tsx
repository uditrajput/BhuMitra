import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

export interface SnipRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface SnipOverlayProps {
  active: boolean;
  onComplete: (rect: SnipRect) => void;
  onCancel: () => void;
}

/**
 * Windows Snipping Tool-style drag-to-capture region selector.
 */
export const SnipOverlay: React.FC<SnipOverlayProps> = ({
  active,
  onComplete,
  onCancel,
}) => {
  const [anchor, setAnchor] = useState<{ x: number; y: number } | null>(null);
  const [current, setCurrent] = useState<{ x: number; y: number } | null>(null);
  const [portalRoot, setPortalRoot] = useState<HTMLElement | null>(null);

  useEffect(() => {
    const host = document.getElementById('bhumeasure-shadow-host');
    const root = host?.shadowRoot?.lastElementChild;
    if (root instanceof HTMLElement) {
      setPortalRoot(root);
    }
  }, [active]);

  useEffect(() => {
    if (!active) {
      setAnchor(null);
      setCurrent(null);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [active, onCancel]);

  if (!active || !portalRoot) return null;

  const rect: SnipRect | null =
    anchor && current
      ? {
          left: Math.min(anchor.x, current.x),
          top: Math.min(anchor.y, current.y),
          width: Math.abs(current.x - anchor.x),
          height: Math.abs(current.y - anchor.y),
        }
      : null;

  return createPortal(
    <div
      style={{
        position: 'fixed',
        inset: '0px',
        zIndex: 2147483647,
        cursor: 'crosshair',
      }}
      className="select-none bg-slate-950/35"
      onMouseDown={(e) => {
        if (e.button !== 0) return;
        setAnchor({ x: e.clientX, y: e.clientY });
        setCurrent({ x: e.clientX, y: e.clientY });
      }}
      onMouseMove={(e) => {
        if (!anchor) return;
        setCurrent({ x: e.clientX, y: e.clientY });
      }}
      onMouseUp={() => {
        if (rect && rect.width >= 10 && rect.height >= 10) {
          onComplete(rect);
        } else {
          onCancel();
        }
        setAnchor(null);
        setCurrent(null);
      }}
    >
      <div className="pointer-events-none fixed left-1/2 top-4 -translate-x-1/2 rounded-full border border-slate-700 bg-slate-900/95 px-3 py-1 text-xs font-medium text-slate-100 shadow-lg">
        Drag to capture map region • Press <kbd className="rounded bg-slate-700 px-1">Esc</kbd> to cancel
      </div>

      {rect && (
        <div
          style={{
            position: 'fixed',
            left: `${rect.left}px`,
            top: `${rect.top}px`,
            width: `${rect.width}px`,
            height: `${rect.height}px`,
          }}
          className="pointer-events-none border-2 border-sky-400 bg-sky-400/10 shadow-[0_0_0_9999px_rgba(2,6,23,0.45)]"
        >
          <span className="absolute -bottom-6 left-0 rounded bg-slate-900 px-1.5 py-0.5 text-[10px] font-semibold text-sky-300">
            {Math.round(rect.width)} × {Math.round(rect.height)} px
          </span>
        </div>
      )}
    </div>,
    portalRoot
  );
};
