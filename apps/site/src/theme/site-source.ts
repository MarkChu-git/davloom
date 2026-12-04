import { defineTheme } from "@astryxdesign/core/theme";
import { davloomTheme } from "@davloom/ui/themes/davloom";

/**
 * The website's theme: the Davloom theme, with Geist for text and headings and Geist Mono for code.
 * Astryx never loads font files, so src/styles/globals.css imports them from @fontsource-variable.
 * The Dashboard keeps the Davloom theme as it is.
 */
export const siteTheme = defineTheme({
  name: "davloom-site",
  extends: davloomTheme,
  typography: {
    body: {
      family: "Geist Variable",
      fallbacks:
        '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
    },
    heading: {
      family: "Geist Variable",
      fallbacks:
        '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
    },
    code: {
      family: "Geist Mono Variable",
      fallbacks: '"SF Mono", Monaco, Consolas, monospace',
    },
  },
});
