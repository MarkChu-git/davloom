import { defineTheme } from "@astryxdesign/core/theme";
import { defineSyntaxTheme } from "@astryxdesign/core/theme/syntax";
import { davloomTheme } from "@davloom/ui/themes/davloom";

/**
 * Code colors for light and dark, the palette of GitHub's own code themes (Primer, MIT) on the
 * Dashboard's muted surface. The Davloom theme is monochrome, so Astryx's defaults would leave
 * most of a snippet in one color. Two light tones are darker than GitHub's (comment, function):
 * theirs reach 4.0 and 4.5 on this surface, and WCAG AA asks for 4.5 or more.
 */
const syntax = defineSyntaxTheme({
  name: "davloom-site-code",
  tokens: {
    keyword: ["#c9202c", "#ff7b72"],
    string: ["#0a3069", "#a5d6ff"],
    comment: ["#59636e", "#8b949e"],
    number: ["#0550ae", "#79c0ff"],
    function: ["#6639ba", "#d2a8ff"],
    type: ["#953800", "#ffa657"],
    variable: ["#24292f", "#e6edf3"],
    operator: ["#c9202c", "#ff7b72"],
    constant: ["#0550ae", "#79c0ff"],
    tag: ["#116329", "#7ee787"],
    attribute: ["#0550ae", "#79c0ff"],
    property: ["#0550ae", "#79c0ff"],
    punctuation: ["#24292f", "#c9d1d9"],
    background: "var(--color-background-muted)",
  },
});

/**
 * The website's theme: the Davloom theme, with Geist for text and headings and Geist Mono for code.
 * Astryx never loads font files, so src/styles/globals.css imports them from @fontsource-variable.
 * The Dashboard keeps the Davloom theme as it is.
 */
export const siteTheme = defineTheme({
  name: "davloom-site",
  extends: davloomTheme,
  syntax,
  typography: {
    body: {
      family: "Geist Variable",
      fallbacks:
        '"Noto Sans SC Variable", -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei UI", Roboto, Helvetica, Arial, sans-serif',
    },
    heading: {
      family: "Geist Variable",
      fallbacks:
        '"Noto Sans SC Variable", -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei UI", Roboto, Helvetica, Arial, sans-serif',
    },
    code: {
      family: "Geist Mono Variable",
      fallbacks: '"SF Mono", Monaco, Consolas, monospace',
    },
  },
});
