/// <reference lib="dom" />
import { expect, test } from "@playwright/test";

interface StorybookEntry {
  id: string;
  title: string;
  name: string;
  type: "story" | "docs";
  tags?: string[];
}

interface StorybookIndex {
  entries: Record<string, StorybookEntry>;
}

const port = Number(process.env.VIF_STORYBOOK_PORT ?? 6007);
const baseURL = `http://127.0.0.1:${port}`;

const response = await fetch(`${baseURL}/index.json`);
if (!response.ok) {
  throw new Error(`Unable to read Storybook index: HTTP ${response.status}`);
}
const index = (await response.json()) as StorybookIndex;

const stories = Object.values(index.entries)
  .filter((entry) => entry.type === "story" && entry.tags?.includes("visual"))
  .sort((first, second) => first.id.localeCompare(second.id));

if (stories.length === 0) {
  throw new Error('No Storybook stories tagged "visual" were found.');
}

test.describe("Storybook visual baselines", () => {
  for (const story of stories) {
    test(`${story.title} — ${story.name}`, async ({ page }, testInfo) => {
      const theme = (testInfo.project.metadata as { theme: "light" | "dark" }).theme;

      await page.clock.setFixedTime(new Date("2026-12-15T19:30:00-05:00"));

      const parameters = new URLSearchParams({
        id: story.id,
        viewMode: "story",
        globals: `theme:${theme}`,
      });
      await page.goto(`/iframe.html?${parameters.toString()}`, { waitUntil: "load" });

      await page.locator("#storybook-root > *").first().waitFor({ state: "visible" });
      await page.waitForFunction(
        (expected) => document.documentElement.dataset.theme === expected,
        theme,
      );

      await page.addStyleTag({
        content: `
          html, body { scrollbar-width: none !important; }
          html::-webkit-scrollbar, body::-webkit-scrollbar { display: none !important; }
          *, *::before, *::after {
            animation-duration: 0s !important;
            animation-delay: 0s !important;
            transition-duration: 0s !important;
            transition-delay: 0s !important;
            caret-color: transparent !important;
          }
        `,
      });

      await page.evaluate(async () => {
        await document.fonts.ready;
      });
      await page.evaluate(
        () =>
          new Promise<void>((resolve) => {
            requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
          }),
      );

      await expect(page).toHaveScreenshot(`${story.id}.png`, { fullPage: true });
    });
  }
});
