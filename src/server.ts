import "dotenv/config";
import express from "express";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { onPaymentNotSettled, paywall, payToBanner, withSettlement } from "./payments.js";
import { ROUTE_SCHEMAS } from "./schemas.js";
import {
  ARBITER_KEY,
  caseIndex,
  DisputeError,
  FILING_FEE,
  getCase,
  getRulingFor,
  hashEvidence,
  openCase,
  problemWithNewCase,
  problemWithSnapshot,
  removeCase,
  ruleOnCase,
  SNAPSHOT_PRICE,
  statusSnapshot,
} from "./service.js";
import { verify } from "./sign.js";
import { WalletError } from "./wallet.js";
import { liveManifest } from "./x402.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = Number(process.env.PORT || 4025);

const app = express();
app.use(express.json({ limit: "512kb" })); // evidence bodies can be chunky

// ---- x402 paywall ----------------------------------------------------------
// POST /cases      → $0.01 filing fee
// GET  /cases/:id  → $0.001 per status snapshot (pay-per-poll: each read
//                    returns a fresh signed snapshot, not a promise of a push)
//
// The challenge comes first, always. An unpaid request is answered with 402 and
// the full `accepts` array before the body or the case id is checked, so a
// discovery probe (or any agent) can read this route's payment terms without a
// valid case or a live id. Once a request carries PAYMENT-SIGNATURE, the
// precheck runs before the payment is even verified: a malformed case is a free
// 400 and an unknown case id is a free 404. The free `GET /cases` index lists
// every id worth polling.
//
// Both routes then use the x402 v2 default order: verify, run the handler, and
// settle only if it answered below 400. Neither handler needs the settlement
// transaction to act (the `settlement` copy in the body is a convenience; the
// hash is in the PAYMENT-RESPONSE header). `POST /cases` writes the case before
// the filing fee settles, so it registers an undo step: if settlement then
// fails, the case is removed and an unpaid case never stays open.
app.use(
  paywall(
    {
      "POST /cases": {
        price: FILING_FEE,
        description: "Open a dispute case with hashed evidence",
        outputSchema: ROUTE_SCHEMAS["POST /cases"],
        precheck: (req) => problemWithNewCase(req.body),
      },
      "GET /cases/:id": (req) => {
        const id = req.path.split("/")[2] || "";
        return {
          price: SNAPSHOT_PRICE,
          description: `Status snapshot for dispute case ${id}`,
          outputSchema: ROUTE_SCHEMAS["GET /cases/:id"],
          precheck: () => problemWithSnapshot(id),
        };
      },
    },
    { service: "x402-disputes" },
  ),
);

// ---- Free routes ------------------------------------------------------------
app.get("/health", (_req, res) => res.json({ ok: true, service: "x402-disputes" }));

app.get("/cases", (_req, res) => res.json({ cases: caseIndex() }));

app.get("/rulings/:caseId", (req, res) => {
  const ruling = getRulingFor(req.params.caseId);
  if (!ruling) {
    return res.status(404).json({ error: "RULING_NOT_FOUND", message: `No ruling for case ${req.params.caseId}` });
  }
  res.json(ruling);
});

/**
 * Recompute an evidence hash locally so a claimant can prove the document they
 * still hold is the one on file. Free — it is a pure function of the input.
 */
app.post("/evidence/hash", (req, res) => {
  const { items, root } = hashEvidence(req.body?.evidence);
  const record = typeof req.body?.caseId === "string" ? getCase(req.body.caseId) : undefined;
  res.json({
    items,
    root,
    ...(record
      ? {
          caseId: record.caseId,
          filedRoot: record.evidenceRoot,
          matches: record.evidenceRoot === root,
        }
      : {}),
  });
});

app.post("/verify", (req, res) => {
  const artifact = req.body;
  if (!artifact || typeof artifact !== "object" || Array.isArray(artifact)) {
    return res.status(400).json({ error: "BAD_REQUEST", message: "POST a signed artifact as the JSON body" });
  }
  res.json({ valid: verify(artifact as Record<string, unknown>) });
});

// ---- Free but arbiter-authenticated ----------------------------------------
app.post("/rule/:id", (req, res) => {
  try {
    const ruling = ruleOnCase(req.params.id, req.header("X-Arbiter-Key"), req.body ?? {});
    res.status(201).json(ruling);
  } catch (err) {
    return fail(res, err);
  }
});

// ---- Paid routes ------------------------------------------------------------
app.post("/cases", (req, res) => {
  try {
    const record = openCase(req.body ?? {});
    onPaymentNotSettled(req, () => removeCase(record.caseId));
    res.status(201).json(withSettlement(record, req));
  } catch (err) {
    return fail(res, err);
  }
});

app.get("/cases/:id", (req, res) => {
  try {
    res.json(withSettlement(statusSnapshot(req.params.id), req));
  } catch (err) {
    return fail(res, err);
  }
});

function fail(res: express.Response, err: unknown): void {
  if (err instanceof WalletError || err instanceof DisputeError) {
    res.status(err.statusCode).json({ error: err.code, message: err.message });
    return;
  }
  throw err;
}

// ---- Static (includes /.well-known/x402) ------------------------------------
// Discovery manifest with the live rails (networks, payTo, facilitator).
const manifest = JSON.parse(readFileSync(path.join(ROOT, "public/.well-known/x402"), "utf8")) as Record<
  string,
  unknown
>;
app.get("/.well-known/x402", async (_req, res) => {
  const live = await liveManifest(manifest);
  // Free routes ("$0") take no payment: they list no accepts and no network.
  live.resources = (live.resources as Record<string, unknown>[]).map((r) => {
    if (r.price !== "$0") return r;
    const { accepts: _a, network: _n, networks: _ns, ...rest } = r;
    return { ...rest, accepts: [] };
  });
  res.type("application/json").send(JSON.stringify(live, null, 2));
});
app.get("/skill.md", (_req, res) => {
  res.type("text/markdown").send(readFileSync(path.join(ROOT, "skill.md"), "utf8"));
});
app.use(express.static(path.join(ROOT, "public")));

app.listen(PORT, () => {
  console.log(`x402-disputes listening on http://localhost:${PORT}`);
  console.log("  Pay in USDC on Base or Solana — your client picks the rail.");
  for (const line of payToBanner()) console.log(line);
  console.log("  Paid routes:");
  console.log(`    POST /cases                ${FILING_FEE}  -> signed case record + evidence hashes`);
  console.log(`    GET  /cases/:id            ${SNAPSHOT_PRICE} -> signed status snapshot (pay per poll)`);
  console.log("  Free routes:");
  console.log("    POST /rule/:id             arbiter-authenticated -> signed ruling + refund instruction");
  console.log("    GET  /cases                case index (ids and status only)");
  console.log("    GET  /rulings/:caseId      the signed ruling, once one exists");
  console.log("    POST /evidence/hash        recompute evidence hashes and compare to a filed root");
  console.log("    POST /verify               verify any signed artifact");
  console.log("    GET  /.well-known/x402     discovery manifest");
  if (ARBITER_KEY === "dev-arbiter-key") {
    console.log("  note: ARBITER_KEY is the public dev default — set your own before ruling on anything real");
  }
});
