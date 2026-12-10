// How the engine asks Mermaid to draw: the same settings when the build draws a diagram in a
// headless browser and when a reader's browser draws it instead, so both give the same picture.

/**
 * The colors a diagram is drawn in, in one color mode, as the DOT diagrams of the engine use the
 * tokens of the theme: boxes on `surface` with an outline in `line`, words in `text`, groups on
 * `muted` with an outline in `border`. Hex colors: Mermaid computes the shades it needs from them.
 */
export interface MermaidPalette {
  /** Behind the diagram. */
  readonly background: string;
  /** Inside a box. */
  readonly surface: string;
  /** Inside a group of boxes and a note. */
  readonly muted: string;
  /** The words. */
  readonly text: string;
  /** The lines, the outlines of boxes and the words on a line. */
  readonly line: string;
  /** The outline of a group and of a note. */
  readonly border: string;
}

/** A palette for light pages and one for dark pages. */
export interface MermaidPalettes {
  readonly light: MermaidPalette;
  readonly dark: MermaidPalette;
}

/** The engine's own colors: gray, black and white, as a host without a palette of its own gets. */
export const DEFAULT_PALETTES: MermaidPalettes = {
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
};

/** The body font of a page, which a diagram is measured and drawn in. */
export const DEFAULT_FONT_FAMILY = "sans-serif";

/** Mermaid's theme variables for a palette: the base theme, with each of its colors named. */
export const themeVariables = (
  palette: MermaidPalette,
  dark: boolean,
  fontFamily: string,
): Record<string, string | boolean> => ({
  darkMode: dark,
  fontFamily,
  fontSize: "14px",
  background: palette.background,
  primaryColor: palette.surface,
  primaryTextColor: palette.text,
  primaryBorderColor: palette.line,
  secondaryColor: palette.muted,
  secondaryTextColor: palette.text,
  secondaryBorderColor: palette.border,
  tertiaryColor: palette.muted,
  tertiaryTextColor: palette.text,
  tertiaryBorderColor: palette.border,
  mainBkg: palette.surface,
  nodeBorder: palette.line,
  nodeTextColor: palette.text,
  textColor: palette.text,
  titleColor: palette.text,
  lineColor: palette.line,
  edgeLabelBackground: palette.surface,
  clusterBkg: palette.muted,
  clusterBorder: palette.border,
  noteBkgColor: palette.muted,
  noteTextColor: palette.text,
  noteBorderColor: palette.border,
  actorBkg: palette.surface,
  actorBorder: palette.line,
  actorTextColor: palette.text,
  actorLineColor: palette.line,
  signalColor: palette.line,
  signalTextColor: palette.text,
  labelBoxBkgColor: palette.surface,
  labelBoxBorderColor: palette.line,
  labelTextColor: palette.text,
  loopTextColor: palette.text,
});

/** What both places that draw a diagram give Mermaid. */
export interface MermaidSettings {
  readonly palettes: MermaidPalettes;
  readonly fontFamily: string;
}

/** The settings of a host that names none. */
export const DEFAULT_SETTINGS: MermaidSettings = {
  palettes: DEFAULT_PALETTES,
  fontFamily: DEFAULT_FONT_FAMILY,
};

/**
 * Mermaid's configuration for one color mode. `securityLevel: "strict"` encodes the text of labels
 * and turns off clicks that run script; labels are SVG text, not HTML in a `foreignObject`; ids are
 * numbered from the diagram's key and curves have a fixed seed, so the same text is always drawn
 * the same, in both palettes; and a diagram that
 * cannot be drawn throws instead of drawing Mermaid's error picture.
 */
export const mermaidConfig = (
  settings: MermaidSettings,
  mode: "light" | "dark",
  seed: string,
): Record<string, unknown> => ({
  startOnLoad: false,
  securityLevel: "strict",
  theme: "base",
  look: "classic",
  themeVariables: themeVariables(settings.palettes[mode], mode === "dark", settings.fontFamily),
  fontFamily: settings.fontFamily,
  htmlLabels: false,
  flowchart: { htmlLabels: false },
  deterministicIds: true,
  deterministicIDSeed: seed,
  // Mermaid draws some shapes with Rough.js, whose curves are random unless they have a seed.
  handDrawnSeed: 1,
  suppressErrorRendering: true,
});
