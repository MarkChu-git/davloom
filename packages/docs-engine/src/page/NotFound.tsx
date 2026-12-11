import { Button } from "@astryxdesign/core/Button";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Link } from "@astryxdesign/core/Link";
import { Text } from "@astryxdesign/core/Text";
import { spacingVars } from "@astryxdesign/core/theme/tokens.stylex";
import * as stylex from "@stylexjs/stylex";
import { useEffect, useState } from "react";
import { useEngineT } from "../i18n/context";

// The page of an address the site has no page for, as Fumadocs' `DefaultNotFound`
// (`fumadocs-ui/layouts/home/not-found`, MIT) draws it: the code, a title, what may have happened
// and the way home; and, once the page runs in the browser, the pages the address may have meant.

const styles = stylex.create({
  page: {
    width: "100%",
    maxWidth: "40rem",
    marginInline: "auto",
    paddingInline: spacingVars["--spacing-6"],
    paddingBlock: spacingVars["--spacing-12"],
    boxSizing: "border-box",
  },
});

/** A way out of the not-found page: a button. The first is the main one. */
export interface DocsNotFoundLink {
  readonly label: string;
  readonly href: string;
}

/** A page the address may have meant. */
export interface DocsNotFoundSuggestion {
  readonly label: string;
  readonly href: string;
  /** What the page says in a sentence. */
  readonly description?: string;
}

/**
 * What a reader sees at an address the site has no page for. The page is prerendered once, at an
 * address of its own, and served for every missing one, so the pages the address may have meant
 * are found in the browser from the address it is at (`suggest`), after the page is shown: they
 * come below the buttons, where they move nothing on the screen.
 */
export const DocsNotFound = ({
  title,
  body,
  links,
  suggest,
}: {
  /** Default: the engine's "Page not found". */
  title?: string;
  /** What may have happened and what to do. Default: the engine's. */
  body?: string;
  /** The ways out, the main one first. */
  links: readonly DocsNotFoundLink[];
  /**
   * The pages an address may have meant (`suggestPages`), or a promise of them, so a host can load
   * its list of pages only here. Without it, none are listed.
   */
  suggest?: (
    pathname: string,
  ) => readonly DocsNotFoundSuggestion[] | Promise<readonly DocsNotFoundSuggestion[]>;
}) => {
  const t = useEngineT();
  const [suggestions, setSuggestions] = useState<readonly DocsNotFoundSuggestion[]>([]);
  useEffect(() => {
    if (suggest === undefined) return undefined;
    let current = true;
    // A list that cannot be loaded, as when a deploy replaced it, leaves the page as it is.
    Promise.resolve(suggest(window.location.pathname)).then(
      (found) => {
        if (current) setSuggestions(found);
      },
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, [suggest]);
  return (
    <VStack gap={6} xstyle={styles.page}>
      <Text type="supporting" color="accent">
        404
      </Text>
      <Heading level={1}>{title ?? t("notFound.title")}</Heading>
      <Text color="secondary">{body ?? t("notFound.body")}</Text>
      <HStack gap={3} wrap="wrap">
        {links.map((link, index) => (
          <Button
            key={link.href}
            label={link.label}
            href={link.href}
            variant={index === 0 ? "primary" : "secondary"}
          />
        ))}
      </HStack>
      {suggestions.length === 0 ? null : (
        <VStack gap={4}>
          <Heading level={2}>{t("notFound.suggestions")}</Heading>
          {suggestions.map((page) => (
            <VStack key={page.href} gap={1}>
              <Link href={page.href}>{page.label}</Link>
              {page.description === undefined ? null : (
                <Text type="supporting" color="secondary">
                  {page.description}
                </Text>
              )}
            </VStack>
          ))}
        </VStack>
      )}
    </VStack>
  );
};
