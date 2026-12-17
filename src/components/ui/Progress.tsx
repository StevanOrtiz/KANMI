import { motion } from "framer-motion";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";

/**
 * Liquid-glass progress bar: a frosted groove with a lit, rounded fill.
 * `value` is 0–100; leave it out when the length of the work is unknown.
 */
export function Progress({
  value,
  label,
  detail,
  size = "md",
  showText = true,
  className,
}: {
  value?: number | null;
  label: string;
  detail?: string;
  size?: "sm" | "md";
  showText?: boolean;
  className?: string;
}) {
  const known = typeof value === "number";
  const percent = known ? Math.min(100, Math.max(0, value)) : 0;
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={known ? Math.round(percent) : undefined}
        aria-busy={!known || percent < 100}
        className={cn("glass-track relative overflow-hidden", size === "sm" ? "h-1.5" : "h-2.5")}
      >
        {known ? (
          <motion.span
            className="glass-fill absolute inset-y-0 left-0"
            initial={false}
            animate={{ width: `${percent}%` }}
            transition={{ type: "spring", stiffness: 140, damping: 24, mass: 0.8 }}
          />
        ) : (
          <span className="glass-fill glass-fill-flow absolute inset-y-0 w-2/5" />
        )}
      </div>
      {showText && (detail || known) && (
        <p className="flex justify-between gap-3 text-xs text-text-muted">
          <span className="truncate">{detail ?? ""}</span>
          {known && <span className="tabular-nums">{Math.round(percent)}%</span>}
        </p>
      )}
    </div>
  );
}

/** Indeterminate bar with a title, for work whose length is unknown. */
export function Busy({ title }: { title: string }) {
  return <Progress label={title} detail={`${title}…`} />;
}

export const progressText = (done: number, total: number) => t("{0} de {1}", done, total);
