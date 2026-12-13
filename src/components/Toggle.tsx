import { motion } from "framer-motion";
import { cn } from "@/lib/cn";

export function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full p-0.5 transition-colors",
        checked ? "bg-accent" : "bg-bg-3",
      )}
    >
      <motion.span
        layout
        transition={{ type: "spring", stiffness: 500, damping: 32 }}
        className="h-5 w-5 rounded-full bg-white shadow"
        style={{ marginLeft: checked ? "auto" : 0 }}
      />
      {label && <span className="sr-only">{label}</span>}
    </button>
  );
}
