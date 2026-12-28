"use client";

import { useEffect, useState } from "react";
import type { CSSProperties } from "react";
import { CashierWallet } from "@/components/cashier/cashier-wallet";
import { CashierSettlementHistory } from "@/components/cashier/cashier-settlement-history";

type Product = "SUPER SENA" | "PIX PRÊMIO";
type PaymentMethod = "PIX" | "DINHEIRO";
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
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | null>(null);
  const [cashierSection, setCashierSection] = useState<string | null>(null);

  useEffect(() => {
    if (!appMode) return;

    window.history.replaceState({ apeCashierScreen: "home" }, "", window.location.href);
    window.history.pushState({ apeCashierScreen: "home" }, "", window.location.href);

    const restoreScreen = (event: PopStateEvent) => {
      const state = event.state as { apeCashierScreen?: Screen; product?: Product } | null;
      const nextScreen = state?.apeCashierScreen ?? "home";
      setScreen(nextScreen);
      setProduct(nextScreen === "product" ? state?.product ?? null : null);
      setPaymentMethod(null);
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

  const openProduct = (nextProduct: Product) => {
    if (appMode) {
      window.history.pushState(
        { apeCashierScreen: "product", product: nextProduct },
        "",
        window.location.href,
      );
    }
    setProduct(nextProduct);
    setPaymentMethod(null);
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
            <button type="button" style={buttonStyle} onClick={() => openProduct("SUPER SENA")}>
              SUPER SENA
            </button>
            <button type="button" style={buttonStyle} onClick={() => openProduct("PIX PRÊMIO")}>
              PIX PRÊMIO
            </button>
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
            <button
              type="button"
              style={paymentMethod === "PIX" ? selectedButtonStyle : buttonStyle}
              aria-pressed={paymentMethod === "PIX"}
              onClick={() => setPaymentMethod("PIX")}
            >
              PIX
            </button>
            <button
              type="button"
              style={paymentMethod === "DINHEIRO" ? selectedButtonStyle : buttonStyle}
              aria-pressed={paymentMethod === "DINHEIRO"}
              onClick={() => setPaymentMethod("DINHEIRO")}
            >
              DINHEIRO
            </button>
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
              <p role="status" style={{ textAlign: "center", fontSize: 14 }}>
                Consulta e quitação de cobranças serão conectadas na próxima etapa.
              </p>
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
