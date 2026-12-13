import { useEffect, useState } from "react";

/** Re-renders the calling component every `intervalMs`, returning the
 * current time — used to keep "vencido hace Xh" counters live. */
export function useNow(intervalMs = 60_000): Date {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);

  return now;
}
