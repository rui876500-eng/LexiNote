import React, { useCallback, useEffect, useRef, useState } from 'react';

interface ResizableDividerProps {
  onResize: (deltaX: number) => void;
  onResizeEnd?: () => void;
  ariaLabel: string;
}

export const ResizableDivider: React.FC<ResizableDividerProps> = ({
  onResize,
  onResizeEnd,
  ariaLabel,
}) => {
  const [dragging, setDragging] = useState(false);
  const lastXRef = useRef(0);

  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    lastXRef.current = e.clientX;
    setDragging(true);
  }, []);

  useEffect(() => {
    if (!dragging) return;

    const handleMouseMove = (e: MouseEvent) => {
      const deltaX = e.clientX - lastXRef.current;
      if (deltaX !== 0) {
        lastXRef.current = e.clientX;
        onResize(deltaX);
      }
    };

    const handleMouseUp = () => {
      setDragging(false);
      onResizeEnd?.();
    };

    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);

    return () => {
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [dragging, onResize, onResizeEnd]);

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={ariaLabel}
      onMouseDown={handleMouseDown}
      className="group relative w-1 shrink-0 cursor-col-resize select-none"
      style={{ backgroundColor: 'transparent' }}
    >
      <div
        className="absolute inset-y-0 left-0 w-px transition-all duration-150"
        style={{
          backgroundColor: dragging ? 'var(--accent)' : 'var(--border-subtle)',
          width: dragging ? '2px' : '1px',
        }}
      />
      <div
        className="absolute inset-y-0 -left-1 w-2.5 opacity-0 transition-opacity duration-150 group-hover:opacity-100"
        style={{
          backgroundColor: dragging ? 'transparent' : 'var(--accent-soft)',
        }}
      />
    </div>
  );
};
