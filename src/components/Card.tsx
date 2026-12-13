import { motion, type HTMLMotionProps } from "framer-motion";
import { cn } from "@/lib/cn";

type CardProps = Omit<HTMLMotionProps<"div">, "ref">;

export function Card({ className, children, ...props }: CardProps) {
  return (
    <motion.div
      className={cn(
        "rounded-xl border border-bg-3 bg-bg-1 p-4",
        className,
      )}
      {...props}
    >
      {children}
    </motion.div>
  );
}
