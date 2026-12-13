import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";

const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

/** The splash stays up this long past the audio's actual end, not just
 * until it ends. */
const EXTRA_MS_AFTER_AUDIO = 2000;
/** Used only if the audio's duration never becomes known (blocked autoplay,
 * failed load, etc.) — the splash must not wait forever in that case. */
const FALLBACK_TOTAL_MS = 8000;

/** Plays every time the app is shown — first launch, and every time it's
 * reopened after being closed (window hidden to tray, then brought back via
 * tray/shortcut/second-launch — see `show_and_announce` in
 * src-tauri/src/lib.rs, which emits "app:shown" on each of those). No
 * once-per-process flag: this is meant to replay on every open, not just
 * the first. */
export function BootSplash() {
  const [visible, setVisible] = useState(true);
  const [playCount, setPlayCount] = useState(0);
  const audioRef = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    if (!isTauri) return;
    let unlisten: (() => void) | undefined;
    import("@tauri-apps/api/event").then(({ listen }) => {
      listen("app:shown", () => {
        setPlayCount((n) => n + 1);
        setVisible(true);
      }).then((fn) => {
        unlisten = fn;
      });
    });
    return () => unlisten?.();
  }, []);

  useEffect(() => {
    if (!visible) return;

    let closeTimer: ReturnType<typeof setTimeout> | null = null;
    let closed = false;
    const closeNow = () => {
      if (closed) return;
      closed = true;
      if (closeTimer) clearTimeout(closeTimer);
      setVisible(false);
    };

    // WebView2 can block autoplay-with-sound in some configurations, or
    // "ended" might never fire — this makes sure the splash never gets
    // stuck open. Cleared once the audio actually ends.
    const fallbackTimer = setTimeout(closeNow, FALLBACK_TOTAL_MS);

    const audio = audioRef.current;
    if (!audio) return closeNow;

    // Wait for the real "ended" event rather than pre-computing from
    // `duration` — `duration` can be a StrictMode-stale read (dev double-
    // invoke reuses the same <audio> whose "loadedmetadata" already fired
    // on a previous mount, so a second listener never sees it). Deferring
    // the +2s timer until playback truly ends sidesteps that entirely.
    const onEnded = () => {
      clearTimeout(fallbackTimer);
      closeTimer = setTimeout(closeNow, EXTRA_MS_AFTER_AUDIO);
    };
    audio.addEventListener("ended", onEnded);
    audio.currentTime = 0;
    audio.play().catch(() => {});

    return () => {
      audio.removeEventListener("ended", onEnded);
      clearTimeout(fallbackTimer);
      if (closeTimer) clearTimeout(closeTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, playCount]);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          className="fixed inset-0 z-[200] flex items-center justify-center bg-bg-0"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.5 }}
        >
          <audio ref={audioRef} src="/audio/boot.mp3" />

          <div className="relative flex flex-col items-center gap-6">
            <div className="relative h-40 w-40">
              {[0, 1, 2].map((i) => (
                <motion.span
                  key={i}
                  className="absolute inset-0 rounded-full border border-accent/40"
                  initial={{ scale: 0.4, opacity: 0 }}
                  animate={{ scale: 1, opacity: [0, 0.7, 0] }}
                  transition={{
                    duration: 2.2,
                    repeat: Infinity,
                    delay: i * 0.7,
                    ease: "easeOut",
                  }}
                />
              ))}
              <motion.span
                className="absolute inset-0 m-auto h-3 w-3 rounded-full bg-accent"
                animate={{ boxShadow: ["0 0 0px #7c5cff", "0 0 24px #7c5cff", "0 0 0px #7c5cff"] }}
                transition={{ duration: 2.2, repeat: Infinity, ease: "easeInOut" }}
              />
              <svg viewBox="0 0 160 160" className="absolute inset-0 h-full w-full -rotate-90">
                <motion.circle
                  cx="80"
                  cy="80"
                  r="70"
                  fill="none"
                  stroke="#7c5cff"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeDasharray="8 10"
                  animate={{ rotate: 360 }}
                  transition={{ duration: 6, repeat: Infinity, ease: "linear" }}
                  style={{ transformOrigin: "80px 80px" }}
                />
              </svg>
            </div>

            <motion.div
              className="flex flex-col items-center gap-1"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.4, duration: 0.6 }}
            >
              <p className="text-sm font-semibold uppercase tracking-[0.35em] text-text-primary">
                Commission Suite
              </p>
              <motion.p
                className="text-[10px] uppercase tracking-[0.3em] text-text-muted"
                animate={{ opacity: [0.4, 1, 0.4] }}
                transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut" }}
              >
                Iniciando
              </motion.p>
            </motion.div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
