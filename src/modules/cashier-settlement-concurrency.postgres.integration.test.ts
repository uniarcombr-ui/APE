import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Prisma, PrismaClient, RoundStatus } from "../generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { createNumericPurchase } from "./purchases/create-numeric-purchase";
import { allocatePaidPurchases } from "./purchases/allocate-paid-purchases";
import { confirmPixPayment } from "./payments/confirm-payment";
import { processDueCashierClosures } from "./automatic-cashier-settlement";

const enabled = process.env.RUN_POSTGRES_INTEGRATION === "1";
const suite = enabled ? describe : describe.skip;

suite("PostgreSQL cashier settlement concurrency", () => {
  const databaseUrl = process.env.DATABASE_URL ?? "";
  if (enabled) {
    if (!databaseUrl) throw new Error("DATABASE_URL is required for PostgreSQL integration tests");
    const parsed = new URL(databaseUrl);
    if (!["localhost", "127.0.0.1", "::1", "postgres"].includes(parsed.hostname) ||
        parsed.pathname.replace(/^\/+/, "").split("?")[0] !== "meuvalepix_test") {
      throw new Error("Refusing to run cashier settlement tests outside local meuvalepix_test");
    }
  }

  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
  const suffix = randomUUID();
  const cashierId = `it-settlement-cashier-${suffix}`;
  const adminId = `it-settlement-admin-${suffix}`;
  const roundIds: string[] = [];
  const purchaseIds: string[] = [];
  const settlementIds: string[] = [];

  beforeAll(async () => {
    await prisma.$connect();
    await prisma.user.createMany({ data: [
      { id: cashierId, username: `it-settlement-cashier-${suffix}`, passwordHash: "integration-test", role: "CASHIER", commissionRateBasisPoints: 500 },
      { id: adminId, username: `it-settlement-admin-${suffix}`, passwordHash: "integration-test", role: "ADMIN" },
    ] });
  });

  afterAll(async () => {
    if (settlementIds.length) await prisma.cashierSettlement.deleteMany({ where: { id: { in: settlementIds } } });
    if (purchaseIds.length) {
      await prisma.auditEvent.deleteMany({ where: { entityType: "Purchase", entityId: { in: purchaseIds } } });
      await prisma.cashierCommission.deleteMany({ where: { purchaseId: { in: purchaseIds } } });
      await prisma.ledgerEntry.deleteMany({ where: { participation: { purchaseId: { in: purchaseIds } } } });
      await prisma.numericParticipationLine.deleteMany({ where: { participation: { purchaseId: { in: purchaseIds } } } });
      await prisma.purchaseParticipation.deleteMany({ where: { purchaseId: { in: purchaseIds } } });
      if (roundIds.length) {
        await prisma.numericParticipationLine.deleteMany({ where: { participation: { roundId: { in: roundIds } } } });
        await prisma.purchaseParticipation.deleteMany({ where: { roundId: { in: roundIds } } });
      }
      await prisma.numericPurchaseIntent.deleteMany({ where: { purchaseId: { in: purchaseIds } } });
      await prisma.purchase.deleteMany({ where: { id: { in: purchaseIds } } });
    }
    if (roundIds.length) await prisma.round.deleteMany({ where: { id: { in: roundIds } } });
    await prisma.user.deleteMany({ where: { id: { in: [cashierId, adminId] } } });
    await prisma.$disconnect();
  });

  it("places a cash sale after the settlement cutoff and includes its commission in the next settlement", async () => {
    const sale = await createNumericPurchase(prisma, {
      idempotencyKey: `it-settlement-cash-sale-${suffix}`,
      cashierId, paymentMethod: "CASH",
    }, new Date(Date.now() + 365 * 24 * 60 * 60 * 1000));
    purchaseIds.push(sale.id);
    expect(sale.status).toBe("PENDING_PAYMENT");
    expect(await prisma.cashierCommission.count({ where: { purchaseId: sale.id } })).toBe(1);

    let releaseSettlement!: () => void;
    let signalSettlementLocked!: () => void;
    const settlementLocked = new Promise<void>((resolve) => { signalSettlementLocked = resolve; });
    const allowSettlementCommit = new Promise<void>((resolve) => { releaseSettlement = resolve; });

    const firstSettlement = prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${cashierId} AND "role" = 'CASHIER' FOR UPDATE`;
      const cutoff = (await tx.$queryRaw<Array<{ now: Date }>>`SELECT clock_timestamp() AS now`)[0]!.now;
      const sales = await tx.purchase.aggregate({
        where: { cashierId, status: "CONFIRMED", confirmedAt: { lte: cutoff }, paymentMethod: "CASH" },
        _sum: { totalCents: true }, _count: { _all: true },
      });
      const commission = await tx.cashierCommission.aggregate({
        where: { cashierId, purchase: { is: { status: "CONFIRMED", confirmedAt: { lte: cutoff } } } },
        _sum: { amountCents: true },
      });
      signalSettlementLocked();
      await allowSettlementCommit;
      const saved = await tx.cashierSettlement.create({ data: {
        cashierId, adminId, idempotencyKey: `it-settlement-${suffix}`, periodStartAt: new Date(cutoff.getTime() - 24 * 60 * 60 * 1000), businessDate: new Date(Date.UTC(cutoff.getUTCFullYear(), cutoff.getUTCMonth(), cutoff.getUTCDate())), settledAt: cutoff, cashSalesCents: sales._sum.totalCents ?? 0,
        pixSalesCents: 0, totalSalesCents: sales._sum.totalCents ?? 0,
        salesCount: sales._count._all, gamesCount: 0, commissionCents: commission._sum.amountCents ?? 0,
      } });
      settlementIds.push(saved.id);
      return saved;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    await settlementLocked;
    const now = Date.now();
    const round = await prisma.round.create({ data: {
      code: `IT-SETTLE-${suffix.slice(0, 12)}`,
      startsAt: new Date(now - 60_000),
      cutoffAt: new Date(now + 10 * 60_000),
      resultAt: new Date(now + 20 * 60_000),
      status: RoundStatus.SCHEDULED,
    } });
    roundIds.push(round.id);
    const allocationPromise = allocatePaidPurchases(prisma, 50);
    await new Promise((resolve) => setTimeout(resolve, 100));
    releaseSettlement();
    const [first, initialAllocation] = await Promise.all([firstSettlement, allocationPromise]);
    let allocated = initialAllocation.allocated;
    for (let attempt = 0; allocated === 0 && attempt < 3; attempt += 1) {
      allocated += (await allocatePaidPurchases(prisma, 50)).allocated;
    }
    expect(allocated).toBe(1);

    expect(first.totalSalesCents).toBe(0);
    expect(first.commissionCents).toBe(0);

    const confirmed = await prisma.purchase.findUniqueOrThrow({
      where: { id: sale.id }, select: { status: true, confirmedAt: true, totalCents: true },
    });
    expect(confirmed.status).toBe("CONFIRMED");
    expect(confirmed.confirmedAt!.getTime()).toBeGreaterThan(first.settledAt.getTime());

    const next = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${cashierId} AND "role" = 'CASHIER' FOR UPDATE`;
      const sales = await tx.purchase.aggregate({
        where: { cashierId, status: "CONFIRMED", confirmedAt: { gt: first.settledAt }, paymentMethod: "CASH" },
        _sum: { totalCents: true }, _count: { _all: true },
      });
      const commission = await tx.cashierCommission.aggregate({
        where: { cashierId, purchase: { is: { status: "CONFIRMED", confirmedAt: { gt: first.settledAt } } } },
        _sum: { amountCents: true },
      });
      return { sales, commission };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    expect(next.sales._sum.totalCents).toBe(confirmed.totalCents);
    expect(next.sales._count._all).toBe(1);
    expect(next.commission._sum.amountCents).toBeGreaterThan(0);
  });
  it("includes a Pix sale confirmed by the lock owner while the daily close is waiting", async () => {
    const testSuffix = randomUUID();
    const testCashierId = `it-settlement-pix-${testSuffix}`;
    const applicationName = `ape-settlement-race-${testSuffix}`;
    const testDatabaseUrl = new URL(databaseUrl);
    testDatabaseUrl.searchParams.set("application_name", applicationName);
    const racePrisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: testDatabaseUrl.toString() }) });
    await racePrisma.$connect();
    const createdAt = new Date();
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
    }).formatToParts(createdAt);
    const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    let cutoff = new Date(Date.UTC(Number(values.year), Number(values.month) - 1, Number(values.day), 21));
    if (cutoff <= createdAt) cutoff = new Date(cutoff.getTime() + 24 * 60 * 60 * 1000);
    const cashierCreatedAt = new Date(cutoff.getTime() - 24 * 60 * 60 * 1000);
    let purchaseId = "";
    let paymentId = "";
    let roundId = "";
    let settlementId = "";

    try {
      await racePrisma.user.create({
        data: {
          id: testCashierId, username: testCashierId, passwordHash: "integration-test",
          role: "CASHIER", status: "ACTIVE", commissionRateBasisPoints: 2000,
          createdAt: cashierCreatedAt,
        },
      });
      const sale = await createNumericPurchase(racePrisma, {
        idempotencyKey: `it-settlement-pix-sale-${testSuffix}`,
        cashierId: testCashierId, paymentMethod: "PIX", paymentProvider: "MERCADO_PAGO",
      });
      purchaseId = sale.id;
      if (!sale.payment) throw new Error("Expected a pending Mercado Pago payment");
      paymentId = sale.payment.id;

      const now = Date.now();
      const round = await racePrisma.round.create({
        data: {
          code: `IT-SETTLE-PIX-${testSuffix.slice(0, 10)}`,
          startsAt: new Date(now - 60_000),
          cutoffAt: new Date(now + 10 * 60_000),
          resultAt: new Date(now + 20 * 60_000),
          status: RoundStatus.SCHEDULED,
        },
      });
      roundId = round.id;

      let releaseBlocker!: () => void;
      let signalBlocker!: () => void;
      let blockerPid = 0;
      const blockerReady = new Promise<void>((resolve) => { signalBlocker = resolve; });
      const allowBlockerRelease = new Promise<void>((resolve) => { releaseBlocker = resolve; });
      const blocker = racePrisma.$transaction(async (tx) => {
        const backend = await tx.$queryRaw<Array<{ pid: number }>>`SELECT pg_backend_pid() AS pid`;
        blockerPid = backend[0]!.pid;
        await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${testCashierId} FOR UPDATE`;
        signalBlocker();
        await allowBlockerRelease;
      }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
      await blockerReady;

      const confirmation = confirmPixPayment(racePrisma, {
        paymentId, providerStatus: "processed", providerStatusDetail: "accredited",
      });
      const waitForLockWaiters = async (expected: number) => {
        let observedCount = 0;
        for (let attempt = 0; attempt < 400; attempt += 1) {
          const rows = await racePrisma.$queryRaw<Array<{ count: number }>>`
            WITH RECURSIVE blocked_tree(pid) AS (
              SELECT activity.pid
              FROM pg_stat_activity activity
              WHERE activity.application_name = ${applicationName}
                AND activity.pid <> ${blockerPid}
                AND ${blockerPid} = ANY(pg_blocking_pids(activity.pid))
              UNION
              SELECT activity.pid
              FROM pg_stat_activity activity
              JOIN blocked_tree parent
                ON parent.pid = ANY(pg_blocking_pids(activity.pid))
              WHERE activity.application_name = ${applicationName}
                AND activity.pid <> ${blockerPid}
            )
            SELECT count(*)::int AS "count" FROM blocked_tree
          `;
          observedCount = rows[0]!.count;
          if (observedCount >= expected) return;
          await new Promise((resolve) => setTimeout(resolve, 10));
        }
        const sessions = await racePrisma.$queryRaw<Array<{
          pid: number;
          state: string | null;
          waitEventType: string | null;
          waitEvent: string | null;
          blockingPids: number[];
          query: string;
        }>>`
          SELECT pid, state, wait_event_type AS "waitEventType",
                 wait_event AS "waitEvent", pg_blocking_pids(pid) AS "blockingPids", query
          FROM pg_stat_activity
          WHERE application_name = ${applicationName}
          ORDER BY pid
        `;
        throw new Error(
          `Expected ${expected} cashier lock waiter(s), observed ${observedCount} for ${applicationName}; sessions: ${JSON.stringify(sessions)}`,
        );
      };
      await waitForLockWaiters(1);
      const closure = processDueCashierClosures(racePrisma, new Date(cutoff.getTime() + 60_000), [testCashierId]);
      await waitForLockWaiters(2);
      releaseBlocker();

      const [confirmationResult, closureResult] = await Promise.allSettled([confirmation, closure]);
      await blocker;
      if (confirmationResult.status === "rejected") throw confirmationResult.reason;
      if (closureResult.status === "rejected") throw closureResult.reason;
      const confirmed = confirmationResult.value;
      const closed = closureResult.value;
      expect(confirmed.outcome).toBe("confirmed");
      expect(closed.failures).toBe(0);
      expect(closed.settlementsCreated).toBe(1);

      const settlement = await racePrisma.cashierSettlement.findUnique({
        where: { idempotencyKey: `ape:cashier-close:${testCashierId}:${cutoff.toISOString()}` },
      });
      expect(settlement).not.toBeNull();
      settlementId = settlement!.id;
      expect(settlement!.pixSalesCents).toBe(sale.totalCents);
      expect(settlement!.commissionCents).toBeGreaterThan(0);
    } finally {
      if (!settlementId) {
        const orphanedSettlement = await racePrisma.cashierSettlement.findUnique({
          where: { idempotencyKey: `ape:cashier-close:${testCashierId}:${cutoff.toISOString()}` },
          select: { id: true },
        });
        settlementId = orphanedSettlement?.id ?? "";
      }
      const ownedSettlements = await racePrisma.cashierSettlement.findMany({
        where: { cashierId: testCashierId },
        select: { id: true },
      });
      const settlementIdsToClean = [...new Set([
        ...(settlementId ? [settlementId] : []),
        ...ownedSettlements.map((item) => item.id),
      ])];
      if (settlementIdsToClean.length) {
        await racePrisma.ledgerEntry.deleteMany({ where: { settlementId: { in: settlementIdsToClean } } });
        await racePrisma.cashierRemittanceCharge.deleteMany({ where: { settlementId: { in: settlementIdsToClean } } });
        await racePrisma.auditEvent.deleteMany({
          where: { entityType: "CashierSettlement", entityId: { in: settlementIdsToClean } },
        });
        await racePrisma.cashierSettlement.deleteMany({ where: { id: { in: settlementIdsToClean } } });
      }
      if (purchaseId) {
        await racePrisma.auditEvent.deleteMany({ where: { entityType: "Purchase", entityId: purchaseId } });
        await racePrisma.cashierCommission.deleteMany({ where: { purchaseId } });
        await racePrisma.ledgerEntry.deleteMany({ where: { participation: { purchaseId } } });
        await racePrisma.numericParticipationLine.deleteMany({ where: { participation: { purchaseId } } });
        await racePrisma.purchaseParticipation.deleteMany({ where: { purchaseId } });
        if (roundId) {
          await racePrisma.numericParticipationLine.deleteMany({ where: { participation: { roundId } } });
          await racePrisma.purchaseParticipation.deleteMany({ where: { roundId } });
        }
        await racePrisma.numericPurchaseIntent.deleteMany({ where: { purchaseId } });
        if (paymentId) await racePrisma.payment.deleteMany({ where: { id: paymentId } });
        // Recheck child rows before each parent deletion attempt. A concurrent
        // confirmation can create participation lines after an earlier cleanup
        // query, so deleting only PurchaseParticipation is not sufficient.
        for (let attempt = 0; attempt < 5; attempt += 1) {
          await racePrisma.numericParticipationLine.deleteMany({
            where: { participation: { OR: [{ purchaseId }, ...(roundId ? [{ roundId }] : [])] } },
          });
          await racePrisma.purchaseParticipation.deleteMany({ where: { purchaseId } });
          // Confirmation may also recreate the commission while the race settles.
          await racePrisma.cashierCommission.deleteMany({ where: { purchaseId } });
          const [remainingParticipations, remainingLines, remainingCommissions] = await Promise.all([
            racePrisma.purchaseParticipation.count({ where: { purchaseId } }),
            racePrisma.numericParticipationLine.count({
              where: { participation: { OR: [{ purchaseId }, ...(roundId ? [{ roundId }] : [])] } },
            }),
            racePrisma.cashierCommission.count({ where: { purchaseId } }),
          ]);
          if (remainingParticipations === 0 && remainingLines === 0 && remainingCommissions === 0) break;
          await new Promise((resolve) => setTimeout(resolve, 25 * (attempt + 1)));
        }
        await racePrisma.purchase.deleteMany({ where: { id: purchaseId } });
      }
      if (roundId) await racePrisma.round.deleteMany({ where: { id: roundId } });
      // Re-scan by cashier immediately before deleting the user. The closure
      // worker may have committed a settlement after the first child snapshot.
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const remainingSettlements = await racePrisma.cashierSettlement.findMany({
          where: { cashierId: testCashierId },
          select: { id: true },
        });
        if (remainingSettlements.length === 0) break;
        const remainingIds = remainingSettlements.map((item) => item.id);
        await racePrisma.ledgerEntry.deleteMany({ where: { settlementId: { in: remainingIds } } });
        await racePrisma.cashierRemittanceCharge.deleteMany({ where: { settlementId: { in: remainingIds } } });
        await racePrisma.auditEvent.deleteMany({
          where: { entityType: "CashierSettlement", entityId: { in: remainingIds } },
        });
        await racePrisma.cashierSettlement.deleteMany({ where: { id: { in: remainingIds } } });
        await new Promise((resolve) => setTimeout(resolve, 25 * (attempt + 1)));
      }
      const remainingSettlementCount = await racePrisma.cashierSettlement.count({
        where: { cashierId: testCashierId },
      });
      if (remainingSettlementCount !== 0) {
        throw new Error(`Could not clean ${remainingSettlementCount} cashier settlement(s) for ${testCashierId}`);
      }
      await racePrisma.user.deleteMany({ where: { id: testCashierId } });
      await racePrisma.$disconnect();
    }
  }, 20_000);

});
