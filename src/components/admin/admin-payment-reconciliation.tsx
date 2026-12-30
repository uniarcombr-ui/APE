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
      payment: { select: { amountCents: true, status: true, providerStatus: true, providerStatusDetail: true } },
    },
  }) : [];
  const purchaseById = new Map(purchases.map((purchase) => [purchase.id, purchase]));

  return (
    <section className="feature-card" aria-labelledby="admin-payment-reconciliation-heading">
      <span className="feature-label">Controle financeiro</span>
      <h2 id="admin-payment-reconciliation-heading">Conciliação de pagamentos Pix</h2>
      <p className="note-inline">
        Pagamentos confirmados pelo Mercado Pago que não puderam gerar título ou participação automaticamente.
        Confira cada ocorrência antes de qualquer providência financeira. Esta tela é somente de consulta e não emite títulos,
        não altera compras e não inicia estornos.
      </p>
      {events.length === 0 ? (
        <p className="note-inline">Nenhuma ocorrência registrada.</p>
      ) : (
        <div className="admin-accordion-list">
          {events.map((event) => {
            const purchase = event.entityId ? purchaseById.get(event.entityId) : null;
            const paymentId = metadataText(event.metadata, "paymentId");
            const reason = event.action === "PIX_PAYMENT_APPROVED_WITHOUT_AVAILABLE_ROUNDS"
              ? "Não havia rodada válida disponível no momento da confirmação."
              : "A compra já estava em estado terminal quando o pagamento foi confirmado pelo provedor.";
            return (
              <article className="round-option" key={event.id}>
                <strong>{reason}</strong>
                <p>Registrado em: {event.createdAt.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}</p>
                <p>Compra: {event.entityId ?? "Não identificada"}{purchase?.receiptCode ? ` · Comprovante: ${purchase.receiptCode}` : ""}</p>
                <p>Produto: {purchase?.productCode === "PIX_PREMIO" ? "Pix Prêmio" : purchase?.productCode === "SUPER_SENA" ? "Super Sena" : "Não identificado"}</p>
                <p>Valor: {purchase ? money(purchase.totalCents) : "Indisponível"} · Situação interna: {purchase?.status ?? "Compra não localizada"}</p>
                <p>Pagamento: {paymentId ?? "Não identificado"} · Situação: {purchase?.payment?.status ?? "Indisponível"}</p>
                <p>Retorno do provedor: {purchase?.payment?.providerStatus ?? "Não informado"}{purchase?.payment?.providerStatusDetail ? ` · ${purchase.payment.providerStatusDetail}` : ""}</p>
              </article>
            );
          })}
        </div>
      )}
      <p className="note-inline">Exibindo até 100 ocorrências mais recentes. A resolução financeira continua pendente de procedimento administrativo auditável.</p>
    </section>
  );
}
