import { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Card } from "@/components/Card";
import { Button } from "@/components/Button";
import { Select } from "@/components/Field";
import { useProjectsStore } from "@/stores/projectsStore";
import { api } from "@/lib/api";

const DURATIONS = [15, 25, 45, 60];
const RADIUS = 90;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

function formatTime(seconds: number) {
  const m = Math.floor(seconds / 60)
    .toString()
    .padStart(2, "0");
  const s = Math.floor(seconds % 60)
    .toString()
    .padStart(2, "0");
  return `${m}:${s}`;
}

export function FocusPage() {
  const { projects, fetchAll } = useProjectsStore();
  const [projectId, setProjectId] = useState<string>("");
  const [durationMin, setDurationMin] = useState(25);
  const [remaining, setRemaining] = useState(25 * 60);
  const [running, setRunning] = useState(false);
  const [completed, setCompleted] = useState(false);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const activeProjects = useMemo(() => projects.filter((p) => p.status !== "completed"), [projects]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  useEffect(() => {
    if (!running) return;
    intervalRef.current = setInterval(() => {
      setRemaining((r) => {
        if (r <= 1) {
          clearInterval(intervalRef.current!);
          setRunning(false);
          setCompleted(true);
          api.reminders.completeFocusSession();
          return 0;
        }
        return r - 1;
      });
    }, 1000);
    return () => clearInterval(intervalRef.current!);
  }, [running]);

  function changeDuration(min: number) {
    setDurationMin(min);
    setRemaining(min * 60);
    setRunning(false);
    setCompleted(false);
  }

  function start() {
    if (remaining === 0) setRemaining(durationMin * 60);
    setCompleted(false);
    setRunning(true);
  }

  function pause() {
    setRunning(false);
  }

  function reset() {
    setRunning(false);
    setCompleted(false);
    setRemaining(durationMin * 60);
  }

  const progress = 1 - remaining / (durationMin * 60);
  const activeProject = activeProjects.find((p) => p.id === projectId);

  return (
    <div className="flex h-full flex-col items-center gap-6 p-6">
      <h2 className="self-start text-lg font-semibold text-text-primary">Modo Enfoque</h2>

      <Card className="flex w-full max-w-md flex-col items-center gap-6 py-10">
        <div className="flex w-full flex-col gap-3 px-6">
          <Select value={projectId} onChange={(e) => setProjectId(e.target.value)}>
            <option value="">Sin proyecto asignado</option>
            {activeProjects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>

          <div className="flex gap-2">
            {DURATIONS.map((d) => (
              <button
                key={d}
                onClick={() => changeDuration(d)}
                disabled={running}
                className={`flex-1 rounded-lg border px-2 py-1.5 text-xs font-medium transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 ${
                  durationMin === d
                    ? "border-accent bg-accent-muted text-text-primary"
                    : "border-bg-3 bg-bg-2 text-text-secondary hover:border-bg-4"
                }`}
              >
                {d}m
              </button>
            ))}
          </div>
        </div>

        <div className="relative flex h-56 w-56 items-center justify-center">
          <svg viewBox="0 0 200 200" className="h-full w-full -rotate-90">
            <circle cx="100" cy="100" r={RADIUS} fill="none" stroke="#2a2c30" strokeWidth="10" />
            <motion.circle
              cx="100"
              cy="100"
              r={RADIUS}
              fill="none"
              stroke={completed ? "#22c55e" : "#7c5cff"}
              strokeWidth="10"
              strokeLinecap="round"
              strokeDasharray={CIRCUMFERENCE}
              animate={{ strokeDashoffset: CIRCUMFERENCE * (1 - progress) }}
              transition={{ duration: 0.5, ease: "linear" }}
            />
          </svg>
          <div className="absolute flex flex-col items-center">
            <span className="text-4xl font-semibold tabular-nums text-text-primary">
              {formatTime(remaining)}
            </span>
            {activeProject && (
              <span className="mt-1 max-w-[160px] truncate text-xs text-text-muted">
                {activeProject.name}
              </span>
            )}
            {completed && <span className="mt-1 text-xs text-success">¡Sesión terminada! 🎉</span>}
          </div>
        </div>

        <div className="flex gap-2">
          {!running ? (
            <Button variant="primary" onClick={start}>
              {remaining === durationMin * 60 ? "Empezar" : "Continuar"}
            </Button>
          ) : (
            <Button variant="secondary" onClick={pause}>
              Pausar
            </Button>
          )}
          <Button variant="ghost" onClick={reset}>
            Reiniciar
          </Button>
        </div>
      </Card>

      <p className="max-w-md text-center text-xs text-text-muted">
        Al terminar la sesión suena la misma alerta persistente de los recordatorios — tenés que
        reconocerla para que pare.
      </p>
    </div>
  );
}
