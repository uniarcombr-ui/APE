import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { authPrisma, getSessionUser, SESSION_COOKIE } from "@/lib/auth/session";
import { calculateCashierSettlement, CashierSettlementIntegrityError } from "@/modules/cashier-settlement";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store, private" };
const finalizeSchema = z.object({ cutoffAt: z.string().datetime({ offset: true }) }).strict();

function validOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    const parsed = new URL(origin);
    return (parsed.protocol === "https:" || parsed.protocol === "http:") &&
      parsed.host.toLowerCase() === request.headers.get("host")?.trim().toLowerCase();
  } catch { return false; }
}

type AdminGuard =
  | { authorized: true; admin: NonNullable<Awaited<ReturnType<typeof getSessionUser>>> }
  | { authorized: false; response: NextResponse };

async function requireAdmin(request: NextRequest): Promise<AdminGuard> {
  const admin = await getSessionUser(request.cookies.get(SESSION_COOKIE)?.value);
  if (!admin) return { authorized: false, response: NextResponse.json({ error: "É necessário entrar na conta." }, { status: 401, headers }) };
  if (admin.role !== "ADMIN" || admin.mustChangePassword) {
    return { authorized: false, response: NextResponse.json({ error: "Somente o administrador pode acessar o acerto." }, { status: 403, headers }) };
  }
  return { authorized: true, admin };
}

async function lockCashier(tx: Prisma.TransactionClient, cashierId: string) {
  await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${cashierId} AND "role" = 'CASHIER' FOR UPDATE`;
  const cashier = await tx.user.findFirst({ where: { id: cashierId, role: "CASHIER" }, select: { id: true } });
  if (!cashier) throw new Error("CASHIER_NOT_FOUND");
  const last = await tx.cashierSettlement.findFirst({
    where: { cashierId, productCode: "SUPER_SENA" }, orderBy: { settledAt: "desc" }, select: { settledAt: true },
  });
  return last?.settledAt ?? new Date(0);
}

async function databaseNow(tx: Prisma.TransactionClient) {
  const rows = await tx.$queryRaw<Array<{ now: Date }>>`SELECT clock_timestamp() AS now`;
  return rows[0]!.now;
}

// The preview is read-only. Its cutoff is sent back when the administrator
// confirms, so sales or payouts made after the preview remain in the next period.
export async function GET(request: NextRequest, context: { params: Promise<{ cashierId: string }> }) {
  const auth = await requireAdmin(request);
  if (!auth.authorized) return auth.response;
  const { cashierId } = await context.params;
  try {
    const preview = await authPrisma.$transaction(async (tx) => {
      const since = await lockCashier(tx, cashierId);
      const cutoffAt = await databaseNow(tx);
      const calculation = await calculateCashierSettlement(tx, cashierId, since, cutoffAt);
      return {
        ...calculation,
        periodStartAt: since.getTime() === 0 ? null : since.toISOString(),
        cutoffAt: cutoffAt.toISOString(),
      };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    return NextResponse.json({ preview }, { headers });
  } catch (error) {
    if (error instanceof Error && error.message === "CASHIER_NOT_FOUND") {
      return NextResponse.json({ error: "Cambista não encontrado." }, { status: 404, headers });
    }
    if (error instanceof CashierSettlementIntegrityError) {
      return NextResponse.json({ error: "Apuração bloqueada: existe venda confirmada sem comissão ou com comissão inconsistente. Corrija os dados antes de continuar." }, { status: 409, headers });
    }
    return NextResponse.json({ error: "Não foi possível apurar o período. Atualize a página e tente novamente." }, { status: 500, headers });
  }
}

export async function POST() {
  return NextResponse.json(
    { error: "O fechamento do cambista é automático e ocorre diariamente às 18h. O administrador não realiza fechamento manual." },
    { status: 405, headers: { ...headers, Allow: "GET" } },
  );
}
