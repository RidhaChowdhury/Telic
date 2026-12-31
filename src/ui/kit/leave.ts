/** The part of the router a sheet needs to close itself. */
type Way = { canGoBack(): boolean; back(): void; replace(href: '/'): void };

/**
 * Close a sheet. Opened by its address alone, after a reload or from a link, it has nothing behind it, and going back
 * would do nothing. Then Today takes its place.
 */
export function closeSheet(router: Way): void {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}
