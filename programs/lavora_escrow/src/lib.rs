//! Refund-only crowdfunding escrow.
//!
//! This program accepts native SOL contributions until a deadline. If the
//! target was missed, each contributor can reclaim exactly their recorded
//! contribution after the deadline. A successful sale intentionally has no
//! release instruction yet, so its contributed funds remain locked.

use anchor_lang::prelude::*;
use anchor_lang::system_program::{transfer, Transfer};

declare_id!("4btCSLHMZg8dVhdS4dQ4gi6RRfbutHyBir2yx8k2cEBG");

#[program]
pub mod lavora_escrow {
    use super::*;

    pub fn create_sale(ctx: Context<CreateSale>, id: u64, target: u64, deadline: i64) -> Result<()> {
        require!(target > 0, EscrowError::InvalidAmount);
        require!(deadline > Clock::get()?.unix_timestamp, EscrowError::InvalidDeadline);

        ctx.accounts.sale.set_inner(Sale {
            creator: ctx.accounts.creator.key(),
            id,
            target,
            deadline,
            raised: 0,
        });
        Ok(())
    }

    pub fn contribute(ctx: Context<Contribute>, amount: u64) -> Result<()> {
        require!(amount > 0, EscrowError::InvalidAmount);
        require!(Clock::get()?.unix_timestamp < ctx.accounts.sale.deadline, EscrowError::SaleEnded);

        transfer(
            CpiContext::new(
                ctx.accounts.system_program.to_account_info(),
                Transfer {
                    from: ctx.accounts.contributor.to_account_info(),
                    to: ctx.accounts.sale.to_account_info(),
                },
            ),
            amount,
        )?;

        let sale = &mut ctx.accounts.sale;
        sale.raised = sale.raised.checked_add(amount).ok_or(EscrowError::Overflow)?;

        let contribution = &mut ctx.accounts.contribution;
        contribution.amount = contribution
            .amount
            .checked_add(amount)
            .ok_or(EscrowError::Overflow)?;
        Ok(())
    }

    /// Refund a missed sale after its deadline.
    ///
    /// Closing the contribution PDA makes a second refund impossible.
    pub fn refund(ctx: Context<Refund>) -> Result<()> {
        let sale = &ctx.accounts.sale;
        require!(Clock::get()?.unix_timestamp >= sale.deadline, EscrowError::SaleStillOpen);
        require!(sale.raised < sale.target, EscrowError::TargetReached);

        let amount = ctx.accounts.contribution.amount;
        ctx.accounts.sale.sub_lamports(amount)?;
        ctx.accounts.contributor.add_lamports(amount)?;
        Ok(())
    }
}

#[account]
#[derive(InitSpace)]
pub struct Sale {
    pub creator: Pubkey,
    pub id: u64,
    pub target: u64,
    pub deadline: i64,
    pub raised: u64,
}

#[account]
#[derive(InitSpace)]
pub struct Contribution {
    pub amount: u64,
}

#[derive(Accounts)]
#[instruction(id: u64)]
pub struct CreateSale<'info> {
    #[account(mut)]
    pub creator: Signer<'info>,
    #[account(
        init,
        payer = creator,
        space = 8 + Sale::INIT_SPACE,
        seeds = [b"sale", creator.key().as_ref(), &id.to_le_bytes()],
        bump
    )]
    pub sale: Account<'info, Sale>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Contribute<'info> {
    #[account(mut)]
    pub contributor: Signer<'info>,
    #[account(mut)]
    pub sale: Account<'info, Sale>,
    #[account(
        init_if_needed,
        payer = contributor,
        space = 8 + Contribution::INIT_SPACE,
        seeds = [b"contrib", sale.key().as_ref(), contributor.key().as_ref()],
        bump
    )]
    pub contribution: Account<'info, Contribution>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Refund<'info> {
    #[account(mut)]
    pub contributor: Signer<'info>,
    #[account(mut)]
    pub sale: Account<'info, Sale>,
    #[account(
        mut,
        close = contributor,
        seeds = [b"contrib", sale.key().as_ref(), contributor.key().as_ref()],
        bump
    )]
    pub contribution: Account<'info, Contribution>,
}

#[error_code]
pub enum EscrowError {
    #[msg("Amount must be greater than zero")]
    InvalidAmount,
    #[msg("Deadline must be in the future")]
    InvalidDeadline,
    #[msg("Sale has ended")]
    SaleEnded,
    #[msg("Sale is still open")]
    SaleStillOpen,
    #[msg("Target was reached")]
    TargetReached,
    #[msg("Math overflow")]
    Overflow,
}
