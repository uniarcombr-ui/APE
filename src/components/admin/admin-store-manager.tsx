"use client";

import { useCallback, useEffect, useState } from "react";

type Store = {
  id: string;
  name: string;
  status: "ACTIVE" | "BLOCKED" | "PENDING";
  storePixKey: { keyMasked: string; keyType: string; validated: boolean } | null;
  createdAt: string;
  adminUser: { id: string; username: string; fullName: string | null; whatsapp: string | null; status: string };
  _count: { users: number };
};

const emptyForm = {
  name: "", adminFullName: "", username: "", password: "", whatsapp: "",
  storePixKey: "", storePixKeyType: "CPF", storePixKeyOwnershipConfirmed: false,
};

export function AdminStoreManager() {
  const [stores, setStores] = useState<Store[]>([]);
  const [form, setForm] = useState(emptyForm);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editingStoreId, setEditingStoreId] = useState<string | null>(null);
  const [editingPixKey, setEditingPixKey] = useState("");
  const [editingPixKeyType, setEditingPixKeyType] = useState("CPF");
  const [editingPixKeyOwnershipConfirmed, setEditingPixKeyOwnershipConfirmed] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/admin/stores", { cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Não foi possível carregar as lojas.");
      setStores(body.stores as Store[]);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao carregar as lojas.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  async function saveStorePixKey(storeId: string) {
    setError(""); setNotice("");
    if (!editingPixKey.trim()) { setError("Informe a nova chave Pix."); return; }
    setSaving(true);
    try {
      const response = await fetch(`/api/admin/stores/${storeId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          storePixKey: editingPixKey.trim(),
          storePixKeyType: editingPixKeyType,
          storePixKeyOwnershipConfirmed: editingPixKeyOwnershipConfirmed,
        }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Não foi possível atualizar a chave Pix.");
      setEditingStoreId(null); setEditingPixKey("");
      setNotice("Chave Pix da loja atualizada.");
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao atualizar a chave Pix.");
    } finally { setSaving(false); }
  }

  async function changeStoreStatus(storeId: string, status: "ACTIVE" | "BLOCKED") {
    setError(""); setNotice(""); setSaving(true);
    try {
      const response = await fetch(`/api/admin/stores/${storeId}/status`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Não foi possível alterar o status da loja.");
      setNotice(status === "BLOCKED" ? "Loja bloqueada. Sessões dos acessos vinculados foram encerradas." : "Loja ativada.");
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao alterar o status da loja.");
    } finally { setSaving(false); }
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(""); setNotice(""); setSaving(true);
    try {
      const response = await fetch("/api/admin/stores", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: form.name, adminFullName: form.adminFullName, username: form.username,
          password: form.password, whatsapp: form.whatsapp,
          storePixKey: form.storePixKey, storePixKeyType: form.storePixKeyType,
          storePixKeyOwnershipConfirmed: form.storePixKeyOwnershipConfirmed,
        }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error([body.error ?? "Não foi possível cadastrar a loja.", body.reference ? `Referência: ${body.reference}` : ""].filter(Boolean).join(" "));
      setForm(emptyForm);
      setNotice("Loja e administrador cadastrados. A loja usará a fila global Pix Prêmio e a comissão padrão de 20% do cambista.");
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao cadastrar a loja.");
    } finally {
      setSaving(false);
    }
  }

  return <section className="feature-card" aria-labelledby="admin-stores-heading">
    <span className="feature-label">Estabelecimentos</span>
    <h2 id="admin-stores-heading">Lojas e administradores</h2>
    <p>Cadastre lojas, administradores e a chave Pix operacional. A fila Pix Prêmio é global e a comissão do cambista é fixa em 20%; preço dos títulos e tamanho do grupo são configurados nas seções próprias do Administrador Geral.</p>
    <form className="admin-round-create" onSubmit={submit}>
      <h3>Cadastrar loja</h3>
      <label>Nome do estabelecimento
        <input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} minLength={2} maxLength={160} required />
      </label>
      <label>Nome completo do administrador
        <input value={form.adminFullName} onChange={(event) => setForm({ ...form, adminFullName: event.target.value })} minLength={3} maxLength={120} required />
      </label>
      <label>Usuário de acesso
        <input autoComplete="username" value={form.username} onChange={(event) => setForm({ ...form, username: event.target.value })} minLength={3} maxLength={24} pattern="[A-Za-z0-9_.-]+" required />
      </label>
      <label>Senha inicial
        <input type="password" autoComplete="new-password" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} minLength={6} maxLength={1024} required />
      </label>
      <label>WhatsApp do administrador
        <input type="tel" value={form.whatsapp} onChange={(event) => setForm({ ...form, whatsapp: event.target.value })} minLength={10} maxLength={24} required />
      </label>
      <label>Tipo da chave Pix da loja
        <select value={form.storePixKeyType} onChange={(event) => setForm({ ...form, storePixKeyType: event.target.value })}>
          <option value="CPF">CPF</option><option value="CNPJ">CNPJ</option><option value="EMAIL">E-mail</option><option value="PHONE">Telefone</option><option value="EVP">Chave aleatória</option>
        </select>
      </label>
      <label>Chave Pix da loja
        <input value={form.storePixKey} onChange={(event) => setForm({ ...form, storePixKey: event.target.value })} maxLength={200} required />
      </label>
      <label className="checkbox-label"><input type="checkbox" checked={form.storePixKeyOwnershipConfirmed} onChange={(event) => setForm({ ...form, storePixKeyOwnershipConfirmed: event.target.checked })} /> Confirmo que a titularidade desta chave Pix foi conferida.</label>
      <div className="round-actions">
        <button type="submit" disabled={saving}>{saving ? "Cadastrando…" : "Criar loja e administrador"}</button>
      </div>
    </form>
    <div className="form-feedback-slot" aria-live="polite">
      {error && <p role="alert" className="note-inline form-feedback-error">{error}</p>}
      {notice && <p role="status" className="note-inline form-feedback-success">{notice}</p>}
    </div>
    <h3>Lojas cadastradas</h3>
    {loading ? <p>Carregando lojas…</p> : stores.length === 0 ? <p>Nenhuma loja cadastrada.</p> : <div className="admin-round-list">
      {stores.map((store) => <article className="round-option" key={store.id}>
        <strong>{store.name}</strong>
        <p>Administrador: {store.adminUser.fullName || store.adminUser.username} · Usuário: {store.adminUser.username}</p>
        <p>Chave Pix da loja: <strong>{store.storePixKey?.keyMasked ?? "Não cadastrada"}</strong> · {store.storePixKey?.keyType ?? "—"} · {store.storePixKey?.validated ? "Titularidade validada" : "Aguardando validação"}</p>
        {editingStoreId === store.id ? <div className="round-actions">
          <label>Nova chave Pix <input value={editingPixKey} onChange={(event) => setEditingPixKey(event.target.value)} maxLength={200} /></label>
          <label>Tipo da nova chave <select value={editingPixKeyType} onChange={(event) => setEditingPixKeyType(event.target.value)}><option value="CPF">CPF</option><option value="CNPJ">CNPJ</option><option value="EMAIL">E-mail</option><option value="PHONE">Telefone</option><option value="EVP">Chave aleatória</option></select></label>
          <label className="checkbox-label"><input type="checkbox" checked={editingPixKeyOwnershipConfirmed} onChange={(event) => setEditingPixKeyOwnershipConfirmed(event.target.checked)} /> Confirmo que a titularidade da nova chave foi conferida.</label>
          <button type="button" disabled={saving} onClick={() => void saveStorePixKey(store.id)}>{saving ? "Salvando…" : "Salvar chave Pix"}</button>
          <button type="button" disabled={saving} onClick={() => { setEditingStoreId(null); setEditingPixKey(""); }}>Cancelar</button>
        </div> : <div className="round-actions"><button type="button" disabled={saving} onClick={() => { setEditingStoreId(store.id); setEditingPixKey(""); setEditingPixKeyType(store.storePixKey?.keyType ?? "CPF"); setEditingPixKeyOwnershipConfirmed(false); }}>Alterar chave Pix</button></div>}
        <p>Status da loja: {store.status === "ACTIVE" ? "Ativa" : store.status === "BLOCKED" ? "Bloqueada" : "Pendente"} · Acessos vinculados: {store._count.users}</p>
        <button type="button" disabled={saving} onClick={() => void changeStoreStatus(store.id, store.status === "ACTIVE" ? "BLOCKED" : "ACTIVE")}>{store.status === "ACTIVE" ? "Bloquear loja" : "Ativar loja"}</button>
      </article>)}
    </div>}
  </section>;
}
