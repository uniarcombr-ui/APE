"use client";

import { useState } from "react";
type Pricing = { pixPremioTitleCents: number; superSenaPlayCents: number };
const money = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");
export function AdminProductPricing({ initialPricing }: { initialPricing: Pricing }) {
  const [pix, setPix] = useState(money(initialPricing.pixPremioTitleCents));
  const [sena, setSena] = useState(money(initialPricing.superSenaPlayCents));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  function cents(value: string) {
    const input = value.trim();
    const normalized = input.includes(",") ? input.replace(/\./g, "").replace(",", ".") : input;
    const amount = Number(normalized);
    return Number.isFinite(amount) ? Math.round(amount * 100) : NaN;
  }
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setNotice("");
    const pixCents = cents(pix), senaCents = cents(sena);
    if (![pixCents, senaCents].every(value => Number.isSafeInteger(value) && value >= 500 && value <= 100_000_000)) {
      setError("Informe valores válidos entre R$ 5,00 e R$ 1.000.000,00."); return;
    }
    setSaving(true);
    try {
      const response = await fetch("/api/admin/product-pricing", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ pixPremioTitleCents: pixCents, superSenaPlayCents: senaCents }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Não foi possível salvar.");
      setNotice("Valores atualizados. As próximas compras usarão os novos preços; compras já criadas mantêm o valor original.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Falha ao salvar."); }
    finally { setSaving(false); }
  }
  return <section className="feature-card" aria-labelledby="admin-product-pricing-heading">
    <span className="feature-label">Valores dos produtos</span>
    <h2 id="admin-product-pricing-heading">Configuração de preços</h2>
    <p>Os valores são aplicados às novas compras. Cobranças e compras já registradas preservam seus valores originais.</p>
    <form className="admin-round-create" onSubmit={submit}>
      <label>Valor do título Pix Prêmio (R$)
        <input inputMode="decimal" value={pix} onChange={event => setPix(event.target.value)} required />
      </label>
      <label>Valor do título/jogada Super Sena (R$)
        <input inputMode="decimal" value={sena} onChange={event => setSena(event.target.value)} required />
      </label>
      <div className="round-actions"><button type="submit" disabled={saving}>{saving ? "Salvando…" : "Salvar valores"}</button></div>
    </form>
    <div className="form-feedback-slot" aria-live="polite">
      {error && <p role="alert" className="note-inline form-feedback-error">{error}</p>}
      {notice && <p role="status" className="note-inline form-feedback-success">{notice}</p>}
    </div>
  </section>;
}
