// Builds the website (site/) into .output/site, ready for Cloudflare Pages. No dependencies, so the
// host can run it without installing anything.
// Usage: pnpm site:build          build into .output/site
//        pnpm site                build, then serve it on http://localhost:4173 (PORT to change)
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, extname, join, normalize, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

/** Where the site is published. Every absolute link to the site is built from this one value. */
export const SITE_URL = "https://wa-export.joan.engineer";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const SOURCE = join(root, "site");
const DEFAULT_OUT = join(root, ".output/site");

/** Files the pages show that already live elsewhere in the repo, so they're never copied by hand. */
const SHARED = [
  ["docs/images/whatsapp-menu-dark.png", "img/whatsapp-menu-dark.png"],
  ["docs/images/html-export-dark.png", "img/html-export-dark.png"],
  ["docs/demo/bamboo-team.html", "demo/bamboo-team.html"],
  ["assets/icon.svg", "favicon.svg"],
];

/** Sources the pages are made from; they aren't published themselves. */
const TEMPLATES = new Set(["layout.html", "pages", "i18n"]);

/** Languages in the order the switcher lists them; each has site/i18n/<code>.json. English is at the root. */
export const LANGUAGES = ["en", "es", "fr", "pt-br", "de", "it"];

const AMO = "https://addons.mozilla.org/en-US/firefox/addon/wa-export-for-whatsapp-web/";
// Without a language in the address, Firefox Add-ons shows the page in the visitor's language.
const AMO_ANY_LANGUAGE = "https://addons.mozilla.org/firefox/addon/wa-export-for-whatsapp-web/";

// The Chrome Web Store follows the visitor's language on its own.
const CHROME_STORE = "https://chromewebstore.google.com/detail/comibeeohicgmkklhahbnjciihacahbi";

/** Every page, and where it lives in a given language. */
export const PAGES = [
  { id: "home", template: "pages/home.html", path: (t) => t.path, title: "title", description: "description" },
  { id: "pdf", template: "pages/pdf.html", path: (t) => `${t.path}${t.pdfSlug}/`, title: "pdfTitle", description: "pdfDescription" },
];

const escapeAttr = (s) => s.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

/** Fill {{name}} placeholders; a missing value fails the build instead of shipping a hole. */
function fill(template, values, where) {
  const html = template.replace(/\{\{(\w+)\}\}/g, (_, name) => {
    if (!(name in values)) throw new Error(`${where}: no value for {{${name}}}`);
    return values[name];
  });
  return html;
}

/** The texts of every language, read from site/i18n/. */
export function readLanguages(source = SOURCE) {
  return Object.fromEntries(LANGUAGES.map((code) => [code, JSON.parse(readFileSync(join(source, "i18n", `${code}.json`), "utf8"))]));
}

/** Every page in every language: [path below the site, html]. */
function renderPages(source) {
  const texts = readLanguages(source);
  const layout = readFileSync(join(source, "layout.html"), "utf8");
  const url = (page, code) => `${SITE_URL}/${page.path(texts[code])}`;
  const out = [];
  for (const page of PAGES) {
    const body = readFileSync(join(source, page.template), "utf8");
    for (const code of LANGUAGES) {
      const t = texts[code];
      const own = url(page, code);
      // Translations may hold markup (<b>, <code>, links with single quotes); quotes are escaped for attributes.
      const values = Object.fromEntries(Object.entries(t).map(([k, v]) => [k, typeof v === "string" ? v.replaceAll('"', "&quot;") : v]));
      const jsonLd =
        page.id === "home"
          ? {
              "@context": "https://schema.org",
              "@type": "SoftwareApplication",
              name: "WA Export for WhatsApp Web",
              alternateName: "WA Export",
              description: t.description,
              applicationCategory: "BrowserApplication",
              operatingSystem: "Chrome 111+, Firefox 140+, Firefox for Android 142+",
              url: own,
              downloadUrl: AMO,
              inLanguage: LANGUAGES.map((c) => texts[c].hreflang),
              license: "https://opensource.org/licenses/MIT",
              isAccessibleForFree: true,
              offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
              sameAs: ["https://github.com/sivefunc/wa-export", AMO, CHROME_STORE],
            }
          : {
              "@context": "https://schema.org",
              "@type": "WebPage",
              name: t.pdfH1,
              description: t.pdfDescription,
              url: own,
              inLanguage: t.hreflang,
              about: { "@type": "SoftwareApplication", name: "WA Export for WhatsApp Web", url: url(PAGES[0], code) },
            };
      Object.assign(values, {
        lang: t.hreflang,
        title: escapeAttr(t[page.title]),
        description: escapeAttr(t[page.description]),
        canonical: own,
        home: `/${t.path}`,
        pdfPage: `/${PAGES[1].path(t)}`,
        amo: code === "en" ? AMO : AMO_ANY_LANGUAGE,
        chromeStore: CHROME_STORE,
        h1Words: t.h1.split(" ").map((w) => `<span class="w">${w}</span>`).join(" "),
        alternates: [
          ...LANGUAGES.map((c) => `<link rel="alternate" hreflang="${texts[c].hreflang}" href="${url(page, c)}">`),
          `<link rel="alternate" hreflang="x-default" href="${url(page, "en")}">`,
        ].join("\n"),
        markdownLink: page.id === "home" && code === "en" ? '<link rel="alternate" type="text/markdown" href="/index.md" title="This page as Markdown">\n' : "",
        languageLinks: LANGUAGES.map(
          (c) => `<a href="/${page.path(texts[c])}" hreflang="${texts[c].hreflang}" lang="${texts[c].hreflang}"${c === code ? ' aria-current="page"' : ""}>${texts[c].name}</a>`,
        ).join(" · "),
        jsonLd: JSON.stringify(jsonLd, null, 2),
      });
      values.main = fill(body, values, `${page.template} (${code})`);
      out.push([`${page.path(t)}index.html`, fill(layout, values, `layout.html (${code})`)]);
    }
  }
  const sitemap = PAGES.flatMap((page) =>
    LANGUAGES.map(
      (code) =>
        `  <url><loc>${url(page, code)}</loc>${LANGUAGES.map((c) => `<xhtml:link rel="alternate" hreflang="${texts[c].hreflang}" href="${url(page, c)}"/>`).join("")}<xhtml:link rel="alternate" hreflang="x-default" href="${url(page, "en")}"/></url>`,
    ),
  );
  out.push([
    "sitemap.xml",
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${sitemap.join("\n")}\n</urlset>\n`,
  ]);
  return out;
}

/** Text files that may contain the %SITE_URL% placeholder. */
const TEMPLATED = new Set([".html", ".md", ".txt", ".xml"]);

/** Every file below `dir`, as absolute paths. */
function filesIn(dir) {
  return readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? filesIn(join(dir, f)) : [join(dir, f)]));
}

/**
 * Builds the site into `outDir`, replacing whatever was there.
 * @param {string} [outDir] the output directory; .output/site by default
 * @returns {string} the output directory
 */
export function buildSite(outDir = DEFAULT_OUT) {
  rmSync(outDir, { recursive: true, force: true });
  cpSync(SOURCE, outDir, { recursive: true, filter: (src) => !TEMPLATES.has(relative(SOURCE, src).split(sep)[0]) });
  for (const [from, to] of SHARED) cpSync(join(root, from), join(outDir, to));
  for (const [path, html] of renderPages(SOURCE)) {
    mkdirSync(dirname(join(outDir, path)), { recursive: true });
    writeFileSync(join(outDir, path), html);
  }
  for (const file of filesIn(outDir)) {
    if (!TEMPLATED.has(extname(file)) || file.endsWith(join("demo", "bamboo-team.html"))) continue;
    writeFileSync(file, readFileSync(file, "utf8").replaceAll("%SITE_URL%", SITE_URL));
  }
  return outDir;
}

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css",
  ".js": "text/javascript",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".md": "text/markdown; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml",
};

/**
 * Maps a request URL to a file in the built site, the way the host does: `/` is index.html.
 * @param {string} base absolute path of the built site
 * @param {string} url the request URL (path and query)
 * @returns {{ status: 200, file: string } | { status: 400 | 403 }} 400 for a malformed path, 403 for one
 *   that leads outside the site
 */
export function resolveRequest(base, url) {
  let path;
  try {
    path = decodeURIComponent(new URL(url, "http://localhost").pathname);
  } catch {
    return { status: 400 };
  }
  const file = normalize(join(base, path.endsWith("/") ? `${path}index.html` : path));
  return file.startsWith(base + sep) ? { status: 200, file } : { status: 403 };
}

/**
 * Serves `dir` on localhost for previewing.
 * @param {string} dir the built site
 * @param {number} port the port to listen on
 */
function serve(dir, port) {
  const base = resolve(dir);
  createServer((req, res) => {
    const target = resolveRequest(base, req.url ?? "/");
    if (target.status !== 200) return void res.writeHead(target.status).end();
    const { file } = target;
    try {
      const body = readFileSync(file);
      res.writeHead(200, { "Content-Type": TYPES[extname(file)] ?? "application/octet-stream" }).end(body);
    } catch {
      res.writeHead(404).end("Not found");
    }
  }).listen(port, "127.0.0.1", () => console.log(`Serving ${dir} on http://localhost:${port}`));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const out = buildSite();
  console.log(`Built ${out}`);
  if (process.argv.includes("--serve")) serve(out, Number(process.env.PORT ?? 4173));
}
