import { AnimatePresence, motion } from "framer-motion";
import { Button } from "@/components/ui/Button";
import { Card, CardTitle, EmptyState } from "@/components/ui/Card";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { remainingHours } from "@/lib/checklist";
import { t } from "@/lib/i18n";
import { nextActions, type NextAction, type NextKind } from "@/lib/next";
import { soft } from "@/lib/motion";
import type { ChecklistItem, Project } from "@/lib/types";
import { useFocusStore } from "@/stores/focusStore";
import { useNavStore } from "@/stores/navStore";
import { useProjectsStore } from "@/stores/projectsStore";

const DOT: Record<NextKind, string> = {
  payment: "bg-warning",
  balance: "bg-warning",
  step: "bg-accent",
  update: "bg-text-muted",
  deliver: "bg-success",
};

function Buttons({ action, hero }: { action: NextAction; hero?: boolean }) {
  const { openProject } = useNavStore.getState();
  const { markClientUpdateSent, refresh } = useProjectsStore.getState();
  switch (action.kind) {
    case "step":
      return (
        <>
          <Button
            variant={hero ? "primary" : "secondary"}
            onClick={() => {
              const focus = useFocusStore.getState();
              focus.select(action.project.id, action.stepId);
              focus.start();
              useNavStore.getState().go({ section: "enfoque" });
            }}
          >
            {t("Empezar")}
          </Button>
          <Button onClick={() => void api.checklist.toggle(action.stepId!).then(refresh)}>
            {t("Marcar hecho")}
          </Button>
        </>
      );
    case "update":
      return (
        <Button
          variant={hero ? "primary" : "secondary"}
          onClick={() => void markClientUpdateSent(action.project.id)}
        >
          {t("Envié update")}
        </Button>
      );
    default:
      return (
        <Button
          variant={hero ? "primary" : "secondary"}
          onClick={() => openProject(action.project.id)}
        >
          {t("Abrir")}
        </Button>
      );
  }
}

/** The one thing to do now, and what comes after it. */
export function NowCard({
  projects,
  steps,
  loaded,
}: {
  projects: Project[];
  steps: ChecklistItem[];
  loaded: boolean;
}) {
  const { openProject, openEditor } = useNavStore.getState();
  const actions = nextActions(projects, steps);
  const [hero, ...rest] = actions;
  const open = projects.filter((p) => p.status !== "completed" && p.status !== "delivered");
  const hours = open.reduce(
    (sum, p) => sum + (remainingHours(steps.filter((s) => s.projectId === p.id)) ?? 0),
    0,
  );

  return (
    <Card>
      <CardTitle
        action={
          hours > 0 && (
            <span className="text-xs text-text-muted">
              {t("~{0} h de trabajo abierto", Math.round(hours))}
            </span>
          )
        }
      >
        {t("Ahora")}
      </CardTitle>
      {!hero ? (
        <EmptyState
          title={loaded ? t("Nada urgente. Todo al día.") : t("Cargando...")}
          action={
            loaded && projects.length === 0 ? (
              <Button variant="primary" onClick={() => openEditor("new")}>
                {t("Crear el primer proyecto")}
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="flex flex-col gap-3">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.div
              key={hero.key}
              layout
              initial={{ opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12, scale: 0.98 }}
              transition={soft}
              className="rounded-xl border border-accent/30 bg-accent/10 p-4"
            >
              <button
                type="button"
                onClick={() => openProject(hero.project.id)}
                className="block w-full cursor-pointer text-left"
              >
                <span className="block text-xs text-text-muted">{hero.project.name}</span>
                <span className="mt-0.5 block text-lg font-semibold">{hero.title}</span>
                <span
                  className={cn(
                    "mt-1 block text-sm",
                    hero.tight ? "text-warning" : "text-text-secondary",
                  )}
                >
                  {hero.why}
                  {hero.hours != null && ` · ~${hero.hours} h`}
                </span>
              </button>
              <div className="mt-3 flex gap-2">
                <Buttons action={hero} hero />
              </div>
            </motion.div>
          </AnimatePresence>

          {rest.length > 0 && (
            <ul className="flex flex-col gap-1.5">
              <AnimatePresence initial={false}>
                {rest.slice(0, 6).map((action, i) => (
                  <motion.li
                    key={action.key}
                    layout="position"
                    initial={{ opacity: 0, x: -8 }}
                    animate={{ opacity: 1, x: 0, transition: { ...soft, delay: i * 0.04 } }}
                    exit={{ opacity: 0, x: 8 }}
                    className="flex flex-wrap items-center gap-3 rounded-lg bg-bg-2 px-3 py-2"
                  >
                    <span className={cn("h-2 w-2 shrink-0 rounded-full", DOT[action.kind])} />
                    <button
                      type="button"
                      onClick={() => openProject(action.project.id)}
                      className="min-w-0 flex-1 cursor-pointer text-left"
                    >
                      <span className="block truncate text-sm font-medium">{action.title}</span>
                      <span className="block truncate text-xs text-text-muted">
                        {action.project.name} · {action.why}
                      </span>
                    </button>
                    <Buttons action={action} />
                  </motion.li>
                ))}
              </AnimatePresence>
            </ul>
          )}
        </div>
      )}
    </Card>
  );
}
