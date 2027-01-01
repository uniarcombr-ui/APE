"use client";

import { NumericGamePurchaseForm } from "@/components/purchases/numeric-game-purchase-form";

export function CashierSaleForm({ appMode = false }: { appMode?: boolean }) {
  return <NumericGamePurchaseForm appMode={appMode} />;
}
