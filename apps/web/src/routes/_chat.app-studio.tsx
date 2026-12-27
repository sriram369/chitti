import { createFileRoute } from "@tanstack/react-router";

import { AppStudioPage } from "../components/AppStudioPage";

export const Route = createFileRoute("/_chat/app-studio")({
  component: AppStudioPage,
});
