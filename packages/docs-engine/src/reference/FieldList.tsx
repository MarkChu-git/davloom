import { Code } from "@astryxdesign/core/Code";
import { Divider } from "@astryxdesign/core/Divider";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Link } from "@astryxdesign/core/Link";
import { Markdown } from "@astryxdesign/core/Markdown";
import { Text } from "@astryxdesign/core/Text";
import { colorVars, radiusVars, spacingVars } from "@astryxdesign/core/theme/tokens.stylex";
import * as stylex from "@stylexjs/stylex";
import { Fragment } from "react";
import { useEngineT } from "../i18n/context";
import type { Field } from "../openapi";

const styles = stylex.create({
  nested: {
    marginInlineStart: spacingVars["--spacing-2"],
    paddingInlineStart: spacingVars["--spacing-4"],
    borderInlineStartWidth: 1,
    borderInlineStartStyle: "solid",
    borderInlineStartColor: colorVars["--color-border"],
  },
  // A row an address points to (`#body-name`) clears the top bar and stands out, as Fumadocs
  // highlights the property its link names.
  row: {
    scrollMarginTop: "5rem",
    borderRadius: radiusVars["--radius-inner"],
    backgroundColor: { default: null, ":target": colorVars["--color-background-muted"] },
    outlineStyle: { default: null, ":target": "solid" },
    outlineWidth: { default: null, ":target": 1 },
    outlineColor: { default: null, ":target": colorVars["--color-border"] },
    outlineOffset: { default: null, ":target": spacingVars["--spacing-1"] },
  },
  // A link to the row leads nowhere on paper.
  anchor: {
    textDecoration: "none",
    color: colorVars["--color-text-secondary"],
    // A style given here replaces the link's own `inline-flex`, so it is said again.
    display: { default: "inline-flex", "@media print": "none" },
  },
});

/**
 * A field's name as a part of an id: letters, digits, `_` and `.` as they are, any other character
 * (`-`, which joins the parts, and `~`, which starts an escape, included) as `~` and its code point
 * in six hex digits. Two names never give one part, and the names of the API, all letters and
 * digits, give the ids they always had.
 */
const idPart = (name: string): string =>
  Array.from(name, (char) =>
    /^[A-Za-z0-9_.]$/.test(char)
      ? char
      : `~${(char.codePointAt(0) ?? 0).toString(16).padStart(6, "0")}`,
  ).join("");

/** The id of a field's row: the list's own prefix and the names down to the field, joined by `-`. */
export const fieldId = (prefix: string, name: string): string => `${prefix}-${idPart(name)}`;

const FieldRow = ({
  field,
  id,
  describe,
}: {
  field: Field;
  id: string | undefined;
  describe: (text: string) => string;
}) => {
  const t = useEngineT();
  return (
    <VStack gap={2} id={id} xstyle={styles.row}>
      <HStack gap={2} wrap="wrap" align="center">
        <Code>{field.name}</Code>
        {id === undefined ? null : (
          <Link
            href={`#${id}`}
            label={t("ref.fieldLink", { name: field.name })}
            xstyle={styles.anchor}
          >
            #
          </Link>
        )}
        <Text type="supporting" color="secondary">
          {field.type}
        </Text>
        {field.required ? (
          <Text type="supporting" color="accent" weight="semibold">
            {t("ref.required")}
          </Text>
        ) : null}
      </HStack>
      {field.description === undefined ? null : (
        <Text color="secondary" display="block">
          <Markdown display="inline">{describe(field.description)}</Markdown>
        </Text>
      )}
      {field.values.length === 0 ? null : (
        <HStack gap={1} wrap="wrap" align="center">
          <Text type="supporting" color="secondary">
            {t("ref.oneOf")}
          </Text>
          {[...new Set(field.values)].map((value) => (
            <Code key={value}>{value}</Code>
          ))}
        </HStack>
      )}
      {field.children.length === 0 ? null : (
        <VStack xstyle={styles.nested}>
          <FieldList fields={field.children} idPrefix={id} describe={describe} />
        </VStack>
      )}
    </VStack>
  );
};

/**
 * The fields of a body, an answer or a query as rows: name, type, whether required, what it says.
 * With `idPrefix`, each row has an id of its own and a `#` link to it, so an address can point to
 * one field; without it the rows have neither. `describe` gives a description in the language of the
 * page; by default it is shown as the document has it.
 */
export const FieldList = ({
  fields,
  idPrefix,
  describe = (text) => text,
}: {
  fields: readonly Field[];
  idPrefix?: string | undefined;
  describe?: ((text: string) => string) | undefined;
}) => (
  <VStack gap={3}>
    {fields.map((field, index) => (
      <Fragment key={field.name}>
        {index === 0 ? null : <Divider />}
        <FieldRow
          field={field}
          id={idPrefix === undefined ? undefined : fieldId(idPrefix, field.name)}
          describe={describe}
        />
      </Fragment>
    ))}
  </VStack>
);
