import { motion, type HTMLMotionProps } from "framer-motion";
import { cn } from "@/lib/cn";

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
      whileTap={{ scale: 0.96 }}
      transition={{ type: "spring", stiffness: 400, damping: 32 }}
      className={cn(
        "inline-flex cursor-pointer select-none items-center justify-center gap-2 whitespace-nowrap rounded-lg px-3.5 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50",
        variants[variant],
        className,
      )}
      {...props}
    />
  );
}
