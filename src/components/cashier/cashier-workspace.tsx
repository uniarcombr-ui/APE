"use client";

import { useState } from "react";
import { LogoutButton } from "@/components/auth/logout-button";

type Product = "SUPER SENA" | "PIX PREMIUM";
type PaymentMethod = "PIX" | "DINHEIRO";
type Screen = "home" | "product" | "cashier-menu";

const buttonStyle: React.CSSProperties = {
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

const selectedButtonStyle: React.CSSProperties = {
  ...buttonStyle,
  background: "#142d70",
  borderColor: "#142d70",
  color: "#ffffff",
};

const backButtonStyle: React.CSSProperties = {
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

  const openProduct = (nextProduct: Product) => {
    setProduct(nextProduct);
    setPaymentMethod(null);
    setScreen("product");
  };

  const goHome = () => {
    setPaymentMethod(null);
    setCashierSection(null);
    setScreen("home");
  };

  const openCashierMenu = () => {
    setCashierSection(null);
    setScreen("cashier-menu");
  };

  const shellStyle: React.CSSProperties = {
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

  const contentStyle: React.CSSProperties = {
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
            <button type="button" style={buttonStyle} onClick={() => openProduct("PIX PREMIUM")}>
              PIX PREMIUM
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
            <button type="button" style={backButtonStyle} onClick={goHome}>
              VOLTAR
            </button>
          </>
        )}
      </section>

      {appMode && (
        <footer style={{ width: "100%", maxWidth: 440, display: "flex", justifyContent: "center", paddingTop: 8 }}>
          <LogoutButton cashierApp />
        </footer>
      )}
    </main>
  );
}
