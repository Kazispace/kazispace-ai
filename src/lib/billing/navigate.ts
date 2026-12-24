/**
 * KAZI-1756 — leave for the provider's payment page in the same tab (kazispace-ui plans-and-checkout, "The redirect
 * screen"). Not a pop-up: a blocker would stop it and the user would not know why nothing happened. A module of its
 * own so tests can see the navigation without leaving the test page.
 */
export function goToProviderPage(url: string): void {
  window.location.assign(url);
}
