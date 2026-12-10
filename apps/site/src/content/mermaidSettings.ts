import type { MermaidSettings } from "@davloom/docs-engine/mermaid";

/**
 * The colors and the font Mermaid diagrams are drawn in, the same as the DOT diagrams of the site:
 * boxes on the card color with an outline in the secondary text color, words in the primary text
 * color, groups on the muted background with the emphasized border. Each pair is the light and the
 * dark value of the token in src/theme/site.css; mermaidSettings.test.ts checks they still are.
 * The build (vite.config.ts) and the reader's browser both draw with these.
 */
export const MERMAID_SETTINGS: MermaidSettings = {
  palettes: {
    light: {
      background: "#ffffff",
      surface: "#ffffff",
      muted: "#f1f1f1",
      text: "#000000",
      line: "#474747",
      border: "#d4d4d4",
    },
    dark: {
      background: "#1e1e1e",
      surface: "#1e1e1e",
      muted: "#1b1b1b",
      text: "#ffffff",
      line: "#9e9e9e",
      border: "#525252",
    },
  },
  fontFamily: '"Geist Variable", "Noto Sans SC Variable", sans-serif',
};

/** Which token of the theme each color of a palette is, for the test that keeps them equal. */
export const MERMAID_TOKENS = {
  background: "--color-background-card",
  surface: "--color-background-card",
  muted: "--color-background-muted",
  text: "--color-text-primary",
  line: "--color-text-secondary",
  border: "--color-border-emphasized",
} as const;
