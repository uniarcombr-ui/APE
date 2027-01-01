"use client";

import { useCallback, useEffect, useState } from "react";

type Cashier = {
  id: string; username: string; fullName: string | null; whatsapp: string | null;
  status: string;
  pixKeyMasked: string | null; pixKeyType: string | null; createdAt: string;
};
const empty = { fullName: "", username: "", password: "", whatsapp: "", pixKey: "", pixKeyType: "CPF" };

export function AdminCashierManager() {
  const [cashiers, setCashiers] = useState<Cashier[]>([]);
  const [form, setForm] = useState(empty);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingKey, setEditingKey] = useState("");
  const [editingType, setEditingType] = useState("CPF");

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/admin/cashiers", { cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Não foi possível carregar os Vendedores.");
      setCashiers(body.cashiers as Cashier[]);
      setError("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao consultar Vendedores.");
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { const timer = window.setTimeout(() => { void load(); }, 0); return () => window.clearTimeout(timer); }, [load]);

  async function updatePixKey(cashierId: string) {
    setSaving(true); setError(""); setNotice("");
    try {
      const response = await fetch(`/api/admin/cashiers/${encodeURIComponent(cashierId)}/pix-key`, {
        method: "PATCH", headers: { "content-type": "application/json" },
        body: JSON.stringify({ pixKey: editingKey, pixKeyType: editingType }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Não foi possível atualizar a chave Pix.");
      setEditingId(null); setEditingKey("");
      setNotice("Chave Pix do Vendedor atualizada e protegida.");
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao atualizar chave Pix.");
    } finally { setSaving(false); }
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/admin/cashiers", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify(form),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Não foi possível cadastrar o Vendedor.");
      setForm(empty);
      setNotice("Vendedor cadastrado com chave Pix protegida. Ele deverá alterar a senha no primeiro acesso.");
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao cadastrar Vendedor.");
    } finally { setSaving(false); }
  }

  return <section className="feature-card" aria-labelledby="admin-cashiers-heading">
    <span className="feature-label">Contas operacionais</span>
    <h2 id="admin-cashiers-heading">Vendedores</h2>
    <p>O Administrador Geral cria a conta e cadastra a chave Pix usada automaticamente no saque. O Vendedor não precisa informar a chave novamente.</p>
    <form className="admin-round-create" onSubmit={submit}>
      <h3>Cadastrar Vendedor</h3>
      <label>Nome completo<input value={form.fullName} onChange={(event) => setForm({ ...form, fullName: event.target.value })} minLength={3} maxLength={120} required /></label>
      <label>Usuário de acesso<input autoComplete="username" value={form.username} onChange={(event) => setForm({ ...form, username: event.target.value })} minLength={3} maxLength={24} pattern="[A-Za-z0-9_.-]+" required /></label>
      <label>Senha inicial<input type="password" autoComplete="new-password" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} minLength={6} maxLength={1024} required /></label>
      <label>WhatsApp<input type="tel" value={form.whatsapp} onChange={(event) => setForm({ ...form, whatsapp: event.target.value })} minLength={10} maxLength={24} required /></label>
      <label>Tipo da chave Pix<select value={form.pixKeyType} onChange={(event) => setForm({ ...form, pixKeyType: event.target.value })}><option value="CPF">CPF</option><option value="CNPJ">CNPJ</option><option value="EMAIL">E-mail</option><option value="PHONE">Telefone</option><option value="EVP">Chave aleatória</option></select></label>
      <label>Chave Pix<input value={form.pixKey} onChange={(event) => setForm({ ...form, pixKey: event.target.value })} maxLength={200} required /></label>
      <div className="round-actions"><button type="submit" disabled={saving}>{saving ? "Cadastrando…" : "Criar Vendedor"}</button></div>
    </form>
    {error && <p role="alert" className="note-inline">{error}</p>}
    {notice && <p role="status" className="note-inline">{notice}</p>}
    <h3>Contas cadastradas</h3>
    {loading ? <p>Carregando…</p> : cashiers.length === 0 ? <p>Nenhum Vendedor cadastrado.</p> : <div className="admin-round-list">
      {cashiers.map((cashier) => <article className="round-option" key={cashier.id}>
        <strong>{cashier.fullName || cashier.username}</strong>
        <p>Usuário: {cashier.username} · WhatsApp: {cashier.whatsapp || "—"}</p>
        <p>Chave Pix: {cashier.pixKeyMasked || "Não cadastrada"} · {cashier.pixKeyType || "—"}</p>
        <p>Status: {cashier.status === "ACTIVE" ? "Ativo" : cashier.status}</p>
        {editingId === cashier.id ? <div className="round-actions">
          <label>Nova chave Pix<input value={editingKey} onChange={(event) => setEditingKey(event.target.value)} maxLength={200} /></label>
          <label>Tipo da chave<select value={editingType} onChange={(event) => setEditingType(event.target.value)}><option value="CPF">CPF</option><option value="CNPJ">CNPJ</option><option value="EMAIL">E-mail</option><option value="PHONE">Telefone</option><option value="EVP">Chave aleatória</option></select></label>
          <button type="button" disabled={saving || !editingKey.trim()} onClick={() => void updatePixKey(cashier.id)}>Salvar chave Pix</button>
          <button type="button" disabled={saving} onClick={() => { setEditingId(null); setEditingKey(""); }}>Cancelar</button>
        </div> : <button type="button" disabled={saving} onClick={() => { setEditingId(cashier.id); setEditingKey(""); setEditingType(cashier.pixKeyType || "CPF"); }}>Alterar chave Pix</button>}
      </article>)}
    </div>}
  </section>;
}
