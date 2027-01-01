import type { Metadata } from "next";
import { LoginForm } from "@/components/auth/login-form";
import { SiteHeader } from "@/components/site-header";

export const metadata: Metadata = {
  title: "Acesso do Vendedor | APE",
  description: "Acesse a operação dos produtos APE com seu login de vendedor.",
};

export default function CashierAppLoginPage() {
  return (
    <main className="auth-layout">
      <SiteHeader linkHome={false} />
      <section className="auth-card" aria-label="Entrar na maquininha APE">
        <p className="eyebrow">APE · Área operacional</p>
        <h1>Acesso do Vendedor</h1>
        <p className="auth-description">
          Entre com o usuário e a senha cadastrados pelo Administrador Geral.
        </p>
        <LoginForm allowedRole="CASHIER" cashierApp />
      </section>
    </main>
  );
}
