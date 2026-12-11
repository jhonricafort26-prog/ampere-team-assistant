export function formatMoney(n: number): string {
  const rounded = Math.round(n * 100) / 100;
  const negative = rounded < 0;
  const abs = Math.abs(rounded).toFixed(2);
  return negative ? `-$${abs}` : `$${abs}`;
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles",
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

export function formatPct(n: number): string {
  const rounded = Math.round(n * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

export function discountChip(discount: { name: string; pct: number | null; amt: number | null }): string {
  if (discount.pct != null) return `${discount.name} · ${formatPct(discount.pct)}%`;
  if (discount.amt != null) return `${discount.name} · ${formatMoney(discount.amt)}`;
  return discount.name;
}

export function dateOnlyToIso(value: string | undefined): string {
  if (value && /^\d{4}-\d{2}-\d{2}$/.test(value)) return `${value}T12:00:00.000Z`;
  if (value) {
    const date = new Date(value);
    if (!Number.isNaN(date.getTime())) return date.toISOString();
  }
  return new Date().toISOString();
}
