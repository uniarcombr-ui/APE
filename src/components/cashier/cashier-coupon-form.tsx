"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import qrcode from "qrcode-generator";

type IssuedCoupon = {
  code: string;
  storeName: string;
  purchaseAmountCents: number;
  groupNumber: string;
  luckyNumber: string;
  qrPayload: string;
};

type IssueResponse = {
  coupon?: IssuedCoupon;
  replayed?: boolean;
  error?: string;
};

const money = (cents: number) => (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function makeIdempotencyKey() {
  const cryptoApi = globalThis.crypto;
  if (typeof cryptoApi.randomUUID === "function") return cryptoApi.randomUUID();
  const bytes = new Uint8Array(24);
  cryptoApi.getRandomValues(bytes);
  return Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("");
}


export function CashierCouponForm({ appMode = false, onScan }: { appMode?: boolean; onScan?: () => void }) {
  const [priceCents, setPriceCents] = useState<number | null>(null);
  const [priceLoading, setPriceLoading] = useState(true);
  const [idempotencyKey, setIdempotencyKey] = useState(() => makeIdempotencyKey());
  const [coupon, setCoupon] = useState<IssuedCoupon | null>(null);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [cashConfirmationOpen, setCashConfirmationOpen] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [printMessage, setPrintMessage] = useState("");

  const couponUrl = coupon?.qrPayload ?? "";
  useEffect(() => {
    let active = true;
    void fetch("/api/cashier/coupons/pix", { cache: "no-store" })
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok || !Number.isSafeInteger(body.priceCents) || body.priceCents < 100) {
          throw new Error(body.error ?? "Não foi possível consultar o preço do título.");
        }
        if (active) setPriceCents(body.priceCents);
      })
      .catch((reason) => {
        if (active) setError(reason instanceof Error ? reason.message : "Falha ao consultar o preço do título.");
      })
      .finally(() => { if (active) setPriceLoading(false); });
    return () => { active = false; };
  }, []);

  const printRequestIdRef = useRef<string | null>(null);
  const qrDataUrl = useMemo(() => {
    if (!couponUrl) return "";
    const qr = qrcode(0, "M");
    qr.addData(couponUrl);
    qr.make();
    return qr.createDataURL(6, 8);
  }, [couponUrl]);

  const newSale = useCallback(() => {
    setCoupon(null);
    setError("");
    setPrintMessage("");
    setIdempotencyKey(makeIdempotencyKey());
  }, []);

  useEffect(() => {
    function onPrintResult(event: Event) {
      const detail = (event as CustomEvent<{ requestId: string; success: boolean; error?: string }>).detail;
      if (!detail || detail.requestId !== printRequestIdRef.current) return;
      printRequestIdRef.current = null;
      setPrinting(false);
      setPrintMessage(detail.success ? "Título de Capitalização impresso." : (detail.error ?? "Falha na impressão."));
      if (detail.success && appMode) window.setTimeout(newSale, 700);
    }
    window.addEventListener("ape:pix-premio-print-result", onPrintResult);
    return () => window.removeEventListener("ape:pix-premio-print-result", onPrintResult);
  }, [appMode, newSale]);


  function printCoupon(ticket: IssuedCoupon) {
    const bridge = window.AndroidPrinter;
    const requestId = globalThis.crypto.randomUUID();
    if (appMode && bridge?.imprimirTituloPixPremioJson) {
      printRequestIdRef.current = requestId;
      setPrinting(true);
      setPrintMessage("");
      try {
        bridge.imprimirTituloPixPremioJson(JSON.stringify({
          groupNumber: ticket.groupNumber,
          luckyNumber: ticket.luckyNumber,
          qrPayload: ticket.qrPayload,
        }), requestId);
      } catch {
        printRequestIdRef.current = null;
        setPrinting(false);
        setPrintMessage("Não foi possível iniciar a impressão.");
      }
      return;
    }
    if (appMode) {
      setPrintMessage("Impressora Bluetooth indisponível. Verifique a conexão da maquininha.");
      return;
    }
    window.print();
  }

  async function issue() {
    if (priceCents === null || priceLoading) {
      setError("O preço do título ainda não está disponível.");
      return;
    }
    setSubmitting(true);
    setError("");
    setPrintMessage("");
    try {
      const response = await fetch("/api/cashier/coupons", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idempotencyKey, confirmCashReceived: true }),
      });
      const body = await response.json() as IssueResponse;
      if (!response.ok || !body.coupon) throw new Error(body.error ?? "Não foi possível emitir o Título de Capitalização.");
      setCoupon(body.coupon);
      if (appMode && window.AndroidPrinter?.imprimirTituloPixPremioJson) {
        window.setTimeout(() => printCoupon(body.coupon!), 0);
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha na emissão. Tente novamente sem alterar a compra.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className={`feature-card cashier-coupon-form${appMode ? " cashier-terminal-sale" : ""}${coupon && appMode ? " has-issued-coupon" : ""}`} aria-labelledby="cashier-coupon-heading">
        {!coupon && <h1 id="cashier-coupon-heading">Novo Título de Capitalização</h1>}
      {!coupon ? (
        <>
          <div className="cashier-terminal-amount-group">
            <span className="cashier-terminal-amount-label">Valor do Título de Capitalização</span>
            <strong className="cashier-terminal-amount" aria-live="polite">
              {priceLoading ? "CONSULTANDO…" : priceCents === null ? "INDISPONÍVEL" : money(priceCents)}
            </strong>
          </div>
          <button className="cashier-terminal-primary" type="button" onClick={() => setCashConfirmationOpen(true)} disabled={submitting || priceLoading || priceCents === null}>{submitting ? "AGUARDE…" : "EMITIR TÍTULO EM DINHEIRO"}</button>
          {cashConfirmationOpen && (
            <div className="modal-backdrop" role="presentation">
              <section className="modal-panel" role="dialog" aria-modal="true" aria-labelledby="cash-coupon-confirm-heading">
                <h2 id="cash-coupon-confirm-heading">Confirmar recebimento em dinheiro</h2>
                <p>Você recebeu integralmente <strong>{priceCents === null ? "o valor do título" : money(priceCents)}</strong> do comprador?</p>
                <p>Ao confirmar, a venda será registrada e o Título de Capitalização será emitido.</p>
                <button className="cashier-terminal-primary" type="button" onClick={() => { setCashConfirmationOpen(false); void issue(); }} disabled={submitting}>SIM, RECEBI O DINHEIRO E EMITIR TÍTULO</button>
                <button type="button" onClick={() => setCashConfirmationOpen(false)} disabled={submitting}>CANCELAR</button>
              </section>
            </div>
          )}
          {onScan && <div className="cashier-terminal-scan-area"><button type="button" className="cashier-terminal-scan" onClick={onScan}>LER QR CODE</button></div>}
          {error && <p role="alert" className="note-inline form-feedback-error">{error}</p>}
        </>
      ) : (
        <>
          <div className="cashier-coupon-ticket">
            <p className="cashier-coupon-ticket-brand"><strong>PIX PRÊMIO</strong></p>
            <p className="cashier-coupon-ticket-store">Nº DO GRUPO: <strong>{coupon.groupNumber}</strong></p>
            <p className="cashier-coupon-ticket-store">Nº DA SORTE: <strong>{coupon.luckyNumber}</strong></p>
            {!appMode && <p>Valor do título: <strong>{money(coupon.purchaseAmountCents)}</strong></p>}
            {qrDataUrl && <img src={qrDataUrl} alt={`QR Code do título ${coupon.code}`} width="240" height="240" /> }
            <p className="cashier-coupon-ticket-code"><strong>{coupon.code}</strong></p>
            <p className="cashier-coupon-ticket-message">Consulte e autentique seu Título de Capitalização pelo QR Code. O prêmio é pago exclusivamente via Pix ao ganhador.</p>
          </div>
          {printMessage && <p role="status" className="note-inline">{printMessage}</p>}
          <div className="round-actions cashier-coupon-actions">
            <button type="button" onClick={() => printCoupon(coupon)} disabled={printing}>{printing ? "IMPRIMINDO…" : "IMPRIMIR TÍTULO"}</button>
            <button type="button" onClick={newSale}>{appMode ? "NOVA COMPRA" : "Nova compra"}</button>
          </div>
        </>
      )}
    </section>
  );
}
