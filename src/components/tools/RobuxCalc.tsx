import { useState } from "react";
import { Card, CardTitle } from "@/components/ui/Card";
import { Field, TextInput } from "@/components/ui/Field";
import { t } from "@/lib/i18n";
import {
  DEFAULT_RATE,
  DEFAULT_SHARE,
  priceForUsd,
  robuxEarned,
  robuxToUsd,
  usdToRobux,
} from "@/lib/robux";

const KEY = "kanmi-robux-settings";

function loadSettings(): { rate: string; share: string } {
  try {
    return {
      rate: String(DEFAULT_RATE),
      share: String(DEFAULT_SHARE * 100),
      ...(JSON.parse(localStorage.getItem(KEY) ?? "{}") as object),
    };
  } catch {
    return { rate: String(DEFAULT_RATE), share: String(DEFAULT_SHARE * 100) };
  }
}

const usd = (n: number) =>
  new Intl.NumberFormat(undefined, { style: "currency", currency: "USD" }).format(n);
const robux = (n: number) => `${n.toLocaleString()} R$`;

function Result({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-bg-3 bg-bg-2 px-4 py-3">
      <p className="text-xs text-text-secondary">{label}</p>
      <p className="text-xl font-semibold">{value}</p>
    </div>
  );
}

export function RobuxCalc() {
  const [settings, setSettings] = useState(loadSettings);
  const [price, setPrice] = useState("500");
  const [target, setTarget] = useState("35");
  const rate = Number(settings.rate) || 0;
  const share = (Number(settings.share) || 0) / 100;

  function change(key: "rate" | "share", value: string) {
    const next = { ...settings, [key]: value };
    setSettings(next);
    localStorage.setItem(KEY, JSON.stringify(next));
  }

  const earned = robuxEarned(Number(price), share);
  return (
    <div className="flex flex-col gap-4">
      <Card className="flex flex-col gap-3">
        <CardTitle>{t("Tasas")}</CardTitle>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("USD por Robux (DevEx)")}>
            <TextInput
              inputMode="decimal"
              value={settings.rate}
              onChange={(e) => change("rate", e.target.value)}
            />
          </Field>
          <Field label={t("Lo que te queda de cada venta (%)")}>
            <TextInput
              inputMode="decimal"
              value={settings.share}
              onChange={(e) => change("share", e.target.value)}
            />
          </Field>
        </div>
        <p className="text-xs text-text-muted">
          {t("Roblox puede cambiar estas cifras: revísalas en su sitio y ajústalas aquí.")}
        </p>
      </Card>
      <Card className="flex flex-col gap-3">
        <CardTitle>{t("Si vendes algo en Robux")}</CardTitle>
        <Field label={t("Precio en Robux")}>
          <TextInput inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Result label={t("Te llegan")} value={robux(earned)} />
          <Result label={t("Equivale a")} value={usd(robuxToUsd(earned, rate))} />
        </div>
      </Card>
      <Card className="flex flex-col gap-3">
        <CardTitle>{t("Si quieres ganar una cantidad")}</CardTitle>
        <Field label={t("Quiero cobrar (USD)")}>
          <TextInput
            inputMode="decimal"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Result
            label={t("Precio a poner (con la comisión)")}
            value={robux(priceForUsd(Number(target), rate, share))}
          />
          <Result
            label={t("Robux que necesitas juntar")}
            value={robux(usdToRobux(Number(target), rate))}
          />
        </div>
      </Card>
    </div>
  );
}
