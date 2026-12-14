import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
} from "recharts";
import { t } from "@/lib/i18n";
import { useLocale, useMoney } from "@/stores/prefsStore";
import type { Analytics } from "@/lib/types";

const axis = { tick: { fill: "var(--muted)", fontSize: 12 }, axisLine: false, tickLine: false };
// A faint wash behind the hovered group instead of the default grey block.
const cursor = { fill: "var(--text)", fillOpacity: 0.06, radius: 10 };
const motion = { animationDuration: 650, animationEasing: "ease-out" as const };

/** Vertical fade so bars read as light through glass. */
function Gradient({ id, color, flat }: { id: string; color: string; flat?: boolean }) {
  return (
    <linearGradient id={id} x1="0" y1="0" x2={flat ? "1" : "0"} y2={flat ? "0" : "1"}>
      <stop offset="0%" stopColor={color} stopOpacity={flat ? 0.55 : 1} />
      <stop offset="100%" stopColor={color} stopOpacity={flat ? 1 : 0.45} />
    </linearGradient>
  );
}

function GlassTooltip({ active, payload, label }: TooltipContentProps) {
  const money = useMoney();
  if (!active || !payload?.length) return null;
  return (
    <div className="glass-strong min-w-40 rounded-xl px-3 py-2.5 text-xs shadow-xl">
      <p className="mb-1.5 font-semibold">{label}</p>
      {payload.map((item) => (
        <p key={String(item.dataKey)} className="flex items-center gap-2 py-0.5">
          <span
            className="h-2 w-2 rounded-full"
            style={{
              background: item.dataKey === "collected" ? "var(--success)" : "var(--accent)",
            }}
          />
          <span className="text-text-secondary">{item.name}</span>
          <span className="ml-auto pl-4 font-semibold tabular-nums">
            {money(Number(item.value))}
          </span>
        </p>
      ))}
    </div>
  );
}

function useCompact() {
  const locale = useLocale();
  return (value: number) =>
    new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 }).format(value);
}

export function MonthlyRevenue({ data }: { data: Analytics["revenueByMonth"] }) {
  const locale = useLocale();
  const compact = useCompact();
  const rows = data.map((row) => ({
    ...row,
    label: new Date(`${row.month}-01T00:00:00`).toLocaleDateString(locale, {
      month: "short",
      year: "2-digit",
    }),
  }));

  return (
    <>
      <div className="mb-3 flex justify-end gap-4 text-xs text-text-secondary">
        {[
          [t("Facturado"), "bg-accent"],
          [t("Cobrado"), "bg-success"],
        ].map(([name, color]) => (
          <span key={name} className="flex items-center gap-1.5">
            <span className={`h-2 w-2 rounded-full ${color}`} />
            {name}
          </span>
        ))}
      </div>
      <ResponsiveContainer width="100%" height={240}>
        <BarChart data={rows} barGap={4} barCategoryGap="28%">
          <defs>
            <Gradient id="billed" color="var(--accent)" />
            <Gradient id="collected" color="var(--success)" />
          </defs>
          <CartesianGrid stroke="var(--line)" vertical={false} />
          <XAxis dataKey="label" tickMargin={8} {...axis} />
          <YAxis width={44} tickFormatter={compact} {...axis} />
          <Tooltip content={GlassTooltip} cursor={cursor} />
          {(["billed", "collected"] as const).map((key) => (
            <Bar
              key={key}
              dataKey={key}
              name={key === "billed" ? t("Facturado") : t("Cobrado")}
              fill={`url(#${key})`}
              maxBarSize={38}
              radius={[8, 8, 2, 2]}
              {...motion}
            />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </>
  );
}

export function ClientRevenue({ data }: { data: Analytics["revenueByClient"] }) {
  const money = useMoney();
  return (
    // One row per client, so a single bar never fills the whole card.
    <ResponsiveContainer width="100%" height={data.length * 40 + 8}>
      <BarChart data={data} layout="vertical" margin={{ right: 64 }}>
        <defs>
          <Gradient id="client" color="var(--accent)" flat />
        </defs>
        <XAxis type="number" hide />
        <YAxis type="category" dataKey="client" width={90} {...axis} />
        <Tooltip content={GlassTooltip} cursor={cursor} />
        <Bar
          dataKey="amount"
          name={t("Facturado")}
          fill="url(#client)"
          maxBarSize={18}
          radius={9}
          {...motion}
        >
          <LabelList
            dataKey="amount"
            position="right"
            formatter={(v) => money(Number(v))}
            fill="var(--text-2)"
            fontSize={12}
          />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
