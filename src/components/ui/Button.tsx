import { motion, type HTMLMotionProps } from "framer-motion";
import { cn } from "@/lib/cn";
import { press } from "@/lib/motion";

type Variant = "primary" | "secondary" | "ghost" | "danger";

const variants: Record<Variant, string> = {
  primary: "bg-accent text-white hover:bg-accent-hover",
  secondary: "bg-bg-2 border border-bg-3 text-text-primary hover:border-bg-4",
  ghost: "text-text-secondary hover:bg-bg-2 hover:text-text-primary",
  danger: "bg-danger text-black hover:opacity-90",
};

export function Button({
  variant = "secondary",
  className,
  type = "button",
  ...props
}: Omit<HTMLMotionProps<"button">, "ref"> & { variant?: Variant }) {
  return (
    <motion.button
      type={type}
      // Lift and settle, after "polite-seahorse-89" by Amikas (uiverse.io, MIT).
      whileHover={{ y: -1 }}
      whileTap={{ scale: 0.98, y: 0 }}
      transition={press}
      className={cn(
        "inline-flex cursor-pointer select-none items-center justify-center gap-2 whitespace-nowrap rounded-lg px-3.5 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50",
        variants[variant],
        className,
      )}
      {...props}
    />
  );
}
