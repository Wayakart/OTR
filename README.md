# Open Token Registry · 0.5

An open Solana voting proposal by Wayak. One open profile update per mint. No protocol token, listing charge or on-chain endorsements. The [production pilot](https://open-token-registry.vercel.app/) defaults to **mainnet** and uses real SOL. For test tokens use [devnet](https://open-token-registry.vercel.app/?network=devnet#registry) and switch your wallet separately. Arweave submissions can be permanent on either network. Phantom is the supported wallet. Solflare support is paused following a wallet warning. Never bypass a wallet warning.

## What holders do

1. Look up a mint. Anyone can propose a profile when no vote is open. Review the final crops, links, storage price, wallet, network fee and total. The profile is public even if the vote fails. Voting requires both a finalized Solana memo and an upload receipt for Arweave. If the tab closes after the wallet returns the receipt, revisit the editor in the same browser to resume indexing. The client attempts to save the public receipt and manifest in local storage.
2. Read the proposed destinations as untrusted text. Endorse, flag or withdraw using a signed message. A current positive token balance is required for support and reports. Withdrawal remains available during the vote even after selling. Flagging replaces that wallet’s support. Fee-sharing recipients and creators receive no special privileges.
3. **Vote now, qualify after five minutes of holding.** Buy before or after the proposal. Sign as soon as you have a positive finalized balance. Time already held counts. A new holder sees **Pending eligibility** and a countdown. OTR automatically rechecks the balance without a second signature. For example, a buyer at minute 30 who signs at minute 32 can count at minute 35. A holder who bought at minute 20 and signs at minute 30 can count immediately.
4. A proposal becomes pending when 3 independent holders endorse it. Approval requires endorsements from 10 independent holders and can happen after a minimum 15-minute review from registration. A qualifying tenth vote after minute 15 can trigger immediate approval. A vote must arrive before the one-hour deadline and qualify by that deadline. A delayed job can still verify on-time eligibility. If quorum fails, a fresh proposal can start with a new round ID.
5. Votes and flags follow the same holding rule. A partial sale is fine if the checked balance stays positive. Selling out resets the clock. A rebuy before the next check starts a new streak. If a check finds no balance, OTR removes that ballot and you must sign again after buying back. Reports from 3 independent holders quarantine the profile, even after approval. During voting, an eligible flag suppresses support from linked wallets. Approval locks endorsements, while flagging remains open.
6. Vercel Queues schedule the next eligibility check, minute 15 and expiry. Reads and signed actions also run due checks. The open voting screen polls every 15 seconds. Queue delivery, Solana finality and RPC requests can delay the display. A failed RPC check cannot authorize publication. A new approval replaces the previous profile.

These are test parameters. The one-hour deadline, three-holder quarantine and wallet-link thresholds require community evaluation. There are no simultaneous rival submissions, manual eligibility labels, reviewer sign-offs or private approval endpoints. The last approved profile stays up during a replacement vote. Quarantine removes the affected version without restoring older links.

## Evidence and limits

The browser and server normalize a profile including its 128-bit round nonce. New proposals require the exact memo `OTR:2:CLAIM:<mint>:<sha256>:AR`. The digest commits to JSON field order and UTF-8 bytes. Older records remain replayable. A memo commits to a profile and does not contain its artwork.

[chain.mjs](chain.mjs) selects the first positive token account in public key order and checks finalized Solana transaction history. Holding time is per checked token account, measured from confirmed positive post-transaction balances using block timestamps. OTR scans backward through up to 64 recent signatures to establish the five-minute window. A zero balance, closure or change of owner breaks the streak. Moving all tokens to another account can restart eligibility. A shorter available history can delay eligibility. Missing required transaction data blocks verification. The relay checks the original account and recent history again before approval. This observes transaction boundaries, not balance changes inside a single atomic transaction.

[protocol.mjs](protocol.mjs) groups current ballots transitively by shared observed token transaction, shared token account, observed direct token transfer between voters, shared fee payer within eight slots or shared SOL funding source within 32 slots of one another’s observed token activity. The oldest successful entry in the window is a sample, not a complete acquisition history. The algorithm checks direct system funding in the sampled wallet transaction. A shared exchange alone is insufficient. Unrelated users of the same service may still be grouped. Separate funding paths or incomplete history can miss common control. This is a public heuristic, not proof of personhood. No paid data vendor is required.

The voting relay supports a SQLite Durable Object per Solana network. One transaction applies the mint, wallet and global limits. Profile manifests, ballots, event history and settlement records use versioned writes. Uploads, archive receipts, the storage signer and media caching still use private Blob. Vercel runs the site, RPC verification and delayed settlement. Public approval evidence still relies on the relay. Operating limits apply.

### Pilot admission

Five simultaneous rounds, one per mint and one per proposing wallet. Voting on other proposals is unaffected. GET /api/registry?capacity=1 shows used slots, limit, earliest scheduled release and current backend. Checking a wallet address does not lock a slot. A finalized proposal memo reserves a slot for four minutes during upload. A successful registration holds it until settlement or expiry. A race for the final slot can still cost the network and storage fees. Resume an interrupted submission using its receipt. Multiple wallets can still belong to one person.

### Growth expenses

OTR currently charges $0. If adoption creates real infrastructure costs, a future $1–$5 contribution per proposal could cover RPC, hosting and indexing. Publish the costs first and disclose any charge before signing. Voting stays free. Payment cannot purchase approval, priority or extra votes.

### Durable Object deployment

Deploy only the cloudflare directory using its Wrangler configuration. The service has no custom domain, zone or route binding. Configure a random 32-byte hex secret as OTR_VOTES_SECRET on the Vercel server and pin its SHA-256 digest in the Worker. Set OTR_VOTES_URL to the Worker HTTPS origin without a trailing slash. Keep production and test endpoints separate. The first call imports the legacy mint and profile data in a single transaction. Perform cutover during an idle window with writes drained. Keep the original store for recovery. An outage never causes automated failover to stale Blob records. With no endpoint configured, installations use the transitional Blob backend. Never remove the endpoint after cutover without reconciling subsequent writes.

Every new proposal requires an Arweave upload of the exact normalized profile with signed media descriptors and a separate upload for each image. A failed upload never opens a vote. The 15-minute clock starts at registration. Approved feeds expose `arweaveId`. Retrieve the JSON at `https://arweave.net/<arweaveId>` and compare SHA-256 of the raw bytes to `revision` before trusting any content. A receipt does not establish final Arweave settlement. Ballot collection and approval evidence remain on the relay. The profile alone cannot reconstruct the approved index.

## Proposal costs

| Artwork | Static WebP output | GIF or animated WebP input |
| --- | --- | --- |
| Logo | 1000 × 1000, 1 MB | Square up to 512 × 512, 3 MB |
| Banner | 2048 × 683, 2 MB | 3:1 up to 1500 × 500, 5 MB |

For stills, choose JPEG, PNG or WebP up to 10 MB. The editor center-crops and compresses locally. Animations retain their original bytes. The browser saves artwork in IndexedDB before signing, then sends digest-checked chunks after the memo finalizes. Keep the same browser and origin for recovery. The relay caches chunks, validates media with Sharp and produces first-frame stills. Accepted files have separate receipts so an interrupted upload can resume.

Use `icon` and `header` for stills. Motion-capable terminals may use `iconAnimated` and `headerAnimated` when present. `artworkIds` maps each role to its original Arweave item. Verify the file against the corresponding profile SHA-256 before rendering. The hash in the profile precedes upload, so the receipt IDs come from the relay. To locate candidates independently, search Arweave for the tags OTR-Digest (revision), OTR-Role (icon or header) and Solana-Receipt (proposal signature). Verify bytes, never trust tags alone. A preview can contain unapproved artwork. Only the approved feed is suitable for terminals.

When all files fit the confirmed Turbo allowance of the shared uploader, the proposal uses only a memo. Otherwise mainnet sums the Turbo credit cost (winc) for each file and the JSON profile, converts that total to lamports using the live fee-inclusive SOL rate, rounds up to a whole lamport and rechecks the proposed payment against Turbo. The quote is not a price lock. Unused credits stay in the proposal-specific storage account, including when Turbo waives an item charge. OTR adds no margin. For a positive quote the proposer pays Turbo in the same transaction as the proposal memo. The transfer goes to the pinned Turbo address checked against /v1/info. A second memo directs upload credits to a proposal-specific signer. Quotes above 0.001 SOL stop before signing. Devnet supports zero-cost uploads only.

The Solana payment and Arweave upload are separate operations. Voting waits for the finalized transaction, matching paid credit when required, and Turbo acceptance. Retry a stalled upload with the same signed receipt. Neither registration nor refunds are guaranteed. The pilot recovered a paid mainnet submission from its receipt. A successful payment alone does not guarantee an upload.

## For terminals

Unqualified production endpoints serve mainnet. For a test integration append `network=devnet` to each query and keep a separate cache. The sample CLI explicitly requests devnet by default. Set `OTR_NETWORK=mainnet` for mainnet.

- GET /token-profiles/latest/v1 — current approved snapshot, newest approval first.
- GET /token-profiles/recent-updates/v1 — active revisions approved in the last 24 hours.
- GET /community-takeovers/latest/v1 — current community profiles with UTC claimDate.
- GET /v1/solana/{mint} — status and counts only. Surface pending status without proposed links. In v0.5, `holdMs` is 300000. `signatures` and `flags` are raw ballot counts, `verified` and `reports` count eligible independent holders (estimated from wallet activity), and `waiting` counts individual pending ballots of either kind. `nextEligibility` is a Unix timestamp in milliseconds or null. Refresh counts at that time. Do not infer approval from a timer. The evidence endpoint includes `eligibility` entries with account, action and eligibleAt. These are separate from proposal status `pending`.
- GET /v1/events?mint={mint}&after={seq} — ordered, per-mint submitted, pending, expired, approved, replaced and quarantined transitions. No raw destinations. Sequence starts at 1. Refresh the approved snapshot on change. Keep the last good snapshot on failure.
- GET /api/registry?id={id} — **untrusted** raw evidence, profile, signed messages, observed grouping data and archive receipt. Do not use this as the public profile feed.

Use the example indexer from a terminal with Node 22 or later and dependencies installed. Pass a trusted origin and a private output directory. Never serve its untrusted subdirectory. The example checks signed evidence, keeps the previous state on failed reads and persists its per-mint cursor. Run again to update. Add --chain for historical RPC verification. The returned image feed URLs only serve the current approved revision.

    OTR_NETWORK=mainnet node indexer.mjs https://YOUR-DEPLOYMENT MINT ./private-mirror --chain
    node replay.mjs devnet-bundle.json qa.otr.test --chain
    node replay.mjs devnet-flow.json localhost

The host argument is the expected signed origin. The included fixtures used a browser adapter or a test harness. Use the original host for historical ballots. Offline replay checks manifest hashes, signatures, timestamps relative to server admission and count rules. --memo checks the finalized memo. --chain additionally checks observed funding, transfers and historic token balances at recorded slots. It requires sufficient RPC history. A replaced record must be interpreted alongside the mint’s subsequent revisions. Off-chain admission time and completeness remain trust assumptions. An operator can omit a ballot. Independent replay does not eliminate dependence on a collector.

## Run and verify

Use Node 22+, npm install, npm test, npm run build and vercel dev. Attach a private Blob store (BLOB_READ_WRITE_TOKEN). Devnet RPC defaults to public devnet. SOLANA_DEVNET_RPC_URL overrides it. Vercel production defaults to mainnet using SOLANA_RPC_URL or public mainnet. Previews are devnet only. For local servers and CLI tools, set OTR_NETWORK=mainnet explicitly for real transactions. Use /?network=devnet for the test site and append network=devnet to every test API request. Production feeds default to mainnet. Network switches reload the page and do not change wallet settings. Each network has its own slots, ballots, receipts and media. Both use the same Turbo service account. Use separate stores for unrelated deployments. The v2 namespace does not automatically import v1 records. Check legacy state before migration.

The Linux build runs a Chromium demo including linked wallets and simulated terminal approval. For a separate opt-in browser test use a throwaway devnet-only keypair stored outside the repository and a dedicated private test store. This creates a disposable SPL mint and memo using test SOL. Never supply a mainnet key.

    OTR_TEST_KEYFILE=/absolute/path/to/disposable-devnet.json node devnet-test.mjs

[devnet-flow.json](devnet-flow.json) records one real test holder signing, flagging and withdrawing. [devnet-bundle.json](devnet-bundle.json) records 11 controlled wallets originally overcounted when amounts differed. The revised grouping counts one. The earlier devnet pilot verified automatic approval and terminal replay with controlled wallets. Current automated lifecycle tests use simulated RPC data and clocks. Controlled wallets do not establish ten independent humans. The older devnet-proof.json is v0.3 history.

The voting screen supports signed wallet messages only. Optional PUMP_API_KEY enables a read-only code lookup. Neither a matching post nor a screenshot counts as a ballot. Pump voting, Fomo, rival rounds, creator authority, multiple independent relays and automatic memo discovery remain roadmap items. No Telegram step.

Apache 2.0. See [SECURITY.md](SECURITY.md) before signing.

### Bot checks and holder history

Production requires a managed Cloudflare Turnstile widget for the public hostname. Set OTR_TURNSTILE_SECRET as a server-only production secret and OTR_TURNSTILE_SITEKEY to your public widget key (defaults to the OTR deployment key). Local and preview builds enable checks when the secret is set. Keep previews isolated from production storage. A missing production secret blocks writes. Browsing, terminal reads and scheduled checks never need a CAPTCHA.

Before signing, the client exchanges a single-use token at the registry with action `challenge`, purpose `proposal`, `endorse`, `withdraw` or `flag`, account, proposal ID and timestamp. The server verifies the hostname and action with Cloudflare. It returns a proof scoped to this network, host, account, action and proposal. Pass the proof with each write. A vote proof also binds the signed timestamp and expires with that message. Keep proposal proofs with saved receipts so uploads can resume. A fresh challenge can restore access to an older receipt without a new payment. All signature and transaction checks still apply.

### Version compatibility

New proposals use the five-minute rule. Records without `holdMs` retain their original pre-memo eligibility criteria for historical replay. The memo and wallet message formats remain v2. The signed message submission deadline is independent of the holding clock. The API accepts a signature promptly and stores its evidence even while eligibility is pending.
