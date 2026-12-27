import {PublicKey,SystemProgram,Transaction,TransactionInstruction} from '@solana/web3.js'

export const memo='MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr'
// Fail closed on provider rotation. Check against /v1/info before quoting.
export const turboRecipient='HepiT2k93CFQaSB7i3ZNXhybZKn5MeWiv3UkLsaJKk4i'
export const memoText=(mint,id,mirror)=>'OTR:2:CLAIM:'+mint+':'+id+(mirror?':AR':'')
const note=text=>new TransactionInstruction({keys:[],programId:new PublicKey(memo),data:Buffer.from(text)})
export function transaction(account,blockhash,text,payment,network){
 const feePayer=new PublicKey(account)
 const tx=new Transaction({feePayer,recentBlockhash:blockhash})
 if(payment!==null){
  const {lamports,recipient,destination}=payment
  if(network!=='mainnet'||!Number.isSafeInteger(lamports)||lamports<1||lamports>1000000||
   recipient!==turboRecipient||typeof destination!=='string'||new PublicKey(destination).toBase58()!==destination)
   throw Error('Invalid storage payment')
  tx.add(SystemProgram.transfer({fromPubkey:feePayer,toPubkey:new PublicKey(recipient),lamports}),
   note('turboCreditDestinationAddress='+destination))
 }
 return tx.add(note(text))
}
