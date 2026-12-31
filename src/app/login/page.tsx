import type { Metadata } from "next";
import { LoginForm } from "@/components/auth/login-form";
import { SiteHeader } from "@/components/site-header";

export const metadata: Metadata = {
  title: "Entrar | Meu Vale Pix",
  description: "Acesse sua área na plataforma APE.",
};

export default function LoginPage() {
  return (
    <main className="auth-layout">
      <SiteHeader />
      <section className="auth-card" aria-label="Entrar no Meu Vale Pix">
        <LoginForm />
        <p className="security-note">O acesso é individual. Entre com o usuário e a senha fornecidos pelo responsável pela plataforma.</p>
      </section>
    </main>
  );
}
