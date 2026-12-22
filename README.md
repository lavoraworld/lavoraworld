# LAVORA Escrow

A small Anchor program for a native-SOL crowdfunding escrow. It is an early,
**unaudited** development project for localnet and devnet only. Do not use it
with real funds or deploy it to mainnet.

## Status

What works in this repository:

- A creator can create a sale with a target and future deadline.
- A contributor can send SOL before the deadline.
- If the deadline passes and the target was missed, a contributor can refund
  their recorded contribution.
- A refunded contribution PDA is closed, preventing a second refund.
- The localnet suite covers missed-target refund, double refund, early refund,
  and refund after a reached target.

What is not built yet:

- **Successful sales cannot release funds.** When a target is reached, there is
  currently no instruction that lets the creator or anyone else withdraw the
  raised funds; they remain locked in the sale account.
- There is no cancellation, contributor enumeration, frontend, token escrow,
  governance, audit, or production deployment process.

## Verification

On 2026-12-22, this repository was built with Anchor CLI 0.31.1 and tested
against a local validator. The integration suite completed with **4 passing**
tests: missed-target refund, double-refund rejection, early-refund rejection,
and reached-target refund rejection. These are localnet results only; the
program has not been deployed to mainnet.

## Flow

```mermaid
flowchart TD
  A[Creator creates sale] --> B[Contributors send SOL before deadline]
  B --> C{Deadline reached}
  C -->|Target missed| D[Contributor calls refund]
  D --> E[Contribution PDA closes]
  E --> F[SOL contribution returned]
  C -->|Target reached| G[Funds stay locked: release is not implemented]
```

## Local setup and test

Requirements: Rust, Solana CLI, Anchor CLI, Node.js, and a local validator.
The Anchor configuration is pinned to `localnet`; do not change it to mainnet.

```bash
npm install
anchor build
anchor test
```

`anchor test` builds the program, starts a local validator, deploys the local
program, and runs the TypeScript test suite. It does not use mainnet.

## Layout

```text
programs/lavora_escrow/src/lib.rs  Anchor program
tests/lavora_escrow.ts             localnet integration tests
Anchor.toml                        localnet-only test configuration
```

## Security notes

This code is unaudited. The program handles lamports and should be independently
reviewed before any real-value use. In particular, successful-sale settlement is
intentionally absent, so a reached target locks contributed funds.

## License

Licensed under [Apache-2.0](LICENSE).
