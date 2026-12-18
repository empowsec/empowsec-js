import type { Page } from './types.js';

/** Default page size used by the `iterate()` methods: the largest the API allows, to save requests. */
export const ITERATE_PER_PAGE = 100;

/**
 * Walks a paginated list endpoint page by page, starting at `startPage`, and yields every item.
 * Stops after the last page (`meta.last_page`) or at the first empty page.
 */
export async function* paginate<T>(
  fetchPage: (page: number) => Promise<Page<T>>,
  startPage = 1,
): AsyncGenerator<T, void, undefined> {
  let page = Math.max(1, Math.floor(startPage));
  for (;;) {
    const result = await fetchPage(page);
    const items = Array.isArray(result?.data) ? result.data : [];
    for (const item of items) yield item;
    const lastPage = result?.meta?.last_page;
    const currentPage = result?.meta?.current_page ?? page;
    if (items.length === 0 || typeof lastPage !== 'number' || currentPage >= lastPage) return;
    page = currentPage + 1;
  }
}
