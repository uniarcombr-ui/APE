"use client";

import { useCallback, useEffect, useState } from "react";

type Winner = {
  id: string;
  prizeCents: number;
  prizeCategoryLabel: string | null;
  calculationConsistent: boolean;
  roundCode: string;
  receiptCode: string | null;
  playerName: string;
  paid: boolean;
  paymentRequest: {
    status: "PENDING" | "PROCESSING" | "PAID" | "REJECTED" | "FAILED" | "CANCELLED";
    netCents: number;
    pixKey: string | null;
    pixKeyMasked: string;
    providerTransferStatus?: string | null;
    pixKeyType: string | null;
  } | null;
};

const money = (cents: number) => new Intl.NumberFormat("pt-BR", {
  style: "currency", currency: "BRL",
}).format(cents / 100);

export function AdminPrizePayout() {
  const [winners, setWinners] = useState<Winner[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/admin/prizes/pending", { cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Falha ao carregar pedidos.");
      setWinners(body.winners as Winner[]);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao carregar pedidos.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    const poll = window.setInterval(() => { void load(); }, 10_000);
    return () => { window.clearTimeout(timer); window.clearInterval(poll); };
  }, [load]);

  const pending = winners.filter((winner) =>
    !winner.paid &&
    winner.paymentRequest !== null &&
    ["PENDING", "PROCESSING"].includes(winner.paymentRequest.status)
  );

  return <section className="feature-card admin-prize-payout" aria-labelledby="admin-prize-payout-heading">
    <h2 id="admin-prize-payout-heading">Pedidos ({pending.length})</h2>
    {error && <p role="alert" className="note-inline">{error}</p>}
    {loading ? <p>Carregando…</p> : pending.length === 0
      ? <p>Nenhum pedido pendente.</p>
      : <div className="admin-round-list">
        {pending.map((winner) => <article className="round-option admin-prize-card" key={winner.id}>
          <div className="admin-payment-card-heading">
            <strong>{money(winner.paymentRequest!.netCents)}</strong>
          </div>
          <p><span className="admin-payment-status">{winner.paymentRequest!.status === "PROCESSING" ? "TRANSFERÊNCIA EM PROCESSAMENTO" : "AGUARDANDO TRANSFERÊNCIA"}</span>{winner.receiptCode && <> · {winner.receiptCode}</>}</p>
          <p className="admin-payment-pix">Destino Pix: <strong>{winner.paymentRequest!.pixKeyMasked}</strong></p>
          {winner.paymentRequest!.providerTransferStatus && <p className="admin-payment-status">Asaas: {winner.paymentRequest!.providerTransferStatus}</p>}
          <p>O pagamento é confirmado automaticamente após validação do webhook do Asaas.</p>
          {!winner.calculationConsistent && <p role="alert">Conferência necessária. Pagamento bloqueado.</p>}

        </article>)}
      </div>}
    <button type="button" className="secondary-button admin-payment-refresh" disabled={loading} onClick={() => { setLoading(true); setError(""); void load(); }}>Atualizar</button>
  </section>;
}
