import { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card } from "@/components/Card";
import { TextInput, Label } from "@/components/Field";
import { api } from "@/lib/api";
import { SIZE_LABELS, STATUS_LABELS } from "@/lib/constants";
import type {
  ClientRevenue,
  DeliveryTimeStats,
  MonthlyRevenue,
  ProjectDistribution,
  ProjectStatus,
} from "@/lib/types";

const money = new Intl.NumberFormat("es-MX", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const COLORS = ["#7c5cff", "#9179ff", "#22c55e", "#f59e0b", "#3f4247", "#a8abb1"];

function ChartCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card>
      <h3 className="mb-3 text-sm font-semibold text-text-primary">{title}</h3>
      {children}
    </Card>
  );
}

function EmptyState() {
  return <p className="py-12 text-center text-sm text-text-muted">Sin datos en este rango.</p>;
}

export function AnaliticasPage() {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [loading, setLoading] = useState(true);

  const [revenue, setRevenue] = useState<MonthlyRevenue[]>([]);
  const [distribution, setDistribution] = useState<ProjectDistribution | null>(null);
  const [delivery, setDelivery] = useState<DeliveryTimeStats | null>(null);
  const [clients, setClients] = useState<ClientRevenue[]>([]);

  useEffect(() => {
    const fromArg = from || null;
    const toArg = to || null;
    setLoading(true);
    Promise.all([
      api.analytics.revenueByMonth(fromArg, toArg),
      api.analytics.projectDistribution(fromArg, toArg),
      api.analytics.deliveryTimeStats(fromArg, toArg),
      api.analytics.revenueByClient(fromArg, toArg),
    ]).then(([revenue, distribution, delivery, clients]) => {
      setRevenue(revenue);
      setDistribution(distribution);
      setDelivery(delivery);
      setClients(clients);
      setLoading(false);
    });
  }, [from, to]);

  const totalRevenue = revenue.reduce((sum, r) => sum + r.amount, 0);

  return (
    <div className="flex h-full flex-col gap-4 p-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h2 className="text-lg font-semibold text-text-primary">Analíticas</h2>
        <div className="flex items-end gap-3">
          <div>
            <Label>Desde</Label>
            <TextInput type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-40" />
          </div>
          <div>
            <Label>Hasta</Label>
            <TextInput type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-40" />
          </div>
        </div>
      </div>

      {loading ? (
        <p className="text-sm text-text-muted">Cargando...</p>
      ) : (
        <div className="grid grid-cols-2 gap-4">
          <ChartCard title={`Ingresos por mes — total ${money.format(totalRevenue)}`}>
            {revenue.length === 0 ? (
              <EmptyState />
            ) : (
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={revenue}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#2a2c30" vertical={false} />
                  <XAxis dataKey="month" tick={{ fill: "#a8abb1", fontSize: 12 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: "#a8abb1", fontSize: 12 }} axisLine={false} tickLine={false} />
                  <Tooltip
                    formatter={(value) => money.format(Number(value))}
                    contentStyle={{ background: "#1a1b1e", border: "1px solid #2a2c30", borderRadius: 8 }}
                    labelStyle={{ color: "#f5f5f5" }}
                  />
                  <Bar dataKey="amount" fill="#7c5cff" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </ChartCard>

          <ChartCard title="Ingresos por cliente (top 10)">
            {clients.length === 0 ? (
              <EmptyState />
            ) : (
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={clients} layout="vertical" margin={{ left: 24 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#2a2c30" horizontal={false} />
                  <XAxis type="number" tick={{ fill: "#a8abb1", fontSize: 12 }} axisLine={false} tickLine={false} />
                  <YAxis
                    type="category"
                    dataKey="client"
                    tick={{ fill: "#a8abb1", fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                    width={80}
                  />
                  <Tooltip
                    formatter={(value) => money.format(Number(value))}
                    contentStyle={{ background: "#1a1b1e", border: "1px solid #2a2c30", borderRadius: 8 }}
                    labelStyle={{ color: "#f5f5f5" }}
                  />
                  <Bar dataKey="amount" fill="#9179ff" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </ChartCard>

          <ChartCard title="Distribución por estado">
            {!distribution || distribution.byStatus.length === 0 ? (
              <EmptyState />
            ) : (
              <ResponsiveContainer width="100%" height={220}>
                <PieChart>
                  <Pie
                    data={distribution.byStatus}
                    dataKey="count"
                    nameKey="key"
                    innerRadius={50}
                    outerRadius={80}
                    paddingAngle={2}
                  >
                    {distribution.byStatus.map((entry, i) => (
                      <Cell key={entry.key} fill={COLORS[i % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(value, _name, item) => [
                      value,
                      STATUS_LABELS[item.payload.key as ProjectStatus] ?? item.payload.key,
                    ]}
                    contentStyle={{ background: "#1a1b1e", border: "1px solid #2a2c30", borderRadius: 8 }}
                    labelStyle={{ color: "#f5f5f5" }}
                  />
                </PieChart>
              </ResponsiveContainer>
            )}
          </ChartCard>

          <ChartCard title="Distribución por tamaño y dificultad">
            {!distribution || (distribution.bySize.length === 0 && distribution.byDifficulty.length === 0) ? (
              <EmptyState />
            ) : (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <p className="mb-2 text-xs text-text-muted">Tamaño</p>
                  {distribution.bySize.map((b) => (
                    <div key={b.key} className="mb-1.5 flex items-center justify-between text-xs">
                      <span className="text-text-secondary">
                        {SIZE_LABELS[b.key as keyof typeof SIZE_LABELS] ?? b.key}
                      </span>
                      <span className="font-medium text-text-primary">{b.count}</span>
                    </div>
                  ))}
                </div>
                <div>
                  <p className="mb-2 text-xs text-text-muted">Dificultad</p>
                  {distribution.byDifficulty.map((b) => (
                    <div key={b.key} className="mb-1.5 flex items-center justify-between text-xs">
                      <span className="text-text-secondary">{b.key}</span>
                      <span className="font-medium text-text-primary">{b.count}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </ChartCard>

          <ChartCard title="Tiempo de entrega: estimado vs real">
            {!delivery || delivery.sampleSize === 0 ? (
              <p className="py-12 text-center text-sm text-text-muted">
                Sin proyectos terminados con fecha estimada en este rango.
              </p>
            ) : (
              <div className="flex items-center gap-8 py-4">
                <div>
                  <p className="text-xs text-text-muted">Estimado promedio</p>
                  <p className="text-2xl font-semibold text-text-primary">
                    {delivery.avgEstimatedDays!.toFixed(1)}d
                  </p>
                </div>
                <div>
                  <p className="text-xs text-text-muted">Real promedio</p>
                  <p
                    className={`text-2xl font-semibold ${
                      delivery.avgActualDays! > delivery.avgEstimatedDays! ? "text-danger" : "text-success"
                    }`}
                  >
                    {delivery.avgActualDays!.toFixed(1)}d
                  </p>
                </div>
                <p className="text-xs text-text-muted">({delivery.sampleSize} proyectos)</p>
              </div>
            )}
          </ChartCard>
        </div>
      )}
    </div>
  );
}
