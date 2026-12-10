import clsx from "clsx";
import { useEffect, useId, useRef, type ButtonHTMLAttributes, type ReactNode } from "react";

export function Button({
  variant = "default",
  className,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "default" | "primary" | "ghost" | "danger";
}) {
  return (
    <button className={clsx("btn", variant === "primary" && "btn-primary", variant === "ghost" && "btn-ghost", variant === "danger" && "btn-danger", className)} {...props}>
      {children}
    </button>
  );
}

export function Card({ className, children, role }: { className?: string; children: ReactNode; role?: string }) {
  return <div className={clsx("card p-4", className)} role={role}>{children}</div>;
}

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="flex items-center gap-2 text-sm" style={{ color: "var(--muted)" }} role="status" aria-live="polite">
      <span className="h-3 w-3 animate-spin rounded-full border-2 border-[var(--accent)] border-t-transparent" />
      {label}
    </div>
  );
}

export function EmptyState({ icon, title, hint, action }: { icon?: ReactNode; title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 px-6 py-14 text-center">
      {icon && <div className="text-3xl" aria-hidden="true">{icon}</div>}
      <h3 className="font-semibold">{title}</h3>
      {hint && <p className="max-w-md text-sm" style={{ color: "var(--muted)" }}>{hint}</p>}
      {action}
    </div>
  );
}

export function Badge({ children, tone = "default" }: { children: ReactNode; tone?: "default" | "ember" | "good" | "warn" | "bad" }) {
  return <span className={clsx("chip", tone === "ember" && "border-counsel-ember/50 text-counsel-glow", tone === "good" && "border-counsel-good/50 text-counsel-good", tone === "warn" && "border-counsel-warn/50 text-counsel-warn", tone === "bad" && "border-counsel-bad/50 text-counsel-bad")}>{children}</span>;
}

export function ProgressBar({ value, label }: { value: number; label?: string }) {
  const clamped = Math.max(0, Math.min(100, value));
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-3)]" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(clamped)} aria-label={label}>
      <div className="h-full rounded-full bg-[var(--accent)] transition-[width]" style={{ width: `${clamped}%` }} />
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  const id = useId();
  return (
    <label className="block space-y-1" htmlFor={id}>
      <span className="label">{label}</span>
      {typeof children === "object" && children && "props" in (children as object)
        ? <span className="block">{children}</span>
        : children}
      {hint && <span className="block text-xs" style={{ color: "var(--muted)" }}>{hint}</span>}
    </label>
  );
}

export function Modal({
  open,
  title,
  description,
  onClose,
  children,
  footer,
  width = "md",
}: {
  open: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  width?: "sm" | "md" | "lg";
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key === "Tab" && ref.current) {
        const focusable = Array.from(ref.current.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'));
        if (!focusable.length) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    setTimeout(() => ref.current?.querySelector<HTMLElement>("button, input, select, textarea")?.focus(), 0);
    return () => {
      document.removeEventListener("keydown", onKey);
      previous?.focus();
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <>
      <div className="scrim" onClick={onClose} aria-hidden="true" />
      <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6" role="presentation">
        <div
          ref={ref}
          role="dialog"
          aria-modal="true"
          aria-label={title}
          className={clsx("panel w-full overflow-hidden shadow-panel animate-rise", width === "sm" && "max-w-sm", width === "md" && "max-w-xl", width === "lg" && "max-w-4xl")}
        >
          <div className="flex items-start justify-between gap-4 border-b px-5 py-4" style={{ borderColor: "var(--line)" }}>
            <div>
              <h2 className="text-lg font-semibold">{title}</h2>
              {description && <p className="mt-1 text-sm" style={{ color: "var(--muted)" }}>{description}</p>}
            </div>
            <Button variant="ghost" onClick={onClose} aria-label="Close dialog">✕</Button>
          </div>
          <div className="max-h-[65vh] overflow-y-auto px-5 py-4">{children}</div>
          {footer && <div className="flex flex-wrap justify-end gap-2 border-t px-5 py-3" style={{ borderColor: "var(--line)" }}>{footer}</div>}
        </div>
      </div>
    </>
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = "Confirm",
  danger = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal
      open={open}
      title={title}
      onClose={onCancel}
      width="sm"
      footer={
        <>
          <Button onClick={onCancel}>Cancel</Button>
          <Button variant={danger ? "danger" : "primary"} onClick={onConfirm}>{confirmLabel}</Button>
        </>
      }
    >
      <p className="text-sm" style={{ color: "var(--muted)" }}>{message}</p>
    </Modal>
  );
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: Array<{ value: T; label: string }>; onChange: (value: T) => void; label: string }) {
  return (
    <div className="inline-flex flex-wrap gap-1 rounded-lg border p-1" style={{ borderColor: "var(--line)" }} role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          onClick={() => onChange(option.value)}
          aria-pressed={value === option.value}
          className={clsx("rounded-md px-3 py-1.5 text-sm transition", value === option.value ? "text-black" : "hover:bg-[var(--surface-3)]")}
          style={value === option.value ? { background: "var(--accent)" } : { color: "var(--muted)" }}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function Skeleton({ lines = 3 }: { lines?: number }) {
  return (
    <div className="space-y-2" aria-hidden="true">
      {Array.from({ length: lines }).map((_, index) => (
        <div key={index} className="h-3 animate-pulse rounded bg-[var(--surface-3)]" style={{ width: `${95 - index * 12}%` }} />
      ))}
    </div>
  );
}
