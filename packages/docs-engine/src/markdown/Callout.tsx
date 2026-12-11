import { Banner } from "@astryxdesign/core/Banner";
import * as stylex from "@stylexjs/stylex";
import { spacingVars } from "@astryxdesign/core/theme/tokens.stylex";
import {
  CircleCheck,
  Info,
  Lightbulb,
  MessageSquareWarning,
  OctagonAlert,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { useEngineT } from "../i18n/context";

const KINDS = {
  note: { status: "info", icon: Info },
  info: { status: "info", icon: Info },
  tip: { status: "success", icon: Lightbulb },
  important: { status: "warning", icon: MessageSquareWarning },
  warning: { status: "warning", icon: TriangleAlert },
  danger: { status: "error", icon: OctagonAlert },
  success: { status: "success", icon: CircleCheck },
} as const satisfies Record<string, { status: string; icon: LucideIcon }>;

export type CalloutKind = keyof typeof KINDS;

/** Whether a container's name is one of the callouts. */
export const isCalloutKind = (name: string): name is CalloutKind => Object.hasOwn(KINDS, name);

/** Fumadocs' names of the kinds of a callout (and Docusaurus' `warn`), and this engine's. */
const ALIASES: Readonly<Record<string, CalloutKind>> = {
  warn: "warning",
  error: "danger",
  idea: "tip",
};

/** The kind of callout a name stands for, its own or Fumadocs' (`warn`, `error`, `idea`), if any. */
export const calloutKindOf = (name: string): CalloutKind | undefined => {
  const resolved = Object.hasOwn(ALIASES, name) ? ALIASES[name] : name;
  return resolved !== undefined && isCalloutKind(resolved) ? resolved : undefined;
};

const styles = stylex.create({
  callout: { marginBlock: spacingVars["--spacing-4"] },
});

/** A boxed note on a page, in the colour and icon of its kind, as Fumadocs' Callout. */
export const Callout = ({
  kind,
  title,
  children,
}: {
  kind: CalloutKind;
  title?: string;
  children: ReactNode;
}) => {
  const t = useEngineT();
  const { status, icon: Glyph } = KINDS[kind];
  return (
    <Banner
      status={status}
      title={title ?? t(`callout.${kind}`)}
      icon={<Glyph />}
      collapsible={false}
      xstyle={styles.callout}
    >
      {children}
    </Banner>
  );
};
