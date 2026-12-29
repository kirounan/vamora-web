import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { before, after, test } from "node:test";
import { createServer } from "vite";
import { JSDOM } from "jsdom";
let server, getPageMeta, renderHead, resolveLocale, languageHref, renderPage;
before(async () => {
  server = await createServer({
    server: { middlewareMode: true, ws: false },
    appType: "custom",
  });
  ({ getPageMeta, renderHead } = await server.ssrLoadModule("/src/lib/seo.ts"));
  ({ resolveLocale, languageHref } =
    await server.ssrLoadModule("/src/lib/locale.ts"));
  ({ renderPage } = await server.ssrLoadModule("/src/prerender.tsx"));
});
after(async () => await server?.close());
test("Arabic is default; public English URLs win and functional pages accept explicit language", () => {
  assert.equal(resolveLocale("/"), "ar");
  assert.equal(resolveLocale("/en"), "en");
  assert.equal(resolveLocale("/en/privacy-policy"), "en");
  assert.equal(resolveLocale("/privacy-policy", "?lang=en"), "ar");
  assert.equal(resolveLocale("/team-invite/MiXeD", "?lang=en"), "en");
});
test("language switch preserves exact path, encoded tokens, other parameters, and fragments", () => {
  assert.equal(
    languageHref(
      "/team-invite/AbC%3Fnext%3Dx",
      "?ref=friend&lang=ar",
      "#help",
      "en",
    ),
    "/team-invite/AbC%3Fnext%3Dx?ref=friend&lang=en#help",
  );
  assert.equal(
    languageHref("/privacy-policy", "", "#retention", "en"),
    "/en/privacy-policy#retention",
  );
  assert.equal(languageHref("/en", "", "#faq", "ar"), "/#faq");
});
test("public pages render meaningful Arabic/English content and localized metadata without JavaScript", () => {
  for (const path of ["/", "/en", "/privacy-policy", "/en/privacy-policy"]) {
    const { html, head, locale } = renderPage(path);
    assert.ok(html.includes("<h1"));
    assert.ok(html.length > 8000);
    assert.ok(head.includes('rel="canonical"'));
    assert.ok(head.includes('hreflang="ar"'));
    assert.ok(head.includes('hreflang="en"'));
    assert.ok(head.includes("index, follow"));
    assert.equal(locale, path.startsWith("/en") ? "en" : "ar");
  }
  const ar = renderPage("/privacy-policy").html,
    en = renderPage("/en/privacy-policy").html;
  for (const id of [
    "info-we-collect",
    "legal-basis",
    "sharing",
    "retention",
    "deletion",
    "your-rights",
    "children",
    "contact",
  ]) {
    assert.ok(ar.includes('id="' + id + '"'));
    assert.ok(en.includes('id="' + id + '"'));
  }
  assert.ok(ar.includes("٣ مايو ٢٠٢٦"));
  assert.ok(en.includes("May 3, 2026"));
  assert.ok(renderPage("/").html.includes("صحابك."));
  assert.ok(renderPage("/en").html.includes("Your mates."));
});
test("the localized footer links back to a focusable header on the same page", () => {
  for (const path of ["/", "/en", "/privacy-policy", "/en/privacy-policy"]) {
    const { html, locale } = renderPage(path);
    const doc = JSDOM.fragment(html);
    const footer = doc.querySelector("footer");
    const link = footer.querySelector('a[href="#top"]');
    assert.equal(link.textContent, locale === "ar" ? "العودة للأعلى" : "Back to top");
    assert.equal(doc.querySelectorAll("#top").length, 1);
    assert.ok(doc.querySelector('header#top[tabindex="-1"]'));
    assert.match(footer.textContent, /©/);
    assert.doesNotMatch(footer.textContent, /2MK/);
  }
});
test("both locales share the support address across navigation, FAQ, policy and search", () => {
  const email = "contact@vamora.net";
  for (const path of ["/", "/en", "/privacy-policy", "/en/privacy-policy"]) {
    const { html, head } = renderPage(path);
    const doc = JSDOM.fragment(html);
    const home = path.startsWith("/en") ? "/en" : "/";
    assert.ok(doc.querySelector(`.desktop-nav a[href="${home}#support"]`));
    assert.ok(doc.querySelector('footer a[href^="mailto:"]'));
    for (const link of doc.querySelectorAll('a[href^="mailto:"]')) {
      assert.equal(link.getAttribute("href"), "mailto:" + email);
    }
    if (path === home) {
      assert.equal(doc.querySelector("#support a[dir=ltr]").textContent, email);
      assert.equal(doc.querySelector('#faq a[href^="mailto:"]').textContent, email);
      assert.ok(head.includes(`"email":"${email}"`));
    } else {
      assert.equal(doc.querySelector('#contact ~ ul a[href^="mailto:"]').textContent, email);
    }
  }
});
test("utility metadata is noindex and never contains invitation tokens or query values", () => {
  for (const path of [
    "/team-invite/SECRET_Token",
    "/captain-invite/SECRET_Token",
    "/join/SECRET_Token",
    "/competition/SECRET_Token",
    "/delete-account",
    "/not-a-page",
  ]) {
    const head = renderHead(getPageMeta(path, "?lang=en&token=PRIVATE_QUERY"));
    assert.ok(head.includes("noindex, follow"));
    assert.ok(!head.includes("SECRET_Token"));
    assert.ok(!head.includes("PRIVATE_QUERY"));
    assert.ok(!head.includes('rel="canonical"'));
  }
});
test("both Arabic brand spellings are visible before JavaScript and identify the same site", () => {
  const { html, head } = renderPage("/");
  assert.match(head, /<title[^>]*>ڤامورا \(فامورا\) \|/);
  assert.match(html, /<p>مع ڤامورا \(فامورا\)،/);
  assert.match(head, /name="description" content="[^"]*Vamora/);
  for (const path of ["/", "/en"]) {
    const json = renderPage(path).head.match(
      /<script[^>]+type="application\/ld\+json">([^<]+)<\/script>/,
    );
    const graph = JSON.parse(json[1])["@graph"];
    for (const type of ["Organization", "WebSite"]) {
      const entity = graph.find((item) => item["@type"] === type);
      assert.equal(entity.name, "Vamora");
      assert.deepEqual(entity.alternateName, ["ڤامورا", "فامورا"]);
    }
  }
});
test("public structured data is factual and excludes invented ratings", () => {
  const head = renderPage("/").head;
  assert.ok(head.includes("application/ld+json"));
  assert.ok(head.includes('"@type":"Organization"'));
  assert.ok(head.includes('"@type":"WebSite"'));
  assert.ok(!head.includes("aggregateRating"));
});
test("account deletion remains absent from public navigation and public sitemap", async () => {
  for (const path of ["/", "/en", "/privacy-policy", "/en/privacy-policy"])
    assert.ok(!renderPage(path).html.includes('href="/delete-account'));
  const sitemap = await readFile("public/sitemap.xml", "utf8");
  assert.equal((sitemap.match(/<loc>/g) || []).length, 4);
  assert.ok(!sitemap.includes("invite"));
  assert.ok(!sitemap.includes("delete-account"));
});
