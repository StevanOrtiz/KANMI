import { useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card, CardTitle } from "@/components/ui/Card";
import { TextInput } from "@/components/ui/Field";
import { formats, paletteFromPixels, parseColor, toHex, type Rgb } from "@/lib/colors";
import { t } from "@/lib/i18n";
import { toast } from "@/stores/toastStore";

const copy = (text: string) =>
  void navigator.clipboard.writeText(text).then(() => toast.success(t("Copiado: {0}", text)));

function Swatch({ color, onPick }: { color: Rgb; onPick: (c: Rgb) => void }) {
  const hex = toHex(color);
  return (
    <button
      type="button"
      aria-label={hex}
      onClick={() => onPick(color)}
      className="flex cursor-pointer flex-col items-center gap-1"
    >
      <span className="h-12 w-12 rounded-xl border border-bg-4" style={{ background: hex }} />
      <span className="font-mono text-xs text-text-secondary">{hex}</span>
    </button>
  );
}

export function ColorTools() {
  const [text, setText] = useState("#FF8000");
  const [palette, setPalette] = useState<Rgb[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const color = parseColor(text);

  async function fromImage(file: File) {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 200 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) return;
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    setPalette(paletteFromPixels(context.getImageData(0, 0, canvas.width, canvas.height).data, 6));
  }

  return (
    <div className="flex flex-col gap-4">
      <Card className="flex flex-col gap-3">
        <CardTitle>{t("Convertir un color")}</CardTitle>
        <div className="flex items-center gap-3">
          <input
            type="color"
            aria-label={t("Elegir color")}
            value={color ? toHex(color).toLowerCase() : "#000000"}
            onChange={(e) => setText(e.target.value)}
            className="h-10 w-14 cursor-pointer rounded-lg border border-bg-3 bg-bg-2"
          />
          <TextInput
            aria-label={t("Color")}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="#FF8000 · rgb(255, 128, 0) · Color3.fromRGB(255, 128, 0)"
          />
        </div>
        {color ? (
          <ul className="flex flex-col">
            {formats(color).map((f) => (
              <li key={f.label} className="flex items-center justify-between gap-3 py-1.5 text-sm">
                <span className="w-36 shrink-0 text-xs text-text-secondary">{f.label}</span>
                <span className="min-w-0 flex-1 truncate font-mono">{f.value}</span>
                <Button variant="ghost" className="px-2 py-1 text-xs" onClick={() => copy(f.value)}>
                  {t("Copiar")}
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p role="alert" className="text-sm text-danger">
            {t("No entiendo ese color. Prueba con #FF8000 o Color3.fromRGB(255, 128, 0).")}
          </p>
        )}
      </Card>
      <Card className="flex flex-col gap-3">
        <CardTitle
          action={<Button onClick={() => input.current?.click()}>{t("Elegir imagen")}</Button>}
        >
          {t("Paleta desde una imagen")}
        </CardTitle>
        <input
          ref={input}
          type="file"
          accept="image/*"
          hidden
          aria-label={t("Imagen para la paleta")}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file)
              void fromImage(file).catch(() => toast.error(t("No se pudo leer la imagen.")));
          }}
        />
        {palette.length > 0 ? (
          <div className="flex flex-wrap gap-4">
            {palette.map((c) => (
              <Swatch key={toHex(c)} color={c} onPick={(picked) => setText(toHex(picked))} />
            ))}
          </div>
        ) : (
          <p className="text-sm text-text-muted">
            {t("Saca los colores dominantes de una referencia. Toca uno para convertirlo.")}
          </p>
        )}
      </Card>
    </div>
  );
}
