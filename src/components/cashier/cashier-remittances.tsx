"use client";

import { useCallback, useEffect, useState } from "react";

type Charge = {
  id: string;
  settlementId: string;
  amountCents: number;
  status: string;
  providerStatus: string | null;
  pixCopyPaste: string | null;
  pixQrCodeBase64: string | null;
  pixTicketUrl: string | null;
  createdAt: string;
  confirmedAt: string | null;
  manuallyConfirmedAt: string | null;
};

const money = (cents: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);

export function CashierRemittances() {
  const [charges, setCharges] = useState<Charge[]>([]);
  const [financiallyBlocked, setFinanciallyBlocked] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/cashier/remittances?page=1", { cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Não foi possível carregar as cobranças.");
      setCharges(body.charges as Charge[]);
      setFinanciallyBlocked(Boolean(body.financiallyBlocked));
      setError("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao carregar cobranças.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const initialLoad = window.setTimeout(() => { void load(); }, 0);
    const timer = window.setInterval(() => { void load(); }, 30000);
    return () => {
      window.clearTimeout(initialLoad);
      window.clearInterval(timer);
    };
  }, [load]);

  async function copyPix(charge: Charge) {
    if (!charge.pixCopyPaste) return;
    try {
      await navigator.clipboard.writeText(charge.pixCopyPaste);
      setCopiedId(charge.id);
    } catch {
      setError("Não foi possível copiar o código Pix neste dispositivo.");
    }
  }

  return (
    <section className="player-collapsible-section cashier-remittances" aria-label="Cobranças de repasse">
      <div className="cashier-compact-summary">
        <h3>Cobranças de repasse</h3>
        {financiallyBlocked ? (
          <p role="status" className="note-inline">Os dois produtos estão bloqueados até a confirmação integral do repasse pendente.</p>
        ) : (
          <p role="status" className="note-inline">Nenhuma cobrança pendente. Os dois produtos estão liberados.</p>
        )}
        {loading && <p>Carregando cobranças…</p>}
        {error && <p role="alert" className="note-inline">{error}</p>}
        {!loading && charges.length === 0 && <p>Nenhuma cobrança foi gerada.</p>}
        {charges.map((charge) => (
          <article className="cashier-settlement-history-item" key={charge.id}>
            <strong>{money(charge.amountCents)}</strong>
            <p>{charge.status === "PAID" ? "Quitada" : charge.status === "PENDING" ? "Aguardando pagamento" : charge.status}</p>
            <small>{new Date(charge.createdAt).toLocaleString("pt-BR")}</small>
            {charge.status === "PENDING" && (
              <>
                {charge.pixQrCodeBase64 ? (
                  <div className="cashier-remittance-qr">
                    <img src={"data:image/png;base64," + charge.pixQrCodeBase64} alt="QR Code Pix para quitar o repasse" width={220} height={220} />
                  </div>
                ) : (
                  <p>QR Code em preparação. A tela será atualizada automaticamente.</p>
                )}
                {charge.pixCopyPaste && (
                  <button type="button" className="secondary-button" onClick={() => { void copyPix(charge); }}>
                    {copiedId === charge.id ? "Código Pix copiado" : "Copiar código Pix"}
                  </button>
                )}
                {charge.pixTicketUrl && (
                  <a href={charge.pixTicketUrl} target="_blank" rel="noreferrer">Abrir cobrança Pix</a>
                )}
              </>
            )}
            {charge.confirmedAt && <small>Confirmada em {new Date(charge.confirmedAt).toLocaleString("pt-BR")}</small>}
          </article>
        ))}
      </div>
    </section>
  );
}
