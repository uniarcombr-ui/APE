import "server-only";
import { randomUUID } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import { authPrisma } from "@/lib/auth/session";
import { decryptPixKey } from "@/lib/wallet/pix-key-encryption";
import { createAsaasPixTransfer, isDefinitiveAsaasTransferRejection } from "@/modules/payments/asaas";
import { sendZabbixWithdrawalAlert } from "@/modules/wallet/zabbix-alert";

export type WalletOwnerRole = "PLAYER" | "CASHIER";

export async function requestWalletWithdrawal(userId: string, role: WalletOwnerRole) {
  const reserved = await authPrisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} AND "role" = ${role} FOR UPDATE`;
    const owner = await tx.user.findUnique({
      where: { id: userId },
      select: {
        id: true, role: true, status: true, pixKeyEncrypted: true,
        pixKeyType: true, pixKeyMasked: true, withdrawalBlockedUntil: true,
      },
    });
    if (!owner || owner.role !== role || owner.status !== "ACTIVE") throw new Error("WALLET_OWNER_FORBIDDEN");
    if (owner.withdrawalBlockedUntil && owner.withdrawalBlockedUntil > new Date()) {
      throw new Error("WITHDRAWAL_TEMPORARILY_BLOCKED");
    }
    if (!owner.pixKeyEncrypted || !owner.pixKeyType) throw new Error("PIX_KEY_NOT_REGISTERED");

    const active = await tx.withdrawal.findFirst({
      where: { userId, status: { in: ["PENDING", "APPROVED", "PROCESSING"] } },
      select: { id: true },
    });
    if (active) throw new Error("WITHDRAWAL_ALREADY_IN_PROGRESS");

    const now = new Date();
    const ledger = await tx.ledgerEntry.aggregate({
      where: { userId, OR: [{ availableAt: null }, { availableAt: { lte: now } }] },
      _sum: { amountCents: true },
    });
    const amountCents = ledger._sum.amountCents ?? 0;
    if (!Number.isSafeInteger(amountCents) || amountCents <= 0) throw new Error("INSUFFICIENT_AVAILABLE_BALANCE");

    const id = "wdr_" + randomUUID().replace(/-/g, "");
    const paymentReference = "APE-WITHDRAWAL-" + id;
    const withdrawal = await tx.withdrawal.create({
      data: {
        id, userId, amountCents,
        pixKey: null,
        pixKeyEncrypted: owner.pixKeyEncrypted,
        pixKeyType: owner.pixKeyType,
        pixKeyMasked: owner.pixKeyMasked,
        paymentReference,
        status: "PROCESSING",
        transferRequestedAt: now,
        idempotencyKey: "wallet-withdrawal:" + id,
      },
    });
    await tx.ledgerEntry.create({
      data: {
        userId, withdrawalId: id, type: "WITHDRAWAL_RESERVE",
        amountCents: -amountCents, currency: "BRL",
        idempotencyKey: "wallet-withdrawal-reserve:" + id,
        description: "Reserva de saldo para saque Pix " + id,
      },
    });
    await tx.withdrawalStatusHistory.create({
      data: {
        withdrawalId: id, fromStatus: null, toStatus: "PROCESSING",
        actorId: userId, note: "Saldo reservado; transferência Pix encaminhada ao Asaas.",
      },
    });
    await tx.auditEvent.create({
      data: {
        actorId: userId, action: role + "_WALLET_WITHDRAWAL_RESERVED",
        entityType: "Withdrawal", entityId: id,
        metadata: { amountCents, pixKeyMasked: owner.pixKeyMasked, pixKeyType: owner.pixKeyType, provider: "ASAAS" },
      },
    });
    return {
      id: withdrawal.id, amountCents, paymentReference,
      pixKey: decryptPixKey(owner.pixKeyEncrypted),
      pixKeyType: owner.pixKeyType as "CPF" | "CNPJ" | "EMAIL" | "PHONE" | "EVP",
      pixKeyMasked: owner.pixKeyMasked,
    };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 15_000, timeout: 30_000 });

  try {
    const transfer = await createAsaasPixTransfer({
      amountCents: reserved.amountCents,
      pixKey: reserved.pixKey,
      pixKeyType: reserved.pixKeyType,
      externalReference: reserved.paymentReference,
      description: "SAQUE APE " + reserved.id,
    });
    await authPrisma.$transaction(async (tx) => {
      const changed = await tx.withdrawal.updateMany({
        where: { id: reserved.id, status: "PROCESSING", providerTransferId: null },
        data: {
          providerTransferId: transfer.id,
          providerTransferStatus: transfer.status ?? "PENDING",
          providerRef: transfer.id,
        },
      });
      if (changed.count !== 1) throw new Error("WITHDRAWAL_TRANSFER_ATTACH_CONFLICT");
      await tx.auditEvent.create({
        data: {
          action: "WALLET_WITHDRAWAL_ASAAS_TRANSFER_CREATED",
          entityType: "Withdrawal", entityId: reserved.id,
          metadata: { transferId: transfer.id, providerStatus: transfer.status ?? "PENDING", amountCents: reserved.amountCents },
        },
      });
    }, { isolationLevel: "Serializable" });
    return { id: reserved.id, amountCents: reserved.amountCents, status: "PROCESSING" as const, pixKeyMasked: reserved.pixKeyMasked };
  } catch (error) {
    const providerError = error as { providerCode?: unknown; providerMessage?: unknown; status?: unknown };
    const providerCode = typeof providerError?.providerCode === "string" ? providerError.providerCode : "";
    const providerMessage = typeof providerError?.providerMessage === "string"
      ? providerError.providerMessage.slice(0, 500)
      : "";
    const insufficientPlatformBalance = providerCode.toUpperCase().includes("INSUFFICIENT_BALANCE")
      || /saldo insuficiente|insufficient balance|insufficient funds/i.test(providerMessage);
    const definitiveRejection = isDefinitiveAsaasTransferRejection(error);

    if (definitiveRejection) {
      const blockedUntil = insufficientPlatformBalance ? new Date(Date.now() + 60 * 60 * 1000) : null;
      const failureReason = providerMessage || providerCode || (
        typeof providerError?.status === "number" ? "Asaas recusou a transferência (HTTP " + providerError.status + ")." :
        "Asaas recusou definitivamente a transferência."
      );
      const rejected = await authPrisma.$transaction(async (tx) => {
        const changed = await tx.withdrawal.updateMany({
          where: { id: reserved.id, status: "PROCESSING", providerTransferId: null },
          data: {
            status: "FAILED",
            providerTransferStatus: insufficientPlatformBalance ? "REJECTED_INSUFFICIENT_BALANCE" : "REJECTED",
            providerTransferFailureReason: failureReason,
          },
        });
        if (changed.count !== 1) return false;

        if (blockedUntil) {
          await tx.user.update({ where: { id: userId }, data: { withdrawalBlockedUntil: blockedUntil } });
        }
        await tx.ledgerEntry.createMany({
          data: [{
            userId, withdrawalId: reserved.id, type: "WITHDRAWAL_RELEASE",
            amountCents: reserved.amountCents, currency: "BRL",
            idempotencyKey: "wallet-withdrawal-release:" + reserved.id,
            description: "Devolução de saldo após rejeição definitiva da transferência Pix pelo Asaas",
          }],
          skipDuplicates: true,
        });
        await tx.withdrawalStatusHistory.create({
          data: {
            withdrawalId: reserved.id, fromStatus: "PROCESSING", toStatus: "FAILED",
            note: insufficientPlatformBalance
              ? "Asaas recusou a transferência por saldo insuficiente na conta da plataforma. O saldo foi devolvido e novo saque bloqueado por uma hora."
              : "Asaas recusou definitivamente a transferência. O saldo reservado foi devolvido à carteira.",
          },
        });
        await tx.userNotification.createMany({
          data: [{
            userId,
            category: "WALLET_WITHDRAWAL",
            title: insufficientPlatformBalance ? "Saque temporariamente indisponível" : "Saque não realizado",
            message: insufficientPlatformBalance
              ? "A conta da plataforma está temporariamente sem saldo para concluir a transferência. O valor foi devolvido à sua carteira e um novo saque ficará disponível em uma hora."
              : "O Asaas recusou a transferência Pix. O valor reservado foi devolvido à sua carteira. Confira os dados cadastrados ou procure o administrador.",
            idempotencyKey: "wallet-withdrawal-notification:" + reserved.id + ":provider-rejected",
            metadata: {
              withdrawalId: reserved.id,
              amountCents: reserved.amountCents,
              providerCode: providerCode || null,
              blockedUntil: blockedUntil?.toISOString() ?? null,
            },
          }],
          skipDuplicates: true,
        });
        await tx.auditEvent.create({
          data: {
            action: insufficientPlatformBalance
              ? "WALLET_WITHDRAWAL_PLATFORM_BALANCE_INSUFFICIENT"
              : "WALLET_WITHDRAWAL_ASAAS_REJECTED",
            entityType: "Withdrawal", entityId: reserved.id,
            metadata: {
              amountCents: reserved.amountCents,
              provider: "ASAAS",
              providerCode: providerCode || null,
              httpStatus: typeof providerError?.status === "number" ? providerError.status : null,
              reason: failureReason,
              blockedUntil: blockedUntil?.toISOString() ?? null,
              transferCreated: false,
            },
          },
        });
        return true;
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

      if (rejected && blockedUntil) {
        await sendZabbixWithdrawalAlert({
          withdrawalId: reserved.id,
          amountCents: reserved.amountCents,
          blockedUntil,
        });
      }
      return {
        id: reserved.id, amountCents: reserved.amountCents,
        status: rejected ? "FAILED" as const : "PROCESSING" as const,
        pixKeyMasked: reserved.pixKeyMasked,
      };
    }

    // The provider may have accepted the request before the connection failed.
    // Keep the reserve and paymentReference for canonical reconciliation; never
    // release funds or issue a second transfer based on an ambiguous response.
    await authPrisma.auditEvent.create({
      data: {
        action: "WALLET_WITHDRAWAL_ASAAS_CREATE_UNKNOWN",
        entityType: "Withdrawal", entityId: reserved.id,
        metadata: { amountCents: reserved.amountCents, provider: "ASAAS" },
      },
    }).catch(() => undefined);
    return { id: reserved.id, amountCents: reserved.amountCents, status: "PROCESSING" as const, pixKeyMasked: reserved.pixKeyMasked };
  }
}
