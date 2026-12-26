# Open Token Registry
Public proposal v0.1 by Wayak. Apache 2.0. No protocol token or listing charge.

Give communities a way to maintain Solana token links after a developer leaves. This is a pilot. Review and challenge the rules in GitHub Issues. Ask terminals to integrate the status feed first.

## Run
Use Node 22. Install with npm install, run npm test and npm run build. Use vercel dev with a private Blob store attached (BLOB_READ_WRITE_TOKEN) and a Solana mainnet JSON RPC endpoint (SOLANA_RPC_URL, defaults to the public endpoint which may throttle or block cloud requests). Deploy with the included vercel.json. Limit usage to free tier quotas. Public infrastructure can throttle. No SLA.

## Records
The browser normalizes a manifest in protocol.mjs field order, encodes JSON in UTF-8, hashes it with SHA-256 and signs a single Solana Memo instruction OTR:1:CLAIM:<mint>:<lowercase hex digest>. The server checks the finalized receipt. This pilot uses private Vercel Blob as the origin for publicly readable submissions. Fetch /api/registry?id=<hash> to archive the manifest and signed evidence. Back up these files. Memo recovery alone cannot recover artwork. Arweave replication and chain-wide discovery are proposed, not live. Indexing currently needs the submitter to deliver the receipt. No creator fee account gets special privileges.

Votes, withdrawals and flags are public signed messages. See SECURITY.md. Current positive balance is checked on endorsement. The latest ballot for a wallet per mint supersedes its previous one. No on-chain votes. Pump callouts and Fomo theses are pending integrations.

## Review
Reviewers propose public changes to reviews.json keyed by proposal digest. Each record has safeUntil (epoch milliseconds), optional blocked and disputeSince and holders keyed by wallet. Each holder needs group (stable independent group ID across all claims), prior (boolean supported by pre-claim snapshot), validUntil and documented public evidence. Recheck current balances, common funding, timing and independence. Do not treat a common exchange withdrawal as conclusive. Unknown groups get no weight. Do not approve without sufficient evidence. Use a short expiry and recheck when new reports arrive. Maintainer review is a central trust assumption. No automated bundle detection or independent reviewer network yet.
 
Three reviewed groups enable pending status. Ten including five prior qualify after 15 minutes and five minutes since quorum. Late votes count. Five groups on each of two proposals trigger contest. Withhold until a documented one-hour dispute and two-thirds majority. Current pilot suppresses contested output. Flag counts are public. Quarantine by marking blocked and redeploying. Review history lives in Git. This is experimental and thresholds need testing.

## Integration
GET /api/registry returns all statuses. GET /v1/solana/{mint} filters them. Broadcast only pending or contested counts and identifiers. Raw evidence is untrusted. Only use /token-profiles/latest/v1 for distribution. /token-profiles/recent-updates/v1 and /community-takeovers/latest/v1 are snapshot aliases for this CTO-only pilot. Poll and replace the full set. Never infer payment. Validate and isolate images and links. No pricing data. The pilot is bounded to a 3.5 MB registry and optimistic concurrency. Scale with partitioned storage and independent mirrors before general use.
