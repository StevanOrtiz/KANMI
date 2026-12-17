import { AnimatePresence, motion } from "framer-motion";
import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field, Select, TextArea, TextInput } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Overlay";
import { api } from "@/lib/api";
import { publishVerdict, sortItems } from "@/lib/gameRules";
import { t } from "@/lib/i18n";
import { soft } from "@/lib/motion";
import type { Game, GameItem } from "@/lib/types";
import { toast } from "@/stores/toastStore";

export type ItemKind = "system" | "bug" | "idea" | "release" | "check" | "asset";

const COPY: Record<ItemKind, { add: string; empty: string; title: string; body: string }> = {
  system: {
    add: "Nombre del sistema",
    empty: "Mapea los sistemas del juego: qué hace cada uno y dónde vive.",
    title: "Sistemas",
    body: "Qué hace, scripts y remotes que usa",
  },
  bug: {
    add: "Qué falla",
    empty: "Sin bugs anotados.",
    title: "Bugs",
    body: "Cómo reproducirlo",
  },
  idea: {
    add: "Idea o nota",
    empty: "Aquí van las ideas para después.",
    title: "Ideas",
    body: "Detalles",
  },
  release: {
    add: "Versión (por ejemplo v1.2 Fuego)",
    empty: "Todavía no escribiste notas de versión.",
    title: "Versiones",
    body: "Qué cambia para los jugadores",
  },
  asset: {
    add: "Nombre del asset",
    empty: "Registra aquí los assets que subiste a Roblox, con su ID.",
    title: "Assets",
    body: "Archivo de origen o notas",
  },
  check: {
    add: "Otro punto antes de publicar",
    empty: "",
    title: "Publicar",
    body: "Notas",
  },
};

const SEVERITY: Record<string, { label: string; tone: "danger" | "warning" | "neutral" }> = {
  high: { label: "Alta", tone: "danger" },
  medium: { label: "Media", tone: "warning" },
  low: { label: "Baja", tone: "neutral" },
};

const hasCheckbox = (kind: ItemKind) => kind === "bug" || kind === "idea" || kind === "check";

function Editor({
  game,
  kind,
  item,
  onClose,
  onSaved,
}: {
  game: Game;
  kind: ItemKind;
  item: GameItem | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [title, setTitle] = useState(item?.title ?? "");
  const [body, setBody] = useState(item?.body ?? "");
  const [severity, setSeverity] = useState(item?.severity ?? "medium");
  const [assetId, setAssetId] = useState(item?.assetId ?? "");
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    try {
      await api.games.saveItem({
        id: item?.id ?? null,
        gameId: game.id,
        kind,
        title,
        body,
        status: item?.status ?? "open",
        severity,
        assetId,
      });
      onSaved();
      onClose();
    } catch {
      /* the failed command already showed a toast */
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open onClose={onClose} label={t(COPY[kind].title)}>
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <Field label={t(COPY[kind].add)}>
          <TextInput value={title} onChange={(e) => setTitle(e.target.value)} autoFocus />
        </Field>
        <Field label={t(COPY[kind].body)}>
          <TextArea rows={5} value={body} onChange={(e) => setBody(e.target.value)} />
        </Field>
        {kind === "asset" && (
          <Field label={t("Asset ID")}>
            <TextInput
              value={assetId}
              inputMode="numeric"
              onChange={(e) => setAssetId(e.target.value)}
            />
          </Field>
        )}
        {kind === "bug" && (
          <Field label={t("Gravedad")}>
            <Select value={severity} onChange={(e) => setSeverity(e.target.value)}>
              {Object.entries(SEVERITY).map(([value, { label }]) => (
                <option key={value} value={value}>
                  {t(label)}
                </option>
              ))}
            </Select>
          </Field>
        )}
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

function Row({
  item,
  kind,
  onEdit,
  onChanged,
}: {
  item: GameItem;
  kind: ItemKind;
  onEdit: () => void;
  onChanged: () => void;
}) {
  const done = item.status === "done";
  const severity = SEVERITY[item.severity];
  const base = {
    gameId: item.gameId,
    kind: item.kind,
    title: item.title,
    body: item.body,
    severity: item.severity,
    assetId: item.assetId,
  };

  return (
    <motion.li
      layout
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.97 }}
      transition={soft}
      className="flex items-start gap-3 rounded-lg px-2 py-2 hover:bg-bg-2"
    >
      {hasCheckbox(kind) && (
        <input
          type="checkbox"
          checked={done}
          aria-label={item.title}
          className="mt-1 h-4 w-4 cursor-pointer accent-[var(--accent)]"
          onChange={() =>
            void api.games
              .saveItem({ ...base, id: item.id, status: done ? "open" : "done" })
              .then(onChanged)
          }
        />
      )}
      <div className="min-w-0 flex-1">
        <p className={done ? "text-sm text-text-muted line-through" : "text-sm font-medium"}>
          {kind === "check" ? t(item.title) : item.title}
        </p>
        {kind === "asset" && item.assetId && (
          <p className="mt-0.5 font-mono text-xs text-text-secondary">
            rbxassetid://{item.assetId}
          </p>
        )}
        {item.body && (
          <p className="mt-0.5 whitespace-pre-wrap text-xs text-text-secondary">{item.body}</p>
        )}
      </div>
      {kind === "bug" && severity && !done && (
        <Badge tone={severity.tone}>{t(severity.label)}</Badge>
      )}
      {kind === "asset" && item.assetId && (
        <Button
          variant="ghost"
          className="px-2 py-1 text-xs"
          onClick={() =>
            void navigator.clipboard
              .writeText(`rbxassetid://${item.assetId}`)
              .then(() => toast.success(t("ID copiado")))
          }
        >
          {t("Copiar ID")}
        </Button>
      )}
      {kind === "release" && (
        <Button
          variant="ghost"
          className="px-2 py-1 text-xs"
          onClick={() =>
            void navigator.clipboard
              .writeText(item.body ? `${item.title}\n\n${item.body}` : item.title)
              .then(() => toast.success(t("Notas copiadas")))
          }
        >
          {t("Copiar")}
        </Button>
      )}
      <Button variant="ghost" className="px-2 py-1 text-xs" onClick={onEdit}>
        {t("Editar")}
      </Button>
      <Button
        variant="ghost"
        className="px-2 py-1 text-xs"
        aria-label={`${t("Borrar")} ${item.title}`}
        onClick={() => void api.games.removeItem(item.id).then(onChanged)}
      >
        ✕
      </Button>
    </motion.li>
  );
}

export function ItemsTab({
  game,
  kind,
  items,
  onChanged,
}: {
  game: Game;
  kind: ItemKind;
  items: GameItem[];
  onChanged: () => void;
}) {
  const [title, setTitle] = useState("");
  const [assetId, setAssetId] = useState("");
  const [editing, setEditing] = useState<GameItem | null>(null);
  const mine = sortItems(items.filter((i) => i.kind === kind));
  const verdict = publishVerdict(items);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    try {
      await api.games.saveItem({
        id: null,
        gameId: game.id,
        kind,
        title,
        body: "",
        status: "open",
        severity: "medium",
        assetId,
      });
      setTitle("");
      setAssetId("");
      onChanged();
    } catch {
      /* the failed command already showed a toast */
    }
  }

  return (
    <Card className="flex flex-col gap-3">
      {kind === "check" && (
        <div role="status" className="flex items-center justify-between gap-3">
          <p className="text-sm font-medium">
            {verdict.ready
              ? t("Todo listo para publicar")
              : t("Faltan {0} puntos antes de publicar", verdict.total - verdict.done)}
          </p>
          <Badge tone={verdict.ready ? "success" : "warning"}>
            {verdict.done}/{verdict.total}
          </Badge>
        </div>
      )}
      <form onSubmit={(e) => void add(e)} className="flex gap-2">
        <TextInput
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={t(COPY[kind].add)}
          aria-label={t(COPY[kind].add)}
        />
        {kind === "asset" && (
          <TextInput
            value={assetId}
            inputMode="numeric"
            onChange={(e) => setAssetId(e.target.value)}
            placeholder={t("Asset ID")}
            aria-label={t("Asset ID")}
            className="max-w-48"
          />
        )}
        <Button type="submit" variant="primary">
          {t("Agregar")}
        </Button>
      </form>
      {mine.length === 0 ? (
        <p className="py-6 text-center text-sm text-text-muted">{t(COPY[kind].empty)}</p>
      ) : (
        <ul className="flex flex-col">
          <AnimatePresence initial={false}>
            {mine.map((item) => (
              <Row
                key={item.id}
                item={item}
                kind={kind}
                onEdit={() => setEditing(item)}
                onChanged={onChanged}
              />
            ))}
          </AnimatePresence>
        </ul>
      )}
      {editing && (
        <Editor
          game={game}
          kind={kind}
          item={editing}
          onClose={() => setEditing(null)}
          onSaved={onChanged}
        />
      )}
    </Card>
  );
}
