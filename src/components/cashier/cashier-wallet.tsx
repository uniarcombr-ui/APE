"use client";

import { useCallback, useEffect, useState } from "react";
type Withdrawal = {
  id: string;
  amountCents: number;
  status: string;
  pixKeyMasked: string | null;
  createdAt: string;
  updatedAt: string;
};
type CommissionEntry = {
  id: string;
  productCode: string | null;
  settlementId: string | null;
  amountCents: number;
  availableAt: string | null;
  createdAt: string;
  description: string;
};
type Notification = { id: string; title: string; message: string; readAt: string | null; createdAt: string };
type Wallet = {
  availableCents: number;
  lockedCents: number;
  pixKeyMasked: string | null;
  withdrawalBlockedUntil: string | null;
  commissionEntries: CommissionEntry[];
  withdrawals: Withdrawal[];
};

const money = (cents: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);
const statusLabel: Record<string, string> = {
  PENDING: "Em análise",
  APPROVED: "Aprovado",
  PROCESSING: "Em processamento",
  PAID: "Pago",
  REJECTED: "Recusado",
  FAILED: "Falhou",
};

export function CashierWallet() {
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [now, setNow] = useState(0);

  const load = useCallback(async () => {
    try {
      const [response, notificationResponse] = await Promise.all([
        fetch("/api/cashier/wallet", { cache: "no-store" }),
        fetch("/api/account/notifications", { cache: "no-store" }),
      ]);
      const body = await response.json();
      const notificationBody = await notificationResponse.json();
      if (!response.ok) throw new Error(body.error || "Não foi possível consultar a carteira.");
      setWallet(body as Wallet);
      if (notificationResponse.ok) setNotifications(notificationBody.notifications as Notification[]);
      setError("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao consultar a carteira.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const initialLoad = window.setTimeout(() => { void load(); }, 0);
    const clockStart = window.setTimeout(() => setNow(Date.now()), 0);
    const clock = window.setInterval(() => setNow(Date.now()), 60000);
    return () => {
      window.clearTimeout(initialLoad);
      window.clearTimeout(clockStart);
      window.clearInterval(clock);
    };
  }, [load]);

  async function requestWithdrawal() {
    setSubmitting(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/cashier/wallet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Não foi possível solicitar o saque.");
      setNotice(body.withdrawal?.status === "FAILED"
        ? "O Asaas informou saldo insuficiente na conta da plataforma. Seu saldo foi devolvido e o saque ficará bloqueado por uma hora."
        : "Saque encaminhado ao Asaas. O saldo disponível foi reservado.");
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao solicitar saque.");
    } finally {
      setSubmitting(false);
    }
  }

  return <details className="player-collapsible-section cashier-wallet" id="cashier-wallet">
    <summary>
      <span className="player-collapsible-label">Financeiro APE</span>
      <span className="player-collapsible-title">Minha carteira e saque Pix</span>
    </summary>
    <section className="cashier-compact-summary" aria-label="Carteira consolidada do Vendedor">
      {loading && <p>Carregando carteira…</p>}
      {error && <p role="alert" className="note-inline">{error}</p>}
      {notice && <p className="note-inline" role="status">{notice}</p>}
      <div className="cashier-summary-grid">
        <article className="cashier-summary-tile"><span>Saldo disponível para saque</span><strong>{wallet ? money(wallet.availableCents) : "—"}</strong></article>
        <article className="cashier-summary-tile"><span>Comissões bloqueadas</span><strong>{wallet ? money(wallet.lockedCents) : "—"}</strong></article>
      </div>
      <p className="note-inline">A carteira reúne comissões liberadas dos produtos APE. Valores bloqueados aguardam a quitação do repasse do produto de origem.</p>
      <form className="cashier-wallet-form" onSubmit={(event) => { event.preventDefault(); void requestWithdrawal(); }}>
        <h3>Solicitar saque do saldo disponível</h3>
        <p>Chave Pix cadastrada pelo Administrador Geral: <strong>{wallet?.pixKeyMasked ?? "Não cadastrada"}</strong></p>
        <button type="submit" disabled={submitting || !wallet || wallet.availableCents <= 0 || !wallet.pixKeyMasked}>
          {submitting ? "Enviando…" : "Sacar todo o saldo disponível"}
        </button>
        <small>O saque utiliza todo o saldo disponível consolidado. Valores bloqueados não são incluídos.</small>
      </form>
      <h3>Comissões por produto</h3>
      {wallet?.commissionEntries.length === 0 && <p>Nenhum crédito de comissão registrado.</p>}
      {wallet?.commissionEntries.map((entry) => <article className="cashier-settlement-history-item" key={entry.id}>
        <strong>{money(entry.amountCents)} · {entry.productCode === "SUPER_SENA" ? "Super Sena" : entry.productCode ?? "Produto APE"}</strong>
        <p>{entry.availableAt && new Date(entry.availableAt).getTime() > now ? "Bloqueada — aguardando quitação do repasse" : "Disponível para saque"}</p>
        <small>{new Date(entry.createdAt).toLocaleString("pt-BR")}</small>
      </article>)}
      <h3>Histórico de saques</h3>
      {!loading && wallet?.withdrawals.length === 0 && <p>Nenhuma solicitação de saque registrada.</p>}
      {wallet?.withdrawals.map((item) => <article className="cashier-settlement-history-item" key={item.id}>
        <strong>{money(item.amountCents)} · {statusLabel[item.status] ?? item.status}</strong>
        <p>Chave Pix: {item.pixKeyMasked ?? "Não informada"}</p>
        <small>{new Date(item.createdAt).toLocaleString("pt-BR")}</small>
      </article>)}
      <h3>Notificações</h3>
      {notifications.length === 0 && <p>Nenhuma notificação.</p>}
      {notifications.map((item) => <button type="button" className="cashier-settlement-history-item" key={item.id} onClick={async () => {
        if (!item.readAt) await fetch("/api/account/notifications", {
          method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: item.id }),
        });
        await load();
      }}>
        <strong>{item.title}{item.readAt ? "" : " · Nova"}</strong>
        <p>{item.message}</p>
        <small>{new Date(item.createdAt).toLocaleString("pt-BR")}</small>
      </button>)}
    </section>
  </details>;
}
