import { t } from "@/lib/i18n";
import { useId } from "react";
import { motion } from "framer-motion";
import { cn } from "@/lib/cn";

const field =
  "w-full rounded-lg border border-bg-3 bg-bg-2 px-3 py-2 text-sm text-text-primary placeholder:text-text-muted transition-colors focus:border-accent";

/** Label wrapping its control, with the field error underneath. */
export function Field({
  label,
  error,
  className,
  children,
}: {
  label: string;
  error?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={className}>
      <label className="block">
        <span className="mb-1.5 block text-xs font-medium text-text-secondary">{label}</span>
        {children}
      </label>
      {error && (
        <p role="alert" className="mt-1 text-xs text-danger">
          {t(error)}
        </p>
      )}
    </div>
  );
}

export function TextInput({ className, ...props }: React.ComponentProps<"input">) {
  return <input {...props} className={cn(field, className)} />;
}

export function TextArea({ className, ...props }: React.ComponentProps<"textarea">) {
  return <textarea {...props} className={cn(field, "resize-none", className)} />;
}

export function Select({ className, ...props }: React.ComponentProps<"select">) {
  return <select {...props} className={cn(field, "cursor-pointer", className)} />;
}

export function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn(
        "flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full p-0.5 transition-colors",
        checked ? "justify-end bg-accent" : "justify-start bg-bg-4",
      )}
    >
      <motion.span layout className="h-5 w-5 rounded-full bg-white shadow" />
    </button>
  );
}

/** Row of mutually exclusive options. */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  const pill = useId();
  return (
    <div className="inline-flex flex-wrap gap-0.5 rounded-lg border border-bg-3 bg-bg-2 p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "relative cursor-pointer rounded-md px-3 py-1.5 text-xs font-medium",
            value === o.value ? "text-white" : "text-text-muted hover:text-text-primary",
          )}
        >
          {value === o.value && (
            <motion.span
              layoutId={pill}
              className="glass-pill-accent absolute inset-0 rounded-md"
            />
          )}
          <span className="relative">{t(o.label)}</span>
        </button>
      ))}
    </div>
  );
}
