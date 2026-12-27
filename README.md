# Open Token Registry · 0.4

An open Solana voting proposal by Wayak. One open profile update per mint. No protocol token, listing charge or on-chain endorsements. Network defaults to **devnet**. This branch is a test candidate.

## What holders do

1. Look up a mint. Anyone can propose a profile when no vote is open. Review the final crops, links, account, estimated fee and network. Publish one Solana Memo. If the tab closes after the wallet returns the receipt, revisit the editor in the same browser to resume indexing. The client attempts to save the public receipt and manifest in local storage.
2. Read the proposed destinations as untrusted text. Endorse, flag or withdraw using a signed message. A current positive token balance is required for support and reports. Withdrawal remains available during the vote even after selling. Flagging replaces that wallet’s support. Fee-sharing recipients and creators receive no special privileges.
3. Three estimated independent groups make a claim pending. Ten groups, including five that held before the memo slot, qualify. Publication requires 15 minutes from registration and current quorum. A qualifying vote after minute 15 triggers the final check in the same request. Late votes count. An unqualified round expires after 24 hours. A ready time beyond expiry is too late. A new round gets a fresh random identifier, even with identical profile content.
4. A delayed Vercel Queue job checks the mint at minute 15 and again at expiry. Any read or signed action also runs due checks, including a late qualifying ballot. The open page polls every 15 seconds. Queue delivery and RPC can be delayed. If scheduling fails, the next poll still settles the round. A lost balance removes the affected ballot. An RPC failure cannot authorize an update. Only an approved replacement supersedes a live profile.
5. Three reporting groups with positive pre-memo evidence quarantine the profile, including after approval. A report from a prior holder suppresses its group’s support during voting. New-holder reports are visible but do not trigger quarantine. A quarantined round closes. Another proposal can start without a maintainer’s approval.

These are test parameters. The 24-hour deadline, three-group quarantine and wallet-link thresholds require community evaluation. There are no simultaneous rival submissions, manual eligibility labels, reviewer sign-offs or private approval endpoints. The last approved profile stays up during a replacement vote. Quarantine removes the affected version without restoring older links.

## Evidence and limits

The browser and server normalize a profile including its 128-bit round nonce. The exact memo is OTR:2:CLAIM:<mint>:<sha256> with optional :AR. The digest commits to JSON field order and UTF-8 bytes. The server checks finalized transaction success, fee payer, memo program, exact payload and a single instruction without instruction accounts. A memo is a commitment, not storage for the whole document.

[chain.mjs](chain.mjs) selects the first positive token account in public key order. It checks up to 64 recent signatures for the token account and wallet at a finalized observation slot. The latest successful pre-memo entry must show a positive post-transaction balance owned by the signer to count as prior. Same-slot purchases do not count as prior. A truncated history can omit older holders. At approval the original token account must still belong to the voter and have a positive balance.

[protocol.mjs](protocol.mjs) groups current ballots transitively by shared observed token transaction, shared token account, observed direct token transfer between voters, shared fee payer within eight slots or shared SOL funding source within 32 slots of one another’s observed token activity. The oldest successful entry in the window is a sample, not a complete acquisition history. The algorithm checks direct system funding in the sampled wallet transaction. A shared exchange alone is insufficient. Unrelated users of the same service may still be grouped. Separate funding paths or incomplete history can miss common control. This is a public heuristic, not proof of personhood. No paid data vendor is required.

The collector uses private Vercel Blob with separate per-mint state and content-addressed profiles. Conditional writes retry concurrent updates. Profiles are limited to 100,000 UTF-8 bytes. No registry-wide JSON size ceiling. Each mint still rewrites its own state. Full snapshots enumerate mints. High-volume growth, provider throttling, hosting quotas, response-size limits and concurrent writes are operational risks. No guarantee of unlimited free hosting.

An optional unfunded Turbo signer requests an Arweave copy of the profile only, separately after the memo finalizes. Its free allowance is conditional. A receipt is not proof of settlement. Unapproved submissions can be publicly accessible forever. No production archive settlement test has been completed.

## For terminals

- GET /token-profiles/latest/v1 — current approved snapshot, newest approval first.
- GET /token-profiles/recent-updates/v1 — active revisions approved in the last 24 hours.
- GET /community-takeovers/latest/v1 — current community profiles with UTC claimDate.
- GET /v1/solana/{mint} — status and counts only. Surface pending status without proposed links.
- GET /v1/events?mint={mint}&after={seq} — ordered, per-mint submitted, pending, expired, approved, replaced and quarantined transitions. No raw destinations. Sequence starts at 1. Refresh the approved snapshot on change. Keep the last good snapshot on failure.
- GET /api/registry?id={id} — **untrusted** raw evidence, profile, signed messages, observed grouping data and archive receipt. Do not use this as the public profile feed.

Use the example indexer from a terminal with Node 22 or later and dependencies installed. Pass a trusted origin and a private output directory. Never serve its untrusted subdirectory. The example checks signed evidence, keeps the previous state on failed reads and persists its per-mint cursor. Run again to update. Add --chain for historical RPC verification. The returned image feed URLs only serve the current approved revision.

    node indexer.mjs https://YOUR-DEPLOYMENT MINT ./private-mirror --chain
    node replay.mjs devnet-bundle.json qa.otr.test --chain
    node replay.mjs devnet-flow.json localhost

The host argument is the expected signed origin. The included fixtures used a browser adapter or a test harness. Use the original host for historical ballots. Offline replay checks manifest hashes, signatures, timestamps relative to server admission and count rules. --memo checks the finalized memo. --chain additionally checks observed funding, transfers and historic token balances at recorded slots. It requires sufficient RPC history. A replaced record must be interpreted alongside the mint’s subsequent revisions. Off-chain admission time and completeness remain trust assumptions. An operator can omit a ballot. Independent replay does not eliminate dependence on a collector.

## Run and verify

Use Node 22+, npm install, npm test, npm run build and vercel dev. Attach a private Blob store (BLOB_READ_WRITE_TOKEN). Devnet RPC defaults to public devnet. SOLANA_DEVNET_RPC_URL overrides it. OTR_NETWORK=mainnet explicitly enables real transactions using SOLANA_RPC_URL or public mainnet. Keep previews on devnet. Use separate stores for unrelated deployments. The v2 namespace does not automatically import v1 records. Check legacy state before migration.

The Linux build runs a Chromium demo including linked wallets and simulated terminal approval. For a separate opt-in browser test use a throwaway devnet-only keypair stored outside the repository and a dedicated private test store. This creates a disposable SPL mint and memo using test SOL. Never supply a mainnet key.

    OTR_TEST_KEYFILE=/absolute/path/to/disposable-devnet.json node devnet-test.mjs

[devnet-flow.json](devnet-flow.json) records one real test holder signing, flagging and withdrawing. [devnet-bundle.json](devnet-bundle.json) records 11 controlled wallets originally overcounted when amounts differed. The revised grouping counts one. The positive ten-group approval, replacement and quarantine tests use simulated chain data. Real extension prompts and ten genuinely independent holders have not been verified. The older devnet-proof.json is v0.3 history.

Pump codes are for social support. Optional PUMP_API_KEY enables a read-only code lookup. Neither a matching post nor a screenshot counts as a ballot. Pump voting, Fomo, rival rounds, creator authority, multiple independent relays and automatic memo discovery remain roadmap items. No Telegram step.

Apache 2.0. See [SECURITY.md](SECURITY.md) before signing.
