// Check decimal digits before JSON.stringify can round a typed value.
export function decimalKey(text: string) {
  const [mantissa, exponent = '0'] = text.split(/e/i);
  const [whole, fraction = ''] = mantissa.split('.');
  const digits = (whole + fraction).replace(/^0+/, '');
  const significant = digits.replace(/0+$/, '');
  return digits ? significant + 'e' + (Number(exponent) - fraction.length + digits.length - significant.length) : '0';
}
