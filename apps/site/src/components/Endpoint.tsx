import { DocsOperation } from "@davloom/docs-engine/reference";
import { COOKIE_NAMES, referenceHost } from "../api/host";
import { referencePath, type Operation } from "../api/spec";
import { errorCodesHref } from "../content/docs";
import { useT } from "../i18n/context";
import { withLocale } from "../i18n/locale";
import { RichText } from "../i18n/RichText";
import { codeTag, linkTo } from "../i18n/tags";
import { SITE_URL } from "../identity";
import { referenceNavigation } from "./Sidebars";
import { SiteShell } from "./SiteShell";

/** One operation of the API, drawn by the engine, with what this site says of signing in. */
export const Endpoint = ({ operation }: { operation: Operation }) => {
  const t = useT();
  const { locale } = t;
  const { isPublic } = operation;
  return (
    <SiteShell navigation={referenceNavigation(operation, locale)} section="reference">
      <DocsOperation
        host={referenceHost(locale)}
        operation={operation}
        // The page itself is what an assistant is asked to read: an operation has no Markdown file.
        pageUrl={`${SITE_URL}${referencePath(operation, locale)}`}
        access={
          isPublic ? (
            t("ref.public")
          ) : (
            <RichText
              text={[t("ref.session", COOKIE_NAMES), t("ref.sessionMore")].join(
                locale === "en" ? " " : "",
              )}
              tags={{
                code: codeTag,
                link: linkTo(`${withLocale("/reference", locale)}#authentication`),
              }}
            />
          )
        }
        requestNote={
          <RichText
            text={isPublic ? t("ref.requestNotePublic") : t("ref.requestNote", COOKIE_NAMES)}
            tags={{ code: codeTag }}
          />
        }
        responsesNote={
          <RichText
            text={t("ref.refusal")}
            tags={{ code: codeTag, link: linkTo(errorCodesHref(locale)) }}
          />
        }
      />
    </SiteShell>
  );
};
