import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import LZString from "lz-string";

const DAY = "2026-04-14";
const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

async function expectAccessible(page: Page, label: string) {
  // Let entrance animations settle so colour checks see final colours.
  await page.waitForTimeout(900);
  const results = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  const summary = results.violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(" | ")}`);
  expect(summary, `axe violations on ${label}`).toEqual([]);
}

/** Pages keep a live update stream open, so "network idle" never comes: wait for content instead. */
async function settled(page: Page) {
  await page.waitForLoadState("load");
  await expect(page.locator("main [aria-busy='true']")).toHaveCount(0);
  await expect(page.getByRole("status").filter({ hasText: /Loading/ })).toHaveCount(0);
}

/** Screens crossfade for a moment after a navigation; input during that moment goes to the overlay. */
async function transitioned(page: Page) {
  await page.waitForFunction(() => {
    try {
      return !document.documentElement.matches(":active-view-transition");
    } catch {
      return true; // a browser without view transitions
    }
  });
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
});

for (const [path, heading] of [
  ["/", /Tuesday 14 April/],
  ["/explore", "Explore"],
  ["/guide", "A short guide to CHI"],
  ["/interests", "What are you interested in?"],
  [`/plan/energy?day=${DAY}`, "How much energy do you have?"],
  [`/plan?day=${DAY}`, "My plan"],
  ["/ask", "Ask anything about CHI."],
  ["/settings", "Settings"],
  ["/settings/data", "Your data"],
  ["/session/s:224941", "Accessibility in Everyday Life"],
  ["/saved", "Reading list"],
  ["/about", "About Attune"],
] as const) {
  test(`${path} has a heading and no WCAG 2.2 AA violations`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    await settled(page);
    await expectAccessible(page, path);
  });
}

test("more contrast, calm mode and large text also pass", async ({ page }) => {
  await page.goto("/settings");
  await page.getByRole("radio", { name: "More contrast" }).click();
  await page.getByRole("radio", { name: "Largest" }).click();
  await page.getByRole("switch", { name: "Calm mode" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-contrast", "more");
  await expect(page.locator("html")).toHaveAttribute("data-calm", "true");
  await expectAccessible(page, "settings (more contrast, calm, large text)");
  await page.goto("/");
  await settled(page);
  // Applied before paint on a fresh load, not only after React starts.
  await expect(page.locator("html")).toHaveAttribute("data-contrast", "more");
  await expectAccessible(page, "now (more contrast, calm, large text)");
});

test("a device asking for more contrast gets it on the first visit", async ({ page }) => {
  await page.emulateMedia({ contrast: "more" });
  await page.goto("/guide");
  await expect(page.locator("html")).toHaveAttribute("data-contrast", "more");
  await settled(page);
  await expectAccessible(page, "guide (device contrast)");
  await page.goto("/settings");
  await page.getByRole("radio", { name: "Standard" }).nth(2).click();
  await expect(page.locator("html")).toHaveAttribute("data-contrast", "normal");
});

test("the light appearance passes on every main screen", async ({ page }) => {
  await page.goto("/settings");
  await page.getByRole("radio", { name: "Light" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await expect(page.locator("html")).not.toHaveClass(/(^|\s)dark(\s|$)/);
  await expectAccessible(page, "settings (light)");
  for (const path of ["/", "/explore", `/plan?day=${DAY}`, "/guide", "/about"]) {
    await page.goto(path);
    await settled(page);
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light"); // before paint, too
    await expectAccessible(page, `${path} (light)`);
  }
});

test("save a paper with a private note, then find both in the reading list", async ({ page }) => {
  await page.goto("/paper/223238");
  await settled(page);
  await page.getByRole("button", { name: /^Save for later:/ }).click();
  await page.getByRole("button", { name: /^Add a note:/ }).click();
  const note = page.getByRole("textbox", { name: "My note" });
  await expect(note).toBeFocused();
  await note.fill("Ask about NVDA support");
  await page.goto("/saved");
  await settled(page);
  await expect(page.getByRole("heading", { name: /From Struggle to Success/ })).toBeVisible();
  await expect(page.getByText("Ask about NVDA support")).toBeVisible();
  await expectAccessible(page, "reading list with an item");
  await page.getByRole("button", { name: /^Remove from reading list/ }).click();
  await expect(page.getByText("Nothing saved yet")).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("heading", { name: /From Struggle to Success/ })).toBeVisible();

  await page.goto("/explore");
  await settled(page);
  const recent = page.getByRole("region", { name: "Recently viewed" });
  await expect(recent.getByRole("link", { name: /Paper: From Struggle to Success/ })).toBeVisible();
  await expectAccessible(page, "explore with recently viewed");
});

test("keyboard shortcuts open help and move between screens, and can be turned off", async ({ page, isMobile }) => {
  test.skip(isMobile, "keyboard shortcuts are for physical keyboards");
  await page.goto("/");
  await settled(page);
  await page.keyboard.press("Shift+?");
  await expect(page.getByRole("dialog", { name: "Keyboard shortcuts" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.keyboard.press("g");
  await page.keyboard.press("e");
  await expect(page).toHaveURL(/\/explore$/);
  await page.goto("/settings");
  await page.getByRole("switch", { name: "Single-key shortcuts" }).click();
  await page.locator("main h1").click();
  await page.keyboard.press("Shift+?");
  await expect(page.getByRole("dialog", { name: "Keyboard shortcuts" })).toHaveCount(0);
});

test("a mid-day check-in re-plans the rest of today, with undo", async ({ page }) => {
  await page.goto(`/plan/energy?day=${DAY}`);
  await page.getByRole("radio", { name: /^High/ }).click({ force: true });
  await page.getByRole("button", { name: "Build my day" }).click();
  await page.waitForURL(/\/plan\?day=/);
  const card = page.getByRole("region", { name: "How much energy do you have left?" });
  await expect(card).toBeVisible();
  await expectAccessible(page, "plan with check-in");
  const before = await page.getByTestId("plan-stop").count();
  await card.getByRole("button", { name: /^Nothing left/ }).click();
  await expect(page.getByText("The rest of today is free. Rest well.")).toBeVisible();
  await expect(page.getByText(/rest of the day is free/).first()).toBeVisible();
  await expect.poll(() => page.getByTestId("plan-stop").count()).toBeLessThan(before);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByTestId("plan-stop")).toHaveCount(before);
});

test("skip link moves keyboard focus to the main content", async ({ page, isMobile }) => {
  test.skip(isMobile, "keyboard test");
  await page.goto("/guide");
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Skip to content" });
  await expect(skip).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#main")).toBeFocused();
});

test("command menu opens with the keyboard and searches the programme", async ({ page, isMobile }) => {
  test.skip(isMobile, "keyboard test");
  await page.goto("/guide");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await settled(page);
  await page.keyboard.press("Control+k");
  const dialog = page.getByRole("dialog", { name: "Search and commands" });
  await expect(dialog).toBeVisible();
  await page.keyboard.type("accessibility");
  await expect(dialog.getByRole("option").filter({ hasText: /Accessibility/i }).first()).toBeVisible();
  await expectAccessible(page, "command menu");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

test("plan a day from topics, then remove a session and undo", async ({ page }) => {
  await page.goto("/interests");
  const chips = page.getByRole("checkbox");
  await expect(chips.first()).toBeVisible();
  for (const i of [0, 1, 2]) await chips.nth(i).click();
  await expect(page.getByText("3 choices")).toBeVisible();

  await page.getByRole("link", { name: /Next: energy/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "How much energy do you have?" })).toBeFocused();
  await transitioned(page);
  await page.getByRole("radio", { name: /^Low/ }).click({ force: true });
  await page.getByRole("button", { name: "Build my day" }).click();

  await expect(page).toHaveURL(new RegExp(`/plan\\?day=${DAY}`));
  const meter = page.getByRole("meter", { name: "Energy for the day" });
  await expect(meter).toBeVisible();
  await expect(meter).toHaveAttribute("aria-valuemax", "6");
  const stops = page.getByTestId("plan-stop");
  await expect(stops.first()).toBeVisible();
  const count = await stops.count();
  expect(count).toBeGreaterThan(0);
  await expect(page.getByText(/Why this:/).first()).toBeVisible();

  const title = (await stops.first().locator("h3").innerText()).trim();
  await stops.first().getByRole("button", { name: /^Remove from/ }).click();
  await expect(stops).toHaveCount(count - 1);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByTestId("plan-stop").locator("h3", { hasText: title })).toBeVisible();

  // The plan survives a reload: it is stored on the device, not the server.
  await page.reload();
  await expect(page.getByTestId("plan-stop")).toHaveCount(count);
  await settled(page);
  await expectAccessible(page, "built plan");
});

test("a shared link opens the same sessions", async ({ page }) => {
  const fragment = LZString.compressToEncodedURIComponent(JSON.stringify({ v: 1, d: DAY, u: ["s:224941"] }));
  await page.goto(`/shared#p=${fragment}`);
  await expect(page.getByRole("heading", { level: 1, name: /A plan for Tuesday 14 April/ })).toBeVisible();
  await expect(page.getByRole("link", { name: "Accessibility in Everyday Life" })).toBeVisible();
  await page.getByRole("button", { name: "Save as my plan" }).click();
  await expect(page).toHaveURL(new RegExp(`/plan\\?day=${DAY}`));
  await expect(page.getByTestId("plan-stop").locator("h3", { hasText: "Accessibility in Everyday Life" })).toBeVisible();
});

test("an abstract can be read aloud and stopped", async ({ page }) => {
  // A stand-in voice, so the test does not depend on the voices installed on the machine.
  await page.addInitScript(() => {
    const w = window as unknown as { __spoken: string[] };
    w.__spoken = [];
    window.speechSynthesis.speak = (u: SpeechSynthesisUtterance) => void w.__spoken.push(u.text);
    window.speechSynthesis.cancel = () => {};
  });
  await page.goto("/paper/223238");
  await page.getByRole("button", { name: "Listen to the abstract" }).click();
  await expect(page.getByRole("button", { name: "Stop reading the abstract" })).toBeVisible();
  const spoken = await page.evaluate(() => (window as unknown as { __spoken: string[] }).__spoken);
  expect(spoken[0]?.length).toBeGreaterThan(100);
  await page.getByRole("button", { name: "Stop reading the abstract" }).click();
  await expect(page.getByRole("button", { name: "Listen to the abstract" })).toBeVisible();
});

test("suggestions and a paper page work once interests are set", async ({ page }) => {
  await page.goto("/interests");
  await page.getByRole("checkbox").first().click();
  await page.getByRole("link", { name: "Explore", exact: true }).first().click();
  await expect(page.getByRole("heading", { name: "Suggested for you" })).toBeVisible();
  const firstPaper = page.getByTestId("item-card").first().getByRole("link").first();
  await expect(firstPaper).toBeVisible();
  await expect(page.getByTestId("why").first()).toBeVisible();
  await settled(page);
  await expectAccessible(page, "explore with suggestions");

  await firstPaper.click();
  // exact: a suggested paper's title can contain the word "Abstract" too.
  await expect(page.getByRole("heading", { name: "Abstract", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "More like this", exact: true })).toBeVisible();
  await settled(page);
  await expectAccessible(page, "paper page");
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page).toHaveURL(/\/explore/);
});

test("Ask Attune explains itself when no model key is set", async ({ page, request }) => {
  const status = await (await request.get("/api/assistant")).json();
  test.skip(status.enabled, "a model key is configured on this server");
  await page.goto("/ask");
  await expect(page.getByRole("heading", { name: "Ask Attune is not switched on here" })).toBeVisible();
  const res = await request.post("/api/assistant", { data: { messages: [{ role: "user", content: "hi" }], context: null } });
  expect(res.status()).toBe(503);
});

test("Ask Attune answers with the configured Groq key", async ({ page, request }, testInfo) => {
  const status = await (await request.get("/api/assistant")).json();
  test.skip(!status.enabled, "no GROQ_API_KEY is configured on this server");
  // One live call is enough to prove the key works; skip the second viewport to save quota.
  test.skip(testInfo.project.name !== "desktop", "the live model call runs once, on desktop");
  expect(status.provider).toBe("Groq");

  await page.goto("/ask");
  await expect(page.getByRole("heading", { name: "Ask anything about CHI." })).toBeVisible();
  await expect(page.getByText(`AI assistant · ${status.model} on Groq`)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Ask Attune is not switched on here" })).toHaveCount(0);

  const res = await request.post("/api/assistant", {
    data: { messages: [{ role: "user", content: "In one short sentence, what is CHI?" }], context: null },
    timeout: 90_000,
  });
  expect(res.status()).toBe(200);
  const events = (await res.text())
    .split("\n")
    .filter((line) => line.trim())
    .map((line) => JSON.parse(line) as { type: string; delta?: string; message?: string });
  const errors = events.filter((e) => e.type === "error").map((e) => e.message);
  expect(errors, "the model call failed (is the key valid?)").toEqual([]);
  expect(events.filter((e) => e.type === "text").map((e) => e.delta).join("").trim()).not.toBe("");
  expect(events.at(-1)?.type).toBe("done");
});

test("Atti greets a first visitor and gives the whole tour by keyboard", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Show me around" }).click();
  const tour = page.getByRole("dialog", { name: "Hello!" });
  await expect(tour).toBeVisible();
  await expect(page.locator(".atti-tour[data-ready]")).toBeAttached();
  await expect(page.getByRole("button", { name: "Next", exact: true })).toBeFocused();
  await expectAccessible(page, "tour");

  // Step through with Next (a click, then Enter on the focused button), checking each screen opens.
  const screens = ["/", "/", "/interests", "/plan/energy", "/plan", "/explore", "/ask", "/ask", "/settings", "/guide", "/guide"];
  for (let i = 0; i < screens.length; i++) {
    await expect(page.locator(".atti-tour p").first()).toContainText(`${i + 1} of ${screens.length}`);
    await expect(page.locator(".atti-tour[data-ready]")).toBeAttached({ timeout: 20_000 });
    await expect.poll(() => new URL(page.url()).pathname).toBe(screens[i]);
    if (i > 0 && i < screens.length - 1) await expect(page.locator(".atti-spot")).toBeVisible();
    if (i < screens.length - 1) await (i % 2 ? page.keyboard.press("Enter") : page.getByRole("button", { name: "Next", exact: true }).click());
  }
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await expect(page.locator(".atti-tour")).toHaveCount(0);
});

test("Escape ends Atti's tour at any step", async ({ page }) => {
  await page.goto("/settings");
  await page.getByRole("button", { name: "Take the tour with Atti" }).click();
  await expect(page.locator(".atti-tour[data-ready]")).toBeAttached();
  await page.keyboard.press("ArrowRight");
  await expect(page.locator(".atti-tour p").first()).toContainText("2 of");
  await page.keyboard.press("Escape");
  await expect(page.locator(".atti-tour")).toHaveCount(0);
});
