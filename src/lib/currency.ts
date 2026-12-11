const smallNumbers = [
  'Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
  'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
  'Seventeen', 'Eighteen', 'Nineteen',
];

const tens = [
  '', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety',
];

function underThousand(value: number): string {
  const words: string[] = [];
  const hundreds = Math.floor(value / 100);
  const remainder = value % 100;

  if (hundreds > 0) words.push(`${smallNumbers[hundreds]} Hundred`);
  if (remainder >= 20) {
    words.push(tens[Math.floor(remainder / 10)]);
    if (remainder % 10 > 0) words.push(smallNumbers[remainder % 10]);
  } else if (remainder > 0) {
    words.push(smallNumbers[remainder]);
  }

  return words.join(' ');
}

function indianIntegerToWords(value: number): string {
  if (value === 0) return smallNumbers[0];

  const groups = [value % 1000];
  let remainder = Math.floor(value / 1000);
  while (remainder > 0) {
    groups.push(remainder % 100);
    remainder = Math.floor(remainder / 100);
  }

  const scales = ['', 'Thousand', 'Lakh', 'Crore', 'Arab', 'Kharab', 'Neel', 'Padma', 'Shankh'];
  return groups
    .map((group, index) => {
      if (group === 0) return '';
      const scale = scales[index];
      return scale ? `${underThousand(group)} ${scale}` : underThousand(group);
    })
    .filter(Boolean)
    .reverse()
    .join(' ');
}

export function amountInIndianWords(amount: number): string {
  if (!Number.isFinite(amount) || amount < 0) return '';

  const totalPaise = Math.round((amount + Number.EPSILON) * 100);
  const rupees = Math.floor(totalPaise / 100);
  const paise = totalPaise % 100;
  const rupeeWords = `${indianIntegerToWords(rupees)} Rupees`;
  const paiseWords = paise > 0 ? ` and ${indianIntegerToWords(paise)} Paise` : '';

  return `${rupeeWords}${paiseWords} Only`;
}
