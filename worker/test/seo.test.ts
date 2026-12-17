import { describe, expect, it, vi } from "vitest";
import { uiRoutes } from "../src/routes/ui.js";

vi.mock("../src/platform-assets.js", () => ({
  REGISTRY: { platforms: {} },
  LLMS_TXT: "# open-blocklist",
  AGENT_GUIDES: {},
}));

import { publicRoutes } from "../src/routes/public.js";

describe("SEO & GEO routes", () => {
  it("renders landing page at / with metadata and JSON-LD", async () => {
    const res = await uiRoutes.request("https://blocklist.example.com/");
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain("인스타그램 공유 차단 리스트");
    expect(html).toContain('<link rel="canonical" href="https://blocklist.example.com/" />');
    expect(html).toContain('"@type":"SoftwareApplication"');
    expect(html).toContain('"@type":"FAQPage"');
    expect(html).toContain("https://blocklist.example.com/llms.txt");
  });

  it("renders /contribute with canonical and description metadata", async () => {
    const res = await uiRoutes.request("https://blocklist.example.com/contribute");
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain(
      '<link rel="canonical" href="https://blocklist.example.com/contribute" />',
    );
    expect(html).toContain('<meta name="description"');
  });

  it("serves robots.txt allowing crawlers and referencing sitemap.xml", async () => {
    const res = await publicRoutes.request("https://blocklist.example.com/robots.txt");
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).toContain("User-agent: *");
    expect(text).toContain("Allow: /");
    expect(text).toContain("Disallow: /api/");
    expect(text).toContain("Sitemap: https://blocklist.example.com/sitemap.xml");
  });

  it("serves sitemap.xml with /, /contribute, and /llms.txt", async () => {
    const res = await publicRoutes.request("https://blocklist.example.com/sitemap.xml");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/xml");
    const xml = await res.text();
    expect(xml).toContain("<loc>https://blocklist.example.com/</loc>");
    expect(xml).toContain("<loc>https://blocklist.example.com/contribute</loc>");
    expect(xml).toContain("<loc>https://blocklist.example.com/llms.txt</loc>");
  });

  it("serves Naver Search Advisor and Google Search Console verification files", async () => {
    const naver = await publicRoutes.request(
      "https://blocklist.example.com/naver0c6fe6bc6fb31f089174da9033599632.html",
    );
    expect(naver.status).toBe(200);
    expect(await naver.text()).toBe(
      "naver-site-verification: naver0c6fe6bc6fb31f089174da9033599632.html",
    );

    const google = await publicRoutes.request(
      "https://blocklist.example.com/googleda7c4e6e1e3a26d0.html",
    );
    expect(google.status).toBe(200);
    expect(await google.text()).toBe(
      "google-site-verification: googleda7c4e6e1e3a26d0.html",
    );
  });
});
