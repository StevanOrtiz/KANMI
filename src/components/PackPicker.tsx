import { motion } from "framer-motion";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import { PACKS, PACK_PREFIX, packHours, packLeafCount } from "@/lib/packs";

/** Kind of commission: picks the detailed checklist the project starts with. */
export function PackPicker({
  value,
  onChange,
}: {
  /** Pack id without the prefix, or "" for the default steps. */
  value: string;
  onChange: (id: string) => void;
}) {
  const options = [{ id: "", label: t("Genérico"), detail: t("7 pasos") }].concat(
    PACKS.map((pack) => ({
      id: PACK_PREFIX + pack.id,
      label: t(pack.es),
      detail: t("{0} tareas · ~{1} h", packLeafCount(pack), packHours(pack)),
    })),
  );
  return (
    <div role="radiogroup" aria-label={t("Tipo de encargo")} className="grid grid-cols-2 gap-2">
      {options.map((option) => {
        const selected = value === option.id;
        return (
          <button
            key={option.id || "default"}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(option.id)}
            className={cn(
              "relative cursor-pointer rounded-lg border px-3 py-2 text-left transition-colors",
              selected ? "border-accent" : "border-bg-3 hover:border-bg-4",
            )}
          >
            {selected && (
              <motion.span
                layoutId="pack-pill"
                className="absolute inset-0 rounded-lg bg-accent/15"
                transition={{ type: "spring", stiffness: 420, damping: 36 }}
              />
            )}
            <span className="relative block text-sm font-medium">{option.label}</span>
            <span className="relative block text-xs text-text-muted">{option.detail}</span>
          </button>
        );
      })}
    </div>
  );
}
