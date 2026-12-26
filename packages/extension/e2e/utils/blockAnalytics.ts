/**
 * Chrome flag that makes the GA4 hosts fail to resolve in the browser of a
 * test, so that nothing a test runs reaches the production GA4 property.
 *
 * The current build sends nothing in e2e mode, but the upgrade tests
 * (upgrade.spec.ts) install released versions, which were built with the
 * GA credentials and send events such as "installed" on every launch. Local
 * runs of those tests were counted as installs in GA4.
 *
 * The flag applies to every request of the browser, the extension's service
 * worker included, which request routing in Playwright doesn't reliably
 * reach. It doesn't apply to requests sent through a proxy, where the proxy
 * resolves the host.
 */
export const BLOCK_ANALYTICS_ARG =
  "--host-resolver-rules=MAP google-analytics.com ~NOTFOUND, MAP *.google-analytics.com ~NOTFOUND"

/** The GA4 endpoint that the extension sends its events to. */
export const GA_COLLECT_URL = "https://www.google-analytics.com/mp/collect"
