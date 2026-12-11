import { ThemeSwitch } from "@davloom/docs-engine/chrome";

/**
 * The choice of light, dark or the device's own color mode below the documentation's sidebar. A
 * module of its own, which the sidebar loads apart (`Sidebars.tsx`), so its buttons and their
 * tooltips are not part of the code a page needs first.
 */
export const SidebarColorMode = () => <ThemeSwitch mode="light-dark-system" transition />;
