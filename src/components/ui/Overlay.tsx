import { t } from "@/lib/i18n";
/** Modal, side drawer, confirmation dialog and dropdown menu. */
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";
import { fromPointer, soft } from "@/lib/motion";

/** Escape closes only the topmost overlay. */
const stack: symbol[] = [];

export function useEscape(active: boolean, onEscape: () => void) {
  const handler = useRef(onEscape);
  handler.current = onEscape;
  useEffect(() => {
    if (!active) return;
    const token = Symbol();
    stack.push(token);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && stack.at(-1) === token) {
        e.stopImmediatePropagation();
        handler.current();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      stack.splice(stack.indexOf(token), 1);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [active]);
}

export const overlayOpen = () => stack.length > 0;

function Shade({
  onClose,
  className,
  children,
}: {
  onClose: () => void;
  className: string;
  children: React.ReactNode;
}) {
  return (
    <motion.div
      className={cn("no-print fixed inset-0 flex", className)}
      initial="closed"
      animate="open"
      exit="closed"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <motion.div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-black/45"
        variants={{
          closed: { opacity: 0, backdropFilter: "blur(0px)" },
          open: { opacity: 1, backdropFilter: "blur(6px)" },
        }}
        transition={soft}
      />
      {children}
    </motion.div>
  );
}

export function Modal({
  open,
  onClose,
  label,
  children,
  className,
}: {
  open: boolean;
  onClose: () => void;
  label: string;
  children: React.ReactNode;
  className?: string;
}) {
  useEscape(open, onClose);
  // Portals keep overlays above cards that move on hover.
  return createPortal(
    <AnimatePresence>
      {open && (
        <Shade onClose={onClose} className="z-50 items-center justify-center p-4">
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={label}
            className={cn(
              "glass-strong relative max-h-[85vh] w-[420px] max-w-full overflow-y-auto p-6",
              className,
            )}
            // Grows out of whatever was clicked, and goes back into it.
            variants={{
              closed: { ...fromPointer(), scale: 0.6, opacity: 0 },
              open: { x: 0, y: 0, scale: 1, opacity: 1 },
            }}
            transition={soft}
          >
            {children}
          </motion.div>
        </Shade>
      )}
    </AnimatePresence>,
    document.body,
  );
}

export function Drawer({
  open,
  onClose,
  label,
  children,
}: {
  open: boolean;
  onClose: () => void;
  label: string;
  children: React.ReactNode;
}) {
  useEscape(open, onClose);
  return createPortal(
    <AnimatePresence>
      {open && (
        <Shade onClose={onClose} className="z-40 justify-end">
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={label}
            className="glass-strong relative flex h-full w-[480px] max-w-full flex-col rounded-r-none"
            style={{ originX: 1, originY: 0.5 }}
            variants={{
              closed: { x: "100%", scale: 0.96 },
              open: { x: 0, scale: 1 },
            }}
            transition={soft}
          >
            {children}
          </motion.div>
        </Shade>
      )}
    </AnimatePresence>,
    document.body,
  );
}

export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  body: string;
  confirmLabel: string;
  onConfirm: () => void | Promise<void>;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  async function confirm() {
    setBusy(true);
    try {
      await onConfirm();
      onClose();
    } catch {
      /* the failed command already showed a toast */
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal open={open} onClose={onClose} label={title}>
      <h3 className="text-base font-semibold">{title}</h3>
      <p className="mt-2 text-sm text-text-secondary">{body}</p>
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose} autoFocus>
          {t("Cancelar")}
        </Button>
        <Button variant="danger" onClick={confirm} disabled={busy}>
          {confirmLabel}
        </Button>
      </div>
    </Modal>
  );
}

export interface MenuItem {
  label: string;
  onSelect: () => void;
  danger?: boolean;
}

export function Menu({
  trigger,
  label,
  items,
  className,
}: {
  trigger: React.ReactNode;
  label: string;
  items: MenuItem[];
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEscape(open, () => setOpen(false));
  useEffect(() => {
    if (!open) return;
    const outside = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("mousedown", outside);
    return () => window.removeEventListener("mousedown", outside);
  }, [open]);

  return (
    <div ref={root} className={cn("relative inline-block", className)}>
      <button
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((o) => !o);
        }}
        className="cursor-pointer rounded-lg"
      >
        {trigger}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            role="menu"
            className="glass-strong absolute right-0 z-30 mt-1 min-w-44 rounded-xl p-1"
            style={{ originX: 1, originY: 0 }}
            initial={{ opacity: 0, scale: 0.6, y: -6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.8, y: -4 }}
            transition={soft}
          >
            {items.map((item) => (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                onClick={(e) => {
                  e.stopPropagation();
                  setOpen(false);
                  item.onSelect();
                }}
                className={cn(
                  "block w-full cursor-pointer rounded-lg px-3 py-2 text-left text-sm hover:bg-bg-3",
                  item.danger ? "text-danger" : "text-text-primary",
                )}
              >
                {item.label}
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
