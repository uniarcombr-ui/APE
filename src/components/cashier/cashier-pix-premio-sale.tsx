"use client";

import { useEffect, useRef, useState } from "react";
import { CashierCouponForm } from "@/components/cashier/cashier-coupon-form";

type Checkout = {
  purchaseId: string;
  priceCents: number | null;
  qrCodeBase64: string | null;
  copyPaste: string;
  ticketUrl: string | null;
};

type IssuedTitle = {
  code: string;
  groupNumber: string;
  luckyNumber: string;
  qrPayload: string;
};

const money = (cents: number) =>
  (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function makeIdempotencyKey() {
  return globalThis.crypto.randomUUID();
}

export function CashierPixPremioSale({ appMode = false, onHome }: { appMode?: boolean; onHome?: () => void }) {
  const [priceCents, setPriceCents] = useState<number | null>(null);
  const [checkout, setCheckout] = useState<Checkout | null>(null);
  const [title, setTitle] = useState<IssuedTitle | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [copied, setCopied] = useState(false);
  const [paymentIdempotencyKey, setPaymentIdempotencyKey] = useState(() => makeIdempotencyKey());
  const printRequestId = useRef<string | null>(null);

  useEffect(() => {
    let active = true;
    void fetch("/api/cashier/coupons/pix", { cache: "no-store" })
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok || !Number.isSafeInteger(body.priceCents) || body.priceCents < 100) {
          throw new Error(body.error ?? "Preço do título indisponível.");
        }
        if (active) setPriceCents(body.priceCents);
      })
      .catch((reason) => {
        if (active) setError(reason instanceof Error ? reason.message : "Não foi possível consultar o preço.");
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    function onPrintResult(event: Event) {
      const detail = (event as CustomEvent<{ requestId: string; success: boolean; error?: string }>).detail;
      if (!detail || detail.requestId !== printRequestId.current) return;
      printRequestId.current = null;
      setStatus(detail.success ? "Título enviado à impressora." : (detail.error ?? "Falha na impressão."));
    }
    window.addEventListener("ape:pix-premio-print-result", onPrintResult);
    return () => window.removeEventListener("ape:pix-premio-print-result", onPrintResult);
  }, []);

  useEffect(() => {
    if (!checkout || title) return;
    let active = true;
    let timer: number | undefined;

    const poll = async () => {
      try {
        const response = await fetch(`/api/cashier/purchases/${encodeURIComponent(checkout.purchaseId)}/status`, { cache: "no-store" });
        const body = await response.json();
        if (!response.ok) throw new Error(body.error ?? "Não foi possível consultar o pagamento.");
        if (body.receiptReady && typeof body.receiptCode === "string") {
          const titleResponse = await fetch(`/api/cashier/coupons/${encodeURIComponent(body.receiptCode)}`, { cache: "no-store" });
          const titleBody = await titleResponse.json();
          if (!titleResponse.ok) throw new Error(titleBody.error ?? "Pagamento confirmado, mas não foi possível carregar o título.");
          const coupon = titleBody.coupon;
          const qrPayload = `${window.location.origin}/cupom/${encodeURIComponent(body.receiptCode)}`;
          const issued = {
            code: body.receiptCode,
            groupNumber: coupon.groupNumber,
            luckyNumber: coupon.luckyNumber,
            qrPayload,
          } as IssuedTitle;
          if (active) {
            setTitle(issued);
            setStatus("Pagamento confirmado. Título emitido.");
            if (appMode) {
              const printTitle = window.AndroidPrinter?.imprimirTituloPixPremioJson;
              if (!printTitle) {
                setStatus("Título emitido. Impressora Bluetooth indisponível; conecte a impressora para imprimir.");
              } else {
                const requestId = makeIdempotencyKey();
                printRequestId.current = requestId;
                try {
                  printTitle(JSON.stringify({
                    groupNumber: issued.groupNumber,
                    luckyNumber: issued.luckyNumber,
                    qrPayload: issued.qrPayload,
                  }), requestId);
                } catch {
                  printRequestId.current = null;
                  setStatus("Título emitido, mas não foi possível iniciar a impressão. Verifique a impressora.");
                }
              }
            }
          }
          return;
        }
        if (["FAILED", "CANCELLED", "EXPIRED", "REFUNDED"].includes(body.paymentStatus)
          || ["CANCELLED", "REFUNDED"].includes(body.purchaseStatus)) {
          if (active) {
            setStatus(body.paymentStatus === "REFUNDED" || body.purchaseStatus === "REFUNDED"
              ? "Pagamento Pix estornado."
              : body.paymentStatus === "EXPIRED"
                ? "Cobrança Pix expirada."
                : body.paymentStatus === "CANCELLED" || body.purchaseStatus === "CANCELLED"
                  ? "Cobrança Pix cancelada."
                  : "Pagamento Pix não aprovado.");
          }
          return;
        }
        if (active) {
          setStatus(body.reconciliationRequired
            ? "Pagamento recebido pelo provedor. Finalizando a confirmação e emissão do título…"
            : "Aguardando confirmação do pagamento Pix…");
          timer = window.setTimeout(poll, 4000);
        }
      } catch (reason) {
        if (active) {
          setError(reason instanceof Error ? reason.message : "Falha ao consultar pagamento.");
          timer = window.setTimeout(poll, 6000);
        }
      }
    };

    void poll();
    return () => {
      active = false;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [checkout, title, appMode]);

  async function createCheckout() {
    setBusy(true);
    setError("");
    setStatus("Preparando cobrança Pix…");
    try {
      const response = await fetch("/api/cashier/coupons/pix", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idempotencyKey: paymentIdempotencyKey }),
      });
      const body = await response.json();
      if (!response.ok || !body.purchase?.id) {
        throw new Error(body.error ?? "Não foi possível gerar a cobrança Pix.");
      }
      if (body.pixCheckout?.copyPaste) {
        setCheckout({
          purchaseId: body.purchase.id,
          priceCents: body.purchase.totalCents ?? priceCents,
          qrCodeBase64: body.pixCheckout.qrCodeBase64 ?? null,
          copyPaste: body.pixCheckout.copyPaste,
          ticketUrl: body.pixCheckout.ticketUrl ?? null,
        });
      } else if (body.paymentActionRequired === false) {
        setCheckout({
          purchaseId: body.purchase.id,
          priceCents: body.purchase.totalCents ?? priceCents,
          qrCodeBase64: "",
          copyPaste: "",
          ticketUrl: null,
        });
      } else {
        throw new Error(body.message ?? "QR Code Pix ainda não está disponível. Tente novamente.");
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao preparar pagamento.");
      setStatus("");
    } finally {
      setBusy(false);
    }
  }

  async function copyPixCode() {
    if (!checkout?.copyPaste) return;
    try {
      await navigator.clipboard.writeText(checkout.copyPaste);
      setCopied(true);
    } catch {
      setError("Não foi possível copiar o código Pix neste aparelho.");
    }
  }

  function newTitle() {
    setCheckout(null);
    setTitle(null);
    setError("");
    setStatus("");
    setCopied(false);
    setPaymentIdempotencyKey(makeIdempotencyKey());
  }

  return (
    <section className="feature-card cashier-coupon-form cashier-terminal-sale" aria-labelledby="pix-premio-sale-heading">
      {onHome && <button type="button" className="cashier-terminal-back" onClick={onHome}>← VOLTAR</button>}
      <h2 id="pix-premio-sale-heading">PIX PRÊMIO</h2>
      {!checkout && !title && (
        <>
          <p>Valor do Título de Capitalização</p>
          <strong className="cashier-terminal-amount">{priceCents === null ? "CONSULTANDO…" : money(priceCents)}</strong>
          <button className="cashier-terminal-primary" type="button" onClick={() => void createCheckout()} disabled={busy || priceCents === null}>
            {busy ? "AGUARDE…" : "GERAR PAGAMENTO PIX"}
          </button>
        </>
      )}
      {checkout && !title && (
        <>
          <p>Pagamento do título: <strong>{checkout.priceCents === null ? "—" : money(checkout.priceCents)}</strong></p>
          {checkout.qrCodeBase64 && <img src={`data:image/png;base64,${checkout.qrCodeBase64}`} alt="QR Code para pagamento Pix do título" width="240" height="240" />}
          {checkout.copyPaste && <button type="button" onClick={() => void copyPixCode()}>{copied ? "CÓDIGO PIX COPIADO" : "COPIAR CÓDIGO PIX"}</button>}
          <p role="status">{status}</p>
          {["Cobrança Pix expirada.", "Cobrança Pix cancelada.", "Pagamento Pix não aprovado.", "Pagamento Pix estornado."].includes(status) && <button type="button" onClick={newTitle}>NOVA TENTATIVA</button>}
          <p>O título somente será emitido após confirmação efetiva do pagamento pelo servidor.</p>
        </>
      )}
      {title && (
        <>
          <p>Nº DO GRUPO: <strong>{title.groupNumber}</strong></p>
          <p>Nº DA SORTE: <strong>{title.luckyNumber}</strong></p>
          <p>Pagamento confirmado. O Título de Capitalização foi emitido.</p>
          {status && <p role="status">{status}</p>}
          <a href={title.qrPayload} target="_blank" rel="noreferrer">CONSULTAR TÍTULO</a>
          <button type="button" onClick={newTitle}>NOVO TÍTULO</button>
        </>
      )}
      {error && <p role="alert" className="note-inline form-feedback-error">{error}</p>}
    </section>
  );
}


export function CashierPixPremioWorkspace({ appMode = false }: { appMode?: boolean }) {
  const [method, setMethod] = useState<"choose" | "PIX" | "CASH">("choose");

  if (method === "PIX") {
    return (
      <>
        <button type="button" className="cashier-terminal-back" onClick={() => setMethod("choose")}>← VOLTAR</button>
        <CashierPixPremioSale appMode={appMode} />
      </>
    );
  }

  if (method === "CASH") {
    return (
      <>
        <button type="button" className="cashier-terminal-back" onClick={() => setMethod("choose")}>← VOLTAR</button>
        <CashierCouponForm appMode={appMode} />
      </>
    );
  }

  return (
    <div className="cashier-pix-premio-payment-methods">
      <button type="button" className="cashier-terminal-primary" onClick={() => setMethod("PIX")}>PIX</button>
      <button type="button" className="cashier-terminal-primary" onClick={() => setMethod("CASH")}>DINHEIRO</button>
    </div>
  );
}
