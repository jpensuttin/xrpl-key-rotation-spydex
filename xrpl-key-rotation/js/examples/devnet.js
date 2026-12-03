/**
 * Key rotation end to end on the XRP Ledger DEVNET, with throwaway wallets
 * from the devnet faucet: switch it on, sign, rotate, see the used key and
 * the master key refused, find the key in use from the seed alone, switch it
 * off. Never run this with a real wallet's secret.
 *
 *   npm install
 *   npm run devnet
 */
import { Client, Wallet } from "xrpl";
import { accountKeysOf, disableMasterTx, enableMasterTx, findRotationIndex, rootFor, rotationKey, setRegularKeyTx } from "../src/index.js";

const DEVNET = "wss://s.devnet.rippletest.net:51233";
const client = new Client(DEVNET);
let failed = 0;

function check(ok, what) {
  console.log(`${ok ? "ok  " : "FAIL"}  ${what}`);
  if (!ok) failed++;
}

/** A wallet that signs FOR the account with rotation key `index` (the account stays the sender). */
function keyWallet(root, account, index) {
  const k = rotationKey(root, account, index);
  return new Wallet(k.publicKey, k.privateKey, { masterAddress: account });
}

async function keysOf(account) {
  const { result } = await client.request({ command: "account_info", account, ledger_index: "current" });
  return accountKeysOf(result.account_data);
}

/** Sign a prepared transaction, send it, wait for the ledger. Throws unless tesSUCCESS. */
async function settle(prepared, signer) {
  const { tx_blob } = signer.sign(prepared);
  const { result } = await client.submitAndWait(tx_blob);
  const code = result.meta?.TransactionResult;
  if (code !== "tesSUCCESS") throw new Error(`${prepared.TransactionType} at Sequence ${prepared.Sequence} ended ${code}`);
  return prepared.Sequence;
}

const send = async (tx, signer) => settle(await client.autofill(tx), signer);

/** Sign and offer it; the node's first answer (a refused signature never reaches a ledger, nor uses a Sequence). */
async function attempt(tx, signer) {
  const { tx_blob } = signer.sign(await client.autofill(tx));
  const { result } = await client.submit(tx_blob);
  return result.engine_result;
}

/** Hand the account to the key whose index is this SetRegularKey's own Sequence, signed by `signer`. */
async function handOver(root, account, signer) {
  const prepared = await client.autofill(setRegularKeyTx(account, null));
  prepared.RegularKey = rotationKey(root, account, prepared.Sequence).address;
  return settle(prepared, signer);
}

async function main() {
  await client.connect();
  const { wallet: master } = await client.fundWallet();
  const { wallet: friend } = await client.fundWallet();
  const account = master.classicAddress;
  const root = rootFor(master.seed, account);
  const pay = { TransactionType: "Payment", Account: account, Destination: friend.classicAddress, Amount: "1000000" };
  console.log(`wallet ${account}, made from ${master.seed.startsWith("sEd") ? "an Ed25519" : "a secp256k1"} family seed`);

  // ON. 1: the master hands the account to key s (s = that transaction's Sequence).
  const s = await handOver(root, account, master);
  // ON. 2: key s hands it to key s+1: a derived key signs for the account, and key s is retired.
  const first = await handOver(root, account, keyWallet(root, account, s));
  check(first === s + 1, `key ${s} signed for the account and handed it to key ${first}`);
  // ON. 3: the master switches itself off (only the master key can).
  await send(disableMasterTx(account), master);
  let keys = await keysOf(account);
  check(keys.masterDisabled && keys.regularKey === rotationKey(root, account, first).address, `master off; the account signs with key ${first}, which has signed nothing yet`);

  // USE: a payment signed by the key in use, then that key retires itself.
  await send(pay, keyWallet(root, account, first));
  const second = await handOver(root, account, keyWallet(root, account, first));
  check(true, `paid 1 XRP with key ${first}, then key ${first} handed the account to key ${second}`);
  const usedKey = await attempt(pay, keyWallet(root, account, first));
  check(usedKey === "tefBAD_AUTH", `key ${first}, public since it signed, is refused: ${usedKey}`);
  const masterKey = await attempt(pay, master);
  check(masterKey === "tefMASTER_DISABLED", `the master key is refused: ${masterKey}`);

  // RECOVER: from the seed and the ledger alone, as a new device would.
  keys = await keysOf(account);
  const found = findRotationIndex(rootFor(master.seed, account), account, keys.regularKey, { nextSequence: keys.nextSequence });
  check(found === second, `from the seed alone, the key in use is found: key ${found}`);
  await send(pay, keyWallet(root, account, found));
  const third = await handOver(root, account, keyWallet(root, account, found));

  // OFF: the key in use switches the master back on, then removes itself.
  await send(enableMasterTx(account), keyWallet(root, account, third));
  await send(setRegularKeyTx(account, null), keyWallet(root, account, third));
  keys = await keysOf(account);
  check(!keys.masterDisabled && keys.regularKey === null, "off: the master key is back on and the account has no regular key");
  await send(pay, master);
  check(true, "the master key signs again, as in any wallet app");
  const lastKey = await attempt(pay, keyWallet(root, account, third));
  check(lastKey.startsWith("tefBAD_AUTH"), `the last rotation key is refused: ${lastKey}`);
}

try {
  await main();
} catch (err) {
  console.error(err);
  failed++;
} finally {
  await client.disconnect();
}
console.log(failed ? `\n${failed} check(s) failed` : "\nevery check passed");
process.exit(failed ? 1 : 0);
