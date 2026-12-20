/* Steadfeed Compliance Suite — Massachusetts Workforce Data Report storefront configuration.
 * LIVE storefront configuration (Massachusetts launch, Dec 20, 2026).
 * Stripe Payment Links: USD, Steadfeed Stripe account.
 * The license PUBLIC key is the same production public key used by the California and Illinois builders,
 * so an existing Steadfeed Compliance Suite key will unlock this page once the license service issues MA access. */
window.STEADFEED_MA_STORE = {
  reportingYear: 2026,
  deadline: 'Monday, February 1, 2027',
  // ---- Stripe Payment Links (early bird) ----
  STRIPE_LINK_MA_EARLY: 'https://buy.stripe.com/eVq5kDfqlcfhaji0A438404',
  STRIPE_LINK_SUITE_EARLY: 'https://buy.stripe.com/28EeVdgup5QT9febeI38403',
  // ---- Ed25519 PUBLIC key (matches the Pay Data production keypair; safe to publish) ----
  licensePublicKey: 'm1kWRAeOyXqklGgONnGxrV4jL_hHr5TPx8cP8cpEYvE',
  licenseStorageKey: 'steadfeed.mawdr.license',
  // Shared with the California & EU and Illinois builders so one Steadfeed Compliance Suite key unlocks all pages in this browser.
  suiteSharedStorageKey: 'steadfeed.paydata.license',
  prices: {
    ma: { early: 149, regular: 179 },
    suite: { early: 249, regular: 299 }
  }
};
