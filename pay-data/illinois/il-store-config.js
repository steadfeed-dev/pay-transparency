/* Steadfeed Compliance Suite — Illinois EPRC storefront configuration (LIVE).
 * Stripe Payment Links: USD, Steadfeed Stripe account. Existing CA & CA+EU pricing kept intact. */
window.STEADFEED_IL_STORE = {
  reportingYear: 2026,
  templateDate: 'October 6, 2026',
  // ---- Stripe Payment Links (early bird, created Dec 19, 2026) ----
  STRIPE_LINK_IL_EARLY: 'https://buy.stripe.com/cNicN50vr3ILfDC96A38402',
  STRIPE_LINK_SUITE_EARLY: 'https://buy.stripe.com/28EeVdgup5QT9febeI38403',
  STRIPE_LINK_CA_EARLY: 'https://buy.stripe.com/6oUcN52Dzenp632eqU38400',
  STRIPE_LINK_BUNDLE_EARLY: 'https://buy.stripe.com/aFabJ10vr3ILbnm0A438401',
  // ---- Ed25519 PUBLIC key (matches Pay Data production keypair) ----
  licensePublicKey: 'm1kWRAeOyXqklGgONnGxrV4jL_hHr5TPx8cP8cpEYvE',
  licenseStorageKey: 'steadfeed.ileprc.license',
  // Shared with the California & EU Builder so one Steadfeed Compliance Suite key unlocks both pages in this browser.
  suiteSharedStorageKey: 'steadfeed.paydata.license',
  prices: {
    il: { early: 149, regular: 179 },
    suite: { early: 249, regular: 299 },
    ca: { early: 149, regular: 179 },
    bundle: { early: 199, regular: 229 }
  }
};
