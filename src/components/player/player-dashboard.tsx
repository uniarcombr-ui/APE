"use client";

import { useEffect, useState } from "react";
import { PlayerWallet } from "@/components/player/player-wallet";

type PrizePayout = { channel: string; amountCents: number; reference: string | null; paidAt: string };
type PrizeRequest = { grossCents: number; administrativeFeeCents: number; transactionFeeCents: number; netCents: number; status: string; requestedAt: string; providerTransferReceiptUrl: string | null };
type Line = { numberValue: string; tensCents: number; hundredsCents: number; milharCents: number; quinaCents: number; senaCents: number; prizeCents: number | null; prizeCreditedAt: string | null; prizeExpiredAt: string | null; prizePayout: PrizePayout | null; prizePaymentRequest: PrizeRequest | null };
type Purchase = { id: string; status: string; productCode: string; paymentMethod: string; totalCents: number; currency: string; receiptCode: string | null; createdAt: string; confirmedAt: string | null; payment: { status: string; provider: string; confirmedAt: string | null } | null; coupon?: { status: string; numberInBatch: number; prizeAmountCents: number | null; customerRedemptionDeadline: string | null; batch: { sequenceNumber: number; status: string; batchSize: number; winnersPerBatch: number } } | null; participations: { id: string; status: string; totalCents: number; round: { code: string; status: string; resultNumber: string | null; resultPublishedAt: string | null }; numericLines: Line[] }[] };
const money = (cents: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);
const date = (value: string) => new Date(value).toLocaleString("pt-BR");
const productName = (code: string) => code === "SUPER_SENA" ? "Super Sena" : code === "PIX_PREMIO" ? "Pix Prêmio" : code;
const statusName: Record<string, string> = { PENDING_PAYMENT: "Aguardando pagamento", CONFIRMED: "Confirmada", CANCELLED: "Cancelada", EXPIRED: "Expirada", PENDING: "Pendente", PAID: "Pago", APPROVED: "Aprovado", PROCESSING: "Em processamento", REJECTED: "Recusado", FAILED: "Falhou" };

export function PlayerDashboard() {
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [purchaseLoading, setPurchaseLoading] = useState(false);
  const [pixCheckout, setPixCheckout] = useState<{ copyPaste: string; qrCodeBase64: string | null; ticketUrl: string | null } | null>(null);
  const [purchaseNotice, setPurchaseNotice] = useState("");
  const [pendingIdempotencyKey, setPendingIdempotencyKey] = useState<string | null>(null);
  const [pendingPixPremioKey, setPendingPixPremioKey] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/player/purchases", { cache: "no-store" })
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || "Não foi possível carregar suas compras.");
        if (active) setPurchases(body.purchases as Purchase[]);
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : "Falha ao carregar a área do jogador.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  async function buySuperSena() {
    setPurchaseLoading(true);
    setError("");
    setPurchaseNotice("");
    setPixCheckout(null);
    const idempotencyKey = pendingIdempotencyKey ?? crypto.randomUUID();
    setPendingIdempotencyKey(idempotencyKey);
    try {
      const response = await fetch("/api/player/purchases", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idempotencyKey }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Não foi possível criar a cobrança Pix.");
      setPendingIdempotencyKey(null);
      if (body.pixCheckout?.copyPaste) setPixCheckout(body.pixCheckout);
      setPurchaseNotice(body.paymentActionRequired ? "Compra registrada. O título será confirmado somente após a validação do pagamento." : "Esta compra já está confirmada.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao criar compra.");
    } finally { setPurchaseLoading(false); }
  }

  async function buyPixPremio() {
    setPurchaseLoading(true);
    setError("");
    setPurchaseNotice("");
    setPixCheckout(null);
    const idempotencyKey = pendingPixPremioKey ?? crypto.randomUUID();
    setPendingPixPremioKey(idempotencyKey);
    try {
      const response = await fetch("/api/player/pix-premio/purchases", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idempotencyKey }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Não foi possível criar a cobrança Pix do Pix Prêmio.");
      setPendingPixPremioKey(null);
      if (body.pixCheckout?.copyPaste) setPixCheckout(body.pixCheckout);
      setPurchaseNotice(body.paymentActionRequired
        ? "Compra registrada. Após a confirmação do pagamento, seu título entrará automaticamente no grupo global do Pix Prêmio."
        : "Esta compra já está confirmada.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao criar compra do Pix Prêmio.");
    } finally { setPurchaseLoading(false); }
  }

  return <main className="player-dashboard-shell">
    <section className="player-dashboard-heading">
      <p className="eyebrow">Área do Jogador</p>
      <h1>Minhas participações</h1>
      <p>Acompanhe suas compras, números, resultados e situação dos prêmios.</p>
    </section>
    <section className="player-product-grid" aria-label="Produtos APE">
      <article className="player-purchase-card player-new-purchase">
        <p className="eyebrow">Produto APE</p>
        <h2>SUPER SENA</h2>
        <p>Escolha seus números e acompanhe as participações, rodadas, resultados e prêmios em sua conta.</p>
        <button type="button" onClick={buySuperSena} disabled={purchaseLoading}>{purchaseLoading ? "Preparando Pix…" : "Participar da Super Sena"}</button>
        {purchaseNotice && <p role="status">{purchaseNotice}</p>}
        {pixCheckout && <div className="player-pix-checkout">
          {pixCheckout.qrCodeBase64 && <img alt="QR Code Pix da compra" src={`data:image/png;base64,${pixCheckout.qrCodeBase64}`} />}
          <label htmlFor="player-pix-copy-paste">Pix copia e cola</label>
          <textarea id="player-pix-copy-paste" readOnly value={pixCheckout.copyPaste} />
          <button type="button" onClick={() => { void navigator.clipboard.writeText(pixCheckout.copyPaste); }}>Copiar código Pix</button>
          {pixCheckout.ticketUrl && <a href={pixCheckout.ticketUrl} target="_blank" rel="noreferrer">Abrir cobrança</a>}
        </div>}
      </article>
      <article className="player-purchase-card player-new-purchase">
        <p className="eyebrow">Produto APE</p>
        <h2>PIX PRÊMIO</h2>
        <p>Consulte seus títulos, grupos, sorteios e prêmios do Pix Prêmio na mesma conta APE.</p>
        <p>Compre diretamente pela plataforma. Seu título participa do mesmo grupo global dos títulos vendidos pelos Vendedores.</p>
        <button type="button" onClick={buyPixPremio} disabled={purchaseLoading}>{purchaseLoading ? "Preparando Pix…" : "Comprar título Pix Prêmio"}</button>
      </article>
    </section>
    <PlayerWallet />
    {loading && <p role="status">Carregando suas participações…</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {!loading && !error && purchases.length === 0 && <section className="player-empty-state"><h2>Nenhuma compra encontrada</h2><p>Quando você realizar uma compra vinculada a esta conta, ela aparecerá aqui.</p></section>}
    <div className="player-purchase-list">
      {purchases.map((purchase) => <article className="player-purchase-card" key={purchase.id}>
        <header><div><p className="eyebrow">{productName(purchase.productCode)}</p><h2>{purchase.receiptCode ?? "Compra pendente"}</h2></div><strong>{money(purchase.totalCents)}</strong></header>
        <p>{statusName[purchase.status] ?? purchase.status} · {purchase.paymentMethod === "PIX" ? "Pix" : purchase.paymentMethod === "WALLET" ? "Carteira" : "Dinheiro"} · {date(purchase.createdAt)}</p>
        {purchase.payment && <p>Pagamento: {statusName[purchase.payment.status] ?? purchase.payment.status}</p>}
        {purchase.coupon && <section className="player-participation">
          <h3>Pix Prêmio · Grupo global {purchase.coupon.batch.sequenceNumber}</h3>
          <p>Título {String(purchase.coupon.numberInBatch).padStart(3, "0")} · {statusName[purchase.coupon.status] ?? purchase.coupon.status}</p>
          {purchase.coupon.prizeAmountCents !== null && <p>Prêmio: <strong>{money(purchase.coupon.prizeAmountCents)}</strong></p>}
          {purchase.coupon.customerRedemptionDeadline && <p>Prazo para resgate: {date(purchase.coupon.customerRedemptionDeadline)}</p>}
        </section>}
        {purchase.participations.map((participation) => <section className="player-participation" key={participation.id}>
          <h3>Rodada {participation.round.code}</h3>
          <p>Resultado: {participation.round.resultNumber ?? "Ainda não publicado"}</p>
          {participation.numericLines.map((line, index) => <div className="player-number-line" key={line.numberValue + index}>
            <strong>Número {line.numberValue}</strong>
            <p>Dezena {money(line.tensCents)} · Centena {money(line.hundredsCents)} · Milhar {money(line.milharCents)} · Quina {money(line.quinaCents)} · Sena {money(line.senaCents)}</p>
            {line.prizeCents !== null && <p>Prêmio apurado: <strong>{money(line.prizeCents)}</strong></p>}
            {line.prizePayout && <p>Prêmio pago: {money(line.prizePayout.amountCents)} · {date(line.prizePayout.paidAt)}</p>}
            {line.prizePaymentRequest && <p>Resgate: {statusName[line.prizePaymentRequest.status] ?? line.prizePaymentRequest.status} · Líquido previsto {money(line.prizePaymentRequest.netCents)}</p>}
            {line.prizeExpiredAt && <p>Prazo de resgate encerrado em {date(line.prizeExpiredAt)}.</p>}
          </div>)}
        </section>)}
      </article>)}
    </div>
  </main>;
}
