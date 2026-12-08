import { useEffect, useRef, type ReactNode } from "react";
import { Icon } from "./Icon";

/** A bottom sheet, the main overlay in the app. Closes on backdrop tap, Escape, or a downward swipe on the handle. */
export function Sheet({
  open,
  onClose,
  title,
  children,
  tall,
  actions,
}: {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  children: ReactNode;
  tall?: boolean;
  actions?: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const start = useRef<number | null>(null);

  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    // Move focus into the sheet (unless a field inside already took it), keep Tab inside, and give it back on close.
    const opener = document.activeElement as HTMLElement | null;
    const sheet = ref.current;
    if (sheet && !sheet.contains(document.activeElement)) sheet.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return closeRef.current();
      if (e.key !== "Tab" || !sheet) return;
      const items = [...sheet.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')].filter(
        (el) => !el.hasAttribute("disabled"),
      );
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === sheet)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    document.body.classList.add("sheet-open");
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.classList.remove("sheet-open");
      if (opener && document.contains(opener)) opener.focus({ preventScroll: true });
    };
  }, [open]);

  if (!open) return null;
  return (
    <div className="sheet-root" role="dialog" aria-modal="true" aria-label={typeof title === "string" ? title : undefined}>
      <div className="sheet-backdrop" onClick={onClose} />
      <div
        ref={ref}
        tabIndex={-1}
        className={"sheet" + (tall ? " sheet-tall" : "")}
        onTouchStart={(e) => {
          const t = e.target as HTMLElement;
          if (t.closest(".sheet-grip, .sheet-head")) start.current = e.touches[0].clientY;
        }}
        onTouchMove={(e) => {
          if (start.current === null || !ref.current) return;
          const dy = Math.max(0, e.touches[0].clientY - start.current);
          ref.current.style.transform = `translateY(${dy}px)`;
        }}
        onTouchEnd={(e) => {
          if (start.current === null || !ref.current) return;
          const dy = e.changedTouches[0].clientY - start.current;
          start.current = null;
          ref.current.style.transform = "";
          if (dy > 90) onClose();
        }}
      >
        <div className="sheet-grip" />
        {(title || actions) && (
          <div className="sheet-head">
            <div className="sheet-title">{title}</div>
            <div className="sheet-actions">
              {actions}
              <button className="icon-btn" onClick={onClose} aria-label="Close">
                <Icon name="close" />
              </button>
            </div>
          </div>
        )}
        <div className="sheet-body">{children}</div>
      </div>
    </div>
  );
}
