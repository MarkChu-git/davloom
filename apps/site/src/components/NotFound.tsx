import { DocsNotFound } from "@davloom/docs-engine/page";
import { useRouterState } from "@tanstack/react-router";
import { useCallback, useEffect } from "react";
import { LocaleProvider, useT } from "../i18n/context";
import { localeOfPath, withLocale } from "../i18n/locale";
import { SiteShell } from "./SiteShell";

const Message = () => {
  const t = useT();
  const { locale } = t;
  const title = t("notFound.title");
  const brand = t("brand.name");
  useEffect(() => {
    document.title = `${title} | ${brand}`;
  }, [title, brand]);
  // The pages of the documentation the address may have meant, in the language of the address.
  // The list of pages loads only here, so it stays out of the code every page loads first.
  const suggest = useCallback(
    (pathname: string) =>
      import("../content/notFoundSuggestions").then((m) => m.suggestionsFor(pathname, locale)),
    [locale],
  );
  return (
    <SiteShell section="home">
      <DocsNotFound
        title={title}
        body={t("notFound.body")}
        links={[
          { label: t("notFound.home"), href: withLocale("/", locale) },
          { label: t("nav.documentation"), href: withLocale("/docs", locale) },
          { label: t("nav.apiReference"), href: withLocale("/reference", locale) },
        ]}
        suggest={suggest}
      />
    </SiteShell>
  );
};

/**
 * What a visitor sees at an address the site has no page for, in the language of the address: the
 * router shows it for a path it cannot match, and Cloudflare serves the prerendered /404 and
 * /zh/404 with the status 404. Once it runs it lists the pages the address may have meant.
 */
export const NotFound = () => {
  const path = useRouterState({ select: (state) => state.location.pathname });
  return (
    <LocaleProvider locale={localeOfPath(path)}>
      <Message />
    </LocaleProvider>
  );
};
