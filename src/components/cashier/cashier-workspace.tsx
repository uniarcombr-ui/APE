"use client";

import { useCallback, useEffect, useState } from "react";
import { CashierCouponForm } from "@/components/cashier/cashier-coupon-form";
import { CashierCouponLookup } from "@/components/cashier/cashier-coupon-lookup";
import { CashierSaleForm } from "@/components/cashier/cashier-sale-form";
import { CashierPrizePayout } from "@/components/cashier/cashier-prize-payout";
import { CashierSalesSummary } from "@/components/cashier/cashier-sales-summary";
import { CashierSettlementHistory } from "@/components/cashier/cashier-settlement-history";
import { CashierWallet } from "@/components/cashier/cashier-wallet";
import { PlayerRecentResults } from "@/components/player/player-recent-results";
import { LogoutButton } from "@/components/auth/logout-button";

type Product = "PIX_PREMIO" | "SUPER_SENA";
type PixScreen = "sale" | "lookup";

export function CashierWorkspace({ appMode = false }: { appMode?: boolean }) {
  const [product, setProduct] = useState<Product | null>(null);
  const [pixScreen, setPixScreen] = useState<PixScreen>("sale");
  const goProducts = useCallback(() => {
    setProduct(null);
    setPixScreen("sale");
  }, []);

  useEffect(() => {
    const keepCashierScreen = () => {
      window.history.pushState({ cashierWorkspace: true }, "", window.location.href);
    };
    keepCashierScreen();
    window.addEventListener("popstate", keepCashierScreen);
    return () => window.removeEventListener("popstate", keepCashierScreen);
  }, []);

  return (
    <main className={`cashier-workspace${appMode ? " cashier-workspace-app" : ""}`}>
      <header className="cashier-workspace-header">
        <div className="ape-cashier-brand" aria-label="APE — Assessoria de Promoção e Eventos">
          <strong>APE</strong>
          <span>assessoria de promoção e eventos</span>
        </div>
      </header>

      {!product ? (
        <section className="cashier-product-selector" aria-labelledby="cashier-product-heading">
          <p className="feature-label">ÁREA DO CAMBISTA</p>
          <h1 id="cashier-product-heading">Escolha o produto</h1>
          <p>Seu acesso é único. Selecione o produto que deseja operar nesta maquininha.</p>
          <div className="cashier-product-grid">
            <button type="button" className="cashier-product-card" onClick={() => setProduct("PIX_PREMIO")}>
              <strong>Pix Prêmio</strong>
              <span>Emissão e consulta de Títulos de Capitalização.</span>
              <span className="cashier-product-action">ACESSAR PIX PRÊMIO</span>
            </button>
            <button type="button" className="cashier-product-card" onClick={() => setProduct("SUPER_SENA")}>
              <strong>Super Sena</strong>
              <span>Venda de bilhetes numéricos e consulta de resultados.</span>
              <span className="cashier-product-action">ACESSAR SUPER SENA</span>
            </button>
          </div>
        </section>
      ) : (
        <>
          <div className="cashier-product-toolbar">
            <button type="button" className="secondary-button" onClick={goProducts}>← Produtos</button>
            <strong>{product === "PIX_PREMIO" ? "Pix Prêmio" : "Super Sena"}</strong>
          </div>

          {product === "PIX_PREMIO" ? (
            <>
              {pixScreen === "sale"
                ? <CashierCouponForm appMode={appMode} onScan={() => setPixScreen("lookup")} />
                : <CashierCouponLookup onHome={() => setPixScreen("sale")} />}
              <section className="cashier-info-card" aria-label="Carteira compartilhada do cambista">
                <CashierWallet />
                <CashierSettlementHistory productCode="PIX_PREMIO" />
              </section>
            </>
          ) : (
            <>
              <CashierSaleForm />
              <section className="cashier-info-card" aria-label="Informações operacionais do Super Sena">
                <CashierPrizePayout />
                <details className="player-collapsible-section cashier-info-results">
                  <summary>
                    <span className="player-collapsible-label">Resultados</span>
                    <span className="player-collapsible-title">Últimos resultados da Super Sena</span>
                  </summary>
                  <PlayerRecentResults />
                </details>
                <CashierWallet />
                <CashierSalesSummary />
                <CashierSettlementHistory productCode="SUPER_SENA" />
              </section>
            </>
          )}
        </>
      )}

      {appMode && (
        <footer className="cashier-workspace-footer">
          <LogoutButton cashierApp />
        </footer>
      )}
    </main>
  );
}
