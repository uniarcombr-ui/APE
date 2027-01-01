"use client";

import { useCallback, useEffect, useState } from "react";

type WalletData = {
  availableCents: number;
  lockedCents: number;
  pixKeyMasked: string | null;
  pixKeyType: string | null;
  withdrawalBlockedUntil: string | null;
  withdrawals: Array<{ id: string; amountCents: number; status: string; pixKeyMasked: string | null; createdAt: string }>;
};
type Notification = { id: string; title: string; message: string; readAt: string | null; createdAt: string };
const money = (cents: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);
const statusLabel: Record<string, string> = { PROCESSING: "Em processamento", PAID: "Pago", FAILED: "Falhou", PENDING: "Pendente", REJECTED: "Recusado" };

export function PlayerWallet() {
  const [wallet, setWallet] = useState<WalletData | null>(null);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [pixKey, setPixKey] = useState("");
  const [pixKeyType, setPixKeyType] = useState("CPF");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [now, setNow] = useState(0);

  const load = useCallback(async () => {
    try {
      const [walletResponse, notificationResponse] = await Promise.all([
        fetch("/api/player/wallet", { cache: "no-store" }),
        fetch("/api/account/notifications", { cache: "no-store" }),
      ]);
      const walletBody = await walletResponse.json();
      const notificationBody = await notificationResponse.json();
      if (!walletResponse.ok) throw new Error(walletBody.error || "Não foi possível carregar a carteira.");
      setWallet(walletBody as WalletData);
      if (notificationResponse.ok) setNotifications(notificationBody.notifications as Notification[]);
      setError("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao consultar a carteira.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const task = Promise.resolve().then(() => load());
    return () => { void task; };
  }, [load]);

  useEffect(() => {
    const initialUpdate = window.setTimeout(() => setNow(Date.now()), 0);
    const interval = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => {
      window.clearTimeout(initialUpdate);
      window.clearInterval(interval);
    };
  }, []);

  async function savePixKey(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/player/wallet", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pixKey, pixKeyType }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Não foi possível salvar a chave Pix.");
      setPixKey("");
      setNotice("Chave Pix salva com proteção criptográfica.");
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao salvar a chave Pix.");
    } finally { setBusy(false); }
  }

  async function withdraw() {
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/player/wallet", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({}),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Não foi possível solicitar o saque.");
      setNotice(body.withdrawal?.status === "FAILED"
        ? "A conta da plataforma está temporariamente sem saldo. O valor foi devolvido à sua carteira; o saque ficará bloqueado por uma hora."
        : "Saque enviado ao Asaas. O saldo foi reservado até a confirmação bancária.");
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao solicitar saque.");
    } finally { setBusy(false); }
  }

  async function markRead(item: Notification) {
    if (item.readAt) return;
    await fetch("/api/account/notifications", {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: item.id }),
    });
    await load();
  }

  return <section className="player-purchase-card" aria-label="Carteira digital do Jogador">
    <p className="eyebrow">Financeiro APE</p>
    <h2>Minha carteira</h2>
    {loading && <p>Carregando carteira…</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    <div className="player-summary-grid">
      <article><span>Saldo disponível</span><strong>{wallet ? money(wallet.availableCents) : "—"}</strong></article>
      <article><span>Saldo bloqueado</span><strong>{wallet ? money(wallet.lockedCents) : "—"}</strong></article>
    </div>
    <form className="cashier-wallet-form" onSubmit={savePixKey}>
      <h3>Chave Pix para saque</h3>
      <p>Chave cadastrada: <strong>{wallet?.pixKeyMasked ?? "Nenhuma chave cadastrada"}</strong></p>
      <label htmlFor="player-wallet-pix-type">Tipo de chave</label>
      <select id="player-wallet-pix-type" value={pixKeyType} onChange={(event) => setPixKeyType(event.target.value)}>
        <option value="CPF">CPF</option><option value="CNPJ">CNPJ</option><option value="EMAIL">E-mail</option>
        <option value="PHONE">Telefone</option><option value="EVP">Chave aleatória</option>
      </select>
      <label htmlFor="player-wallet-pix-key">Nova chave Pix</label>
      <input id="player-wallet-pix-key" value={pixKey} onChange={(event) => setPixKey(event.target.value)} maxLength={200} autoComplete="off" required />
      <button type="submit" disabled={busy || pixKey.trim().length < 3}>{busy ? "Salvando…" : "Salvar chave Pix"}</button>
    </form>
    <button type="button" onClick={() => void withdraw()} disabled={busy || !wallet || wallet.availableCents <= 0 || !wallet.pixKeyMasked}>
      {busy ? "Processando…" : "Sacar saldo disponível"}
    </button>
    {wallet?.withdrawalBlockedUntil && new Date(wallet.withdrawalBlockedUntil).getTime() > now
      && <p role="status">Saques bloqueados até {new Date(wallet.withdrawalBlockedUntil).toLocaleString("pt-BR")}.</p>}
    <h3>Histórico de saques</h3>
    {wallet?.withdrawals.map((item) => <article className="cashier-settlement-history-item" key={item.id}>
      <strong>{money(item.amountCents)} · {statusLabel[item.status] ?? item.status}</strong>
      <p>Chave Pix: {item.pixKeyMasked ?? "—"}</p>
      <small>{new Date(item.createdAt).toLocaleString("pt-BR")}</small>
    </article>)}
    <h3>Notificações</h3>
    {notifications.length === 0 && <p>Nenhuma notificação.</p>}
    {notifications.map((item) => <button type="button" className="cashier-settlement-history-item" key={item.id} onClick={() => void markRead(item)}>
      <strong>{item.title}{item.readAt ? "" : " · Nova"}</strong>
      <p>{item.message}</p>
      <small>{new Date(item.createdAt).toLocaleString("pt-BR")}</small>
    </button>)}
  </section>;
}
