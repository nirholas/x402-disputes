# x402-disputes — agent skill

Arbitration for tasks that were paid for and then went wrong. A claimant opens a case against a payment that provably settled — naming the transaction on either rail — and attaches evidence. **The evidence itself is never stored**: each item is hashed with SHA-256 and only the hashes plus a combined root are kept, so receipts and chat logs stay on the claimant's side while remaining provable later. Opening a case ($0.01) returns the signed case record with every hash. Reading a case ($0.001) returns a fresh signed status snapshot — pay-per-poll, not a promise of a later push. An arbiter rules for free (authenticated) and the signed ruling carries a refund instruction naming the payee wallet, amount and network.

**Base URL**: `{BASE_URL}` (self-hosted; e.g. `http://localhost:4025`)

## Endpoints

### POST /cases — $0.01
Open a dispute against a settled payment. Evidence is hashed on arrival and the content discarded; the signed case record carries every hash plus a combined root.

Request body:
```json
{
  "claimant": "WwwuGbqHrwF5RG89KhUbmRWEvjnRH9k5kVM5p7T3WwW",
  "respondent": {
    "merchantId": "osteria-fiorentina.example",
    "wallet": "0x40252CFDF8B20Ed757D61ff157719F33Ec332402"
  },
  "disputedPayment": {
    "network": "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1",
    "transaction": "5Kq7xJ2mNsignature",
    "amount": "$0.75"
  },
  "claimType": "not_delivered",
  "statement": "Arrived on time, no reservation on file, turned away.",
  "requestedRemedy": "full_refund",
  "evidence": [
    {
      "label": "booking-confirmation",
      "content": "REF-9A3C71 19:30 party of 2"
    },
    {
      "label": "receipt",
      "sha256": "9f2c4a1b8d3e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8",
      "bytes": 412
    }
  ]
}
```

`claimant` and `respondent.wallet` each accept an EVM address or a Solana pubkey. Evidence items take either `content` (hashed here, then dropped) or a precomputed `sha256` — use the latter if you would rather not transmit the document at all.

Response `201`:
```json
{
  "caseId": "case_8d1f47a2-6b30-4c95-9e21-3f0a5c7b8d12",
  "document": "x402-disputes/case",
  "claimant": {
    "rail": "solana",
    "address": "WwwuGbqHrwF5RG89KhUbmRWEvjnRH9k5kVM5p7T3WwW"
  },
  "respondent": {
    "merchantId": "osteria-fiorentina.example",
    "wallet": {
      "rail": "evm",
      "address": "0x40252cfdf8b20ed757d61ff157719f33ec332402"
    }
  },
  "disputedPayment": {
    "rail": "solana",
    "network": "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1",
    "transaction": "5Kq7xJ2mNsignature",
    "amount": "$0.75"
  },
  "claimType": "not_delivered",
  "statement": "Paid for a held table at 19:30. Arrived on time, no reservation on file, turned away.",
  "requestedRemedy": "full_refund",
  "evidence": [
    {
      "label": "booking-confirmation",
      "sha256": "0de7e63593a343f336173a4f67e4a8b20f001df27056fcd7d9afbae3ceabaeee",
      "bytes": 27
    },
    {
      "label": "arrival-photo-hash",
      "sha256": "1a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5d6e7f809",
      "bytes": 64
    },
    {
      "label": "chat-log",
      "sha256": "d51e40a0508a237cd4cfa6f9787b26be91fb09bf99116b7cb96149181a91c1c5",
      "bytes": 43
    }
  ],
  "evidenceRoot": "56558a3e037fc835853ac0be7b03b8291b71a555ed85cdc9038da094dcf3de7a",
  "filingFee": "$0.01",
  "openedAt": "2026-01-12T20:15:00.000Z",
  "respondBy": "2026-01-15T20:15:00.000Z",
  "status": "awaiting_response",
  "signature": "b62d…hex hmac…",
  "algorithm": "HMAC-SHA256",
  "settlement": {
    "rail": "solana",
    "network": "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1",
    "transaction": null,
    "payer": "ClaimantPubkey…",
    "amount": "10000"
  }
}
```

### GET /cases/:id — $0.001 (per poll)
Buy a fresh signed status snapshot: current status, response deadline, whether it is overdue, the timeline, and the ruling once one exists.

Response `200`:
```json
{
  "caseId": "case_8d1f47a2-6b30-4c95-9e21-3f0a5c7b8d12",
  "document": "x402-disputes/status",
  "status": "ruled",
  "claimType": "not_delivered",
  "claimant": {
    "rail": "solana",
    "address": "WwwuGbqHrwF5RG89KhUbmRWEvjnRH9k5kVM5p7T3WwW"
  },
  "respondent": {
    "merchantId": "osteria-fiorentina.example",
    "wallet": {
      "rail": "evm",
      "address": "0x40252cfdf8b20ed757d61ff157719f33ec332402"
    }
  },
  "disputedPayment": {
    "rail": "solana",
    "network": "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1",
    "transaction": "5Kq7xJ2mNsignature",
    "amount": "$0.75"
  },
  "requestedRemedy": "full_refund",
  "evidenceRoot": "56558a3e037fc835853ac0be7b03b8291b71a555ed85cdc9038da094dcf3de7a",
  "evidenceCount": 3,
  "openedAt": "2026-01-12T20:15:00.000Z",
  "respondBy": "2026-01-15T20:15:00.000Z",
  "overdue": false,
  "timeline": [
    {
      "at": "2026-01-12T20:15:00.000Z",
      "event": "case_opened",
      "detail": "not_delivered against osteria-fiorentina.example for payment 5Kq7xJ2mNsignature"
    },
    {
      "at": "2026-01-13T09:00:00.000Z",
      "event": "ruled",
      "detail": "upheld → full_refund"
    },
    {
      "at": "2026-01-15T20:15:00.000Z",
      "event": "response_due",
      "detail": "72h response window"
    }
  ],
  "ruling": {
    "rulingId": "rul_2c6e9b05-71a3-4d8f-b024-9e5c7a1f3b60",
    "document": "x402-disputes/ruling",
    "caseId": "case_8d1f47a2-6b30-4c95-9e21-3f0a5c7b8d12",
    "finding": "upheld",
    "remedy": "full_refund",
    "rationale": "Merchant did not respond within the 72h window and the booking reference does not appear in their confirmation feed. Evidence root matches the filed bundle.",
    "refundInstruction": {
      "payTo": {
        "rail": "solana",
        "address": "WwwuGbqHrwF5RG89KhUbmRWEvjnRH9k5kVM5p7T3WwW"
      },
      "amount": "$0.75",
      "asset": "USDC",
      "network": "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1",
      "reference": "refund for case case_8d1f47a2-6b30-4c95-9e21-3f0a5c7b8d12 / payment 5Kq7xJ2mNsignature",
      "status": "instructed"
    },
    "arbiter": "arbiter-1",
    "ruledAt": "2026-01-13T09:00:00.000Z",
    "signature": "0e94…hex hmac…",
    "algorithm": "HMAC-SHA256"
  },
  "snapshotAt": "2026-01-13T09:30:00.000Z",
  "signature": "5ac7…hex hmac…",
  "algorithm": "HMAC-SHA256",
  "settlement": {
    "rail": "evm",
    "network": "eip155:84532",
    "transaction": null,
    "payer": "0xPayer…",
    "amount": "1000"
  }
}
```

Every read returns a **new** signed snapshot with its own `snapshotAt` — this is the pay-per-poll shape, not a subscription. An unpaid request is always answered with the 402 challenge, even for an unknown id, so the route stays quotable. A request that already carries `PAYMENT-SIGNATURE` for an unknown case id gets a `404` before anything is settled.

### POST /rule/:id — free
Rule on a case. Free, but requires the arbiter key in the X-Arbiter-Key header. Returns the signed ruling and its refund instruction.

Request body:
```json
{
  "finding": "upheld",
  "remedy": "full_refund",
  "refundAmount": "$0.75",
  "arbiter": "arbiter-1",
  "rationale": "No response within the window; booking reference absent from the merchant's feed."
}
```

Send `X-Arbiter-Key: $ARBITER_KEY`. `finding: "dismissed"` forces `remedy: "none"`. `partial_refund` honours `refundAmount`, capped at the disputed amount (default: half).

Response `201`:
```json
{
  "rulingId": "rul_2c6e9b05-71a3-4d8f-b024-9e5c7a1f3b60",
  "document": "x402-disputes/ruling",
  "caseId": "case_8d1f47a2-6b30-4c95-9e21-3f0a5c7b8d12",
  "finding": "upheld",
  "remedy": "full_refund",
  "rationale": "Merchant did not respond within the 72h window and the booking reference does not appear in their confirmation feed. Evidence root matches the filed bundle.",
  "refundInstruction": {
    "payTo": {
      "rail": "solana",
      "address": "WwwuGbqHrwF5RG89KhUbmRWEvjnRH9k5kVM5p7T3WwW"
    },
    "amount": "$0.75",
    "asset": "USDC",
    "network": "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1",
    "reference": "refund for case case_8d1f47a2-6b30-4c95-9e21-3f0a5c7b8d12 / payment 5Kq7xJ2mNsignature",
    "status": "instructed"
  },
  "arbiter": "arbiter-1",
  "ruledAt": "2026-01-13T09:00:00.000Z",
  "signature": "0e94…hex hmac…",
  "algorithm": "HMAC-SHA256"
}
```

### POST /evidence/hash — free
Recompute evidence hashes locally and, with a caseId, compare against the root that was filed. Free — a pure function of its input.

Request body:
```json
{
  "caseId": "case_8d1f47a2-6b30-4c95-9e21-3f0a5c7b8d12",
  "evidence": [
    {
      "label": "booking-confirmation",
      "content": "REF-9A3C71 19:30 party of 2"
    }
  ]
}
```

Response `200`:
```json
{
  "items": [
    {
      "label": "booking-confirmation",
      "sha256": "0de7e63593a343f336173a4f67e4a8b20f001df27056fcd7d9afbae3ceabaeee",
      "bytes": 27
    }
  ],
  "root": "d13f37d8e404be5036002754234f691a6e09dbb89855864eebcb68e0a39c1259",
  "caseId": "case_8d1f47a2-6b30-4c95-9e21-3f0a5c7b8d12",
  "filedRoot": "56558a3e037fc835853ac0be7b03b8291b71a555ed85cdc9038da094dcf3de7a",
  "matches": true
}
```

### GET /cases — free
Case index — ids, status, claim type and merchant only. No statements, no evidence hashes.

Response `200`:
```json
{
  "cases": [
    {
      "caseId": "case_8d1f47a2-6b30-4c95-9e21-3f0a5c7b8d12",
      "status": "ruled",
      "claimType": "not_delivered",
      "merchantId": "osteria-fiorentina.example",
      "openedAt": "2026-01-12T20:15:00.000Z"
    }
  ]
}
```

### GET /rulings/:caseId — free
The signed ruling for a case, once one exists.

Response `200`:
```json
{
  "rulingId": "rul_2c6e9b05-71a3-4d8f-b024-9e5c7a1f3b60",
  "document": "x402-disputes/ruling",
  "caseId": "case_8d1f47a2-6b30-4c95-9e21-3f0a5c7b8d12",
  "finding": "upheld",
  "remedy": "full_refund",
  "rationale": "Merchant did not respond within the 72h window and the booking reference does not appear in their confirmation feed. Evidence root matches the filed bundle.",
  "refundInstruction": {
    "payTo": {
      "rail": "solana",
      "address": "WwwuGbqHrwF5RG89KhUbmRWEvjnRH9k5kVM5p7T3WwW"
    },
    "amount": "$0.75",
    "asset": "USDC",
    "network": "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1",
    "reference": "refund for case case_8d1f47a2-6b30-4c95-9e21-3f0a5c7b8d12 / payment 5Kq7xJ2mNsignature",
    "status": "instructed"
  },
  "arbiter": "arbiter-1",
  "ruledAt": "2026-01-13T09:00:00.000Z",
  "signature": "0e94…hex hmac…",
  "algorithm": "HMAC-SHA256"
}
```

### POST /verify — free
Verify the HMAC-SHA256 signature of any case record, status snapshot or ruling.

Request body:
```json
{
  "rulingId": "rul_2c6e9b05-71a3-4d8f-b024-9e5c7a1f3b60",
  "document": "x402-disputes/ruling",
  "caseId": "case_8d1f47a2-6b30-4c95-9e21-3f0a5c7b8d12",
  "finding": "upheld",
  "remedy": "full_refund",
  "rationale": "Merchant did not respond within the 72h window and the booking reference does not appear in their confirmation feed. Evidence root matches the filed bundle.",
  "refundInstruction": {
    "payTo": {
      "rail": "solana",
      "address": "WwwuGbqHrwF5RG89KhUbmRWEvjnRH9k5kVM5p7T3WwW"
    },
    "amount": "$0.75",
    "asset": "USDC",
    "network": "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1",
    "reference": "refund for case case_8d1f47a2-6b30-4c95-9e21-3f0a5c7b8d12 / payment 5Kq7xJ2mNsignature",
    "status": "instructed"
  },
  "arbiter": "arbiter-1",
  "ruledAt": "2026-01-13T09:00:00.000Z",
  "signature": "0e94…hex hmac…",
  "algorithm": "HMAC-SHA256"
}
```

Response `200`:
```json
{
  "valid": true
}
```

### GET /health — free
Liveness probe.

Response `200`:
```json
{
  "ok": true,
  "service": "x402-disputes"
}
```

## Payment — dual rail

**Pay in USDC on Base or Solana — your client picks the rail.**

Every paid route answers an unpaid request with `402`: the x402 v2
`PaymentRequired` object in the `PAYMENT-REQUIRED` header (base64) and as the
JSON body, with an `accepts` array holding both rails (CAIP-2 networks):

```json
{
  "x402Version": 2,
  "error": "PAYMENT-SIGNATURE header is required",
  "resource": { "url": "{BASE_URL}/cases", "description": "Open a dispute case with hashed evidence", "mimeType": "application/json" },
  "accepts": [
    { "scheme": "exact", "network": "eip155:84532", "amount": "10000", "asset": "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
      "payTo": "0x40252CFDF8B20Ed757D61ff157719F33Ec332402", "maxTimeoutSeconds": 120, "extra": { "name": "USDC", "version": "2" } },
    { "scheme": "exact", "network": "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1", "amount": "10000", "asset": "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU",
      "payTo": "WwwuGbqHrwF5RG89KhUbmRWEvjnRH9k5kVM5p7T3WwW", "maxTimeoutSeconds": 120, "extra": { "feePayer": "<the facilitator's fee payer>" } }
  ],
  "extensions": { "bazaar": { "…": "how to call the route and what it returns" } }
}
```

`amount` is in USDC atomic units (6 decimals).

- Protocol: **x402 v2** (HTTP 402). Asset **USDC** on both rails.
- EVM networks: `eip155:84532` Base Sepolia (default) or `eip155:8453` Base (`NETWORK=base`).
- Solana networks: `solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1` Devnet (default) or `solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp` mainnet. The Solana network follows the EVM one unless `SOLANA_NETWORK` is set.
- Facilitator — **one settles both rails** (`FACILITATOR_URL`): `https://x402.org/facilitator` on test networks (default), `https://facilitator.payai.network` on mainnet. The Solana `feePayer` comes from the facilitator's `/supported` list, so you need USDC but no SOL.
- Pay with `@x402/fetch` (register `ExactEvmScheme` from `@x402/evm` and/or `ExactSvmScheme` from `@x402/svm`) or any x402 v2 client: call the route, read the `402`, pick an entry from `accepts`, sign, retry with the `PAYMENT-SIGNATURE` header. The artifact comes back in the response body plus a `PAYMENT-RESPONSE` header carrying the facilitator's settlement result (`{ success, transaction, network, payer }`). A request that cannot be served (a malformed case, an unknown case id) is answered `400`/`404` before the payment is even verified, and a payment is settled only if the route answers below 400. A v1 `X-PAYMENT` header is refused with a 402.

## Error codes

| Status | Code | Meaning |
|---|---|---|
| 402 | — | Payment required — dual-rail x402 challenge with `accepts[]` |
| 400 | `INVALID_WALLET` | `claimant` is neither an EVM address nor a Solana pubkey. The three 400s on `POST /cases` are returned before settlement when the request carries `PAYMENT-SIGNATURE`, so a malformed case is never charged |
| 400 | `INVALID_MERCHANT_ID` | `respondent.merchantId` is not 2-64 chars of `[a-z0-9._:-]` |
| 400 | `MISSING_PAYMENT_TX` | `disputedPayment.transaction` is required |
| 401 | `ARBITER_AUTH_REQUIRED` | `X-Arbiter-Key` missing or wrong on `POST /rule/:id` |
| 404 | `CASE_NOT_FOUND` | Unknown caseId. Returned before settlement when the request carries `PAYMENT-SIGNATURE` (no charge); an unpaid request gets the 402 first. Poll ids from the free `GET /cases` |
| 404 | `RULING_NOT_FOUND` | No ruling for that case yet |
| 409 | `ALREADY_RULED` | Case has already been ruled on |
| 400 | `BAD_REQUEST` | Malformed body |

## Discovery

Machine-readable manifest: `{BASE_URL}/.well-known/x402` (lists both networks per resource).

## Contact

nichxbt@gmail.com
