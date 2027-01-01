"use client";

import { useEffect, useRef, useState } from "react";

type PaymentMethod = "PIX" | "CASH";
type Purchase = { id: string; receiptCode: string | null; status: string; totalCents: number; currency: string };
type PixCheckout = { copyPaste: string | null; qrCodeBase64: string | null; ticketUrl: string | null };

function money(cents: number) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);
}

export function NumericGamePurchaseForm({ appMode = false }: { appMode?: boolean }) {
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("PIX");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [purchase, setPurchase] = useState<Purchase | null>(null);
  const [pixCheckout, setPixCheckout] = useState<PixCheckout | null>(null);
  const [pixModalOpen, setPixModalOpen] = useState(false);
  const [pixCopied, setPixCopied] = useState(false);
  const [message, setMessage] = useState("");
  const [completed, setCompleted] = useState(false);
  const [cashConfirmationOpen, setCashConfirmationOpen] = useState(false);
  const idempotency = useRef<string | null>(null);
  const printedReceiptCode = useRef<string | null>(null);
  const [luckyNumber, setLuckyNumber] = useState<string | null>(null);

  useEffect(() => {
    function onPrintResult(event: Event) {
      const detail = (event as CustomEvent<{ success: boolean; error?: string }>).detail;
      if (!detail) return;
      setMessage(detail.success
        ? "Título emitido e enviado à impressora."
        : "Título emitido. Falha ao imprimir: " + (detail.error ?? "verifique a impressora."));
    }
    window.addEventListener("ape:super-sena-print-result", onPrintResult);
    return () => window.removeEventListener("ape:super-sena-print-result", onPrintResult);
  }, []);

  useEffect(() => {
    if (!purchase?.id) return;
    let active = true;
    let checking = false;
    const endpoint = `/api/cashier/purchases/${encodeURIComponent(purchase.id)}/status`;
    const check = async () => {
      if (!active || checking) return;
      checking = true;
      try {
        const response = await fetch(endpoint, { cache: "no-store" });
        if (!response.ok) return;
        const body = await response.json();
        if (!active) return;
        if (body.receiptReady && typeof body.receiptCode === "string") {
          const verified = await fetch("/api/public/receipt-verification/" + encodeURIComponent(body.receiptCode), { cache: "no-store" });
          const receipt = await verified.json();
          if (!verified.ok || receipt.valid !== true || receipt.status !== "CONFIRMED") throw new Error(receipt.message ?? "Não foi possível validar o título confirmado.");
          const numbers = Array.isArray(receipt.rounds) ? receipt.rounds.flatMap((round: { numbers?: Array<{ numberValue?: unknown }> }) => Array.isArray(round.numbers) ? round.numbers : []) : [];
          const number = numbers[0]?.numberValue;
          if (numbers.length !== 1 || typeof number !== "string" || !/^[0-9]{6}$/.test(number)) throw new Error("O número da sorte ainda não está disponível para impressão.");
          setLuckyNumber(number);
          setCompleted(true);
          setMessage("Pagamento confirmado. Título de Capitalização emitido.");
          setPurchase(null);
          setPixCheckout(null);
          setPixModalOpen(false);
          if (appMode && printedReceiptCode.current !== body.receiptCode && window.AndroidPrinter?.imprimirSuperSenaReciboJson) {
            const requestId = crypto.randomUUID();
            printedReceiptCode.current = body.receiptCode;
            window.AndroidPrinter.imprimirSuperSenaReciboJson(JSON.stringify({ luckyNumber: number, qrPayload: window.location.origin + "/verificar-recibo/" + encodeURIComponent(body.receiptCode) }), requestId);
          }
          idempotency.current = null;
        } else if (body.paymentTerminal || ["FAILED", "CANCELLED", "EXPIRED"].includes(body.paymentStatus ?? "") || body.purchaseStatus === "CANCELLED") {
          setPurchase(null);
          setPixCheckout(null);
          setPixModalOpen(false);
          setMessage("");
          idempotency.current = null;
          setError(body.message || "Pagamento não concluído. O bilhete não foi emitido.");
        }
      } catch {
        // A consulta pode falhar temporariamente sem alterar o estado da venda.
      } finally {
        checking = false;
      }
    };
    void check();
    const timer = window.setInterval(() => { void check(); }, 3000);
    return () => { active = false; window.clearInterval(timer); };
  }, [purchase?.id, appMode]);

  function reset() {
    setPurchase(null);
    setCompleted(false);
    setPixCheckout(null);
    setPixModalOpen(false);
    setMessage("");
    setError("");
    setPixCopied(false);
    setLuckyNumber(null);
    printedReceiptCode.current = null;
    idempotency.current = null;
  }

  async function submitPurchase() {
    setCashConfirmationOpen(false);
    setError("");
    setSubmitting(true);
    try {
      const key = idempotency.current ?? crypto.randomUUID();
      idempotency.current = key;
      const endpoint = paymentMethod === "CASH" ? "/api/cashier/purchases/cash" : "/api/cashier/purchases/create";
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(paymentMethod === "CASH" ? { idempotencyKey: key, confirmCashReceived: true } : { idempotencyKey: key }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Não foi possível registrar a venda.");
      const created = body.purchase as Purchase;
      if (body.receiptReady) {
        setPurchase(created);
      } else {
        setPurchase(created);
        setMessage(typeof body.message === "string" ? body.message : "Aguardando confirmação.");
        setPixCheckout((body.pixCheckout as PixCheckout | null) ?? null);
        setPixModalOpen(paymentMethod === "PIX");
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível concluir a operação.");
    } finally {
      setSubmitting(false);
    }
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (paymentMethod === "CASH") {
      setCashConfirmationOpen(true);
      return;
    }
    await submitPurchase();
  }

  return (
    <section className="feature-card numeric-game-purchase">
      <div className="feature-label numeric-game-heading">NOVO JOGO</div>
      <form onSubmit={submit}>
        <div className="numeric-total-box" aria-live="polite">
          <span>Um bilhete por operação</span>
          <strong>{money(500)}</strong>
          <small>Um número de seis algarismos será gerado automaticamente pelo sistema.</small>
        </div>
        <fieldset className="round-repeat-fieldset round-payment-fieldset" disabled={Boolean(purchase) || submitting}>
            <legend>Forma de recebimento</legend>
            <label><input type="radio" name="numeric-payment" checked={paymentMethod === "PIX"} onChange={() => setPaymentMethod("PIX")} /> Pix</label>
            <label><input type="radio" name="numeric-payment" checked={paymentMethod === "CASH"} onChange={() => setPaymentMethod("CASH")} /> Dinheiro</label>
        </fieldset>
        {error && <p role="alert" className="note-inline form-feedback-error">{error}</p>}
        <button type="submit" disabled={submitting || Boolean(purchase)}>
          {submitting ? "Registrando…" : paymentMethod === "CASH" ? "Confirmar recebimento e emitir bilhete" : "Comprar bilhete — R$ 5,00"}
        </button>
      </form>

      {cashConfirmationOpen && (
        <div className="modal-backdrop" role="presentation">
          <section className="modal-panel" role="dialog" aria-modal="true" aria-labelledby="numeric-cash-confirm-heading">
            <h3 id="numeric-cash-confirm-heading">Confirmar recebimento em dinheiro</h3>
            <p>Confirme somente se você já recebeu integralmente <strong>{money(500)}</strong> do comprador. Ao confirmar, o sistema registrará a venda em dinheiro e emitirá o título digital.</p>
            <button type="button" onClick={() => void submitPurchase()} disabled={submitting}>SIM, RECEBI O DINHEIRO E EMITIR TÍTULO</button>
            <button type="button" className="secondary-button" onClick={() => setCashConfirmationOpen(false)} disabled={submitting}>CANCELAR</button>
          </section>
        </div>
      )}

      {completed && (
        <div role="status" className="note-inline">
          {message || "Recebimento registrado. Aguardando a alocação do título para liberar a consulta."}
          {luckyNumber && <p>Nº DA SORTE: <strong>{luckyNumber}</strong></p>}
          <button type="button" className="secondary-button" onClick={reset}>Nova operação</button>
        </div>
      )}

      {purchase && pixModalOpen && (
        <div className="modal-backdrop" role="presentation">
          <section className="modal-panel pix-modal" role="dialog" aria-modal="true" aria-labelledby="numeric-pix-heading">
            <h3 id="numeric-pix-heading">Pagamento Pix</h3>
            <p>Total: <strong>{money(500)}</strong></p>
            {pixCheckout?.qrCodeBase64 && (
              <div className="pix-checkout">
                <img src={"data:image/png;base64," + pixCheckout.qrCodeBase64} alt="QR Code para pagar o bilhete via Pix" width={240} height={240} />
              </div>
            )}
            {pixCheckout?.copyPaste && (
              <button type="button" className="secondary-button pix-copy-button" onClick={async () => {
                try { await navigator.clipboard.writeText(pixCheckout.copyPaste!); setPixCopied(true); }
                catch { setPixCopied(false); }
              }}>{pixCopied ? "Código copiado!" : "Copiar código Pix"}</button>
            )}
            <p role="status" className="note-inline">{message}</p>
            <button type="button" className="secondary-button pix-close-button" onClick={reset}>Fechar</button>
          </section>
        </div>
      )}

    </section>
  );
}
