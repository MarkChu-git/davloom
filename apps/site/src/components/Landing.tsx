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
import { lazy, Suspense, useEffect, useState } from "react";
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
import credentialsLight from "../assets/dashboard/credentials-light.webp";
import filesDark from "../assets/dashboard/files-dark.webp";
import filesLight from "../assets/dashboard/files-light.webp";
import storageDark from "../assets/dashboard/storage-dark.webp";
import storageLight from "../assets/dashboard/storage-light.webp";
import { ShinyText } from "../effects/ShinyText";
import { SpotlightCard } from "../effects/SpotlightCard";
import { REPOSITORY_URL } from "../content/nav";
import { shell } from "../content/shell";
import { Container } from "./Container";
import { GithubMark } from "./GithubMark";
import { Screenshot } from "./Screenshot";

export const DEPLOY_URL = `https://deploy.workers.cloudflare.com/?url=${REPOSITORY_URL}`;

const FADE_OUT = "linear-gradient(to bottom, black 55%, transparent)";
const DIM_BEHIND_COPY =
  "radial-gradient(ellipse 62% 60% at 50% 40%, rgba(0, 0, 0, 0.1), black 100%)";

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
    // Two masks, both applied: the rays fade out toward the Dashboard, and they dim behind the
    // headline so the copy keeps its contrast.
    maskImage: `${FADE_OUT}, ${DIM_BEHIND_COPY}`,
    WebkitMaskImage: `${FADE_OUT}, ${DIM_BEHIND_COPY}`,
    maskComposite: "intersect",
    WebkitMaskComposite: "source-in",
  },
  stats: { paddingBlock: spacingVars["--spacing-6"] },
});

const FEATURES: readonly {
  readonly icon: LucideIcon;
  readonly title: string;
  readonly text: string;
}[] = [
  {
    icon: Globe,
    title: "WebDAV Class 1 and 2",
    text: "Every RFC 4918 method, LOCK and UNLOCK included. Finder, Windows Explorer and rclone mount it read-write, and it passes every litmus suite.",
  },
  {
    icon: KeyRound,
    title: "API Keys for clients",
    text: "Each key is Read Only or Read / Write, may expire, and may be limited to some Mounts or folders. The administrator's password never works over WebDAV.",
  },
  {
    icon: HardDrive,
    title: "Storage backends",
    text: "Cloudflare Durable Objects (the free default), Cloudflare R2, or any S3-compatible store. A Mount publishes a backend, or a folder in one, at /dav/<mount>/.",
  },
  {
    icon: ShieldCheck,
    title: "Proven decisions",
    text: "The rules that decide an outcome without I/O are written in Bend 2 and proven. The code that runs is compiled from the code that was proven.",
  },
  {
    icon: Cloud,
    title: "Free on Cloudflare Workers",
    text: "Runs on the Workers Free plan with no payment method. One button creates the Worker, its D1 database and its Durable Objects in your account.",
  },
  {
    icon: LayoutDashboard,
    title: "A careful Dashboard",
    text: "English and Simplified Chinese, light and dark mode, from a phone to a wide screen. Two-step verification and passkeys, and a fresh check before anything that destroys data.",
  },
];

const FeatureCard = ({ icon: Glyph, title, text }: (typeof FEATURES)[number]) => (
  <SpotlightCard>
    <VStack gap={3}>
      <Glyph size={22} aria-hidden {...stylex.props(styles.glyph)} />
      <Heading level={3}>{title}</Heading>
      <Text color="secondary">{text}</Text>
    </VStack>
  </SpotlightCard>
);

const Hero = () => (
  <Container gap={8} paddingBlock={10} align="center">
    <VStack gap={5} align="center" maxWidth="48rem">
      <Button
        label="Runs on the Cloudflare Workers Free plan"
        variant="secondary"
        size="sm"
        href="/docs/deployment/cloudflare"
        endContent={<ArrowRight size={14} aria-hidden />}
      >
        <ShinyText>Runs on the Cloudflare Workers Free plan</ShinyText>
      </Button>
      <Heading level={1} type="display-2" justify="center" textWrap="balance">
        Your own WebDAV drive, free on Cloudflare Workers
      </Heading>
      <Text type="large" color="secondary" justify="center" display="block" textWrap="balance">
        Davloom is an open-source WebDAV storage server with a web Dashboard. Deploy it with one
        button, or self-host it with Docker, and mount it in Finder, Windows Explorer or rclone.
      </Text>
      <HStack gap={3} wrap="wrap" hAlign="center">
        <Button
          label="Get started"
          variant="primary"
          size="lg"
          href="/docs/quickstart"
          endContent={<ArrowRight size={18} aria-hidden />}
        />
        <Button
          label="Deploy to Cloudflare"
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
        alt="The Files page of the Davloom Dashboard, listing the folders and files of a Mount"
        width={1280}
        height={720}
      />
    </VStack>
  </Container>
);

const STATS: readonly { readonly value: string; readonly label: string }[] = [
  { value: "RFC 4918", label: "WebDAV Class 1 and 2" },
  { value: "$0", label: "on Cloudflare Workers Free" },
  { value: "3", label: "kinds of storage backend" },
  { value: "AGPL-3.0", label: "open source, self-hostable" },
];

const Stats = () => (
  <Container paddingBlock={4}>
    <Divider />
    <Grid columns={{ minWidth: 160, repeat: "fit" }} gap={6} xstyle={styles.stats}>
      {STATS.map((stat) => (
        <VStack key={stat.label} gap={1} align="center">
          <Heading level={3} type="display-3">
            {stat.value}
          </Heading>
          <Text type="supporting" color="secondary" justify="center">
            {stat.label}
          </Text>
        </VStack>
      ))}
    </Grid>
    <Divider />
  </Container>
);

const Features = () => (
  <Container gap={6} paddingBlock={8}>
    <VStack gap={2}>
      <Heading level={2}>Everything a drive needs, nothing it does not</Heading>
      <Text color="secondary">
        A protocol engine that clients trust, keys you can scope, and storage you choose.
      </Text>
    </VStack>
    <Grid columns={{ minWidth: 300, repeat: "fit" }} gap={4}>
      {FEATURES.map((feature) => (
        <FeatureCard key={feature.title} {...feature} />
      ))}
    </Grid>
  </Container>
);

const DOCKER = `git clone https://github.com/MarkChu-git/davloom.git && cd davloom
# First write deploy/docker/.env and point Davloom at RustFS, as the Docker page shows.
docker compose -f deploy/docker/compose.yaml up -d`;

const RCLONE = `rclone config create davloom webdav \\
  url=https://<host>/dav vendor=other user=davloom pass=$(rclone obscure <key>)
rclone ls davloom:`;

const Run = () => (
  <Container gap={6} paddingBlock={8}>
    <VStack gap={2}>
      <Heading level={2}>Run it where you like</Heading>
      <Text color="secondary">
        The same Dashboard and the same WebDAV address, on Cloudflare or on a machine you control.
      </Text>
    </VStack>
    <Grid columns={{ minWidth: 380, repeat: "fit" }} gap={4}>
      <Card padding={5}>
        <VStack gap={4}>
          <HStack gap={2} align="center">
            <Cloud size={20} aria-hidden {...stylex.props(styles.glyph)} />
            <Heading level={3}>Cloudflare Workers Free</Heading>
          </HStack>
          <Text color="secondary">
            Select the button. Cloudflare copies the repository into your account, creates the
            Worker, its D1 database and its Durable Objects, asks for one secret, and deploys.
          </Text>
          <HStack gap={3} wrap="wrap">
            <Button
              label="Deploy to Cloudflare"
              variant="primary"
              href={DEPLOY_URL}
              target="_blank"
              rel="noopener noreferrer"
            />
            <Button label="Read the guide" variant="ghost" href="/docs/deployment/cloudflare" />
          </HStack>
        </VStack>
      </Card>
      <Card padding={5}>
        <VStack gap={4}>
          <HStack gap={2} align="center">
            <ContainerIcon size={20} aria-hidden {...stylex.props(styles.glyph)} />
            <Heading level={3}>Docker</Heading>
          </HStack>
          <CodeBlock
            code={DOCKER}
            language={shell}
            container="section"
            hasLanguageLabel={false}
            isWrapped
          />
          <Link href="/docs/deployment/docker">Docker guide</Link>
        </VStack>
      </Card>
    </Grid>
  </Container>
);

const Dashboard = () => (
  <Container gap={6} paddingBlock={8}>
    <VStack gap={2}>
      <Heading level={2}>Manage it from the browser</Heading>
      <Text color="secondary">
        Create keys with their own access and scope, and publish storage backends as Mounts.
      </Text>
    </VStack>
    <Grid columns={{ minWidth: 340, repeat: "fit" }} gap={5}>
      <Screenshot
        light={credentialsLight}
        dark={credentialsDark}
        alt="The Credentials page: API Keys with their access, scope, expiry and status"
        width={1280}
        height={720}
      />
      <Screenshot
        light={storageLight}
        dark={storageDark}
        alt="The Storage and Mounts page: a Durable Objects backend, an S3-compatible backend and their Mounts"
        width={1280}
        height={720}
      />
    </Grid>
  </Container>
);

const Connect = () => (
  <Container gap={6} paddingBlock={8}>
    <VStack gap={2}>
      <Heading level={2}>Mount it anywhere WebDAV works</Heading>
      <Text color="secondary">
        Create an API Key on Credentials, then use it as the password. The username can be anything.
      </Text>
    </VStack>
    <CodeBlock code={RCLONE} language={shell} title="rclone" width="100%" />
    <HStack gap={3}>
      <Button label="Connect a client" variant="secondary" href="/docs/connect" />
    </HStack>
  </Container>
);

const Footer = () => (
  <Container gap={4} paddingBlock={8}>
    <Divider />
    <HStack gap={4} wrap="wrap" hAlign="between" align="center">
      <Text type="supporting">
        Davloom is open source under the GNU Affero General Public License, version 3 only.
      </Text>
      <HStack gap={2}>
        <Button label="Documentation" variant="ghost" size="sm" href="/docs" />
        <Button
          label="GitHub"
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

/** The landing page: what Davloom is, what it offers, and how to start. */
// The rays are WebGL, so they load after the page is interactive and never delay its first paint.
// Cool white on the dark page, a soft blue on the light one, where white light could not show.
const LightRays = lazy(() =>
  import("../effects/LightRays").then((module) => ({ default: module.LightRays })),
);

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
          <LightRays
            raysColor="#f2f4ff"
            lightColor="#4068d9"
            lightMode="auto"
            rayLength={1.6}
            intensity={1.5}
            raySharpness={0.75}
            rayDensity={1.8}
            lightSpread={0.6}
            glow={0.35}
            haze={0.15}
          />
        </Suspense>
      ) : null}
    </div>
  );
};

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
