import { cn } from "@/lib/cn";
import type { Tone } from "@/lib/projectSummary";

export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn("rounded-card border border-bg-3 bg-bg-1 p-4", className)} {...props} />
  );
}

export function CardTitle({
  children,
  action,
}: {
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="mb-3 flex min-h-7 items-center justify-between gap-3">
      <h3 className="text-sm font-semibold text-text-primary">{children}</h3>
      {action}
    </div>
  );
}

const tones: Record<Tone, string> = {
  neutral: "text-text-primary",
  success: "text-success",
  warning: "text-warning",
  danger: "text-danger",
};

export function KpiCard({
  label,
  value,
  hint,
  tone = "neutral",
  children,
}: {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  tone?: Tone;
  children?: React.ReactNode;
}) {
  return (
    <Card>
      <p className="text-xs text-text-muted">{label}</p>
      <p className={cn("mt-1.5 text-2xl font-semibold tabular-nums", tones[tone])}>{value}</p>
      {hint && <p className="mt-1 text-xs text-text-muted">{hint}</p>}
      {children}
    </Card>
  );
}

export function EmptyState({
  title,
  action,
  className,
}: {
  title: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center gap-3 py-8 text-center", className)}>
      <p className="text-sm text-text-muted">{title}</p>
      {action}
    </div>
  );
}
