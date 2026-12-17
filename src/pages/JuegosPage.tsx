import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import { useNavStore } from "@/stores/navStore";
import { AssetsTab } from "@/components/games/AssetsTab";
import { ItemsTab, type ItemKind } from "@/components/games/ItemsTab";
import { StudioTab } from "@/components/games/StudioTab";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field, Segmented, TextArea, TextInput } from "@/components/ui/Field";
import { ConfirmDialog, Modal } from "@/components/ui/Overlay";
import { api } from "@/lib/api";
import { t } from "@/lib/i18n";
import { soft } from "@/lib/motion";
import type { Game } from "@/lib/types";
import { useAsync } from "@/lib/useAsync";

type Tab = "studio" | ItemKind;

const TABS: { value: Tab; label: string }[] = [
  { value: "studio", label: "Studio" },
  { value: "system", label: "Sistemas" },
  { value: "bug", label: "Bugs" },
  { value: "idea", label: "Ideas" },
  { value: "asset", label: "Assets" },
  { value: "release", label: "Versiones" },
  { value: "check", label: "Publicar" },
];

function GameEditor({
  game,
  onClose,
  onSaved,
}: {
  game: Game | null;
  onClose: () => void;
  onSaved: (game: Game) => void;
}) {
  const [name, setName] = useState(game?.name ?? "");
  const [placeId, setPlaceId] = useState(game?.placeId ?? "");
  const [notes, setNotes] = useState(game?.notes ?? "");
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    try {
      onSaved(
        await api.games.save({ id: game?.id ?? null, name, placeId: placeId || null, notes }),
      );
      onClose();
    } catch {
      /* the failed command already showed a toast */
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open onClose={onClose} label={game ? t("Editar juego") : t("Nuevo juego")}>
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <h3 className="text-base font-semibold">{game ? t("Editar juego") : t("Nuevo juego")}</h3>
        <Field label={t("Nombre")}>
          <TextInput value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </Field>
        <Field label={t("Place ID (para elegir el lugar correcto en Studio)")}>
          <TextInput
            value={placeId}
            inputMode="numeric"
            onChange={(e) => setPlaceId(e.target.value)}
            placeholder="83172652744161"
          />
        </Field>
        <Field label={t("Notas")}>
          <TextArea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            {t("Cancelar")}
          </Button>
          <Button variant="primary" type="submit" disabled={busy}>
            {t("Guardar")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export default function JuegosPage() {
  const [version, setVersion] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [editing, setEditing] = useState<Game | null | "new">(null);
  const [removing, setRemoving] = useState(false);
  const [tab, setTab] = useState<Tab>("studio");
  const refresh = () => setVersion((v) => v + 1);
  const requested = useNavStore((s) => s.gameId);
  useEffect(() => {
    if (requested) {
      setSelected(requested);
      setTab("bug");
      useNavStore.setState({ gameId: null });
    }
  }, [requested]);

  const games = useAsync(() => api.games.list(), [version]);
  const list = games.data ?? [];
  const game = list.find((g) => g.id === selected) ?? list[0];
  const items = useAsync(
    () => (game ? api.games.items(game.id) : Promise.resolve([])),
    [game?.id, version],
  );

  return (
    <div className="flex max-w-4xl flex-col gap-4 p-6">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">{t("Juegos")}</h2>
        <Button variant="primary" onClick={() => setEditing("new")}>
          {t("Nuevo juego")}
        </Button>
      </div>

      {!games.loading && list.length === 0 && (
        <Card className="flex flex-col items-center gap-3 py-10 text-center">
          <p className="text-sm text-text-secondary">
            {t(
              "Aquí vive todo lo de tus juegos: sistemas, bugs, versiones y la revisión de Studio.",
            )}
          </p>
          <Button variant="primary" onClick={() => setEditing("new")}>
            {t("Agregar mi primer juego")}
          </Button>
        </Card>
      )}

      {list.length > 1 && (
        <Segmented
          value={game?.id ?? ""}
          options={list.map((g) => ({ value: g.id, label: g.name }))}
          onChange={setSelected}
        />
      )}

      {game && (
        <motion.div
          key={game.id}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={soft}
          className="flex flex-col gap-4"
        >
          <Card className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate text-base font-semibold">{game.name}</p>
              <p className="text-xs text-text-secondary">
                {game.placeId ? `Place ${game.placeId}` : t("Sin Place ID")}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={game.openBugs ? "warning" : "success"}>
                {t("{0} bugs abiertos", game.openBugs)}
              </Badge>
              <Badge tone={game.checksDone === game.checksTotal ? "success" : "neutral"}>
                {t("Publicar {0}/{1}", game.checksDone, game.checksTotal)}
              </Badge>
              <Button variant="ghost" onClick={() => setEditing(game)}>
                {t("Editar")}
              </Button>
              <Button variant="ghost" onClick={() => setRemoving(true)}>
                {t("Borrar")}
              </Button>
            </div>
          </Card>

          <Segmented value={tab} options={TABS} onChange={setTab} />

          {tab === "studio" ? (
            <StudioTab
              key={game.id}
              game={game}
              items={items.data ?? []}
              onLinked={refresh}
              onChanged={refresh}
              onOpenReleases={() => setTab("release")}
            />
          ) : tab === "asset" ? (
            <AssetsTab key={game.id} game={game} items={items.data ?? []} onChanged={refresh} />
          ) : (
            <ItemsTab
              key={`${game.id}-${tab}`}
              game={game}
              kind={tab}
              items={items.data ?? []}
              onChanged={refresh}
            />
          )}
        </motion.div>
      )}

      {editing && (
        <GameEditor
          game={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={(saved) => {
            setSelected(saved.id);
            refresh();
          }}
        />
      )}
      <ConfirmDialog
        open={removing}
        title={t("¿Borrar este juego?")}
        body={t("Se borran también sus sistemas, bugs, notas y escaneos. No se puede deshacer.")}
        confirmLabel={t("Borrar")}
        onClose={() => setRemoving(false)}
        onConfirm={async () => {
          if (!game) return;
          await api.games.remove(game.id);
          setSelected(null);
          refresh();
        }}
      />
    </div>
  );
}
