import { currencyFractionDigits } from "./currency.js";

/** Convert a decimal amount string to integer minor units without floating point. */
export function amountToMinorUnits(amount, currencyCode) {
  const raw = String(amount ?? "").trim();
  if (!/^[0-9]+(\.[0-9]+)?$/.test(raw)) throw new Error("Invalid transfer amount. No balance was changed.");
  const digits = currencyFractionDigits(String(currencyCode || "NGN").toUpperCase());
  const [whole, fraction = ""] = raw.split(".");
  if (fraction.length > digits) throw new Error("Too many decimal places. No balance was changed.");
  const minor = BigInt(whole) * (10n ** BigInt(digits)) + BigInt((fraction + "0".repeat(digits)).slice(0, digits) || "0");
  if (minor <= 0n) throw new Error("Enter an amount greater than zero. No balance was changed.");
  return minor.toString();
}

/**
 * Finish a transfer flow.
 *
 * Provider-backed (Paystack sandbox) transfers are orchestrated on the server: the server holds the
 * funds, calls the provider, and settles or reverses. The browser must NOT post a second debit; it
 * only reports what the server recorded.
 *
 * Simulated transfers have no provider, so the browser asks the server to post one idempotent
 * wallet debit and records the result as a simulation, never as a completed bank payment.
 */
export async function completeTransfer({ record, receipt, postDebit, supportedCurrencies = ["NGN", "USD"] }) {
  if (receipt?.provider === "paystack") {
    const status = String(record.status || "unknown").toLowerCase();
    const walletDebit = String(receipt.walletDebit || record.walletDebit || "not_debited");
    return {
      record: { ...record, status, walletDebit },
      receipt: { ...receipt, status, walletDebit }
    };
  }

  const currencyCode = String(record.currencyCode || "NGN").toUpperCase();
  if (!supportedCurrencies.includes(currencyCode)) {
    throw new Error("Your sandbox wallet supports " + supportedCurrencies.join(" and ") + " debits only. No balance was changed.");
  }
  const amountMinor = amountToMinorUnits(record.amount, currencyCode);
  const debit = await postDebit({
    amountMinor,
    currencyCode,
    idempotencyKey: receipt.idempotencyKey || ("pbtransfer_" + globalThis.crypto.randomUUID().replaceAll("-", "")),
    reference: record.reference,
    counterparty: [record.customer, record.destination].filter(Boolean).join(" · ").slice(0, 100),
    note: record.note || "Simulated sandbox transfer"
  });
  if (debit?.status !== "posted") throw new Error("The wallet debit was not confirmed. No receipt was created.");
  const reference = debit.reference || record.reference;
  return {
    record: { ...record, status: "recorded", walletDebit: "posted", simulated: true, reference },
    receipt: { ...receipt, status: "recorded", walletDebit: "posted", simulated: true, reference }
  };
}

/** Plain-language outcome for a transfer receipt. Never reports success without a confirmed debit. */
export function describeTransferOutcome(receipt = {}) {
  const status = String(receipt.status || "").toLowerCase();
  const walletDebit = String(receipt.walletDebit || "not_debited");
  const wallet = {
    posted: "Debited · sandbox ledger",
    reversed: "Reversed · balance restored",
    not_debited: "Not debited",
    reversal_pending: "Reversal pending",
    review: "Needs review"
  }[walletDebit] || "Not debited";

  if (receipt.kind === "gift") {
    return { tone: "info", title: "Gift order preview", subtitle: "This is a preview. No gift card was issued, no supplier was charged and no balance changed.", wallet: "Not debited" };
  }
  if (receipt.provider === "paystack") {
    if (status === "success" && walletDebit === "posted") {
      return { tone: "success", title: "Sandbox transfer successful", subtitle: "Paystack confirmed this test-mode transfer and the sandbox wallet debit is recorded. No real funds moved.", wallet };
    }
    if (status === "failed" && walletDebit === "reversed") {
      return { tone: "failed", title: "Transfer failed", subtitle: "The provider did not complete this transfer. The held sandbox debit was reversed, so your balance is unchanged.", wallet };
    }
    if (status === "failed" && walletDebit === "not_debited") {
      return { tone: "failed", title: "Transfer failed", subtitle: "Nothing was sent and no wallet debit was posted.", wallet };
    }
    if (status === "failed") {
      return { tone: "review", title: "Transfer failed · reversal pending", subtitle: "The transfer failed but the wallet reversal is not confirmed yet. Check status to finish it safely.", wallet };
    }
    if (status === "review") {
      return { tone: "review", title: "Transfer needs review", subtitle: "The provider response did not match this transfer. The sandbox debit stays held until it is reviewed.", wallet };
    }
    return { tone: "pending", title: "Transfer pending", subtitle: "The provider has not confirmed completion. The amount is held in your sandbox wallet. Check status to settle it.", wallet };
  }
  if (walletDebit === "posted") {
    return { tone: "info", title: "Simulated transfer recorded", subtitle: "Your sandbox wallet was debited and the transfer was recorded. No bank was contacted and no external transfer was sent.", wallet };
  }
  return { tone: "info", title: "Transfer not completed", subtitle: "No wallet debit was posted and no funds moved.", wallet };
}

/** Whether the receipt still has work the server can finish (status check). */
export function transferNeedsSettlement(receipt = {}) {
  if (receipt.provider !== "paystack") return false;
  const status = String(receipt.status || "").toLowerCase();
  const walletDebit = String(receipt.walletDebit || "");
  if (status === "success" && walletDebit === "posted") return false;
  if (status === "failed" && ["reversed", "not_debited"].includes(walletDebit)) return false;
  return true;
}

/** Label and counterparty summary for a persisted wallet ledger entry. */
export function describeLedgerActivity(tx = {}) {
  const operation = String(tx.operation || "wallet_activity");
  const incoming = operation === "sandbox_receive" || operation === "sandbox_topup";
  const isReversal = incoming && /^Reversal of /.test(String(tx.counterparty || ""));
  const labels = {
    sandbox_receive: "Money received",
    sandbox_topup: isReversal ? "Transfer reversal" : "Wallet funding",
    sandbox_send: "Sandbox send",
    sandbox_transfer: "Simulated bank transfer",
    sandbox_withdrawal: "Withdrawal simulation"
  };
  return { incoming, label: labels[operation] || "Wallet activity" };
}
