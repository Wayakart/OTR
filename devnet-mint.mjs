// Disposable devnet fixture only. Fixed zero-decimal mint, one unit, no
// freeze authority. These are the standard SPL Token program instructions.
import {PublicKey,SystemProgram,SYSVAR_RENT_PUBKEY,Transaction,TransactionInstruction} from '@solana/web3.js'
const token=new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA')
const associated=new PublicKey('ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL')
const key=(pubkey,isWritable=false,isSigner=false)=>({pubkey,isWritable,isSigner})
export function devnetMint(payer,mint,holder,lamports){
 const [ata]=PublicKey.findProgramAddressSync([holder.toBuffer(),token.toBuffer(),mint.toBuffer()],associated)
 const issue=new Transaction().add(
  SystemProgram.createAccount({fromPubkey:payer,newAccountPubkey:mint,lamports,space:82,programId:token}),
  new TransactionInstruction({programId:token,keys:[key(mint,true),key(SYSVAR_RENT_PUBKEY)],
   data:Buffer.concat([Buffer.of(0,0),payer.toBuffer(),Buffer.alloc(33)])}),
  new TransactionInstruction({programId:associated,keys:[key(payer,true,true),key(ata,true),key(holder),key(mint),key(SystemProgram.programId),key(token)],data:Buffer.alloc(0)}),
  new TransactionInstruction({programId:token,keys:[key(mint,true),key(ata,true),key(payer,false,true)],data:Buffer.of(7,1,0,0,0,0,0,0,0)})
 )
 return {ata,issue}
}
