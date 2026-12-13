import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/** clsx + tailwind-merge: without the merge step, a base class like
 * `w-full` and a caller-supplied override like `w-40` are both valid
 * Tailwind utilities with equal specificity, so which one wins depends on
 * their order in the generated stylesheet — not on the order they're
 * concatenated here. twMerge resolves that correctly (last one wins). */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
