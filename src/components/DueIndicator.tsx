import { dueTone, type DueTone } from "@/lib/dashboard";
import { cn } from "@/lib/cn";

const DOT_CLASSES: Record<DueTone, string> = {
  danger: "bg-danger",
  warning: "bg-warning",
  neutral: "bg-text-muted",
};

const TEXT_CLASSES: Record<DueTone, string> = {
  danger: "text-danger",
  warning: "text-warning",
  neutral: "text-text-muted",
};

function label(days: number): string {
  if (days < 0) return `Venció hace ${Math.abs(days)}d`;
  if (days === 0) return "Hoy";
  if (days === 1) return "Mañana";
  return `${days}d`;
}

/** Tiny dot + text — deliberately not the full `Badge` pill, so it reads as
 * a quiet ambient signal on a card rather than another loud chip. */
export function DueIndicator({ days, className }: { days: number; className?: string }) {
  const tone = dueTone(days);
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-xs", className)}>
      <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", DOT_CLASSES[tone])} />
      <span className={TEXT_CLASSES[tone]}>{label(days)}</span>
    </span>
  );
}
