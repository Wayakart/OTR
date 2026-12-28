# Open Token Registry · 0.4

An open Solana voting proposal by Wayak. One open profile update per mint. No protocol token, listing charge or on-chain endorsements. The [production pilot](https://open-token-registry.vercel.app/) defaults to **mainnet** and uses real SOL. For test tokens use [devnet](https://open-token-registry.vercel.app/?network=devnet#registry) and switch your wallet separately. Arweave submissions can be permanent on either network. Paid uploads and unattended settlement still need end-to-end validation.

## What holders do

1. Look up a mint. Anyone can propose a profile when no vote is open. Review the final crops, links, storage price, wallet, network fee and total. The profile is public even if the vote fails. Voting requires both a finalized Solana memo and an upload receipt for Arweave. If the tab closes after the wallet returns the receipt, revisit the editor in the same browser to resume indexing. The client attempts to save the public receipt and manifest in local storage.
2. Read the proposed destinations as untrusted text. Endorse, flag or withdraw using a signed message. A current positive token balance is required for support and reports. Withdrawal remains available during the vote even after selling. Flagging replaces that wallet’s support. Fee-sharing recipients and creators receive no special privileges.
3. Three estimated independent groups make a claim pending. Ten groups, including five that held before the memo slot, qualify. Publication requires 15 minutes from registration and current quorum. A qualifying vote after minute 15 triggers the final check in the same request. Late votes count. An unqualified round expires one hour after registration, including the 15-minute minimum. A new proposal may then start. Votes must be admitted before the deadline. A delayed balance check may still settle a round that qualified on time. A ready time beyond expiry is too late. A new round gets a fresh random identifier, even with identical profile content.
4. A delayed Vercel Queue job checks the mint at minute 15 and again at expiry. Any read or signed action also runs due checks, including a late qualifying ballot. The open page polls every 15 seconds. Queue delivery and RPC can be delayed. If scheduling fails, the next poll still settles the round. A lost balance removes the affected ballot. An RPC failure cannot authorize an update. Only an approved replacement supersedes a live profile.
5. Three reporting groups with positive pre-memo evidence quarantine the profile, including after approval. A report from a prior holder suppresses its group’s support during voting. New-holder reports are visible but do not trigger quarantine. A quarantined round closes. Another proposal can start without a maintainer’s approval.

These are test parameters. The one-hour deadline, three-group quarantine and wallet-link thresholds require community evaluation. There are no simultaneous rival submissions, manual eligibility labels, reviewer sign-offs or private approval endpoints. The last approved profile stays up during a replacement vote. Quarantine removes the affected version without restoring older links.

## Evidence and limits

The browser and server normalize a profile including its 128-bit round nonce. New proposals require the exact memo `OTR:2:CLAIM:<mint>:<sha256>:AR`. The digest commits to JSON field order and UTF-8 bytes. Older records remain replayable. A memo commits to a profile and does not contain its artwork.

[chain.mjs](chain.mjs) selects the first positive token account in public key order. It checks up to 64 recent signatures for the token account and wallet at a finalized observation slot. The latest successful pre-memo entry must show a positive post-transaction balance owned by the signer to count as prior. Same-slot purchases do not count as prior. A truncated history can omit older holders. At approval the original token account must still belong to the voter and have a positive balance.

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

When all files fit the confirmed Turbo allowance of the shared uploader, the proposal uses only a memo. Otherwise mainnet sums the Turbo credit cost (winc) for each file and the JSON profile, converts that total to lamports using the live fee-inclusive SOL rate, rounds up to a whole lamport and rechecks the proposed payment against Turbo. The quote is not a price lock. Unused credits stay with the proposal signer, including when Turbo waives an item charge. OTR adds no margin. For a positive quote the proposer pays Turbo in the same transaction as the proposal memo. The transfer goes to the pinned Turbo address checked against /v1/info. A second memo directs upload credits to a proposal-specific signer. Quotes above 0.001 SOL stop before signing. Devnet supports zero-cost uploads only.

The Solana payment and Arweave upload are separate operations. Voting waits for the finalized transaction, matching paid credit when required, and Turbo acceptance. Retry a stalled upload with the same signed receipt. Neither registration nor refunds are guaranteed. The paid mainnet flow requires live verification before launch.

## For terminals

Unqualified production endpoints serve mainnet. For a test integration append `network=devnet` to each query and keep a separate cache. The sample CLI explicitly requests devnet by default. Set `OTR_NETWORK=mainnet` for mainnet.

- GET /token-profiles/latest/v1 — current approved snapshot, newest approval first.
- GET /token-profiles/recent-updates/v1 — active revisions approved in the last 24 hours.
- GET /community-takeovers/latest/v1 — current community profiles with UTC claimDate.
- GET /v1/solana/{mint} — status and counts only. Surface pending status without proposed links.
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

[devnet-flow.json](devnet-flow.json) records one real test holder signing, flagging and withdrawing. [devnet-bundle.json](devnet-bundle.json) records 11 controlled wallets originally overcounted when amounts differed. The revised grouping counts one. The positive ten-group approval, replacement and quarantine tests use simulated chain data. Real extension prompts and ten genuinely independent holders have not been verified. The older devnet-proof.json is v0.3 history.

The voting screen supports signed wallet messages only. Optional PUMP_API_KEY enables a read-only code lookup. Neither a matching post nor a screenshot counts as a ballot. Pump voting, Fomo, rival rounds, creator authority, multiple independent relays and automatic memo discovery remain roadmap items. No Telegram step.

Apache 2.0. See [SECURITY.md](SECURITY.md) before signing.

### Bot checks and holder history

Production requires a managed Cloudflare Turnstile widget for the public hostname. Set OTR_TURNSTILE_SECRET as a server-only production secret and OTR_TURNSTILE_SITEKEY to your public widget key (defaults to the OTR deployment key). Local and preview builds enable checks when the secret is set. Keep previews isolated from production storage. A missing production secret blocks writes. Browsing, terminal reads and scheduled checks never need a CAPTCHA.

Before signing, the client exchanges a single-use token at the registry with action `challenge`, purpose `proposal`, `endorse`, `withdraw` or `flag`, account, proposal ID and timestamp. The server verifies the hostname and action with Cloudflare. It returns a proof scoped to this network, host, account, action and proposal. Pass the proof with each write. A vote proof also binds the signed timestamp and expires with that message. Keep proposal proofs with saved receipts so uploads can resume. A fresh challenge can restore access to an older receipt without a new payment. All signature and transaction checks still apply.

Ten qualifying holder groups are required. At least five must have an endorser whose checked token account had a positive balance in the latest available successful snapshot from a slot before the proposal memo. The same slot does not qualify. There is no minimum holding duration or continuous ownership requirement. New holders can contribute to ten. The registry checks current balances again at approval. Grouping and CAPTCHA checks cannot establish unique human identities.
