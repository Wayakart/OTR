# Voting pilot safety

Use a separate disposable devnet wallet. Confirm the network and final image crops. When storage costs zero, expect one Memo. For a paid mainnet proposal expect exactly one SOL transfer to Turbo, one credit destination memo and one proposal memo in the same transaction. Verify the amount and recipient against the preview and Turbo /v1/info. Reject any other transfer, approval, delegation, signer or instruction. Devnet never pays real SOL. Simulations do not guarantee final execution. Two publishers can race between fee preview and finality. Only one can register. Network fees and storage payments can be irreversible even if registration fails. Resume with the saved receipt before trying a new transaction.

Endorse, withdraw and flag request UTF-8 signMessage. The message includes protocol version, host, network, account, action, mint, profile digest and issue time. A signed message is public and expires for submission after five minutes. The last admitted action per wallet and round is used. A fee recipient has no privileged role. The message submission deadline is separate from the five-minute holding requirement. A pending eligibility countdown never requires a second signature while you continue holding.

The production site uses Cloudflare Turnstile before proposals and wallet messages. Browsing and terminal feeds require no challenge. Turnstile and wallet grouping limit automation but cannot prove that 10 votes represent 10 different people. Phantom is the only supported wallet for this pilot. Solflare support is paused. Stop if any wallet warns you about the site.

There are no manual review files. Treat the independent holder count as an estimate and every destination as untrusted. URL syntax checks, flags and balance checks cannot certify a site. Review the public evidence and use independent verification. Current administration of the collector, storage and RPC access remains centralized. Use private reporting for implementation concerns. This pilot has no independent security audit.

Do not commit key files, credentials, test identities with real funds or .env files. Use dedicated test storage. Never enable a mainnet network flag on a preview. Every submitted profile is intended for permanent public storage, even if rejected. Do not upload private information. No ballot needs a permanent media upload.

## Dependency checks

Use npm ci in the repository root and npm ci --prefix cloudflare for Worker tooling. Commit both lockfiles with dependency changes. Run npm audit in both directories, including development packages. The site build stops on high or critical findings in either lockfile.

The server uploads Solana data items directly to Turbo using Node and TweetNaCl. The archive key is separate from the user's wallet. Tests compare a fixed item with the previous SDK output and reject mismatched receipt IDs. When changing the Solana client, recheck the jayson override with browser bundling and an RPC read.
