// Preserve the ledger's six decimal kg places when a four-place tonne display loses detail.
export function formatTonnes(value: number, places = 4, minimum = 0) {
  const small = value !== 0 && Math.abs(value) < 0.001;
  if (small && Math.abs(value) < 1e-9) return value.toExponential(3);
  return value.toLocaleString('en-IN', { minimumFractionDigits: minimum, maximumFractionDigits: small ? 9 : places });
}
