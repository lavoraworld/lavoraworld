import * as anchor from "@coral-xyz/anchor";
import { expect } from "chai";
import { Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram } from "@solana/web3.js";

const WAIT_MARGIN_SECONDS = 2;

describe("lavora_escrow (localnet only)", () => {
  anchor.setProvider(anchor.AnchorProvider.env());
  const provider = anchor.getProvider() as anchor.AnchorProvider;
  const program = anchor.workspace.LavoraEscrow as anchor.Program;

  async function fund(wallet: PublicKey): Promise<void> {
    const signature = await provider.connection.requestAirdrop(wallet, LAMPORTS_PER_SOL);
    await provider.connection.confirmTransaction(signature, "confirmed");
  }

  function salePda(creator: PublicKey, id: anchor.BN): PublicKey {
    return PublicKey.findProgramAddressSync(
      [Buffer.from("sale"), creator.toBuffer(), id.toArrayLike(Buffer, "le", 8)],
      program.programId,
    )[0];
  }

  function contributionPda(sale: PublicKey, contributor: PublicKey): PublicKey {
    return PublicKey.findProgramAddressSync(
      [Buffer.from("contrib"), sale.toBuffer(), contributor.toBuffer()],
      program.programId,
    )[0];
  }

  async function createSale(id: number, target: number, deadline: number): Promise<PublicKey> {
    const sale = salePda(provider.wallet.publicKey, new anchor.BN(id));
    await program.methods
      .createSale(new anchor.BN(id), new anchor.BN(target), new anchor.BN(deadline))
      .accounts({ creator: provider.wallet.publicKey, sale, systemProgram: SystemProgram.programId })
      .rpc();
    return sale;
  }

  async function contribute(sale: PublicKey, contributor: Keypair, amount: number): Promise<PublicKey> {
    const contribution = contributionPda(sale, contributor.publicKey);
    await program.methods
      .contribute(new anchor.BN(amount))
      .accounts({ contributor: contributor.publicKey, sale, contribution, systemProgram: SystemProgram.programId })
      .signers([contributor])
      .rpc();
    return contribution;
  }

  async function refund(sale: PublicKey, contribution: PublicKey, contributor: Keypair): Promise<string> {
    return program.methods
      .refund()
      .accounts({ contributor: contributor.publicKey, sale, contribution })
      .signers([contributor])
      .rpc();
  }

  async function expectRejected(action: () => Promise<unknown>): Promise<void> {
    let rejected = false;
    try {
      await action();
    } catch {
      rejected = true;
    }
    expect(rejected, "transaction should be rejected").to.equal(true);
  }

  async function waitUntil(timestamp: number): Promise<void> {
    const milliseconds = Math.max(0, timestamp - Math.floor(Date.now() / 1000) + WAIT_MARGIN_SECONDS) * 1000;
    await new Promise((resolve) => setTimeout(resolve, milliseconds));
  }

  it("refunds a contribution after a missed target", async () => {
    const contributor = Keypair.generate();
    await fund(contributor.publicKey);
    const deadline = Math.floor(Date.now() / 1000) + 5;
    const sale = await createSale(1, 2 * LAMPORTS_PER_SOL, deadline);
    const amount = 200_000_000;
    const contribution = await contribute(sale, contributor, amount);
    const before = await provider.connection.getBalance(contributor.publicKey);

    await waitUntil(deadline);
    await refund(sale, contribution, contributor);

    const after = await provider.connection.getBalance(contributor.publicKey);
    expect(after - before).to.be.greaterThan(amount - 20_000);
    expect(await provider.connection.getAccountInfo(contribution)).to.equal(null);
  });

  it("rejects a double refund", async () => {
    const contributor = Keypair.generate();
    await fund(contributor.publicKey);
    const deadline = Math.floor(Date.now() / 1000) + 5;
    const sale = await createSale(2, 2 * LAMPORTS_PER_SOL, deadline);
    const contribution = await contribute(sale, contributor, 100_000_000);

    await waitUntil(deadline);
    await refund(sale, contribution, contributor);
    await expectRejected(() => refund(sale, contribution, contributor));
  });

  it("rejects an early refund", async () => {
    const contributor = Keypair.generate();
    await fund(contributor.publicKey);
    const deadline = Math.floor(Date.now() / 1000) + 60;
    const sale = await createSale(3, 2 * LAMPORTS_PER_SOL, deadline);
    const contribution = await contribute(sale, contributor, 100_000_000);

    await expectRejected(() => refund(sale, contribution, contributor));
    expect(await provider.connection.getAccountInfo(contribution)).to.not.equal(null);
  });

  it("rejects a refund when the target was reached", async () => {
    const contributor = Keypair.generate();
    await fund(contributor.publicKey);
    const deadline = Math.floor(Date.now() / 1000) + 5;
    const amount = 100_000_000;
    const sale = await createSale(4, amount, deadline);
    const contribution = await contribute(sale, contributor, amount);

    await waitUntil(deadline);
    await expectRejected(() => refund(sale, contribution, contributor));
    expect(await provider.connection.getAccountInfo(contribution)).to.not.equal(null);
  });
});
