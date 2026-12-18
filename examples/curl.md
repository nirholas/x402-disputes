# Raw 402 → pay → 200 walkthrough (curl)

Start the server:

```bash
npm run dev
```

## 1. File a case — $0.01 → dual-rail 402

Evidence `content` is hashed on arrival and then dropped; only the SHA-256 and
the byte count are kept.

```bash
curl -s -i -X POST http://localhost:4025/cases \
  -H 'content-type: application/json' \
  -d '{"claimant":"WwwuGbqHrwF5RG89KhUbmRWEvjnRH9k5kVM5p7T3WwW",
       "respondent":{"merchantId":"osteria-fiorentina.example",
                     "wallet":"0x40252CFDF8B20Ed757D61ff157719F33Ec332402"},
       "disputedPayment":{"network":"solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1","transaction":"5Kq7xJ2mNsignature","amount":"$0.75"},
       "claimType":"not_delivered",
       "statement":"Arrived on time, no reservation on file.",
       "evidence":[{"label":"booking-confirmation","content":"REF-9A3C71 19:30 party of 2"}]}'
```

```http
HTTP/1.1 402 Payment Required
Content-Type: application/json
PAYMENT-REQUIRED: eyJ4NDAyVmVyc2lvbiI6Miwi…
```

The `PAYMENT-REQUIRED` header is the base64 of the same object the body carries
(x402 v2), with **two** entries in `accepts`:

```json
{
  "x402Version": 2,
  "error": "PAYMENT-SIGNATURE header is required",
  "resource": {
    "url": "http://localhost:4025/cases",
    "description": "Open a dispute case with hashed evidence",
    "mimeType": "application/json",
    "serviceName": "x402-disputes"
  },
  "accepts": [
    {
      "scheme": "exact",
      "network": "eip155:84532",
      "amount": "10000",
      "asset": "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
      "payTo": "0x40252CFDF8B20Ed757D61ff157719F33Ec332402",
      "maxTimeoutSeconds": 120,
      "extra": { "name": "USDC", "version": "2" }
    },
    {
      "scheme": "exact",
      "network": "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1",
      "amount": "10000",
      "asset": "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU",
      "payTo": "WwwuGbqHrwF5RG89KhUbmRWEvjnRH9k5kVM5p7T3WwW",
      "maxTimeoutSeconds": 120,
      "extra": { "feePayer": "<the facilitator's fee payer>" }
    }
  ],
  "extensions": { "bazaar": { "info": { "input": { … }, "output": { … } }, "schema": { … } } }
}
```

Networks are CAIP-2 ids: `eip155:84532` is Base Sepolia and
`solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1` is Solana Devnet (the defaults). With
`NETWORK=base` they are `eip155:8453` and `solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp`.

`amount` is in USDC atomic units (6 decimals): `10000` = $0.01.

## 2. Pay and retry

```bash
PRIVATE_KEY=0x... npm run client
```

The `201` body is the signed case record — including every evidence hash and
the combined `evidenceRoot`. Keep it: that is your proof of what you filed.
The `PAYMENT-RESPONSE` header carries the facilitator's settlement result
(`{ success, transaction, network, payer }`). The filing fee is settled only
after the case was opened; a malformed case is refused with a free `400` before
the payment is verified.

## 3. Poll the status — $0.001 each read

```bash
curl -s -i http://localhost:4025/cases/case_YOUR_ID    # 402, both rails, $0.001
```

Each paid read returns a **fresh signed snapshot** with its own `snapshotAt`,
a timeline, an `overdue` flag, and the ruling embedded once one exists. There is
no pay-now-deliver-later route here.

## 4. Rule on it (free, arbiter-authenticated)

```bash
curl -s -X POST http://localhost:4025/rule/case_YOUR_ID \
  -H 'content-type: application/json' \
  -H 'X-Arbiter-Key: dev-arbiter-key' \
  -d '{"finding":"upheld","remedy":"full_refund","arbiter":"arbiter-1",
       "rationale":"No response within the window."}' | jq '.refundInstruction'
```

```json
{
  "payTo": { "rail": "solana", "address": "WwwuGbqHrwF5RG89KhUbmRWEvjnRH9k5kVM5p7T3WwW" },
  "amount": "$0.75",
  "asset": "USDC",
  "network": "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1",
  "reference": "refund for case case_… / payment 5Kq7xJ2mNsignature",
  "status": "instructed"
}
```

## 5. Free checks

```bash
# unknown case → free 404, no charge
curl -s -i http://localhost:4025/cases/case_nope

# prove a document you still hold is the one you filed
curl -s -X POST http://localhost:4025/evidence/hash -H 'content-type: application/json' \
  -d '{"caseId":"case_YOUR_ID","evidence":[{"label":"booking-confirmation","content":"REF-9A3C71 19:30 party of 2"}]}' | jq '.matches'

# index, ruling lookup, signature checks
curl -s http://localhost:4025/cases | jq
curl -s http://localhost:4025/rulings/case_YOUR_ID | jq
curl -s -X POST http://localhost:4025/verify -H 'content-type: application/json' -d @ruling.json | jq
```
