import { Icon } from "@astryxdesign/core/Icon";
import { HStack } from "@astryxdesign/core/Layout";
import { Text } from "@astryxdesign/core/Text";
import { ToggleButton, ToggleButtonGroup } from "@astryxdesign/core/ToggleButton";
import { Monitor, Moon, Sun } from "lucide-react";
import { useSyncExternalStore } from "react";
import { useEngineT } from "../i18n/context";
import { prerenderedMode } from "./appearance";
import { changeMode } from "./changeMode";
import { useDocsChrome } from "./host";
import { ThemeHotKey } from "./ThemeHotKey";
import { ThemeToggle } from "./ThemeToggle";
import type { DocsHotKey } from "./hotkey";

// The color mode control, as Fumadocs' `ThemeSwitch` (`fumadocs-ui/layouts/shared/slots/
// theme-switch`, MIT) offers it: one button that flips light and dark (`light-dark`), or three
// choices with the device's own (`light-dark-system`), and the key that flips the mode
// (`theme.hotKey` of Fumadocs' root provider).

/** What the color mode control offers: light and dark, or the device's own mode as well. */
export type ThemeSwitchMode = "light-dark" | "light-dark-system";

/** The color mode control's options (Fumadocs' `themeSwitch` and `theme.hotKey`). */
export interface DocsThemeSwitchOptions {
  /** Shows the control. Default `true`. */
  readonly enabled?: boolean;
  /** Default `light-dark`. */
  readonly mode?: ThemeSwitchMode;
  /**
   * A key that flips light and dark from anywhere on the page but a field or a dialog, such as
   * `"d"`. Default none.
   */
  readonly hotKey?: DocsHotKey | false;
  /** Fades the page from one mode to the other (a View Transition). Default `false`. */
  readonly transition?: boolean;
}

/**
 * Light, dark and the device's own mode, side by side, the chosen one marked. The buttons show
 * their icons and name themselves in a tooltip (Astryx adds none to an icon-only toggle itself), so the three fit a narrow sidebar; the caption
 * beside them says what they choose.
 */
const ThemeChoices = ({ transition }: { transition: boolean }) => {
  const t = useEngineT();
  const { appearance } = useDocsChrome();
  const mode = useSyncExternalStore(appearance.subscribe, appearance.getMode, prerenderedMode);
  return (
    <HStack gap={2} align="center" justify="between">
      <Text type="supporting" aria-hidden>
        {t("theme.choose")}
      </Text>
      <ToggleButtonGroup
        label={t("theme.choose")}
        size="sm"
        value={mode}
        onChange={(value) =>
          // Pressing the chosen mode again unpresses it, which keeps it: one mode is always chosen.
          changeMode(
            appearance,
            value === "light" || value === "dark" || value === "system" ? value : mode,
            transition,
          )
        }
      >
        <ToggleButton
          value="light"
          label={t("theme.light")}
          tooltip={t("theme.light")}
          isIconOnly
          icon={<Icon icon={Sun} size="sm" />}
        />
        <ToggleButton
          value="dark"
          label={t("theme.dark")}
          tooltip={t("theme.dark")}
          isIconOnly
          icon={<Icon icon={Moon} size="sm" />}
        />
        <ToggleButton
          value="system"
          label={t("theme.system")}
          tooltip={t("theme.system")}
          isIconOnly
          icon={<Icon icon={Monitor} size="sm" />}
        />
      </ToggleButtonGroup>
    </HStack>
  );
};

/** The color mode control a page shows, as its options say; nothing when it is turned off. */
export const ThemeSwitch = ({
  enabled = true,
  mode = "light-dark",
  hotKey = false,
  transition = false,
}: DocsThemeSwitchOptions) => (
  <>
    {hotKey === false ? null : <ThemeHotKey hotKey={hotKey} transition={transition} />}
    {enabled ? (
      mode === "light-dark" ? (
        <ThemeToggle transition={transition} />
      ) : (
        <ThemeChoices transition={transition} />
      )
    ) : null}
  </>
);
