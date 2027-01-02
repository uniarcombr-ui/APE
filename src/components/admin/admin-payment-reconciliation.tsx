import { authPrisma } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

const money = (cents: number) => (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function metadataText(metadata: unknown, key: string): string | null {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return null;
  const value = (metadata as Record<string, unknown>)[key];
  return typeof value === "string" && value.length ? value : null;
}

export async function AdminPaymentReconciliation() {
  const events = await authPrisma.auditEvent.findMany({
    where: {
      action: {
        in: [
          "PIX_PAYMENT_APPROVED_AFTER_PURCHASE_TERMINAL",
          "PIX_PAYMENT_APPROVED_WITHOUT_AVAILABLE_ROUNDS",
          "UNEXPECTED_EXTERNAL_REFUND_REPORTED",
        ],
      },
      entityType: "Purchase",
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 100,
    select: { id: true, action: true, entityId: true, metadata: true, createdAt: true },
  });

  const purchaseIds = [...new Set(events.map((event) => event.entityId).filter((id): id is string => Boolean(id)))];
  const purchases = purchaseIds.length ? await authPrisma.purchase.findMany({
    where: { id: { in: purchaseIds } },
    select: {
      id: true, receiptCode: true, productCode: true, status: true, totalCents: true,
      player: { select: { username: true } },
      cashier: { select: { username: true } },
      payment: { select: { amountCents: true, status: true, provider: true, providerStatus: true, providerStatusDetail: true } },
    },
  }) : [];
  const purchaseById = new Map(purchases.map((purchase) => [purchase.id, purchase]));

  return (
    <section className="feature-card" aria-labelledby="admin-payment-reconciliation-heading">
      <span className="feature-label">Controle financeiro</span>
      <h2 id="admin-payment-reconciliation-heading">Conciliação de pagamentos Pix</h2>
      <p className="note-inline">
        Ocorrências de pagamentos aprovados fora do fluxo normal e estornos externos informados pelo Mercado Pago.
        A reconciliação automática pode concluir compras que aguardavam uma rodada válida. Compras em estado terminal e estornos inesperados
        exigem análise administrativa. Esta tela é somente de consulta: não emite títulos, não altera compras e não inicia estornos.
      </p>
      {events.length === 0 ? (
        <p className="note-inline">Nenhuma ocorrência registrada.</p>
      ) : (
        <div className="admin-accordion-list">
          {events.map((event) => {
            const purchase = event.entityId ? purchaseById.get(event.entityId) : null;
            const paymentId = metadataText(event.metadata, "paymentId");
            const waitingForRound = event.action === "PIX_PAYMENT_APPROVED_WITHOUT_AVAILABLE_ROUNDS"
              && purchase?.status === "PENDING_PAYMENT"
              && purchase.payment?.status === "PENDING";
            const automaticallyResolved = event.action === "PIX_PAYMENT_APPROVED_WITHOUT_AVAILABLE_ROUNDS"
              && purchase?.status === "CONFIRMED"
              && purchase.payment?.status === "CONFIRMED";
            const reason = event.action === "PIX_PAYMENT_APPROVED_WITHOUT_AVAILABLE_ROUNDS"
              ? "Não havia rodada válida disponível no momento da aprovação."
              : event.action === "UNEXPECTED_EXTERNAL_REFUND_REPORTED"
                ? "O Mercado Pago informou um estorno externo inesperado."
                : "O pagamento foi aprovado depois que a compra chegou a um estado terminal.";
            const status = automaticallyResolved
              ? "Concluído automaticamente; título/participação confirmados."
              : waitingForRound
                ? "Aguardando rodada válida; a reconciliação automática continua ativa."
                : event.action === "UNEXPECTED_EXTERNAL_REFUND_REPORTED"
                  ? "Revisão administrativa necessária; o registro não altera o título, o prêmio ou a comissão."
                  : "Revisão administrativa necessária; não emitir outro título nem solicitar novo pagamento antes da análise.";
            return (
              <article className="round-option" key={event.id}>
                <strong>{reason}</strong>
                <p><strong>Situação da ocorrência:</strong> {status}</p>
                <p>Registrado em: {event.createdAt.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}</p>
                <p>Compra: {event.entityId ?? "Não identificada"}{purchase?.receiptCode ? ` · Código: ${purchase.receiptCode}` : ""}</p>
                <p>Produto: {purchase?.productCode === "PIX_PREMIO" ? "Pix Prêmio" : purchase?.productCode === "SUPER_SENA" ? "Super Sena" : "Não identificado"}</p>
                <p>Origem: {purchase?.cashier?.username ? `Vendedor ${purchase.cashier.username}` : purchase?.player?.username ? `Cliente ${purchase.player.username}` : "Não identificada"}</p>
                <p>Valor da compra: {purchase ? money(purchase.totalCents) : "Indisponível"} · Valor do pagamento: {purchase?.payment ? money(purchase.payment.amountCents) : "Indisponível"}</p>
                <p>Situação interna: {purchase?.status ?? "Compra não localizada"} · Pagamento: {purchase?.payment?.status ?? "Indisponível"}</p>
                <p>Provedor: {purchase?.payment?.provider ?? "Indisponível"} · Retorno: {purchase?.payment?.providerStatus ?? "Não informado"}{purchase?.payment?.providerStatusDetail ? ` · ${purchase.payment.providerStatusDetail}` : ""}</p>
                <p>Pagamento: {paymentId ?? "Não identificado"}</p>
              </article>
            );
          })}
        </div>
      )}
      <p className="note-inline">Exibindo até 100 ocorrências mais recentes. A resolução de casos terminais permanece sujeita a procedimento administrativo auditável.</p>
    </section>
  );
}
