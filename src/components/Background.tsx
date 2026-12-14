import { useEffect } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { cn } from "@/lib/cn";
import { toDisplayUrl } from "@/lib/platform";
import { useBackgroundStore } from "@/stores/backgroundStore";
import { usePrefsStore } from "@/stores/prefsStore";

/** The chosen wallpaper behind the glass, cross-fading on change. */
export function Background() {
  const selected = usePrefsStore((s) => s.prefs["ui.background"]);
  const { items, load } = useBackgroundStore();
  const image = items.find((b) => b.name === selected);

  useEffect(() => {
    const refresh = () => void load().catch(() => {});
    refresh();
    // Files may have been added or removed from Explorer meanwhile.
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [load]);

  return (
    <div className={cn("backdrop", image && "has-image")} aria-hidden>
      <AnimatePresence>
        {image && (
          <motion.img
            key={image.path}
            src={toDisplayUrl(image.path)}
            alt=""
            initial={{ opacity: 0, scale: 1.04 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
