# Expose x402-disputes as an MCP tool

Give Claude (Desktop, Code, or any MCP client) direct access to this service.
The agent pays per call over x402 — on the Base rail with an EVM key, or on the
Solana rail with a Solana keypair.

## 1. A minimal MCP server

```ts
// mcp-x402-disputes.ts
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { privateKeyToAccount } from "viem/accounts";
import { x402Client, wrapFetchWithPayment } from "@x402/fetch";
import { ExactEvmScheme } from "@x402/evm/exact/client";

const BASE = process.env.DISPUTES_URL ?? "http://localhost:4025";
/** Most this tool will sign for in one call, in USDC atomic units: $0.01. */
const MAX_PER_CALL = 10000n;

const client = new x402Client().register(
  "eip155:*",
  new ExactEvmScheme(privateKeyToAccount(process.env.PRIVATE_KEY as `0x${string}`)),
);
// The price is in the 402; refuse to sign anything above the cap.
client.onBeforePaymentCreation(async ({ selectedRequirements }) => {
  if (BigInt(selectedRequirements.amount) > MAX_PER_CALL) {
    return { abort: true, reason: `price ${selectedRequirements.amount} is above the per-call cap` };
  }
});
const payFetch = wrapFetchWithPayment(fetch, client);

const server = new McpServer({ name: "x402-disputes", version: "0.1.0" });

server.tool(
  "open_dispute",
  "File a dispute against a settled payment ($0.01). Evidence is hashed, not stored. Returns the signed case record.",
  {
    claimant: z.string().describe("Your wallet: EVM address or Solana pubkey"),
    merchantId: z.string(),
    network: z.string().describe("CAIP-2 id of the disputed payment, e.g. eip155:84532 or solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1"),
    transaction: z.string().describe("The disputed payment's tx hash / signature"),
    amount: z.string().optional(),
    claimType: z.enum(["not_delivered", "partial", "wrong_item", "late", "overcharged"]),
    statement: z.string().optional(),
    evidence: z
      .array(z.object({ label: z.string(), content: z.string() }))
      .optional()
      .describe("Hashed on arrival; content is never persisted"),
  },
  async ({ claimant, merchantId, network, transaction, amount, claimType, statement, evidence }) => {
    const res = await payFetch(`${BASE}/cases`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        claimant,
        respondent: { merchantId },
        disputedPayment: { network, transaction, amount },
        claimType,
        statement,
        evidence,
      }),
    });
    return { content: [{ type: "text", text: JSON.stringify(await res.json(), null, 2) }] };
  },
);

server.tool(
  "check_dispute",
  "Buy a fresh signed status snapshot for a case ($0.001). Includes the timeline and the ruling once one exists.",
  { caseId: z.string() },
  async ({ caseId }) => {
    const res = await payFetch(`${BASE}/cases/${caseId}`);
    return { content: [{ type: "text", text: JSON.stringify(await res.json(), null, 2) }] };
  },
);

await server.connect(new StdioServerTransport());
```

```bash
npm i @modelcontextprotocol/sdk zod viem @x402/fetch @x402/evm
```

## 2. Register it with Claude Desktop

`claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "x402-disputes": {
      "command": "npx",
      "args": ["-y", "tsx", "/absolute/path/to/mcp-x402-disputes.ts"],
      "env": {
        "PRIVATE_KEY": "0xYourFundedBaseSepoliaKey",
        "DISPUTES_URL": "http://localhost:4025"
      }
    }
  }
}
```

For Claude Code: `claude mcp add x402-disputes -- npx -y tsx /absolute/path/to/mcp-x402-disputes.ts`

## 3. Paying on Solana instead

The client above only has an EVM signer, so it pays the Base entry. Register the
official SVM scheme (`ExactSvmScheme` from `@x402/svm/exact/client`, with a
Solana keypair signer) on `"solana:*"` and the client can pay the Solana entry
(`solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1` on Devnet) instead. That entry's
`extra.feePayer` comes from the same facilitator that settles both rails, so the
key needs USDC but no SOL. The tool definitions above do not change — only the
client setup does.

## 4. Spending guardrails

Give the MCP server its own funded key with a small balance. The price is quoted
in the 402 before anything is signed, and the `onBeforePaymentCreation` hook
above refuses any call above `MAX_PER_CALL` (x402 v2 receipts carry no amount,
so check the requirement before signing, not the receipt after).

Full endpoint reference: [skill.md](https://github.com/nirholas/x402-disputes/blob/main/skill.md).
