import { mkdtempSync, readFileSync, readdirSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { JSDOM } from "jsdom";
import { beforeAll, describe, expect, it } from "vitest";
import { demoChat } from "../scripts/demo/demo-chat";
import { buildSite, LANGUAGES, PAGES, readLanguages, resolveRequest, SITE_URL } from "../scripts/site/build.mjs";
import { exportFilename } from "../src/export/naming";
import { renderChatMd } from "../src/export/render-chat-md";

const AMO = "https://addons.mozilla.org/en-US/firefox/addon/wa-export-for-whatsapp-web/";
const CHROME_STORE = "https://chromewebstore.google.com/detail/comibeeohicgmkklhahbnjciihacahbi";
const REPO = "https://github.com/sivefunc/wa-export";

let out: string;
let doc: Document;
const read = (path: string) => readFileSync(join(out, path), "utf8");
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : [join(dir, f)]));

/** Local times differ between the test zone and the UTC sample on the page; compare everything else. */
const anyTime = (s: string) => s.replace(/\d{4}-\d\d-\d\d[ -]\d\d:?\d\d/g, "<time>");

const texts = readLanguages();
/** Every page in every language, as built: "es/index.html", "es/exportar-chat-de-whatsapp-a-pdf/index.html"… */
const pagePaths = PAGES.flatMap((p) => LANGUAGES.map((code) => `${p.path(texts[code]!)}index.html`));
const pages = (): { path: string; doc: Document }[] => pagePaths.map((path) => ({ path, doc: new JSDOM(read(path)).window.document }));

beforeAll(() => {
  out = mkdtempSync(join(tmpdir(), "wa-export-site-"));
  buildSite(out);
  doc = new JSDOM(read("index.html")).window.document;
});

describe("website build", () => {
  it("writes the page, its assets and the files for crawlers and LLMs", () => {
    expect(files(out).map((f) => relative(out, f)).sort()).toEqual(
      [
        "_headers",
        "demo/bamboo-team.html",
        "favicon.svg",
        "img/html-export-dark.png",
        "img/whatsapp-menu-dark.png",
        "index.md",
        "llms.txt",
        "main.js",
        "robots.txt",
        "sitemap.xml",
        "style.css",
        ...pagePaths,
      ].sort(),
    );
  });

  it("loads nothing from another site in its own code", () => {
    const loaded = [...doc.querySelectorAll("script[src], link[href]:not([rel=canonical]):not([rel=alternate]), img, iframe, source, use")].map(
      (el) => el.getAttribute("src") ?? el.getAttribute("href") ?? "",
    );
    expect(loaded.length).toBeGreaterThan(4);
    for (const url of loaded) expect([url, /^([a-z]+:|\/\/)/i.test(url)]).toEqual([url, false]);
    expect(read("style.css")).not.toMatch(/@import|url\(\s*["']?(https?:)?\/\//);
    expect(read("main.js")).not.toMatch(/fetch\(|XMLHttpRequest|sendBeacon|WebSocket|import\(/);
  });

  it("has no inline script or style, so the strict CSP holds", () => {
    const scripts = [...doc.querySelectorAll("script")];
    expect(scripts.filter((s) => !s.src && s.type !== "application/ld+json")).toEqual([]);
    expect(doc.querySelectorAll("style, [style]")).toHaveLength(0);
    expect([...doc.querySelectorAll("*")].flatMap((el) => [...el.attributes].filter((a) => a.name.startsWith("on")))).toEqual([]);
    const headers = read("_headers");
    const [page, demo] = headers.split("/demo/*") as [string, string];
    // Cloudflare adds its Web Analytics beacon at the edge; the CSP lets exactly that script through, and it
    // reports to this site's own /cdn-cgi/rum (seen live 2026-11-15), so connect-src is 'self'.
    expect(page).toMatch(
      /Content-Security-Policy: default-src 'none'; script-src 'self' https:\/\/static\.cloudflareinsights\.com; style-src 'self'; img-src 'self'; frame-src 'self'; connect-src 'self';/,
    );
    expect(page).not.toContain("unsafe-inline");
    // The demo is a real export with its own strict CSP; no-transform keeps Cloudflare from adding the beacon to it.
    expect(demo).toMatch(/Cache-Control: .*no-transform/);
  });

  it("shows everything without JavaScript; motion hides content only under .js", () => {
    expect(doc.documentElement.classList.contains("js")).toBe(false);
    expect(read("main.js")).toContain('classList.add("js")');
    const css = read("style.css").replace(/\/\*[\s\S]*?\*\//g, "");
    const hidingRules = [...css.matchAll(/([^{}]+)\{[^}]*opacity:\s*0[;}\s]/g)].map((m) => m[1]!.trim());
    for (const sel of hidingRules.filter((s) => !/^(from|to|\d+%)/.test(s) && !s.startsWith("@")))
      for (const part of sel.split(",")) expect([part.trim(), part.trim().startsWith(".js ")]).toEqual([part.trim(), true]);
    expect(css).toContain("prefers-reduced-motion: reduce");
  });

  it("points people to Firefox Add-ons and GitHub", () => {
    const hrefs = [...doc.querySelectorAll("a")].map((a) => a.href);
    expect(hrefs.filter((h) => h === AMO).length).toBeGreaterThanOrEqual(2);
    expect(hrefs).toContain(REPO);
    expect(doc.querySelector("h1")!.textContent!.replace(/\s+/g, " ").trim()).toBe("Save WhatsApp Web chats as files.");
    expect(doc.body.textContent).toMatch(/not affiliated with WhatsApp or Meta/i);
    // The add-on collects nothing; the website itself counts visits, and says so.
    expect(doc.querySelector("footer")!.textContent).toMatch(/This website counts visits with Cloudflare Web Analytics/);
  });

  it("offers Chrome next to Firefox on every page, in every language and to LLMs", () => {
    for (const { path, doc } of pages()) {
      const buttons = [...doc.querySelectorAll<HTMLAnchorElement>("a.cta")].map((a) => new URL(a.href).host);
      expect([path, buttons]).toEqual([path, ["chromewebstore.google.com", "addons.mozilla.org", "chromewebstore.google.com", "addons.mozilla.org"]]);
      for (const a of doc.querySelectorAll<HTMLAnchorElement>("a[href*='chromewebstore']")) expect([path, a.href]).toEqual([path, CHROME_STORE]);
      expect([path, doc.querySelector(".compat")!.textContent!.startsWith("Chrome 111+")]).toEqual([path, true]);
    }
    for (const file of ["index.md", "llms.txt"]) expect([file, read(file).includes(CHROME_STORE)]).toEqual([file, true]);
  });

  it("declares the WhatsApp screenshot's real size, so the page never stretches it", () => {
    const png = readFileSync(join(out, "img/whatsapp-menu-dark.png"));
    const [width, height] = [png.readUInt32BE(16), png.readUInt32BE(20)]; // the PNG IHDR chunk
    const img = doc.querySelector('img[src="/img/whatsapp-menu-dark.png"]')!;
    expect([img.getAttribute("width"), img.getAttribute("height")]).toEqual([String(width), String(height)]);
  });

  it("describes every image and frame, and sandboxes the demo export", () => {
    for (const img of doc.querySelectorAll("img")) expect(img.getAttribute("alt")).not.toBeNull();
    const frame = doc.querySelector("iframe")!;
    expect(frame.getAttribute("src")).toBe("/demo/bamboo-team.html");
    expect(frame.getAttribute("title")).toBeTruthy();
    // The export works inside the frame (Save as PDF prints, documents download, its GitHub link opens a tab)
    // but stays in its own opaque origin and can't navigate the page.
    const sandbox = frame.getAttribute("sandbox")!.split(/\s+/).sort();
    expect(sandbox).toEqual(["allow-downloads", "allow-modals", "allow-popups", "allow-popups-to-escape-sandbox", "allow-scripts"]);
  });

  it("previews safely: bad or escaping request paths never crash the server or leave the site", () => {
    const base = "/srv/site";
    expect(resolveRequest(base, "/")).toEqual({ status: 200, file: join(base, "index.html") });
    expect(resolveRequest(base, "/demo/bamboo-team.html")).toEqual({ status: 200, file: join(base, "demo/bamboo-team.html") });
    expect(resolveRequest(base, "/%")).toEqual({ status: 400 });
    expect(resolveRequest(base, "/..%2fpackage.json")).toEqual({ status: 403 });
  });

  it("shows the coding-agent sample exactly as the demo chat exports", () => {
    const bundle = demoChat(join(__dirname, "../docs/demo/assets"));
    const tree = doc.querySelector("#zip-tree")!.textContent!.split("\n").filter(Boolean);
    expect(anyTime(tree[0]!)).toBe(anyTime(exportFilename(bundle.chat.name, bundle.exportedAt)));
    const listed = tree.slice(1).flatMap((l) => l.match(/\d{3}-[\w.-]+/g) ?? []).map((f) => `media/${f}`);
    expect(listed).toEqual([...bundle.media.keys()]);
    const md = anyTime(renderChatMd(bundle));
    const sample = doc.querySelector("#chat-md")!.textContent!.trim();
    expect(md).toContain(anyTime(sample));
  });

  it("gives LLMs the same content as Markdown, and an llms.txt that links to it", () => {
    const md = read("index.md");
    for (const h of doc.querySelectorAll("main h2")) expect(md).toContain(`## ${h.textContent!.trim()}`);
    expect(md).toMatch(/This website counts visits with Cloudflare Web Analytics/);
    expect(md).toContain(AMO);
    const llms = read("llms.txt");
    expect(llms).toMatch(/^# WA Export\n\n> .+\n/);
    expect(llms).toContain(`${SITE_URL}/index.md`);
    expect(llms).toContain(`${REPO}/blob/main/README.md`);
  });

  it("deploys the built folder to the site's own domain with Workers static assets", () => {
    const jsonc = readFileSync(join(__dirname, "../wrangler.jsonc"), "utf8");
    const config = JSON.parse(jsonc.replace(/^\s*\/\/.*$/gm, ""));
    expect(config.main).toBeUndefined(); // static files only, no Worker code
    expect(config.assets.directory).toBe("./.output/site");
    expect(config.routes).toEqual([{ pattern: new URL(SITE_URL).host, custom_domain: true }]);
  });

  it("uses one canonical address everywhere", () => {
    expect(SITE_URL).toMatch(/^https:\/\/[^/]+$/);
    expect(doc.querySelector("link[rel=canonical]")!.getAttribute("href")).toBe(`${SITE_URL}/`);
    expect(doc.querySelector('meta[property="og:url"]')!.getAttribute("content")).toBe(`${SITE_URL}/`);
    expect(doc.querySelector('meta[property="og:image"]')!.getAttribute("content")).toBe(`${SITE_URL}/img/whatsapp-menu-dark.png`);
    expect(read("sitemap.xml")).toContain(`<loc>${SITE_URL}/</loc>`);
    expect(read("robots.txt")).toContain(`Sitemap: ${SITE_URL}/sitemap.xml`);
    const ld = JSON.parse(doc.querySelector('script[type="application/ld+json"]')!.textContent!);
    expect(ld).toMatchObject({ "@type": "SoftwareApplication", url: `${SITE_URL}/`, downloadUrl: AMO });
  });
});

describe("website in every language", () => {
  it("every language has every text the English pages have, and translates it", () => {
    const english = texts.en;
    const same = /^(name|hreflang|ogLocale|path|pdfSlug|navFormats|fImageTitle|faqTitle|navLabel|navPrivacy|pdfKicker|privacyPolicy)$/;
    for (const code of LANGUAGES.filter((c) => c !== "en")) {
      expect([code, Object.keys(texts[code]!).sort()]).toEqual([code, Object.keys(english!).sort()]);
      for (const [key, value] of Object.entries<string>(texts[code]!)) if (!same.test(key)) expect([code, key, value]).not.toEqual([code, key, english![key]]);
    }
  });

  it("fills every page, in its language, with a title and description that fit in search results", () => {
    for (const { path, doc } of pages()) {
      expect([path, read(path).includes("{{")]).toEqual([path, false]);
      const lang = doc.documentElement.lang;
      expect(Object.values(texts).map((t) => t.hreflang)).toContain(lang);
      expect([path, doc.title.length <= 62]).toEqual([path, true]);
      expect([path, doc.querySelector<HTMLMetaElement>("meta[name=description]")!.content.length <= 160]).toEqual([path, true]);
      expect(doc.querySelectorAll("h1")).toHaveLength(1);
      const ld = JSON.parse(doc.querySelector('script[type="application/ld+json"]')!.textContent!);
      expect(ld.url).toBe(doc.querySelector("link[rel=canonical]")!.getAttribute("href"));
    }
  });

  it("links each page to itself in every language, both ways, and lists them all in the sitemap", () => {
    const built = new Map(pages().map(({ path, doc }) => [`${SITE_URL}/${path.replace(/index\.html$/, "")}`, doc]));
    const sitemap = read("sitemap.xml");
    for (const [url, doc] of built) {
      const alternates = [...doc.querySelectorAll<HTMLLinkElement>("link[rel=alternate][hreflang]")];
      expect(alternates.map((l) => l.hreflang).sort()).toEqual([...LANGUAGES.map((c) => texts[c]!.hreflang), "x-default"].sort());
      expect(doc.querySelector("link[rel=canonical]")!.getAttribute("href")).toBe(url);
      for (const link of alternates) {
        expect([url, built.has(link.href)]).toEqual([url, true]);
        // The other page must point back here, or search engines ignore the pair.
        const back = [...built.get(link.href)!.querySelectorAll<HTMLLinkElement>("link[rel=alternate][hreflang]")].map((l) => l.href);
        expect([link.href, back.includes(url)]).toEqual([link.href, true]);
      }
      expect(sitemap).toContain(`<loc>${url}</loc>`);
    }
    expect(sitemap.match(/<loc>/g)).toHaveLength(built.size);
  });

  it("every link inside the site leads to a built file", () => {
    for (const { path, doc } of pages()) {
      for (const a of doc.querySelectorAll("a[href^='/']")) {
        const target = a.getAttribute("href")!.split("#")[0]!;
        const file = target.endsWith("/") ? `${target}index.html` : target;
        expect([path, target, statSync(join(out, file), { throwIfNoEntry: false })?.isFile()]).toEqual([path, target, true]);
      }
    }
  });
});
