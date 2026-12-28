const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const short = new Intl.NumberFormat("en-US", { notation: "compact", maximumSignificantDigits: 3 });
const day = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const full = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const parse = (iso) => new Date(`${iso}T00:00:00Z`);

export const count = (n) => number.format(n);
export const money = (n) => `L ${number.format(n)}`;
export const moneyShort = (n) => `L ${short.format(n)}`;
export const compact = (n) => short.format(n);
export const shortDate = (iso) => day.format(parse(iso));
export const longDate = (iso) => full.format(parse(iso));
export const plural = (n, one, many) => `${count(n)} ${n === 1 ? one : many}`;
export const pct = (x, digits = 1) => `${(x * 100).toFixed(digits)}%`;
export const signedPct = (x, digits = 1) => `${x > 0 ? "+" : x < 0 ? "−" : "±"}${Math.abs(x * 100).toFixed(digits)}%`;
export const delta = (now, before) => (before ? (now - before) / before : null);
