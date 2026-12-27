import { createFileRoute } from "@tanstack/react-router";

import { AgentsHome } from "../components/agents/AgentsHome";

export const Route = createFileRoute("/_chat/agents")({
  component: AgentsHome,
});
