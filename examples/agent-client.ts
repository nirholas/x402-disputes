/**
 * Full x402 v2 flow for x402-disputes:
 *   1. file a case            ($0.01, paid)  — evidence hashed, never stored
 *   2. poll the status        ($0.001, paid) — a fresh signed snapshot per read
 *   3. rule on it             (free, arbiter-authenticated)
 *   4. poll again             ($0.001, paid) — the ruling is now embedded
 *   5. prove the evidence      (free)        — re-hash and compare the root
 *
 * The claimant here is a Solana pubkey while the payment is made on the EVM
 * rail, which is the point: wallets and rails are independent.
 *
 * Usage:
 *   PRIVATE_KEY=0x... BASE_URL=http://localhost:4025 npx tsx examples/agent-client.ts
 */
import { decodePaymentResponseHeader } from "@x402/core/http";
import { ExactEvmScheme } from "@x402/evm/exact/client";
import { wrapFetchWithPayment, x402Client } from "@x402/fetch";
import { privateKeyToAccount } from "viem/accounts";

const BASE_URL = process.env.BASE_URL || "http://localhost:4025";
const PRIVATE_KEY = process.env.PRIVATE_KEY;
const ARBITER_KEY = process.env.ARBITER_KEY || "dev-arbiter-key";
/** Claimant wallet — an EVM address or a Solana pubkey, both accepted. */
const CLAIMANT = process.env.CLAIMANT || "WwwuGbqHrwF5RG89KhUbmRWEvjnRH9k5kVM5p7T3WwW";

/** The document the claimant keeps; only its hash ever reaches the server. */
const CONFIRMATION = "REF-9A3C71 — Osteria Fiorentina, 19:30, party of 2";

function receipt(res: Response): void {
  const header = res.headers.get("PAYMENT-RESPONSE");
  if (header) console.log("  PAYMENT-RESPONSE:", decodePaymentResponseHeader(header));
}

async function main() {
  if (!PRIVATE_KEY) {
    console.error("Set PRIVATE_KEY to a funded Base Sepolia key (USDC; the facilitator pays the gas).");
    process.exit(1);
  }
  const account = privateKeyToAccount(PRIVATE_KEY as `0x${string}`);
  const client = new x402Client().register("eip155:*", new ExactEvmScheme(account));
  const payFetch = wrapFetchWithPayment(fetch, client);

  // 1. File — $0.01. The signed case record is the artifact.
  const fileRes = await payFetch(`${BASE_URL}/cases`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      claimant: CLAIMANT,
      respondent: {
        merchantId: "osteria-fiorentina.example",
        wallet: "0x40252CFDF8B20Ed757D61ff157719F33Ec332402",
      },
      disputedPayment: {
        network: "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1",
        transaction: `sol_demo_${Date.now()}`,
        amount: "$0.75",
      },
      claimType: "not_delivered",
      statement: "Arrived on time, no reservation on file, turned away.",
      requestedRemedy: "full_refund",
      // Content is hashed here and discarded — the server never keeps it.
      evidence: [{ label: "booking-confirmation", content: CONFIRMATION }],
    }),
  });
  if (!fileRes.ok) {
    console.error("Filing failed:", fileRes.status, await fileRes.text());
    process.exit(1);
  }
  const record = await fileRes.json();
  console.log("Signed case record (the purchased artifact):\n", JSON.stringify(record, null, 2));
  receipt(fileRes);

  // 2. Poll — $0.001 per read, each one a fresh signed snapshot.
  const firstRes = await payFetch(`${BASE_URL}/cases/${record.caseId}`);
  const first = await firstRes.json();
  console.log(`\nSnapshot 1 → status=${first.status} overdue=${first.overdue} ruling=${first.ruling}`);
  receipt(firstRes);

  // 3. Rule — free, but the arbiter key is required.
  const ruleRes = await fetch(`${BASE_URL}/rule/${record.caseId}`, {
    method: "POST",
    headers: { "content-type": "application/json", "X-Arbiter-Key": ARBITER_KEY },
    body: JSON.stringify({
      finding: "upheld",
      remedy: "full_refund",
      arbiter: "arbiter-1",
      rationale: "No response within the window; booking reference absent from the merchant's feed.",
    }),
  });
  if (!ruleRes.ok) {
    console.error("Ruling failed:", ruleRes.status, await ruleRes.text());
    process.exit(1);
  }
  const ruling = await ruleRes.json();
  console.log("\nSigned ruling + refund instruction:\n", JSON.stringify(ruling, null, 2));

  // 4. Poll again — the ruling is now embedded in the snapshot.
  const secondRes = await payFetch(`${BASE_URL}/cases/${record.caseId}`);
  const second = await secondRes.json();
  console.log(
    `\nSnapshot 2 → status=${second.status}`,
    "refund:",
    JSON.stringify(second.ruling?.refundInstruction),
  );
  receipt(secondRes);

  // 5. Prove the evidence, free: re-hash what you still hold.
  const proof = await (
    await fetch(`${BASE_URL}/evidence/hash`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        caseId: record.caseId,
        evidence: [{ label: "booking-confirmation", content: CONFIRMATION }],
      }),
    })
  ).json();
  console.log("\nEvidence root matches what was filed:", proof.matches);

  // Signatures check out even with the `settlement` echo left in the body.
  const verified = await (
    await fetch(`${BASE_URL}/verify`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(second),
    })
  ).json();
  console.log("Snapshot signature valid:", verified.valid);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

/* ---------------------------------------------------------------------------
 * Paying on the Solana rail instead
 * ---------------------------------------------------------------------------
 * Every paid route here answers with a DUAL-RAIL 402: `accepts` holds one
 * Base entry and one Solana entry (CAIP-2 networks). The client above only has
 * an EVM signer, so it picks the Base one. Register the official SVM scheme
 * next to (or instead of) it to pay from a Solana wallet; the facilitator's fee
 * payer (`extra.feePayer`) covers the SOL network fee, so you need only USDC:
 *
 *   import { ExactSvmScheme } from "@x402/svm/exact/client";
 *   import { createKeyPairSignerFromBytes } from "@solana/kit";
 *   import { base58 } from "@scure/base";
 *
 *   const signer = await createKeyPairSignerFromBytes(base58.decode(process.env.SOLANA_PRIVATE_KEY!));
 *   const client = new x402Client().register("solana:*", new ExactSvmScheme(signer));
 *   const payFetch = wrapFetchWithPayment(fetch, client);
 *
 * The raw dual-rail 402, for reference (the `PAYMENT-REQUIRED` header carries
 * the same object, base64-encoded):
 *
 *   $ curl -s -i -X POST http://localhost:4025/cases -H "content-type: application/json" -d "{}"
 *   HTTP/1.1 402 Payment Required
 *   PAYMENT-REQUIRED: eyJ4NDAyVmVyc2lvbiI6Mi…
 *   {
 *     "x402Version": 2,
 *     "error": "PAYMENT-SIGNATURE header is required",
 *     "resource": { "url": "http://localhost:4025/cases", … },
 *     "accepts": [
 *       { "scheme": "exact", "network": "eip155:84532", "amount": "10000", "asset": "0x036CbD…dCF7e",
 *         "payTo": "0x40252CFDF8B20Ed757D61ff157719F33Ec332402", "maxTimeoutSeconds": 120,
 *         "extra": { "name": "USDC", "version": "2" } },
 *       { "scheme": "exact", "network": "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1", "amount": "10000",
 *         "asset": "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU",
 *         "payTo": "WwwuGbqHrwF5RG89KhUbmRWEvjnRH9k5kVM5p7T3WwW", "maxTimeoutSeconds": 120,
 *         "extra": { "feePayer": "<the facilitator's fee payer>" } }
 *     ],
 *     "extensions": { "bazaar": { … } }
 *   }
 * ------------------------------------------------------------------------- */
