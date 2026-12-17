import { animate, motion, useMotionValue, useTransform } from "framer-motion";
import { useEffect } from "react";

/** A number that rolls to its new value instead of jumping. */
export function AnimatedNumber({
  value,
  format,
}: {
  value: number;
  format: (n: number) => string;
}) {
  const current = useMotionValue(value);
  const text = useTransform(current, format);

  useEffect(() => {
    if (document.documentElement.dataset.motion === "off") {
      current.set(value);
      return;
    }
    const run = animate(current, value, { duration: 0.9, ease: [0.22, 1, 0.36, 1] });
    return run.stop;
  }, [value, current]);

  return <motion.span>{text}</motion.span>;
}
