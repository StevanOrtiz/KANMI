import { cn } from "@/lib/cn";

type Tone = "neutral" | "danger" | "warning" | "success" | "accent";

const toneClasses: Record<Tone, string> = {
  neutral: "bg-bg-3 text-text-secondary",
  danger: "bg-danger-muted text-danger",
  warning: "bg-warning-muted text-warning",
  success: "bg-success-muted text-success",
  accent: "bg-accent-muted text-accent",
};

export function Badge({
  tone = "neutral",
  className,
  children,
}: {
  tone?: Tone;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium",
        toneClasses[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
