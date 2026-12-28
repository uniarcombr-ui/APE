import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { authPrisma, getSessionUser, SESSION_COOKIE } from "@/lib/auth/session";
import { settleCashierRemittance } from "@/modules/cashier-remittance";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store, private" };
const bodySchema = z.object({
  receivedAmountCents: z.number().int().positive().safe(),
  reference: z.string().trim().max(240).optional(),
}).strict();

function validOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    const parsed = new URL(origin);
    return (parsed.protocol === "https:" || parsed.protocol === "http:") &&
      parsed.host.toLowerCase() === request.headers.get("host")?.trim().toLowerCase();
  } catch { return false; }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ chargeId: string }> },
) {
  if (!validOrigin(request)) return NextResponse.json({ error: "Requisição inválida." }, { status: 403, headers });
  const admin = await getSessionUser(request.cookies.get(SESSION_COOKIE)?.value);
  if (!admin) return NextResponse.json({ error: "É necessário entrar na conta." }, { status: 401, headers });
  if (admin.role !== "ADMIN" || admin.mustChangePassword) {
    return NextResponse.json({ error: "Somente o Administrador Geral pode confirmar o recebimento." }, { status: 403, headers });
  }

  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Dados inválidos." }, { status: 400, headers }); }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Informe o valor integral efetivamente recebido." }, { status: 400, headers });

  const { chargeId } = await context.params;
  try {
    const charge = await authPrisma.cashierRemittanceCharge.findUnique({
      where: { id: chargeId },
      select: { id: true, productCode: true, amountCents: true, status: true },
    });
    if (!charge || charge.productCode !== "SUPER_SENA") {
      return NextResponse.json({ error: "Cobrança Super Sena não encontrada." }, { status: 404, headers });
    }
    if (parsed.data.receivedAmountCents !== charge.amountCents) {
      return NextResponse.json({ error: "A confirmação exige o recebimento integral. Baixa parcial não é permitida." }, { status: 409, headers });
    }
    const result = await settleCashierRemittance(authPrisma, charge.id, {
      source: "MANUAL",
      adminId: admin.id,
      receivedAmountCents: parsed.data.receivedAmountCents,
      reference: parsed.data.reference,
    });
    return NextResponse.json({ result }, { headers });
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    if (code === "CASHIER_REMITTANCE_AMOUNT_MISMATCH") {
      return NextResponse.json({ error: "A confirmação exige o recebimento integral." }, { status: 409, headers });
    }
    if (code === "CASHIER_REMITTANCE_NOT_PENDING") {
      return NextResponse.json({ error: "A cobrança não está pendente." }, { status: 409, headers });
    }
    return NextResponse.json({ error: "Não foi possível confirmar o recebimento presencial." }, { status: 500, headers });
  }
}
