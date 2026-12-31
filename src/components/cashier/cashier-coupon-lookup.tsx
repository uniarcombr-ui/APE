"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import jsQR from "jsqr";

type CouponLookup = {
  coupon: {
    code: string;
    groupNumber: string;
    luckyNumber: string;
    status: string;
    prizeAmountCents: number | null;
    purchaseAmountCents: number;
    batchStatus: string;
  };
};

const money = (cents: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);

function couponCodeFromValue(value: string): string | null {
  const cleaned = value.replace(/[\u200B-\u200D\uFEFF]/g, "").trim();
  const direct = cleaned.replace(/\s+/g, "").match(/^[A-Za-z0-9_-]{24}$/)?.[0];
  if (direct) return direct;
  try {
    const url = new URL(cleaned);
    if (typeof window !== "undefined" && url.origin !== window.location.origin) return null;
    return url.pathname.match(/^\/Título de Capitalização\/([A-Za-z0-9_-]{24})\/?$/)?.[1] ?? null;
  } catch {
    return null;
  }
}

export function CashierCouponLookup({ onHome }: { onHome?: () => void } = {}) {
  const [code, setCode] = useState("");
  const [result, setResult] = useState<CouponLookup | null>(null);
  const [loading, setLoading] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const isApk = useSyncExternalStore(
    () => () => undefined,
    () => document.documentElement.classList.contains("is-apk"),
    () => false,
  );
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const frameRef = useRef<number | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  function stopScanner() {
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    frameRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setScanning(false);
  }

  useEffect(() => () => {
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    streamRef.current?.getTracks().forEach((track) => track.stop());
  }, []);

  async function lookup(rawValue: string) {
    const normalized = couponCodeFromValue(rawValue);
    if (!normalized) {
      setError("Informe ou leia o QR Code completo de um Título de Capitalização.");
      return;
    }
    setLoading(true);
    setError("");
    setNotice("");
    setResult(null);
    setCode(normalized);
    try {
      const response = await fetch("/api/cashier/coupons/" + encodeURIComponent(normalized), { cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Não foi possível consultar o Título de Capitalização.");
      setResult(body as CouponLookup);
      setNotice("Consulta realizada. O resgate do prêmio é feito pelo próprio ganhador na página pública do Título de Capitalização.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao consultar o Título de Capitalização.");
    } finally {
      setLoading(false);
    }
  }

  async function startScanner() {
    setError("");
    setNotice("");
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("Este navegador não permite acessar a câmera. Use um navegador atualizado com HTTPS.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      streamRef.current = stream;
      setScanning(true);
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas) throw new Error("Leitor de QR Code indisponível.");
      video.srcObject = stream;
      await video.play();
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) throw new Error("Não foi possível iniciar a leitura da câmera.");
      let lastScanAt = 0;
      const scan = (now: number) => {
        if (!streamRef.current || !videoRef.current) return;
        if (now - lastScanAt >= 180 && video.videoWidth > 0 && video.videoHeight > 0) {
          lastScanAt = now;
          const width = Math.min(video.videoWidth, 960);
          const height = Math.round(video.videoHeight * width / video.videoWidth);
          canvas.width = width;
          canvas.height = height;
          context.drawImage(video, 0, 0, width, height);
          const scanned = jsQR(context.getImageData(0, 0, width, height).data, width, height, { inversionAttempts: "dontInvert" });
          if (scanned) {
            stopScanner();
            const scannedCode = couponCodeFromValue(scanned.data);
            if (scannedCode) void lookup(scannedCode);
            else setError("QR Code inválido. Aponte para o QR Code de um Título de Capitalização Meu Vale Pix.");
            return;
          }
        }
        frameRef.current = requestAnimationFrame(scan);
      };
      frameRef.current = requestAnimationFrame(scan);
    } catch (reason) {
      stopScanner();
      const name = reason instanceof DOMException ? reason.name : "";
      setError(name === "NotAllowedError"
        ? "Permita o acesso à câmera nas configurações do navegador."
        : name === "NotFoundError"
          ? "Nenhuma câmera foi encontrada neste aparelho."
          : "Não foi possível acessar a câmera. Verifique a permissão e tente novamente.");
    }
  }

  function statusLabel(coupon: CouponLookup["coupon"]) {
    if (coupon.status === "ACTIVE" && coupon.batchStatus === "DRAWN") return "Título de Capitalização não premiado";
    const labels: Record<string, string> = {
      ACTIVE: "Aguardando sorteio",
      WINNER: "Premiado",
      REDEEMED: "Resgatado",
      EXPIRED: "Expirado",
      STORE_CLAIMABLE: "Prêmio abandonado disponível para a loja",
      STORE_REDEEMED: "Prêmio abandonado resgatado pela loja",
    };
    return labels[coupon.status] ?? coupon.status;
  }

  return (
    <>
      {onHome && (
        <div className="cashier-coupon-lookup-backbar">
          <button type="button" className="cashier-terminal-back" onClick={onHome} aria-label="Voltar para a tela anterior">
            <span aria-hidden="true">←</span> VOLTAR
          </button>
        </div>
      )}
      <section className={`feature-card cashier-coupon-lookup${isApk ? " cashier-terminal-lookup" : ""}`} aria-labelledby="cashier-coupon-lookup-heading">
        {!isApk && <span className="feature-label">Consulta de Títulos de Capitalização</span>}
        <h2 id="cashier-coupon-lookup-heading">{isApk ? "Consultar Título de Capitalização" : "Ler QR Code e consultar Título de Capitalização"}</h2>
        {!isApk && <p className="cashier-coupon-lookup-description">Consulte a situação do Título de Capitalização. O ganhador solicita o prêmio diretamente pelo próprio celular, na página pública do Título de Capitalização, informando sua chave Pix.</p>}
        <div className="cashier-qr-scanner">
          <div className="cashier-qr-camera" hidden={!scanning}>
            <video ref={videoRef} muted playsInline aria-label="Câmera para leitura do QR Code do Título de Capitalização" />
            <p>Aponte a câmera para o QR Code do Título de Capitalização.</p>
            <button type="button" className="cashier-qr-cancel" onClick={stopScanner}>Cancelar leitura</button>
          </div>
          {!scanning && <button type="button" className="cashier-qr-start" onClick={() => void startScanner()} disabled={loading}>
            {loading ? "Consultando Título de Capitalização…" : "Ler QR Code"}
          </button>}
          <canvas ref={canvasRef} className="cashier-qr-canvas" aria-hidden="true" />
        </div>
        {!isApk && <form className="admin-round-create" onSubmit={(event) => { event.preventDefault(); void lookup(code); }}>
          <label htmlFor="cashier-coupon-code">Ou digite o código do Título de Capitalização</label>
          <input id="cashier-coupon-code" value={code} onChange={(event) => setCode(event.target.value)} maxLength={512} autoComplete="off" inputMode="text" />
          <button type="submit" disabled={loading || !couponCodeFromValue(code)}>{loading ? "Consultando…" : "Consultar Título de Capitalização"}</button>
        </form>}
        {error && <p role="alert" className="note-inline form-feedback-error">{error}</p>}
        {notice && <p role="status" className="note-inline">{notice}</p>}
        {result && <article className="cashier-coupon-summary">
          <strong>{statusLabel(result.coupon)}</strong>
          <p>Título: <strong>{result.coupon.code}</strong></p>
          <p>Nº do grupo: <strong>{result.coupon.groupNumber}</strong></p>
          <p>Nº da sorte: <strong>{result.coupon.luckyNumber}</strong></p>
          {result.coupon.status === "WINNER" && <p>Valor do prêmio: <strong>{result.coupon.prizeAmountCents === null ? "A calcular" : money(result.coupon.prizeAmountCents)}</strong></p>}
          {result.coupon.status === "WINNER" && <p>O ganhador deve abrir o QR Code no próprio celular e solicitar o pagamento na página pública. A maquininha não realiza saque nem transferência de prêmio.</p>}
        </article>}
      </section>
    </>
  );
}
