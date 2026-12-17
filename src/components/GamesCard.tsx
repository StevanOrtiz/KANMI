import { Badge } from "@/components/ui/Badge";
import { Card, CardTitle } from "@/components/ui/Card";
import { api } from "@/lib/api";
import { t } from "@/lib/i18n";
import { useAsync } from "@/lib/useAsync";
import { useNavStore } from "@/stores/navStore";
import { useProjectsStore } from "@/stores/projectsStore";

/** Games that need attention: open bugs first, then unfinished publish checks. */
export function GamesCard() {
  const version = useProjectsStore((s) => s.version);
  const games = useAsync(() => api.games.list(), [version]);
  const list = (games.data ?? [])
    .filter((g) => g.openBugs > 0 || g.checksDone < g.checksTotal)
    .sort((a, b) => b.openBugs - a.openBugs || a.name.localeCompare(b.name));
  if (list.length === 0) return null;
  return (
    <Card>
      <CardTitle>{t("Tus juegos")}</CardTitle>
      <ul className="flex flex-col">
        {list.map((g) => (
          <li key={g.id}>
            <button
              type="button"
              onClick={() => useNavStore.getState().openGame(g.id)}
              className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg px-2 py-2 text-left hover:bg-bg-3"
            >
              <span className="min-w-0 truncate text-sm font-medium">{g.name}</span>
              <span className="flex shrink-0 items-center gap-2">
                {g.openBugs > 0 && (
                  <Badge tone="danger">{t("{0} bugs abiertos", g.openBugs)}</Badge>
                )}
                {g.checksDone < g.checksTotal && (
                  <Badge tone="neutral">{t("Publicar {0}/{1}", g.checksDone, g.checksTotal)}</Badge>
                )}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Card>
  );
}
