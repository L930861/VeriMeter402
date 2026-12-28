# VeriMeter402

**Proof-gated settlement for usage-based x402 payments**

A research prototype investigating MID-02: whether a final variable charge can be tied to independently verified service delivery, rather than relying only on a merchant's declaration and a buyer's maximum authorization.

## Status — read before running

| Component | Status |
|---|---|
| Independent record metering, price computation, payment binding | Implemented and tested |
| Signed authorization / evidence, replay protection, SQLite settlement reservation | Implemented and tested |
| Certificate-validated local HTTPS delivery and trusted observer | Implemented and tested; **not zkTLS** |
| Local signed ledger and ceiling-only baseline | Implemented and tested; **not an x402 SDK or blockchain** |
| Browser console backed by real local experiment | HTTP smoke test passed |
| TLSNotary verifier webhook receiver | Implemented; tested with fixture payloads only |
| Official SDK buyer template, Permit2 upstream adapter, testnet API | Implemented as experimental integration scaffolding; not run against real SDK, zkTLS or blockchain |
| TLSNotary MPC-TLS end-to-end / proof completeness in live stack | Pending |
| Real on-chain settlement and performance | Pending |

**Do not use this prototype with production funds.** It is not audited and is not an official Mastercard or x402 product. It does not implement fair exchange, zero-knowledge private metering, or proof verification inside a smart contract. No proprietary materials are included.

## 2026-12-29 milestone update

The original source was recovered locally from its Git bundle and all 25 regression tests passed again. This remote repository is still a partial upload; the commands below require the original source bundle until restoration is complete. Real MPC-TLS and official x402 SDK execution remain blocked by unavailable Rust tools and dependency/network access. See [run evidence](results/2026-12-29-milestones-1-2.md). Run `bash integration/preflight.sh` to check prerequisites without broadcasting transactions.

## 1. Run the tested local prototype

Python 3.11+ recommended. The bundled test results were obtained using Python 3.13.5 and the versions recorded in `results/environment.json`.

```sh
python -m venv .venv
# Windows PowerShell: .\.venv\Scripts\Activate.ps1
# macOS/Linux: source .venv/bin/activate
python -m pip install -r requirements.txt
python -m unittest discover -s tests -v
python -m verimeter.demo --delivered 600 --claimed 1000
```

Run the local interactive browser console:

```sh
python -m uvicorn verimeter.webapp:app --host 127.0.0.1 --port 8000
```

Open **http://127.0.0.1:8000**. Set records delivered to 600 and records billed to 1,000, then run the experiment. The browser calls a real local Python backend. The backend creates an isolated SQLite ledger, a temporary HTTPS server with a locally trusted certificate, signs a buyer authorization, obtains and verifies independently signed TLS observation evidence, then evaluates the settlement. The fixture automatically submits a corrected claim when it receives a billing mismatch; in the deployed flow the merchant/operator must explicitly resubmit.

Try other cases:

```sh
python -m verimeter.demo --delivered 1000 --claimed 1000
python -m verimeter.demo --delivered 600 --claimed 1000 --tamper
python -m verimeter.demo --delivered 600 --claimed 1000 --missing
python -m verimeter.demo --delivered 600 --claimed 1000 --truncate
python -m verimeter.demo --delivered 600 --claimed 1000 --duplicate
python scripts/run_experiments.py
```

## 2. What the system enforces

For each server-issued quote, the buyer authorizes `cap = max_records × unit_price` in integer atomic units. The verifier authenticates the TLS request and complete response window. The gate independently parses valid, contiguous records and computes `verified_amount = records × unit_price`. It settles only if the merchant's claim equals that value and is within the signed cap.

```mermaid
sequenceDiagram
    participant B as Buyer
    participant M as Merchant API
    participant V as Independent verifier
    participant G as VeriMeter gate
    participant F as Private payment rail
    B->>G: Request quote / receive 402 (testnet profile)
    B->>G: Signed authorization + agreement binding
    G->>F: Verify signed ceiling
    B->>M: Request bound delivery window
    M-->>B: Complete authenticated response window
    V->>G: Authenticated evidence (verified callback)
    M->>G: Submit settlement claim
    G->>G: Verify evidence; count records; compare claim
    alt Claim matches verified amount
      G->>F: Settle exact verified amount
      F-->>G: Receipt
    else Claim differs or proof unavailable
      G-->>M: Reject / hold for reconciliation
    end
```

Local results: 600 records × 100 atomic units = 60,000 atomic units, equivalent to 0.0600 demo USDC (six decimals). The ceiling-only baseline accepts 100,000; the gate rejects that claim and accepts 60,000 after resubmission. For incomplete HTTP framing, missing or tampered evidence, the gate blocks settlement; it does not conclude the merchant owes a zero bill. A complete window explicitly labelled `partial` is different from an abruptly truncated TLS response.

See `results/scenarios.csv`, `results/scenarios.json`, `results/test_run.txt`, and `results/web_smoke.txt` for actual run outputs. The timings include local fixture overhead, including certificate creation; they are **not zkTLS performance measurements**.

## 3. Architecture

| Path | Purpose |
|---|---|
| `verimeter/core.py` | Fixed quote policy, transcript parser, independent meter, proof binding, settlement state machine |
| `verimeter/evidence.py` | Real local HTTPS observer and TLSNotary webhook adapter |
| `verimeter/rails.py` | Signed local ledger and opt-in Base Sepolia Permit2 rail adapter |
| `verimeter/demo.py` | Reproducible synthetic delivery experiments |
| `verimeter/webapp.py`, `web/index.html` | Local interactive research console |
| `verimeter/live_api.py` | Experimental HTTP 402 offer and deferred settlement API |
| `integration/` | Testnet buyer SDK and TLSNotary integration templates |
| `tests/` | Automated tests, including concurrency, replay and uncertain settlement |
| `docs/RESEARCH.md` | Research rationale, sources, prior art, threat model, evaluation plan |
| `docs/LIVE_INTEGRATION.md` | Explicit prerequisites, steps, blockers, and acceptance tests for real zkTLS/testnet |

## 4. Trust and security boundaries

- The local trusted observer sees plaintext and makes an HTTPS request itself. Its Ed25519 signature is **not** a TLSNotary or zero-knowledge proof. The two evidence modes cannot be interchanged.
- The live adapter trusts the self-hosted TLSNotary verifier's authenticated webhook, not a JSON claim from a buyer. The gate meters the authenticated content, not a server-provided `usage` field. The upstream verifier and its callback secret remain trusted components; the callback is not a transferable cryptographic proof on its own.
- A second buyer signature binds the entire quote and original payment payload. The underlying upstream facilitator must still verify all actual x402/EVM requirements and the signed cap. The gate must be the only path to its dedicated facilitator signing key; direct `/settle` access would defeat the design.
- The policy uses complete, bounded HTTP/1.1 JSON windows. No chunked encoding, gzip, arbitrary redacted content, hidden inference tokens or internal compute costs are supported. It is not a generic proof of delivery quality or fair exchange. A malicious merchant can still serve useless but structurally valid records. An uncooperative buyer may withhold evidence. Use bounded exposure and a separately designed dispute policy.
- A settlement is reserved atomically before the external call. An ambiguous response is frozen, not retried automatically. Production-grade reconciliation and recovery remain future work.

## 5. Real zkTLS and x402 path (next milestone)

See [`docs/LIVE_INTEGRATION.md`](docs/LIVE_INTEGRATION.md) for the actual TLSNotary verifier callback format, official SDK setup, and testnet-only acceptance criteria. This path is intentionally opt-in and has not been executed in the offline authoring environment.

## 6. Version control and publication

Use a **private** GitHub repository until ownership and disclosure permissions for the research are confirmed. Do not commit keys, testnet wallet secrets, verifier secrets, SQLite databases, internal decks, or private partner information. Source release/licensing is intentionally left to the project owner.
