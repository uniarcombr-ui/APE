import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { authPrisma, getSessionUser, SESSION_COOKIE } from "@/lib/auth/session";
import { DEFAULT_PRODUCT_PRICING, parseProductPricing } from "@/domain/product-pricing";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const KEY = "product_pricing";
const headers = { "Cache-Control": "no-store, private" };
const schema = z.object({
  pixPremioTitleCents: z.number().int().min(100).max(100_000_000),
  superSenaPlayCents: z.number().int().min(100).max(100_000_000),
}).strict();

async function admin(request: NextRequest) {
  const user = await getSessionUser(request.cookies.get(SESSION_COOKIE)?.value);
  if (!user) return { response: NextResponse.json({ error: "É necessário entrar na conta." }, { status: 401, headers }) };
  if (user.role !== "ADMIN" || user.mustChangePassword) return { response: NextResponse.json({ error: "Acesso não permitido." }, { status: 403, headers }) };
  return { user };
}
function validOrigin(request: NextRequest) {
  const origin = request.headers.get("origin"), host = request.headers.get("host");
  if (!origin || !host) return false;
  try { const parsed = new URL(origin); return ["http:", "https:"].includes(parsed.protocol) && parsed.host.toLowerCase() === host.toLowerCase(); }
  catch { return false; }
}
export async function GET(request: NextRequest) {
  const access = await admin(request);
  if (access.response) return access.response;
  const setting = await authPrisma.setting.findUnique({ where: { key: KEY } });
  let pricing = DEFAULT_PRODUCT_PRICING;
  if (setting) {
    let raw: unknown;
    try { raw = JSON.parse(setting.value); } catch { return NextResponse.json({ error: "Configuração de preços inválida." }, { status: 500, headers }); }
    const parsed = parseProductPricing(raw);
    if (!parsed) return NextResponse.json({ error: "Configuração de preços inválida." }, { status: 500, headers });
    pricing = parsed;
  }
  return NextResponse.json({ pricing, updatedAt: setting?.updatedAt.toISOString() ?? null }, { headers });
}
export async function PUT(request: NextRequest) {
  if (!validOrigin(request)) return NextResponse.json({ error: "Requisição inválida." }, { status: 403, headers });
  const access = await admin(request);
  if (access.response) return access.response;
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Dados inválidos." }, { status: 400, headers }); }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Informe valores entre R$ 1,00 e R$ 1.000.000,00." }, { status: 400, headers });
  const nextValue = JSON.stringify(parsed.data);
  try {
    const setting = await authPrisma.$transaction(async tx => {
      const previous = await tx.setting.findUnique({ where: { key: KEY } });
      const saved = await tx.setting.upsert({ where: { key: KEY }, create: { key: KEY, value: nextValue }, update: { value: nextValue } });
      await tx.settingChange.create({ data: { settingKey: KEY, oldValue: previous?.value ?? null, newValue: nextValue, changedById: access.user.id } });
      await tx.auditEvent.create({ data: { actorId: access.user.id, action: "PRODUCT_PRICING_UPDATED", entityType: "Setting", entityId: KEY, metadata: { oldValue: previous?.value ?? null, newValue: nextValue } } });
      return saved;
    });
    return NextResponse.json({ pricing: parsed.data, updatedAt: setting.updatedAt.toISOString() }, { headers });
  } catch { return NextResponse.json({ error: "Não foi possível salvar os valores." }, { status: 500, headers }); }
}
