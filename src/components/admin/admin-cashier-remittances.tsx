"use client";

import { useCallback, useEffect, useState } from "react";

type Charge = {
  id: string;
  cashierId: string;
  cashier: { id: string; username: string; fullName: string | null } | null;
  productCode: string;
  amountCents: number;
  createdAt: string;
  settlement: { settledAt: string; periodStartAt: string; cashSalesCents: number; commissionCents: number };
};

const money = (cents: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);

export function AdminCashierRemittances() {
  const [charges, setCharges] = useState<Charge[]>([]);
  const [confirmed, setConfirmed] = useState<string[]>([]);
  const [references, setReferences] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [workingId, setWorkingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/admin/cashier-remittances", { cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Não foi possível carregar os repasses.");
      setCharges(body.charges as Charge[]);
      setError("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao consultar repasses.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function confirm(charge: Charge) {
    if (!confirmed.includes(charge.id) || workingId) return;
    setWorkingId(charge.id);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/admin/cashier-remittances/" + encodeURIComponent(charge.id) + "/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          receivedAmountCents: charge.amountCents,
          reference: references[charge.id]?.trim() || undefined,
        }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Não foi possível confirmar o recebimento.");
      setNotice("Recebimento integral confirmado. A comissão vinculada foi liberada automaticamente.");
      setConfirmed((items) => items.filter((id) => id !== charge.id));
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao confirmar o recebimento.");
    } finally {
      setWorkingId(null);
    }
  }

  return (
    <section className="admin-cashier-remittances">
      <p>Confirme manualmente somente repasses recebidos presencialmente e em valor integral. Pagamentos Pix confirmados pelo Mercado Pago são processados automaticamente.</p>
      {loading && <p>Carregando repasses pendentes…</p>}
      {error && <p role="alert" className="note-inline">{error}</p>}
      {notice && <p role="status" className="note-inline">{notice}</p>}
      {!loading && charges.length === 0 && <p>Não há repasses pendentes de confirmação manual.</p>}
      {charges.map((charge) => (
        <article className="cashier-settlement-history-item" key={charge.id}>
          <strong>{charge.cashier?.fullName || charge.cashier?.username || charge.cashierId}</strong>
          <p>Super Sena · Repasse: <strong>{money(charge.amountCents)}</strong></p>
          <small>Fechamento: {new Date(charge.settlement.settledAt).toLocaleString("pt-BR")}</small>
          <label className="admin-cashier-remittance-reference">
            Referência/observação (opcional)
            <input
              value={references[charge.id] ?? ""}
              maxLength={240}
              onChange={(event) => setReferences((values) => ({ ...values, [charge.id]: event.target.value }))}
              placeholder="Ex.: recibo presencial"
            />
          </label>
          <label className="admin-cashier-remittance-confirm">
            <input
              type="checkbox"
              checked={confirmed.includes(charge.id)}
              onChange={(event) => setConfirmed((items) => event.target.checked
                ? [...items, charge.id]
                : items.filter((id) => id !== charge.id))}
            />
            Confirmo que recebi integralmente este valor.
          </label>
          <button type="button" disabled={!confirmed.includes(charge.id) || workingId !== null} onClick={() => { void confirm(charge); }}>
            {workingId === charge.id ? "Confirmando…" : "Confirmar recebimento integral"}
          </button>
        </article>
      ))}
    </section>
  );
}
