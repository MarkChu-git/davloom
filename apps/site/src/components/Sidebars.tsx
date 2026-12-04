import { SideNavItem, SideNavSection } from "@astryxdesign/core/SideNav";
import { OPERATION_GROUPS, referencePath, type Operation } from "../api/spec";
import { DOC_GROUPS, docPath, type DocPage } from "../content/nav";
import { translator } from "../i18n/translate";
import type { Locale } from "../i18n/locale";
import { withLocale } from "../i18n/locale";
import { groupTitle, operationGroupTitle, operationText, pageText } from "../i18n/messages/content";
import { MethodToken } from "./MethodToken";

/** The sidebar of the documentation: every page, in groups, the current one selected. */
export const docsNavigation = (current: DocPage | undefined, locale: Locale) => ({
  label: translator(locale)("nav.documentation"),
  sections: (
    <>
      {DOC_GROUPS.map((group) => (
        <SideNavSection key={group.title} title={groupTitle(group.title, locale)}>
          {group.pages.map((page) => (
            <SideNavItem
              key={page.file}
              label={pageText(page, locale).label}
              href={docPath(page, locale)}
              isSelected={page.file === current?.file}
            />
          ))}
        </SideNavSection>
      ))}
    </>
  ),
});

/** The sidebar of the API reference: the overview, then every operation under its group. */
export const referenceNavigation = (current: Operation | undefined, locale: Locale) => {
  const t = translator(locale);
  return {
    label: t("nav.apiReference"),
    sections: (
      <>
        <SideNavItem
          label={t("nav.overview")}
          href={withLocale("/reference", locale)}
          isSelected={current === undefined}
        />
        {OPERATION_GROUPS.map((group) => (
          <SideNavSection key={group.title} title={operationGroupTitle(group.title, locale)}>
            {group.operations.map((operation) => (
              <SideNavItem
                key={operation.id}
                label={operationText(operation, locale).title}
                href={referencePath(operation, locale)}
                isSelected={operation.id === current?.id}
                endContent={<MethodToken method={operation.method} />}
              />
            ))}
          </SideNavSection>
        ))}
      </>
    ),
  };
};
