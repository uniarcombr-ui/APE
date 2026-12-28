"use client";

import { useEffect, useRef, useState } from "react";
import { createReceiptQrDataUrl } from "@/components/receipts/receipt-qr";

type ReceiptData = {
  purchaseId: string;
  receiptCode: string;
  paymentStatus: "CONFIRMED";
  issuedAt: string;
  paymentMethod: string;
  totalCents: number;
  currency: string;
  customerLabel: string | null;
  cashierLabel: string | null;
  entries: Array<{ numberValue: string; roundCode: string; resultAt: string; stakeCents: number }>;
  title: {
    productName: "SUPER SENA";
    documentType: "TÍTULO DE CAPITALIZAÇÃO";
    luckyNumber: string;
    qrPayload: string;
  };
};

declare global {
  interface Window {
    AndroidPrinter?: {
      imprimirSuperSenaReciboJson?: (json: string, requestId: string) => void;
    };
  }
}

const MAX_MANUAL_RETRIES = 2;

export function PlayerPurchaseReceipt({ purchaseId, autoOpen = false, onClose }: { purchaseId: string; autoOpen?: boolean; onClose?: () => void }) {
  const [receipt, setReceipt] = useState<{ purchaseId: string; data: ReceiptData } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [manualRetries, setManualRetries] = useState(0);
  const [printing, setPrinting] = useState(false);
  const [printMessage, setPrintMessage] = useState("");
  const loadingRef = useRef(false);
  const requestRef = useRef<AbortController | null>(null);
  const printRequestRef = useRef<string | null>(null);
  const printTimeoutRef = useRef<number | null>(null);
  const printHandlerRef = useRef<EventListener | null>(null);

  async function loadReceipt(isManualRetry = false) {
    if (loadingRef.current) return;
    loadingRef.current = true;
    const controller = new AbortController();
    requestRef.current = controller;
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`/api/player/purchases/${encodeURIComponent(purchaseId)}/receipt`, {
        cache: "no-store",
        signal: controller.signal,
      });
      const body = await response.json() as { receipt?: ReceiptData; error?: string };
      if (!response.ok || !body.receipt?.title) {
        throw new Error(body.error ?? "Título de Capitalização indisponível.");
      }
      if (!controller.signal.aborted && requestRef.current === controller) setReceipt({ purchaseId, data: body.receipt });
    } catch (reason) {
      if (!controller.signal.aborted && requestRef.current === controller) {
        setError(reason instanceof Error ? reason.message : "Não foi possível carregar o Título de Capitalização.");
        if (isManualRetry) setManualRetries((value) => value + 1);
      }
    } finally {
      if (requestRef.current === controller) {
        requestRef.current = null;
        loadingRef.current = false;
        setLoading(false);
      }
    }
  }

  useEffect(() => {
    const timer = autoOpen ? window.setTimeout(() => { void loadReceipt(); }, 0) : null;
    return () => {
      if (timer !== null) window.clearTimeout(timer);
      requestRef.current?.abort();
      requestRef.current = null;
      loadingRef.current = false;
      if (printTimeoutRef.current !== null) window.clearTimeout(printTimeoutRef.current);
      if (printHandlerRef.current) window.removeEventListener("ape:super-sena-print-result", printHandlerRef.current);
      printTimeoutRef.current = null;
      printHandlerRef.current = null;
      printRequestRef.current = null;
    };
    // The purchase ID is stable for this mounted receipt component.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoOpen, purchaseId]);

  async function printTitle() {
    const nativePrint = window.AndroidPrinter?.imprimirSuperSenaReciboJson;
    if (!nativePrint || !receipt || printing) {
      if (!nativePrint) setPrintMessage("A impressão do Título está disponível no aplicativo APE com a impressora conectada.");
      return;
    }
    const requestId = crypto.randomUUID();
    printRequestRef.current = requestId;
    setPrinting(true);
    setPrintMessage("Enviando Título de Capitalização à impressora…");
    const handleResult = (event: Event) => {
      const detail = (event as CustomEvent<{ requestId: string; success: boolean; error?: string }>).detail;
      if (!detail || detail.requestId !== requestId) return;
      window.removeEventListener("ape:super-sena-print-result", handleResult);
      if (printTimeoutRef.current !== null) window.clearTimeout(printTimeoutRef.current);
      printTimeoutRef.current = null;
      printHandlerRef.current = null;
      printRequestRef.current = null;
      setPrinting(false);
      setPrintMessage(detail.success ? "Título de Capitalização enviado à impressora." : (detail.error || "Não foi possível imprimir o Título."));
    };
    printHandlerRef.current = handleResult;
    window.addEventListener("ape:super-sena-print-result", handleResult);
    printTimeoutRef.current = window.setTimeout(() => {
      window.removeEventListener("ape:super-sena-print-result", handleResult);
      printTimeoutRef.current = null;
      printHandlerRef.current = null;
      printRequestRef.current = null;
      setPrinting(false);
      setPrintMessage("A impressora não confirmou o resultado. Confira o papel e a conexão antes de tentar novamente.");
    }, 20_000);
    try {
      nativePrint(JSON.stringify({
        luckyNumber: receipt.data.title.luckyNumber,
        qrPayload: receipt.data.title.qrPayload,
      }), requestId);
    } catch {
      window.removeEventListener("ape:super-sena-print-result", handleResult);
      if (printTimeoutRef.current !== null) window.clearTimeout(printTimeoutRef.current);
      printTimeoutRef.current = null;
      printHandlerRef.current = null;
      printRequestRef.current = null;
      setPrinting(false);
      setPrintMessage("Não foi possível iniciar a impressão. Verifique o aplicativo APE e a impressora.");
    }
  }

  const canRetry = manualRetries < MAX_MANUAL_RETRIES;
  const currentReceipt = receipt?.purchaseId === purchaseId ? receipt.data : null;

  return (
    <div className="player-purchase-receipt">
      {!currentReceipt && !autoOpen && (
        <button type="button" onClick={() => { void loadReceipt(); }} disabled={loading}>
          {loading ? "Carregando Título…" : "Consultar / imprimir Título de Capitalização"}
        </button>
      )}
      {error && (
        <div className="note-inline" role="alert">
          <p>{error}</p>
          <p>Referência da venda: <strong>{purchaseId}</strong>. Não faça outra venda nem outro pagamento.</p>
          {canRetry ? (
            <button type="button" onClick={() => { void loadReceipt(true); }} disabled={loading}>
              {loading ? "Consultando…" : `Tentar novamente (${manualRetries + 1}/${MAX_MANUAL_RETRIES})`}
            </button>
          ) : (
            <p>As tentativas foram concluídas. Encaminhe a referência à administração para recuperar o título original.</p>
          )}
        </div>
      )}
      {currentReceipt && (
        <div className="modal-backdrop" role="presentation">
          <section className="modal-panel receipt-modal" role="dialog" aria-modal="true" aria-labelledby="receipt-heading">
            <h2 id="receipt-heading">Título de Capitalização</h2>
            <div className="super-sena-title-preview">
              <strong>SUPER SENA</strong>
              <span>TÍTULO DE CAPITALIZAÇÃO</span>
              <span>Nº DA SORTE</span>
              <strong className="super-sena-lucky-number">{currentReceipt.title.luckyNumber}</strong>
              <img src={createReceiptQrDataUrl(currentReceipt.title.qrPayload)} alt="QR Code para consultar e autenticar o Título de Capitalização" width={220} height={220} />
              <small>Consulte e autentique seu título pelo QR Code.</small>
              <small>APE — Assessoria de Promoção e Eventos</small>
            </div>
            <button type="button" onClick={() => { void printTitle(); }} disabled={printing}>
              {printing ? "Imprimindo…" : "Imprimir Título"}
            </button>
            {printMessage && <p className="note-inline" role="status">{printMessage}</p>}
            <button type="button" className="secondary-button" onClick={() => { setReceipt(null); onClose?.(); }}>Fechar</button>
          </section>
        </div>
      )}
    </div>
  );
}
