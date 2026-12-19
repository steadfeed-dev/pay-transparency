/* Steadfeed Pay Data Report Builder — storefront configuration (LIVE).
 * Stripe Payment Links: USD, Steadfeed Stripe account, B2B Tax/VAT ID collection on. */
window.STEADFEED_STORE = {
  reportingYear: 2026,
  earlyBirdEnds: 'when California releases the official RY2026 template (scheduled Feb 2027)',
  // ---- Stripe Payment Links (early bird) ----
  STRIPE_LINK_CA_EARLY: 'https://buy.stripe.com/6oUcN52Dzenp632eqU38400',
  STRIPE_LINK_BUNDLE_EARLY: 'https://buy.stripe.com/aFabJ10vr3ILbnm0A438401',
  // ---- Ed25519 PUBLIC key that verifies license keys in the browser (safe to publish) ----
  // Production key (generated Dec 19, 2026). The private half lives only in the Cloudflare Worker secret.
  licensePublicKey: 'm1kWRAeOyXqklGgONnGxrV4jL_hHr5TPx8cP8cpEYvE',
  licenseStorageKey: 'steadfeed.paydata.license',
  prices: {
    ca: { early: 149, regular: 179 },
    bundle: { early: 199, regular: 229 }
  }
};
