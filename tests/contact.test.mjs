import assert from "node:assert/strict";
import { test } from "node:test";
import { JSDOM } from "jsdom";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { createServer } from "vite";

test("copying the contact address gives feedback and handles blocked clipboard access", async (t) => {
  const server = await createServer({
    server: { middlewareMode: true, ws: false },
    appType: "custom",
  });
  t.after(() => server.close());
  const { default: Contact } = await server.ssrLoadModule("/src/components/ContactSection.tsx");
  const { window } = new JSDOM('<div id="root"></div>');
  globalThis.window = window;
  globalThis.document = window.document;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const root = createRoot(document.getElementById("root"));
  t.after(async () => {
    await act(async () => root.unmount());
    window.close();
    delete globalThis.window;
    delete globalThis.document;
    delete globalThis.IS_REACT_ACT_ENVIRONMENT;
  });
  await act(async () =>
    root.render(
      createElement(
        MemoryRouter,
        { initialEntries: ["/en"] },
        createElement(Contact),
      ),
    ),
  );
  const button = document.querySelector('button[aria-label="Copy email address"]');
  const feedback = document.querySelector('[role="status"]');
  let copied;
  window.navigator.clipboard = { writeText: async (text) => { copied = text; } };
  await act(async () => button.click());
  assert.equal(copied, "contact@vamora.net");
  assert.equal(feedback.textContent, "Email copied");
  window.navigator.clipboard = undefined;
  await act(async () => button.click());
  assert.equal(feedback.textContent, "Copy the address manually");
  assert.equal(window.getSelection().toString(), "contact@vamora.net");
});
