import Link from "next/link";
import { requireRole } from "@/lib/auth/require-role";

export const dynamic = "force-dynamic";

export default async function CashierProductsPage({
  searchParams,
}: {
  searchParams: Promise<{ app?: string }>;
}) {
  const params = await searchParams;
  const appMode = params.app === "1";
  await requireRole("CASHIER", { cashierApp: appMode });

  return (
    <main className="cashier-products-page">
      <header className="cashier-products-header">
        <p className="eyebrow">APE · Área operacional</p>
        <h1>Escolha o produto</h1>
        <p>Acesse a operação correspondente ao produto.</p>
      </header>
      <section className="cashier-products-grid" aria-label="Produtos APE">
        <Link className="cashier-product-card" href="/cashier?app=1">
          <span className="cashier-product-status">Acesso disponível</span>
          <strong>Pix Prêmio</strong>
          <span>Vendas e consulta de títulos</span>
          <span className="cashier-product-action">Acessar produto →</span>
        </Link>
        <article className="cashier-product-card cashier-product-pending" aria-disabled="true">
          <span className="cashier-product-status">Integração em andamento</span>
          <strong>Super Sena</strong>
          <span>A operação será habilitada nesta mesma aplicação após a integração dos módulos.</span>
          <span className="cashier-product-action">Em preparação</span>
        </article>
      </section>
      <footer className="cashier-products-footer">
        <Link href="/cashier/wallet?app=1">Carteira do cambista</Link>
      </footer>
    </main>
  );
}
