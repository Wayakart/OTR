# Pilot security
Treat every external destination and all user content as untrusted. Never enter wallet secrets. Only publication should request a transaction. Check that there is exactly one SPL Memo instruction, no transfer, no delegation and a normal network fee. Simulations are advisory. Use a separate low-balance publishing wallet. Refuse unexpected instructions. Do not sign opaque text.

Endorsement, withdrawal and flag actions request readable UTF-8 signMessage only, tied to host, mainnet, account, mint, action, digest and timestamp. Submit within five minutes. The server verifies Ed25519 signatures and requires increasing timestamps per account and mint for votes. All evidence is public. Signatures prove control of keys, not humans. Protocol review does not establish investment safety.

Report suspect proposals with Flag. Use private GitHub security reporting if enabled for implementation concerns. Do not publish secrets. This pilot has not had an independent audit. Public RPC availability, spam, storage limits and review latency can delay updates. No automatic distribution without explicit review.
