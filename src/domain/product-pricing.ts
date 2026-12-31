export type ProductPricing = {
  pixPremioTitleCents: number;
  superSenaPlayCents: number;
};

export const DEFAULT_PRODUCT_PRICING: ProductPricing = { pixPremioTitleCents: 500, superSenaPlayCents: 500 };

export function parseProductPricing(value: unknown): ProductPricing | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const data = value as Record<string, unknown>;
  for (const key of ["pixPremioTitleCents", "superSenaPlayCents"] as const) {
    if (!Number.isSafeInteger(data[key]) || (data[key] as number) < 500 || (data[key] as number) > 100_000_000) return null;
  }
  return { pixPremioTitleCents: data.pixPremioTitleCents as number, superSenaPlayCents: data.superSenaPlayCents as number };
}
