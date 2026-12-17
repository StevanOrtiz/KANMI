/** Roblox keeps 30% of what a player pays; DevEx pays a fixed rate per Robux. */
export const DEFAULT_RATE = 0.0038;
export const DEFAULT_SHARE = 0.7;

export const clean = (n: number) => (Number.isFinite(n) && n > 0 ? n : 0);

/** Robux that reach you when a player pays `price`. */
export const robuxEarned = (price: number, share = DEFAULT_SHARE) =>
  Math.floor(clean(price) * share);

/** What `robux` are worth when cashed out. */
export const robuxToUsd = (robux: number, rate = DEFAULT_RATE) => clean(robux) * rate;

/** Robux needed to cash out `usd`. */
export const usdToRobux = (usd: number, rate = DEFAULT_RATE) =>
  rate > 0 ? Math.ceil(clean(usd) / rate) : 0;

/** Price to set so that, after Roblox's cut, you still cash out `usd`. */
export const priceForUsd = (usd: number, rate = DEFAULT_RATE, share = DEFAULT_SHARE) =>
  rate > 0 && share > 0 ? Math.ceil(clean(usd) / rate / share) : 0;
