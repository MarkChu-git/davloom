import { SideNav, SideNavItem, SideNavSection } from "@astryxdesign/core/SideNav";
import { OPERATION_GROUPS, referencePath, type Operation } from "../api/spec";
import { DOC_GROUPS, docPath, type DocPage } from "../content/nav";
import { MethodToken } from "./MethodToken";

/** The sidebar of the documentation: every page, in groups, the current one selected. */
export const DocsSideNav = ({ current }: { current: DocPage | undefined }) => (
  <SideNav aria-label="Documentation">
    {DOC_GROUPS.map((group) => (
      <SideNavSection key={group.title} title={group.title}>
        {group.pages.map((page) => (
          <SideNavItem
            key={page.file}
            label={page.label}
            href={docPath(page)}
            isSelected={page.file === current?.file}
          />
        ))}
      </SideNavSection>
    ))}
  </SideNav>
);

/** The sidebar of the API reference: the overview, then every operation under its group. */
export const ReferenceSideNav = ({ current }: { current: Operation | undefined }) => (
  <SideNav aria-label="API reference">
    <SideNavItem label="Overview" href="/reference" isSelected={current === undefined} />
    {OPERATION_GROUPS.map((group) => (
      <SideNavSection key={group.title} title={group.title}>
        {group.operations.map((operation) => (
          <SideNavItem
            key={operation.id}
            label={operation.title}
            href={referencePath(operation)}
            isSelected={operation.id === current?.id}
            endContent={<MethodToken method={operation.method} />}
          />
        ))}
      </SideNavSection>
    ))}
  </SideNav>
);
