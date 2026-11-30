import {
  useCallback,
  useRef,
  type CSSProperties,
  type PointerEvent,
  type ReactNode,
} from "react";

export type DragScrollAxis = "x" | "y" | "both";

interface DragScrollAreaProps {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  axis?: DragScrollAxis;
  role?: string;
  label?: string;
}

function isInteractiveTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(
    target.closest(
      "button, a, input, textarea, select, label, [data-no-drag-scroll]",
    ),
  );
}

/** Прокрутка перетаскиванием (ЛКМ / палец); нативные полосы прокрутки остаются. */
export function DragScrollArea({
  children,
  className = "",
  style,
  axis = "both",
  role,
  label,
}: DragScrollAreaProps) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef({
    active: false,
    moved: false,
    pointerId: -1,
    startX: 0,
    startY: 0,
    scrollLeft: 0,
    scrollTop: 0,
  });

  const endDrag = useCallback((el: HTMLDivElement) => {
    drag.current.active = false;
    drag.current.pointerId = -1;
    el.classList.remove("drag-scroll-grabbing");
  }, []);

  const onPointerDown = useCallback(
    (e: PointerEvent<HTMLDivElement>) => {
      if (e.pointerType === "touch" || !e.isPrimary || e.button !== 0) return;
      drag.current.moved = false;
      if (isInteractiveTarget(e.target)) return;
      const el = ref.current;
      if (!el) return;
      if (e.target instanceof Element) {
        e.target.setPointerCapture(e.pointerId);
        const row = e.target.closest<HTMLElement>("tr[tabindex]");
        if (row) {
          e.preventDefault();
          row.focus({preventScroll:true});
        }
      }
      drag.current = {
        active: true,
        moved: false,
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        scrollLeft: el.scrollLeft,
        scrollTop: el.scrollTop,
      };
    },
    [],
  );

  const onPointerMove = useCallback(
    (e: PointerEvent<HTMLDivElement>) => {
      if (!drag.current.active || drag.current.pointerId !== e.pointerId) return;
      const el = ref.current;
      if (!el) return;
      if (!(e.buttons & 1)) { endDrag(el); return; }
      const dx = e.clientX - drag.current.startX;
      const dy = e.clientY - drag.current.startY;
      if (!drag.current.moved) {
        const horizontal = axis !== "y" && el.scrollWidth > el.clientWidth && Math.abs(dx) > 4;
        const vertical = axis !== "x" && el.scrollHeight > el.clientHeight && Math.abs(dy) > 4;
        if (!horizontal && !vertical) return;
        drag.current.moved = true;
        el.classList.add("drag-scroll-grabbing");
        window.getSelection()?.removeAllRanges();
      }
      if (axis === "x" || axis === "both") {
        el.scrollLeft = drag.current.scrollLeft - dx;
      }
      if (axis === "y" || axis === "both") {
        el.scrollTop = drag.current.scrollTop - dy;
      }
    },
    [axis,endDrag],
  );

  const onPointerUp = useCallback(
    (e: PointerEvent<HTMLDivElement>) => {
      const el = ref.current;
      if (!el || drag.current.pointerId !== e.pointerId) return;
      if (el.hasPointerCapture(e.pointerId)) {
        el.releasePointerCapture(e.pointerId);
      }
      endDrag(el);
    },
    [endDrag],
  );

  const onPointerCancel = useCallback(
    (e: PointerEvent<HTMLDivElement>) => {
      const el = ref.current;
      if (!el) return;
      if (el.hasPointerCapture(e.pointerId)) {
        el.releasePointerCapture(e.pointerId);
      }
      endDrag(el);
    },
    [endDrag],
  );

  return (
    <div
      ref={ref}
      role={role}
      aria-label={label}
      tabIndex={label ? 0 : undefined}
      className={`drag-scroll-area cursor-grab overflow-auto scrollbar-thin ${className}`}
      style={style}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onLostPointerCapture={e => {
        if (e.pointerId === drag.current.pointerId) endDrag(e.currentTarget);
      }}
      onClickCapture={e => {
        if (drag.current.moved && e.detail > 0) {
          e.preventDefault(); e.stopPropagation(); drag.current.moved = false;
        }
      }}
    >
      {children}
    </div>
  );
}
