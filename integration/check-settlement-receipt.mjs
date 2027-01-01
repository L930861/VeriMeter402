// Offline acceptance check for a Base Sepolia ERC-20 settlement receipt.
// Inputs must come from an independently trusted RPC, not a merchant.
// No network access, signing, broadcast, or proof verification.
export function checkReceipt({chainId, receipt, expected}) {
  const fail = reason => ({ok:false, reason});
  const address = v => typeof v === "string" && /^0x[0-9a-f]{40}$/i.test(v);
  const hash = v => typeof v === "string" && /^0x[0-9a-f]{64}$/i.test(v);
  const quantity = v => typeof v === "string" && /^0x(?:0|[1-9a-f][0-9a-f]*)$/i.test(v);
  const transfer = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
  if (chainId !== "0x14a34") return fail("WRONG_CHAIN");
  if (!expected || !address(expected.token) || !address(expected.payer) ||
      !address(expected.merchant) || !hash(expected.txHash) ||
      typeof expected.amount !== "string" || !/^[1-9][0-9]{0,77}$/.test(expected.amount))
    return fail("INVALID_EXPECTATION");
  const amount = BigInt(expected.amount);
  if (amount >= 2n**256n || expected.payer.toLowerCase() === expected.merchant.toLowerCase())
    return fail("INVALID_EXPECTATION");
  if (!receipt || receipt.status !== "0x1" || !hash(receipt.transactionHash) ||
      receipt.transactionHash.toLowerCase() !== expected.txHash.toLowerCase() ||
      !hash(receipt.blockHash) || !quantity(receipt.blockNumber) || !Array.isArray(receipt.logs))
    return fail("INVALID_RECEIPT");
  const topic = a => "0x" + "0".repeat(24) + a.slice(2).toLowerCase();
  let total = 0n;
  const indices = new Set();
  for (const log of receipt.logs) {
    if (!log || !address(log.address)) return fail("INVALID_LOG");
    if (log.address.toLowerCase() !== expected.token.toLowerCase()) continue;
    if (!Array.isArray(log.topics) || log.topics[0]?.toLowerCase() !== transfer) continue;
    if (log.topics.length !== 3 || !log.topics.every(hash) || !hash(log.data) ||
        !quantity(log.logIndex) || log.removed !== false ||
        log.transactionHash?.toLowerCase() !== receipt.transactionHash.toLowerCase() ||
        log.blockHash?.toLowerCase() !== receipt.blockHash.toLowerCase())
      return fail("INVALID_TRANSFER_LOG");
    const index = BigInt(log.logIndex).toString();
    if (indices.has(index)) return fail("DUPLICATE_LOG");
    indices.add(index);
    if (log.topics[1].toLowerCase() === topic(expected.payer) &&
        log.topics[2].toLowerCase() === topic(expected.merchant)) total += BigInt(log.data);
  }
  if (total !== amount) return fail("TRANSFER_AMOUNT_MISMATCH");
  return {ok:true, amount:total.toString(), transactionHash:receipt.transactionHash};
}
