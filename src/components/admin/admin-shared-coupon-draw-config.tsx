"use client";

import { useState } from "react";

type Config = { batchSize: number; winnersPerBatch: number; version: number; updatedAt: string } | null;

export function AdminSharedCouponDrawConfig({ initialConfig }: { initialConfig: Config }) {
  const [config, setConfig] = useState<Config>(initialConfig);
  const [batchSize, setBatchSize] = useState(initialConfig ? String(initialConfig.batchSize) : "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(""); setNotice("");
    const size = Number(batchSize);
    if (!Number.isSafeInteger(size) || size < 1 || size > 100000) {
      setError("Informe um lote entre 1 e 100.000 títulos.");
      return;
    }
    setSaving(true);
    try {
      const response = await fetch("/api/admin/coupon-draw-config", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ batchSize: size, winnersPerBatch: 1 }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Não foi possível salvar a configuração.");
      const saved = body.config as Config;
      setConfig(saved);
      setNotice("Configuração dos próximos lotes compartilhados atualizada.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao salvar a configuração.");
    } finally { setSaving(false); }
  }

  return <section className="feature-card" aria-labelledby="admin-shared-draw-heading">
    <span className="feature-label">Sorteio geral</span>
    <h2 id="admin-shared-draw-heading">Tamanho do grupo global Pix Prêmio</h2>
    <p>Esta configuração é global para todas as lojas. As alterações valem para o próximo grupo criado; o grupo que já está em andamento mantém sua quantidade original.</p>
    {config ? <p>Configuração atual: <strong>{config.batchSize} títulos por grupo</strong> e <strong>{config.winnersPerBatch} ganhador(es)</strong> · Regra v{config.version}</p> : <p className="note-inline">O tamanho do grupo global ainda não foi configurado. Lojas compartilhadas não poderão emitir cupons até que esta regra seja definida.</p>}
    <form className="admin-round-create" onSubmit={submit}>
      <label>Quantidade de títulos por grupo
        <input type="number" inputMode="numeric" min="1" max="100000" step="1" value={batchSize} onChange={(event) => setBatchSize(event.target.value)} required />
      </label>
      <p className="note-inline">Cada lote terá 1 ganhador.</p>
      <div className="round-actions"><button type="submit" disabled={saving}>{saving ? "Salvando…" : config ? "Alterar tamanho do grupo" : "Definir tamanho do grupo"}</button></div>
    </form>
    <div className="form-feedback-slot" aria-live="polite">
      {error && <p role="alert" className="note-inline form-feedback-error">{error}</p>}
      {notice && <p role="status" className="note-inline form-feedback-success">{notice}</p>}
    </div>
  </section>;
}
