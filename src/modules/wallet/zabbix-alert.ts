import "server-only";

/** Best-effort alert delivery; Zabbix availability never controls wallet accounting. */
export async function sendZabbixWithdrawalAlert(input: {
  withdrawalId: string;
  amountCents: number;
  blockedUntil: Date;
}) {
  const endpoint = process.env.ZABBIX_WEBHOOK_URL?.trim();
  if (!endpoint) return { delivered: false, skipped: true };
  let url: URL;
  try { url = new URL(endpoint); } catch { return { delivered: false, skipped: true }; }
  if (!["https:", "http:"].includes(url.protocol)) return { delivered: false, skipped: true };

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(process.env.ZABBIX_WEBHOOK_TOKEN?.trim()
          ? { Authorization: "Bearer " + process.env.ZABBIX_WEBHOOK_TOKEN.trim() }
          : {}),
      },
      body: JSON.stringify({
        event: "APE_WITHDRAWAL_PLATFORM_BALANCE_INSUFFICIENT",
        severity: "high",
        withdrawal_id: input.withdrawalId,
        amount_cents: input.amountCents,
        blocked_until: input.blockedUntil.toISOString(),
        occurred_at: new Date().toISOString(),
      }),
      signal: AbortSignal.timeout(5000),
      cache: "no-store",
    });
    return { delivered: response.ok, skipped: false };
  } catch {
    return { delivered: false, skipped: false };
  }
}
