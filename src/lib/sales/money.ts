// Currency for market figures stored as thousands of dollars (the Hoodie
// lookback columns). 2306 means $2,306,000 and renders $2.31M, never "$2306K".

export function formatDollars(dollars: number | null): string {
  if (dollars === null || !Number.isFinite(dollars)) return 'None';
  const sign = dollars < 0 ? '-' : '';
  const abs = Math.abs(dollars);
  // 999,500 rounds to 1000 in the thousands column. Show that as $1M.
  if (abs >= 999_500) {
    const millions = abs / 1_000_000;
    const digits = millions >= 100 ? 0 : 2;
    return `${sign}$${trimZeros(millions.toFixed(digits))}M`;
  }
  if (abs >= 10_000) {
    const thousands = abs / 1_000;
    const digits = thousands >= 100 ? 0 : thousands >= 10 ? 1 : 1;
    return `${sign}$${trimZeros(thousands.toFixed(digits))}K`;
  }
  return `${sign}$${Math.round(abs).toLocaleString('en-US')}`;
}

export function formatThousands(k: number | null): string {
  if (k === null || !Number.isFinite(k)) return 'None';
  return formatDollars(k * 1000);
}

function trimZeros(text: string): string {
  return text.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
}
