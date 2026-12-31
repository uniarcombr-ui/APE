"use client";

import { useEffect, useState } from "react";

type PrizePayout = { channel: string; amountCents: number; reference: string | null; paidAt: string };
type PrizeRequest = { grossCents: number; administrativeFeeCents: number; transactionFeeCents: number; netCents: number; status: string; requestedAt: string; providerTransferReceiptUrl: string | null };
type Line = { numberValue: string; tensCents: number; hundredsCents: number; milharCents: number; quinaCents: number; senaCents: number; prizeCents: number | null; prizeCreditedAt: string | null; prizeExpiredAt: string | null; prizePayout: PrizePayout | null; prizePaymentRequest: PrizeRequest | null };
type Purchase = { id: string; status: string; productCode: string; paymentMethod: string; totalCents: number; currency: string; receiptCode: string | null; createdAt: string; confirmedAt: string | null; payment: { status: string; provider: string; confirmedAt: string | null } | null; participations: { id: string; status: string; totalCents: number; round: { code: string; status: string; resultNumber: string | null; resultPublishedAt: string | null }; numericLines: Line[] }[] };
const money = (cents: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);
const date = (value: string) => new Date(value).toLocaleString("pt-BR");
const productName = (code: string) => code === "SUPER_SENA" ? "Super Sena" : code === "PIX_PREMIO" ? "Pix Prêmio" : code;
const statusName: Record<string, string> = { PENDING_PAYMENT: "Aguardando pagamento", CONFIRMED: "Confirmada", CANCELLED: "Cancelada", EXPIRED: "Expirada", PENDING: "Pendente", PAID: "Pago", APPROVED: "Aprovado", PROCESSING: "Em processamento", REJECTED: "Recusado", FAILED: "Falhou" };

export function PlayerDashboard() {
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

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

  return <main className="player-dashboard-shell">
    <section className="player-dashboard-heading">
      <p className="eyebrow">Área do Jogador</p>
      <h1>Minhas participações</h1>
      <p>Acompanhe suas compras, números, resultados e situação dos prêmios.</p>
    </section>
    {loading && <p role="status">Carregando suas participações…</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {!loading && !error && purchases.length === 0 && <section className="player-empty-state"><h2>Nenhuma compra encontrada</h2><p>Quando você realizar uma compra vinculada a esta conta, ela aparecerá aqui.</p></section>}
    <div className="player-purchase-list">
      {purchases.map((purchase) => <article className="player-purchase-card" key={purchase.id}>
        <header><div><p className="eyebrow">{productName(purchase.productCode)}</p><h2>{purchase.receiptCode ?? "Compra pendente"}</h2></div><strong>{money(purchase.totalCents)}</strong></header>
        <p>{statusName[purchase.status] ?? purchase.status} · {purchase.paymentMethod === "PIX" ? "Pix" : purchase.paymentMethod === "WALLET" ? "Carteira" : "Dinheiro"} · {date(purchase.createdAt)}</p>
        {purchase.payment && <p>Pagamento: {statusName[purchase.payment.status] ?? purchase.payment.status}</p>}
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
