import { expect, type Page } from '@playwright/test';

/**
 * How long a page's first search may take. It starts the Worker and loads the whole index, which
 * is slower than a ranked answer from a warm index: about four seconds on Linux WebKit in CI, of
 * the five an assertion waits by default, and more on a slow runner.
 */
export const COLD_SEARCH_MS = 15_000;

/**
 * Waits until the search page shows its answer to `query`. Loading the index is separate from
 * whether the answer is right, so it gets its own wait; the assertions on the results that follow
 * keep the default. It also keeps a check that something is absent from passing on a page that
 * has not answered yet.
 */
export async function searchAnswered(page: Page, query: string) {
  await expect(page.locator('[data-search-status]')).toContainText(query.trim(), { timeout: COLD_SEARCH_MS });
}
