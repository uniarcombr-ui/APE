"use client";

import { useEffect, useState } from "react";
import type { CSSProperties } from "react";
import { CashierWallet } from "@/components/cashier/cashier-wallet";
import { CashierSettlementHistory } from "@/components/cashier/cashier-settlement-history";
import { CashierSaleForm } from "@/components/cashier/cashier-sale-form";
import { CashierRemittances } from "@/components/cashier/cashier-remittances";

type Product = "SUPER SENA" | "PIX PRÊMIO";
type Screen = "home" | "product" | "cashier-menu";

const buttonStyle: CSSProperties = {
  width: "100%",
  minHeight: 72,
  border: "1px solid #dbe3f0",
  borderRadius: 16,
  background: "#ffffff",
  color: "#142d70",
  fontSize: 22,
  fontWeight: 700,
  letterSpacing: "0.02em",
  cursor: "pointer",
};

const selectedButtonStyle: CSSProperties = {
  ...buttonStyle,
  background: "#142d70",
  borderColor: "#142d70",
  color: "#ffffff",
};

const backButtonStyle: CSSProperties = {
  ...buttonStyle,
  minHeight: 56,
  background: "#eef2f8",
  fontSize: 18,
};

export function CashierWorkspace({ appMode = false }: { appMode?: boolean }) {
  const [screen, setScreen] = useState<Screen>("home");
  const [product, setProduct] = useState<Product | null>(null);
  const [cashierSection, setCashierSection] = useState<string | null>(null);
  const [superSenaBlocked, setSuperSenaBlocked] = useState<boolean | null>(null);

  useEffect(() => {
    if (!appMode) return;

    window.history.replaceState({ apeCashierScreen: "home" }, "", window.location.href);
    window.history.pushState({ apeCashierScreen: "home" }, "", window.location.href);

    const restoreScreen = (event: PopStateEvent) => {
      const state = event.state as { apeCashierScreen?: Screen; product?: Product } | null;
      const nextScreen = state?.apeCashierScreen ?? "home";
      setScreen(nextScreen);
      setProduct(nextScreen === "product" ? state?.product ?? null : null);
      setCashierSection(null);

      // Keep the cashier at the operational home screen. Pressing Android Back
      // from home must not fall through to the login page or leave the APK area.
      if (nextScreen === "home") {
        window.history.pushState(
          { apeCashierScreen: "home" },
          "",
          window.location.href,
        );
      }
    };

    window.addEventListener("popstate", restoreScreen);
    return () => window.removeEventListener("popstate", restoreScreen);
  }, [appMode]);

  useEffect(() => {
    let active = true;
    const loadProductStatus = async () => {
      try {
        const response = await fetch("/api/cashier/remittances?page=1", { cache: "no-store" });
        const body = await response.json();
        if (active && response.ok) setSuperSenaBlocked(Boolean(body.superSenaBlocked));
      } catch {
        if (active) setSuperSenaBlocked(null);
      }
    };
    void loadProductStatus();
    const interval = window.setInterval(() => { void loadProductStatus(); }, 30000);
    return () => { active = false; window.clearInterval(interval); };
  }, []);

  const openCashierRemittances = () => {
    if (appMode) {
      window.history.pushState(
        { apeCashierScreen: "cashier-menu" },
        "",
        window.location.href,
      );
    }
    setCashierSection("COBRANÇAS");
    setScreen("cashier-menu");
  };

  const openProduct = (nextProduct: Product) => {
    if (appMode) {
      window.history.pushState(
        { apeCashierScreen: "product", product: nextProduct },
        "",
        window.location.href,
      );
    }
    setProduct(nextProduct);
    setScreen("product");
  };

  const goHome = () => {
    if (appMode && screen !== "home") {
      window.history.back();
      return;
    }
    setPaymentMethod(null);
    setCashierSection(null);
    setScreen("home");
  };

  const openCashierMenu = () => {
    if (appMode) {
      window.history.pushState(
        { apeCashierScreen: "cashier-menu" },
        "",
        window.location.href,
      );
    }
    setCashierSection(null);
    setScreen("cashier-menu");
  };

  const shellStyle: CSSProperties = {
    minHeight: "100dvh",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: 22,
    padding: "28px 22px",
    background: "#f7f9fc",
    color: "#142d70",
  };

  const contentStyle: CSSProperties = {
    width: "100%",
    maxWidth: 440,
    display: "flex",
    flexDirection: "column",
    gap: 16,
  };

  return (
    <main
      className={`cashier-workspace${appMode ? " cashier-workspace-app" : ""}`}
      style={shellStyle}
    >
      <header style={{ textAlign: "center", marginBottom: 8 }}>
        <strong style={{ display: "block", fontSize: 42, lineHeight: 1.1, letterSpacing: "0.04em" }}>
          APE
        </strong>
      </header>

      <section style={contentStyle} aria-label="Navegação da maquininha APE">
        {screen === "home" && (
          <>
            <div style={{ display: "grid", gap: 7 }}>
              <button type="button" style={buttonStyle} onClick={() => openProduct("SUPER SENA")}>
                SUPER SENA
              </button>
              <small style={{ textAlign: "center", fontWeight: 800, color: superSenaBlocked ? "#b91c1c" : "#166534" }}>
                {superSenaBlocked === null ? "CONSULTANDO SITUAÇÃO" : superSenaBlocked ? "BLOQUEADO PARA PAGAMENTO" : "LIBERADO"}
              </small>
              {superSenaBlocked && (
                <button type="button" style={selectedButtonStyle} onClick={openCashierRemittances}>
                  PAGAR E LIBERAR
                </button>
              )}
            </div>
            <div style={{ display: "grid", gap: 7 }}>
              <button type="button" style={buttonStyle} onClick={() => openProduct("PIX PRÊMIO")}>
                PIX PRÊMIO
              </button>
              <small style={{ textAlign: "center", color: "#64748b", fontSize: 12 }}>
                Situação financeira integrada em etapa posterior.
              </small>
            </div>
            <button type="button" style={buttonStyle} onClick={openCashierMenu}>
              MENU DO CAMBISTA
            </button>
          </>
        )}

        {screen === "product" && (
          <>
            <h1 style={{ margin: 0, textAlign: "center", fontSize: 25, fontWeight: 800 }}>
              {product}
            </h1>
            {product === "SUPER SENA" ? (
              <CashierSaleForm />
            ) : (
              <p role="status" style={{ textAlign: "center", fontSize: 14 }}>
                O fluxo de venda do Pix Prêmio será conectado conforme as regras próprias dos Títulos de Capitalização.
              </p>
            )}
            <button type="button" style={backButtonStyle} onClick={goHome}>
              VOLTAR
            </button>
          </>
        )}

        {screen === "cashier-menu" && (
          <>
            <h1 style={{ margin: 0, textAlign: "center", fontSize: 25, fontWeight: 800 }}>
              MENU DO CAMBISTA
            </h1>
            {["CARTEIRA", "COMISSÕES", "FECHAMENTOS", "COBRANÇAS", "PAGAMENTOS", "HISTÓRICO"].map((item) => (
              <button
                key={item}
                type="button"
                style={cashierSection === item ? selectedButtonStyle : buttonStyle}
                aria-pressed={cashierSection === item}
                onClick={() => setCashierSection(item)}
              >
                {item}
              </button>
            ))}
            {cashierSection === "CARTEIRA" || cashierSection === "COMISSÕES" ? (
              <CashierWallet />
            ) : null}
            {cashierSection === "FECHAMENTOS" || cashierSection === "HISTÓRICO" ? (
              <CashierSettlementHistory product="SUPER_SENA" />
            ) : null}
            {cashierSection === "COBRANÇAS" || cashierSection === "PAGAMENTOS" ? (
              <CashierRemittances />
            ) : null}
            <button type="button" style={backButtonStyle} onClick={goHome}>
              VOLTAR
            </button>
          </>
        )}
      </section>
    </main>
  );
}
