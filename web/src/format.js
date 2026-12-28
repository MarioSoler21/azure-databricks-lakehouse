const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const short = new Intl.NumberFormat("en-US", { notation: "compact", maximumSignificantDigits: 3 });
const day = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const full = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const parse = (iso) => new Date(`${iso}T00:00:00Z`);

export const count = (n) => number.format(n);
export const money = (n) => `L ${number.format(n)}`;
export const moneyShort = (n) => `L ${short.format(n)}`;
export const shortDate = (iso) => day.format(parse(iso));
export const longDate = (iso) => full.format(parse(iso));
export const period = (p) => (p.from === p.to ? longDate(p.from) : `${shortDate(p.from)} to ${longDate(p.to)}`);
export const plural = (n, one, many) => `${count(n)} ${n === 1 ? one : many}`;
