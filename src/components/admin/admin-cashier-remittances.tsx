"use client";

import { useCallback, useEffect, useState } from "react";

type Charge = {
  id: string;
  cashierId: string;
  cashier: { id: string; username: string; fullName: string | null } | null;
  amountCents: number;
  provider: string;
  providerOrderId: string | null;
  pixCopyPaste: string | null;
  pixQrCodeBase64: string | null;
  pixTicketUrl: string | null;
  createdAt: string;
  settlement: { id: string; settledAt: string; periodStartAt: string; cashSalesCents: number; commissionCents: number };
};

const money = (cents: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);

export function AdminCashierRemittances() {
  const [charges, setCharges] = useState<Charge[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/admin/cashier-remittances", { cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Não foi possível consultar os repasses.");
      setCharges(body.charges as Charge[]);
      setError("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao consultar repasses.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function confirmInPerson(charge: Charge) {
    const confirmed = window.confirm(
      "Confirma que recebeu presencialmente o valor integral de " + money(charge.amountCents) +
      " do cambista " + (charge.cashier?.fullName || charge.cashier?.username || charge.cashierId) + "?",
    );
    if (!confirmed) return;
    setBusyId(charge.id);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/admin/cashier-remittances/" + encodeURIComponent(charge.id) + "/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ receivedAmountCents: charge.amountCents, reference: "Recebimento presencial integral confirmado pelo Administrador Geral" }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Não foi possível confirmar o recebimento.");
      setNotice("Recebimento integral confirmado. A comissão vinculada foi liberada e o Super Sena desbloqueado.");
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao confirmar recebimento.");
    } finally {
      setBusyId("");
    }
  }

  return <section className="admin-cashier-remittances" aria-label="Repasses pendentes do Super Sena">
    <h2>Repasses pendentes — Super Sena</h2>
    <p>Confirme somente quando o valor integral tiver sido recebido presencialmente. A confirmação libera a comissão vinculada e desbloqueia o Super Sena daquele cambista.</p>
    {loading && <p>Carregando cobranças…</p>}
    {error && <p role="alert" className="note-inline">{error}</p>}
    {notice && <p role="status" className="note-inline">{notice}</p>}
    {!loading && charges.length === 0 && <p>Não há repasses pendentes.</p>}
    {charges.map((charge) => <article className="cashier-settlement-history-item" key={charge.id}>
      <h3>{charge.cashier?.fullName || charge.cashier?.username || charge.cashierId}</h3>
      <div className="cashier-summary-grid">
        <article className="cashier-summary-tile"><span>Repasse integral</span><strong>{money(charge.amountCents)}</strong></article>
        <article className="cashier-summary-tile"><span>Comissão do período</span><strong>{money(charge.settlement.commissionCents)}</strong></article>
      </div>
      <p>Fechamento: {new Date(charge.settlement.settledAt).toLocaleString("pt-BR")}</p>
      <p>Identificador: {charge.id}</p>
      {charge.pixCopyPaste && <label>
        Pix copia e cola
        <textarea readOnly value={charge.pixCopyPaste} rows={3} />
      </label>}
      {charge.pixQrCodeBase64 && <img alt="QR Code Pix do repasse" src={"data:image/png;base64," + charge.pixQrCodeBase64} width={220} height={220} />}
      {charge.pixTicketUrl && <p><a href={charge.pixTicketUrl} target="_blank" rel="noreferrer">Abrir cobrança no Mercado Pago</a></p>}
      <button type="button" disabled={busyId === charge.id} onClick={() => void confirmInPerson(charge)}>
        {busyId === charge.id ? "Confirmando…" : "Confirmar recebimento presencial integral"}
      </button>
    </article>)}
  </section>;
}
