import { Code } from "@astryxdesign/core/Code";
import { Divider } from "@astryxdesign/core/Divider";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Markdown } from "@astryxdesign/core/Markdown";
import { Text } from "@astryxdesign/core/Text";
import { colorVars, spacingVars } from "@astryxdesign/core/theme/tokens.stylex";
import * as stylex from "@stylexjs/stylex";
import { Fragment } from "react";
import type { Field } from "../api/spec";
import { useT } from "../i18n/context";
import { apiText } from "../i18n/messages/api";

const styles = stylex.create({
  nested: {
    marginInlineStart: spacingVars["--spacing-2"],
    paddingInlineStart: spacingVars["--spacing-4"],
    borderInlineStartWidth: 1,
    borderInlineStartStyle: "solid",
    borderInlineStartColor: colorVars["--color-border"],
  },
});

const FieldRow = ({ field }: { field: Field }) => {
  const t = useT();
  const { locale } = t;
  return (
    <VStack gap={2}>
      <HStack gap={2} wrap="wrap" align="center">
        <Code>{field.name}</Code>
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
          <Markdown display="inline">{apiText(field.description, locale)}</Markdown>
        </Text>
      )}
      {field.values.length === 0 ? null : (
        <HStack gap={1} wrap="wrap" align="center">
          <Text type="supporting" color="secondary">
            {t("ref.oneOf")}
          </Text>
          {field.values.map((value) => (
            <Code key={value}>{value}</Code>
          ))}
        </HStack>
      )}
      {field.children.length === 0 ? null : (
        <VStack xstyle={styles.nested}>
          <FieldList fields={field.children} />
        </VStack>
      )}
    </VStack>
  );
};

/** The fields of a body, an answer or a query as rows: name, type, whether required, what it says. */
export const FieldList = ({ fields }: { fields: readonly Field[] }) => (
  <VStack gap={3}>
    {fields.map((field, index) => (
      <Fragment key={field.name}>
        {index === 0 ? null : <Divider />}
        <FieldRow field={field} />
      </Fragment>
    ))}
  </VStack>
);
