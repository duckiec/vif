import type { Decorator, Preview } from "@storybook/react-vite";
import { MotionConfig } from "motion/react";
import "./preview.css";

type ThemeName = "light" | "dark" | "pass";

const withTheme: Decorator = (Story, context) => {
  const theme = (context.globals.theme as ThemeName | undefined) ?? "light";
  if (typeof document !== "undefined") {
    document.documentElement.dataset.theme = theme;
  }

  return (
    <MotionConfig reducedMotion="user">
      <div
        data-story-theme={theme}
        className="min-h-screen bg-canvas p-6 font-sans text-ink antialiased"
      >
        <Story />
      </div>
    </MotionConfig>
  );
};

const preview: Preview = {
  decorators: [withTheme],
  globalTypes: {
    theme: {
      description: "Thème Service Clair",
      toolbar: {
        title: "Thème",
        icon: "mirror",
        items: [
          { value: "light", title: "Clair" },
          { value: "dark", title: "Sombre" },
          { value: "pass", title: "Pass (KDS)" },
        ],
        dynamicTitle: true,
      },
    },
  },
  initialGlobals: {
    theme: "light",
  },
  parameters: {
    layout: "fullscreen",
    backgrounds: { disable: true },
    controls: { matchers: { color: /(background|color)$/i, date: /Date$/i } },
    a11y: { test: "todo" },
  },
  tags: ["autodocs"],
};

export default preview;
