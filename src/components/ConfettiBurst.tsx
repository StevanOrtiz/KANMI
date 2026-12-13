import { motion } from "framer-motion";

const COLORS = ["#7c5cff", "#22c55e", "#f59e0b", "#f5f5f5", "#9179ff"];

/** Small hand-rolled confetti burst (no extra dependency) — a handful of
 * dots springing out from the center and fading, fired once when a
 * checklist reaches 100%. */
export function ConfettiBurst() {
  const pieces = Array.from({ length: 18 }, (_, i) => {
    const angle = (i / 18) * Math.PI * 2;
    const distance = 60 + Math.random() * 40;
    return {
      id: i,
      x: Math.cos(angle) * distance,
      y: Math.sin(angle) * distance,
      color: COLORS[i % COLORS.length],
      size: 5 + Math.random() * 4,
    };
  });

  return (
    <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
      {pieces.map((p) => (
        <motion.span
          key={p.id}
          className="absolute rounded-sm"
          style={{ width: p.size, height: p.size, backgroundColor: p.color }}
          initial={{ x: 0, y: 0, opacity: 1, rotate: 0 }}
          animate={{ x: p.x, y: p.y, opacity: 0, rotate: 180 }}
          transition={{ duration: 0.8, ease: "easeOut" }}
        />
      ))}
    </div>
  );
}
