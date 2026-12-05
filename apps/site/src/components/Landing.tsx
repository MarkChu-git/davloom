import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { CodeBlock } from "@astryxdesign/core/CodeBlock";
import { Divider } from "@astryxdesign/core/Divider";
import { Grid } from "@astryxdesign/core/Grid";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Link } from "@astryxdesign/core/Link";
import { Text } from "@astryxdesign/core/Text";
import { colorVars, spacingVars } from "@astryxdesign/core/theme/tokens.stylex";
import * as stylex from "@stylexjs/stylex";
import { Suspense, useEffect, useState } from "react";
import {
  ArrowRight,
  Cloud,
  Container as ContainerIcon,
  LayoutDashboard,
  Globe,
  HardDrive,
  KeyRound,
  ShieldCheck,
  type LucideIcon,
} from "lucide-react";
import credentialsDark from "../assets/dashboard/credentials-dark.webp";
import credentialsDarkSmall from "../assets/dashboard/credentials-dark-1280.webp";
import credentialsLight from "../assets/dashboard/credentials-light.webp";
import credentialsLightSmall from "../assets/dashboard/credentials-light-1280.webp";
import filesDark from "../assets/dashboard/files-dark.webp";
import filesDarkSmall from "../assets/dashboard/files-dark-1280.webp";
import filesLight from "../assets/dashboard/files-light.webp";
import filesLightSmall from "../assets/dashboard/files-light-1280.webp";
import storageDark from "../assets/dashboard/storage-dark.webp";
import storageDarkSmall from "../assets/dashboard/storage-dark-1280.webp";
import storageLight from "../assets/dashboard/storage-light.webp";
import storageLightSmall from "../assets/dashboard/storage-light-1280.webp";
import { ShinyText } from "../effects/ShinyText";
import { SpotlightCard } from "../effects/SpotlightCard";
import { useT } from "../i18n/context";
import { RichText } from "../i18n/RichText";
import { phraseTag } from "../i18n/tags";
import { withLocale } from "../i18n/locale";
import type { MessageKey } from "../i18n/translate";
import { REPOSITORY_URL } from "../content/nav";
import { shell } from "../content/shell";
import { Container } from "./Container";
import { GithubMark } from "./GithubMark";
import { lazyOptional } from "./lazyOptional";
import { Screenshot } from "./Screenshot";

const DEPLOY_URL = `https://deploy.workers.cloudflare.com/?url=${REPOSITORY_URL}`;

const FADE_OUT = "linear-gradient(to bottom, black 55%, transparent)";
const DIM_BEHIND_COPY =
  "radial-gradient(ellipse 62% 60% at 50% 40%, rgba(0, 0, 0, 0.3), black 100%)";

const styles = stylex.create({
  glyph: { color: colorVars["--color-icon-accent"] },
  page: { position: "relative", isolation: "isolate" },
  backdrop: {
    position: "absolute",
    insetInline: 0,
    top: 0,
    height: "46rem",
    zIndex: -1,
    pointerEvents: "none",
    // Two masks, both applied: the light fades out toward the Dashboard, and they dim behind the
    // headline so the copy keeps its contrast.
    maskImage: `${FADE_OUT}, ${DIM_BEHIND_COPY}`,
    WebkitMaskImage: `${FADE_OUT}, ${DIM_BEHIND_COPY}`,
    maskComposite: "intersect",
    WebkitMaskComposite: "source-in",
  },
  // The badge is one line where the window allows and two where it does not, never wider than it.
  badge: {
    maxWidth: "100%",
    height: "auto",
    minHeight: "2rem",
    paddingBlock: spacingVars["--spacing-1"],
    whiteSpace: "normal",
    textAlign: "center",
    textWrap: "balance",
  },
  // The ghost buttons keep 12px of space on each side of their words: pulled out by that, the words
  // of the first start where the license text above does, and the last ends at the page's edge.
  footerLinks: { marginInline: `calc(${spacingVars["--spacing-3"]} * -1)` },
  stats: { paddingBlock: spacingVars["--spacing-6"] },
  // On a phone the words fill the first screen, and the Dashboard starts at its edge, a strip of it
  // showing: the page's first paint is the headline, and the picture is loaded behind it.
  copy: {
    justifyContent: "center",
    minHeight: { default: null, "@media (max-width: 47.99rem)": "calc(100svh - 11rem)" },
  },
  // Type that scales with the window, between what a 320px phone reads well and what a wide screen
  // can carry: a fixed size is right for one width and cramped or lost at the others. Each bound
  // is in rem, so a reader's own font size still counts.
  title: {
    fontSize: "clamp(1.75rem, 1.15rem + 3vw, 3.5rem)",
    lineHeight: 1.12,
    letterSpacing: "-0.025em",
  },
  lead: {
    fontSize: "clamp(1rem, 0.9rem + 0.45vw, 1.25rem)",
    lineHeight: 1.6,
    maxWidth: "38rem",
    textWrap: "pretty",
  },
  sectionTitle: {
    fontSize: "clamp(1.5rem, 1.2rem + 1.4vw, 2.125rem)",
    lineHeight: 1.2,
    letterSpacing: "-0.015em",
    // The capital's left side bearing, 0.07em, sets a title that far in from the text under it:
    // measured 2.8px at 34px. The title is pulled out by the same amount, so both start on one line.
    marginInlineStart: "-0.07em",
    textWrap: "balance",
  },
  statValue: {
    fontSize: "clamp(1.5rem, 1.05rem + 2.2vw, 2.5rem)",
    lineHeight: 1.1,
    letterSpacing: "-0.02em",
    whiteSpace: "nowrap",
  },
  // A column is as narrow as the window allows, so a phone gets one card per row instead of a
  // card wider than the screen.
  columns: (minimum: string) => ({
    gridTemplateColumns: `repeat(auto-fit, minmax(min(100%, ${minimum}), 1fr))`,
  }),
});

const FEATURES: readonly {
  readonly icon: LucideIcon;
  readonly id: "webdav" | "keys" | "storage" | "proven" | "free" | "dashboard";
}[] = [
  { icon: Globe, id: "webdav" },
  { icon: KeyRound, id: "keys" },
  { icon: HardDrive, id: "storage" },
  { icon: ShieldCheck, id: "proven" },
  { icon: Cloud, id: "free" },
  { icon: LayoutDashboard, id: "dashboard" },
];

const FeatureCard = ({ icon: Glyph, id: name }: (typeof FEATURES)[number]) => {
  const t = useT();
  return (
    <SpotlightCard>
      <VStack gap={3}>
        <Glyph size={22} aria-hidden {...stylex.props(styles.glyph)} />
        <Heading level={3}>{t(`landing.feature.${name}.title`)}</Heading>
        <Text color="secondary">{t(`landing.feature.${name}.text`)}</Text>
      </VStack>
    </SpotlightCard>
  );
};

const Hero = () => {
  const t = useT();
  const { locale } = t;
  return (
    <Container gap={8} paddingBlock={10} align="center">
      <VStack gap={5} align="center" maxWidth="48rem" xstyle={styles.copy}>
        <Button
          label={t("landing.badge")}
          variant="secondary"
          size="sm"
          href={withLocale("/docs/deployment/cloudflare", locale)}
          endContent={<ArrowRight size={14} aria-hidden />}
          xstyle={styles.badge}
        >
          <ShinyText>{t("landing.badge")}</ShinyText>
        </Button>
        <Heading
          level={1}
          type="display-2"
          justify="center"
          textWrap="balance"
          xstyle={styles.title}
        >
          <RichText text={t("landing.title")} tags={{ phrase: phraseTag }} />
        </Heading>
        <Text type="large" color="secondary" justify="center" display="block" xstyle={styles.lead}>
          {t("landing.lead")}
        </Text>
        <HStack gap={3} wrap="wrap" hAlign="center">
          <Button
            label={t("landing.getStarted")}
            variant="primary"
            size="lg"
            href={withLocale("/docs/quickstart", locale)}
            endContent={<ArrowRight size={18} aria-hidden />}
          />
          <Button
            label={t("landing.deploy")}
            variant="secondary"
            size="lg"
            href={DEPLOY_URL}
            target="_blank"
            rel="noopener noreferrer"
          />
        </HStack>
      </VStack>
      <VStack width="100%" maxWidth="64rem">
        <Screenshot
          light={filesLight}
          dark={filesDark}
          lightSmall={filesLightSmall}
          darkSmall={filesDarkSmall}
          sizes="(min-width: 67rem) 1024px, calc(100vw - 3rem)"
          alt={t("landing.filesAlt")}
          width={1280}
          height={720}
          first
        />
      </VStack>
    </Container>
  );
};

const STATS: readonly { readonly value: string; readonly label: MessageKey }[] = [
  { value: "RFC 4918", label: "landing.stat.rfc" },
  { value: "$0", label: "landing.stat.cost" },
  { value: "3", label: "landing.stat.backends" },
  { value: "AGPL-3.0", label: "landing.stat.license" },
];

const Stats = () => {
  const t = useT();
  return (
    <Container paddingBlock={4}>
      <Divider />
      <Grid gap={6} xstyle={[styles.stats, styles.columns("9rem")]}>
        {STATS.map((stat) => (
          <VStack key={stat.label} gap={1} align="center">
            <Text as="div" type="display-3" xstyle={styles.statValue}>
              {stat.value}
            </Text>
            <Text type="supporting" color="secondary" justify="center">
              {t(stat.label)}
            </Text>
          </VStack>
        ))}
      </Grid>
      <Divider />
    </Container>
  );
};

const Features = () => {
  const t = useT();
  return (
    <Container gap={6} paddingBlock={8}>
      <VStack gap={2}>
        <Heading level={2} xstyle={styles.sectionTitle}>
          {t("landing.features.title")}
        </Heading>
        <Text color="secondary">{t("landing.features.lead")}</Text>
      </VStack>
      <Grid gap={4} xstyle={styles.columns("18rem")}>
        {FEATURES.map((feature) => (
          <FeatureCard key={feature.id} {...feature} />
        ))}
      </Grid>
    </Container>
  );
};

const dockerCommands = (
  comment: string,
): string => `git clone https://github.com/MarkChu-git/davloom.git && cd davloom
${comment}
docker compose -f deploy/docker/compose.yaml up -d`;

const RCLONE = `rclone config create davloom webdav \\
  url=https://<host>/dav vendor=other user=davloom pass=$(rclone obscure <key>)
rclone ls davloom:`;

const Run = () => {
  const t = useT();
  const { locale } = t;
  return (
    <Container gap={6} paddingBlock={8}>
      <VStack gap={2}>
        <Heading level={2} xstyle={styles.sectionTitle}>
          {t("landing.run.title")}
        </Heading>
        <Text color="secondary">{t("landing.run.lead")}</Text>
      </VStack>
      <Grid gap={4} xstyle={styles.columns("23rem")}>
        <Card padding={5}>
          <VStack gap={4}>
            <HStack gap={2} align="center">
              <Cloud size={20} aria-hidden {...stylex.props(styles.glyph)} />
              <Heading level={3}>{t("landing.run.cloudflare")}</Heading>
            </HStack>
            <Text color="secondary">{t("landing.run.cloudflareText")}</Text>
            <HStack gap={3} wrap="wrap">
              <Button
                label={t("landing.deploy")}
                variant="primary"
                href={DEPLOY_URL}
                target="_blank"
                rel="noopener noreferrer"
              />
              <Button
                label={t("landing.run.guide")}
                variant="ghost"
                href={withLocale("/docs/deployment/cloudflare", locale)}
              />
            </HStack>
          </VStack>
        </Card>
        <Card padding={5}>
          <VStack gap={4}>
            <HStack gap={2} align="center">
              <ContainerIcon size={20} aria-hidden {...stylex.props(styles.glyph)} />
              <Heading level={3}>{t("landing.run.docker")}</Heading>
            </HStack>
            <CodeBlock
              code={dockerCommands(t("landing.run.dockerComment"))}
              language={shell}
              container="section"
            />
            <Link href={withLocale("/docs/deployment/docker", locale)}>
              {t("landing.run.dockerGuide")}
            </Link>
          </VStack>
        </Card>
      </Grid>
    </Container>
  );
};

const Dashboard = () => {
  const t = useT();
  return (
    <Container gap={6} paddingBlock={8}>
      <VStack gap={2}>
        <Heading level={2} xstyle={styles.sectionTitle}>
          {t("landing.dashboard.title")}
        </Heading>
        <Text color="secondary">{t("landing.dashboard.lead")}</Text>
      </VStack>
      <Grid gap={5} xstyle={styles.columns("21rem")}>
        <Screenshot
          light={credentialsLight}
          dark={credentialsDark}
          lightSmall={credentialsLightSmall}
          darkSmall={credentialsDarkSmall}
          sizes="(min-width: 48rem) 50vw, calc(100vw - 3rem)"
          alt={t("landing.dashboard.credentialsAlt")}
          width={1280}
          height={720}
        />
        <Screenshot
          light={storageLight}
          dark={storageDark}
          lightSmall={storageLightSmall}
          darkSmall={storageDarkSmall}
          sizes="(min-width: 48rem) 50vw, calc(100vw - 3rem)"
          alt={t("landing.dashboard.storageAlt")}
          width={1280}
          height={720}
        />
      </Grid>
    </Container>
  );
};

const Connect = () => {
  const t = useT();
  return (
    <Container gap={6} paddingBlock={8}>
      <VStack gap={2}>
        <Heading level={2} xstyle={styles.sectionTitle}>
          {t("landing.connect.title")}
        </Heading>
        <Text color="secondary">{t("landing.connect.lead")}</Text>
      </VStack>
      <CodeBlock code={RCLONE} language={shell} title="rclone" width="100%" />
      <HStack gap={3}>
        <Button
          label={t("landing.connect.button")}
          variant="secondary"
          href={withLocale("/docs/connect", t.locale)}
        />
      </HStack>
    </Container>
  );
};

const Footer = () => {
  const t = useT();
  return (
    <Container gap={4} paddingBlock={8}>
      <Divider />
      <HStack gap={4} wrap="wrap" hAlign="between" align="center">
        <Text type="supporting">{t("landing.footer.license")}</Text>
        <HStack gap={2} xstyle={styles.footerLinks}>
          <Button
            label={t("landing.footer.docs")}
            variant="ghost"
            size="sm"
            href={withLocale("/docs", t.locale)}
          />
          <Button
            label={t("github.label")}
            variant="ghost"
            size="sm"
            icon={<GithubMark />}
            href={REPOSITORY_URL}
            target="_blank"
            rel="noopener noreferrer"
          />
        </HStack>
      </HStack>
    </Container>
  );
};

// The light is WebGL, so it loads after the page is interactive and never delays its first paint.
// Cool white on the dark page, silver on the light one, where white light could not show.
const HeroLight = lazyOptional(() => import("../effects/HeroLight").then((m) => m.HeroLight));

/** Whether the page has been idle once, so decoration that costs script time can start. */
const useIdle = (): boolean => {
  const [isIdle, setIsIdle] = useState(false);
  useEffect(() => {
    const start = () => setIsIdle(true);
    if (typeof window.requestIdleCallback === "function") {
      const handle = window.requestIdleCallback(start, { timeout: 1500 });
      return () => window.cancelIdleCallback(handle);
    }
    const handle = window.setTimeout(start, 300);
    return () => window.clearTimeout(handle);
  }, []);
  return isIdle;
};

const Backdrop = () => {
  const isIdle = useIdle();
  return (
    <div aria-hidden="true" {...stylex.props(styles.backdrop)}>
      {isIdle ? (
        <Suspense fallback={null}>
          <HeroLight color="#f2f4ff" lightColor="#6b7385" reach={1.6} strength={1.5} />
        </Suspense>
      ) : null}
    </div>
  );
};

/** The landing page: what Davloom is, what it offers, and how to start. */
export const Landing = () => (
  <div {...stylex.props(styles.page)}>
    <Backdrop />
    <Hero />
    <Stats />
    <Features />
    <Run />
    <Dashboard />
    <Connect />
    <Footer />
  </div>
);
