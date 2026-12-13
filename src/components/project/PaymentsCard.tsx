import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card, CardTitle, EmptyState } from "@/components/ui/Card";
import { Field, TextInput } from "@/components/ui/Field";
import { ConfirmDialog, Modal } from "@/components/ui/Overlay";
import { api } from "@/lib/api";
import { formatDate, toDateString } from "@/lib/dates";
import { useAsync } from "@/lib/useAsync";
import { useLocale, useMoney } from "@/stores/prefsStore";
import { useProjectsStore } from "@/stores/projectsStore";
import { toast } from "@/stores/toastStore";
import type { Payment, Project } from "@/lib/types";

export function PaymentsCard({ project }: { project: Project }) {
  const version = useProjectsStore((s) => s.version);
  const refresh = useProjectsStore((s) => s.refresh);
  const { data: payments = [] } = useAsync(
    () => api.payments.list(project.id),
    [project.id, version],
  );
  const money = useMoney();
  const locale = useLocale();
  const [form, setForm] = useState<{
    amount: string;
    paidAt: string;
    method: string;
    note: string;
  } | null>(null);
  const [removing, setRemoving] = useState<Payment | null>(null);
  const [error, setError] = useState("");

  function start() {
    const upfront =
      project.paidAmount === 0 ? project.upfrontPrice : project.totalPrice - project.paidAmount;
    setError("");
    setForm({
      amount: upfront > 0 ? String(upfront) : "",
      paidAt: toDateString(new Date()),
      method: "",
      note: "",
    });
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    const amount = Number(form.amount);
    if (!(amount > 0)) return setError("Poné un monto mayor que 0");
    try {
      await api.payments.add({ ...form, amount, projectId: project.id });
    } catch {
      return;
    }
    setForm(null);
    toast.success("Pago registrado");
    await refresh();
  }

  return (
    <Card>
      <CardTitle
        action={
          <Button variant="ghost" className="no-print py-1 text-xs" onClick={start}>
            + Registrar pago
          </Button>
        }
      >
        Pagos
      </CardTitle>
      {payments.length === 0 ? (
        <EmptyState
          title="Sin pagos todavía."
          action={
            <Button className="no-print" onClick={start}>
              Registrá el anticipo
            </Button>
          }
        />
      ) : (
        <ul className="flex flex-col gap-2">
          {payments.map((p) => (
            <li key={p.id} className="flex items-center gap-3 text-sm">
              <div className="min-w-0 flex-1">
                <p className="font-medium">{money(p.amount, p.currency)}</p>
                <p className="truncate text-xs text-text-muted">
                  {formatDate(p.paidAt, locale)}
                  {p.method && ` · ${p.method}`}
                  {p.note && ` · ${p.note}`}
                </p>
              </div>
              <button
                type="button"
                aria-label="Borrar pago"
                onClick={() => setRemoving(p)}
                className="no-print cursor-pointer text-text-muted hover:text-danger"
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}

      <Modal open={!!form} onClose={() => setForm(null)} label="Registrar pago">
        {form && (
          <form onSubmit={submit} noValidate className="flex flex-col gap-3">
            <h3 className="text-base font-semibold">Registrar pago</h3>
            <Field label={`Monto (${project.currency})`} error={error}>
              <TextInput
                autoFocus
                type="number"
                step="0.01"
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
              />
            </Field>
            <Field label="Fecha">
              <TextInput
                type="date"
                value={form.paidAt}
                onChange={(e) => setForm({ ...form, paidAt: e.target.value })}
              />
            </Field>
            <Field label="Método">
              <TextInput
                placeholder="PayPal, transferencia..."
                value={form.method}
                onChange={(e) => setForm({ ...form, method: e.target.value })}
              />
            </Field>
            <Field label="Nota">
              <TextInput
                value={form.note}
                onChange={(e) => setForm({ ...form, note: e.target.value })}
              />
            </Field>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setForm(null)}>
                Cancelar
              </Button>
              <Button type="submit" variant="primary">
                Guardar pago
              </Button>
            </div>
          </form>
        )}
      </Modal>
      <ConfirmDialog
        open={!!removing}
        title="¿Borrar este pago?"
        body={
          removing
            ? `${money(removing.amount, removing.currency)} del ${formatDate(removing.paidAt, locale)}.`
            : ""
        }
        confirmLabel="Borrar pago"
        onConfirm={async () => {
          await api.payments.remove(removing!.id);
          await refresh();
        }}
        onClose={() => setRemoving(null)}
      />
    </Card>
  );
}
