import { createFileRoute } from "@tanstack/react-router";
import { Landing } from "../components/Landing";
import { SiteShell } from "../components/SiteShell";

const Home = () => (
  <SiteShell withSidebar={false} section="home">
    <Landing />
  </SiteShell>
);

export const Route = createFileRoute("/")({ component: Home });
