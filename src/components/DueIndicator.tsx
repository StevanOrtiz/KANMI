import { cn } from "@/lib/cn";
import { relativeDays } from "@/lib/dates";

/** Dot and text for days left: red when past, amber under a week. */
export function DueIndicator({ days, className }: { days: number; className?: string }) {
  const [dot, text] =
    days < 0
      ? ["bg-danger", "text-danger"]
      : days < 7
        ? ["bg-warning", "text-warning"]
        : ["bg-success", "text-success"];
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1.5 text-xs", className)}>
      <span aria-hidden className={cn("h-1.5 w-1.5 rounded-full", dot)} />
      <span className={text}>{relativeDays(days)}</span>
    </span>
  );
}
