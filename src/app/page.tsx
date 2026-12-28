import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";

export const metadata: Metadata = {
  title: "APE | Pix Prêmio e Super Sena",
  description: "Plataforma APE integrada com os produtos Pix Prêmio e Super Sena.",
  alternates: { canonical: "/" },
  robots: { index: true, follow: true },
};

export default function HomePage() {
  return (
    <main className="ape-home-page">
      <header className="ape-home-brand">
        <strong>APE</strong>
        <span>assessoria de promoção e eventos</span>
      </header>

      <section className="ape-home-intro">
        <p className="feature-label">PLATAFORMA APE</p>
        <h1>Dois produtos. Uma plataforma.</h1>
        <p>Entre na sua conta para acessar o produto habilitado para seu perfil.</p>
      </section>

      <section className="ape-home-products" aria-label="Produtos APE">
        <article className="ape-home-product">
          <div className="ape-home-product-mark">PP</div>
          <h2>Pix Prêmio</h2>
          <p>Títulos de Capitalização com participação em grupo global e resgate de prêmio via Pix.</p>
          <Link href="/login">Entrar na plataforma</Link>
        </article>

        <article className="ape-home-product">
          <Image
            src="/images/brand/super-sena-logo.webp"
            alt="Super Sena"
            width={220}
            height={80}
            className="ape-home-super-sena-logo"
          />
          <h2>Super Sena</h2>
          <p>Bilhete numérico de seis algarismos, rodadas próprias e cinco categorias premiadas.</p>
          <Link href="/login">Entrar na plataforma</Link>
          <Link href="/cadastro" className="ape-home-secondary-link">Criar conta de participante</Link>
        </article>
      </section>

      <footer className="ape-home-footer">
        <Link href="/cashier-app-login">Acesso do cambista / maquininha</Link>
      </footer>
    </main>
  );
}
