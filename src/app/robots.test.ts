import robots from "./robots";

/**
 * robots.txt, the sitemap, and per-page metadata all have to agree about who
 * is indexable. These tests pin the robots.txt half of that contract.
 *
 * robots() is now synchronous and makes no backend calls (issue #715), so
 * there is nothing to mock.
 */
describe("robots.txt", () => {
  it("keeps the authenticated surfaces disallowed", () => {
    const result = robots();

    expect(result.rules).toMatchObject({
      userAgent: "*",
      allow: "/",
      disallow: ["/dashboard/", "/auth/callback"],
    });
  });

  it("does not disallow /reputation/, so crawlers can read the noindex tag", () => {
    const result = robots();
    const rules = Array.isArray(result.rules) ? result.rules : [result.rules];
    const disallow = rules.flatMap((r) => (Array.isArray(r.disallow) ? r.disallow : [r.disallow]));

    // Disallowing the path would stop crawlers fetching the page, so they'd
    // never see the `noindex` metadata — and an already-indexed URL would stay
    // indexed. See src/lib/seo-policy.ts.
    expect(disallow).not.toContain("/reputation/");
    expect(disallow.join(" ")).not.toContain("/reputation");
  });

  it("points at the stable /sitemap.xml index URL", () => {
    const result = robots();

    // The sitemap entry must be a string ending with /sitemap.xml so that
    // crawlers hit the sitemap index route (which does the dynamic work)
    // rather than a backend-dependent chunk list.
    const sitemapEntry = Array.isArray(result.sitemap)
      ? result.sitemap[0]
      : result.sitemap;

    expect(typeof sitemapEntry).toBe("string");
    expect(sitemapEntry).toMatch(/\/sitemap\.xml$/);
  });

  it("is synchronous and returns a plain object (no Promise)", () => {
    const result = robots();

    // If robots() accidentally became async again, result would be a Promise
    // and all the property accesses above would fail silently.
    expect(result).not.toBeInstanceOf(Promise);
    expect(result).toHaveProperty("rules");
    expect(result).toHaveProperty("sitemap");
  });
});
