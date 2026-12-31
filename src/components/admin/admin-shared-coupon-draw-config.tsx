"use client";

import { useState } from "react";

type Config = { batchSize: number; winnersPerBatch: number; version: number; updatedAt: string } | null;

export function AdminSharedCouponDrawConfig({ initialConfig }: { initialConfig: Config }) {
  const [config, setConfig] = useState<Config>(initialConfig);
  const [batchSize, setBatchSize] = useState(initialConfig ? String(initialConfig.batchSize) : "");
  const [winnersPerBatch, setWinnersPerBatch] = useState(initialConfig ? String(initialConfig.winnersPerBatch) : "1");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(""); setNotice("");
    const size = Number(batchSize);
    const winners = Number(winnersPerBatch);
    if (!Number.isSafeInteger(size) || size < 1 || size > 100000) {
      setError("Informe um grupo entre 1 e 100.000 títulos.");
      return;
    }
    if (!Number.isSafeInteger(winners) || winners < 1 || winners > size) {
      setError("A quantidade de ganhadores deve ser de 1 até o tamanho do grupo.");
      return;
    }
    setSaving(true);
    try {
      const response = await fetch("/api/admin/coupon-draw-config", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ batchSize: size, winnersPerBatch: winners }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Não foi possível salvar a configuração.");
      const saved = body.config as Config;
      setConfig(saved);
      setBatchSize(String(saved?.batchSize ?? size));
      setWinnersPerBatch(String(saved?.winnersPerBatch ?? winners));
      setNotice("Tamanho do grupo e quantidade de ganhadores configurados para os próximos grupos Pix Prêmio.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao salvar a configuração.");
    } finally { setSaving(false); }
  }

  return <section className="feature-card" aria-labelledby="admin-shared-draw-heading">
    <span className="feature-label">Sorteio geral</span>
    <h2 id="admin-shared-draw-heading">Tamanho do grupo global Pix Prêmio</h2>
    <p>Esta configuração é global para todas as lojas. As alterações valem para o próximo grupo criado; o grupo que já está em andamento mantém sua quantidade original.</p>
    {config ? <p>Configuração atual: <strong>{config.batchSize} títulos por grupo</strong> e <strong>{config.winnersPerBatch} ganhador(es)</strong> · Regra v{config.version}</p> : <p className="note-inline">O tamanho do grupo global ainda não foi configurado. Nenhuma loja poderá emitir títulos Pix Prêmio até que esta regra seja definida.</p>}
    <form className="admin-round-create" onSubmit={submit}>
      <label>Quantidade de títulos por grupo
        <input type="number" inputMode="numeric" min="1" max="100000" step="1" value={batchSize} onChange={(event) => setBatchSize(event.target.value)} required />
      </label>
      <label>Quantidade de ganhadores por grupo
        <input type="number" inputMode="numeric" min="1" max={batchSize || "100000"} step="1" value={winnersPerBatch} onChange={(event) => setWinnersPerBatch(event.target.value)} required />
      </label>
      <p className="note-inline">Os 50% da arrecadação destinados ao prêmio serão divididos igualmente entre os ganhadores sorteados. O grupo em andamento mantém a quantidade configurada quando foi criado.</p>
      <div className="round-actions"><button type="submit" disabled={saving}>{saving ? "Salvando…" : config ? "Salvar configuração do grupo" : "Definir configuração do grupo"}</button></div>
    </form>
    <div className="form-feedback-slot" aria-live="polite">
      {error && <p role="alert" className="note-inline form-feedback-error">{error}</p>}
      {notice && <p role="status" className="note-inline form-feedback-success">{notice}</p>}
    </div>
  </section>;
}
