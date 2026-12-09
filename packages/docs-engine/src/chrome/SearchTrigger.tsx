import { Kbd } from "@astryxdesign/core/Kbd";
import { colorVars, radiusVars, spacingVars } from "@astryxdesign/core/theme/tokens.stylex";
import * as stylex from "@stylexjs/stylex";
import { Search } from "lucide-react";
import { useEngineT } from "../i18n/context";

// One element for every width: below this the label and the shortcut hint fold away and the
// button shrinks to its icon, the way the search of a documentation site does.
const NARROW = "@media (max-width: 760px)";

const styles = stylex.create({
  trigger: {
    display: "inline-flex",
    alignItems: "center",
    gap: spacingVars["--spacing-2"],
    boxSizing: "border-box",
    height: "2rem",
    minWidth: { default: "13rem", [NARROW]: "2rem" },
    paddingInline: { default: spacingVars["--spacing-3"], [NARROW]: 0 },
    justifyContent: { default: "flex-start", [NARROW]: "center" },
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: colorVars["--color-border"],
    borderRadius: radiusVars["--radius-element"],
    backgroundColor: colorVars["--color-background-muted"],
    color: {
      default: colorVars["--color-text-secondary"],
      ":hover": colorVars["--color-text-primary"],
    },
    font: "inherit",
    fontSize: "0.875rem",
    cursor: "pointer",
    outlineOffset: 2,
  },
  label: { flexGrow: 1, textAlign: "start", display: { default: "inline", [NARROW]: "none" } },
  // The shortcut lies over the end of the button, outside of it: a button's visible text has to be
  // part of its name (WCAG 2.5.3), and the keys are no part of what it is called.
  host: { position: "relative", display: "inline-flex" },
  hint: {
    display: { default: "inline-flex", [NARROW]: "none" },
    position: "absolute",
    insetInlineEnd: spacingVars["--spacing-2"],
    top: "50%",
    transform: "translateY(-50%)",
    pointerEvents: "none",
  },
});

/** The search field of the top bar: it opens the palette, and says which keys do too. */
export const SearchTrigger = ({
  onOpen,
  onIntent,
}: {
  onOpen: () => void;
  /** Called when a pointer or the keyboard reaches the button, so the palette can load first. */
  onIntent?: () => void;
}) => {
  const t = useEngineT();
  return (
    <span {...stylex.props(styles.host)}>
      <button
        type="button"
        aria-label={t("search.trigger")}
        onClick={onOpen}
        onPointerEnter={onIntent}
        onFocus={onIntent}
        {...stylex.props(styles.trigger)}
      >
        <Search size={16} aria-hidden />
        <span {...stylex.props(styles.label)}>{t("search.trigger")}</span>
      </button>
      <span aria-hidden="true" {...stylex.props(styles.hint)}>
        <Kbd keys="mod+k" />
      </span>
    </span>
  );
};
