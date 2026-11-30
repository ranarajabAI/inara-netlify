import { createFileRoute } from "@tanstack/react-router";
import { InaraApp } from "@/components/inara/app";

export const Route = createFileRoute("/")({
  component: Home,
});

function Home() {
  return <InaraApp />;
}
