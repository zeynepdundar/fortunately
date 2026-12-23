import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { McpCard } from "./mcp-card";
import { SettingsForm } from "./settings-form";
import { Page } from "@/components/page";
import { isOllamaEnabled } from "@/lib/ai/provider";

export const metadata: Metadata = { title: "Settings — Fortunately" };

export default function SettingsPage() {
  return (
    <Page width="form">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
          Fortunately runs on your own API key. Pick a provider and a model.
        </p>
      </div>
      <Suspense
        fallback={
          <div className="h-72 animate-pulse rounded-lg bg-neutral-100 dark:bg-neutral-900" />
        }
      >
        <SettingsLoader />
      </Suspense>
      <Suspense>
        <McpLoader />
      </Suspense>
    </Page>
  );
}

async function SettingsLoader() {
  // Per request: Docker sets OLLAMA_BASE_URL at run time, not at build time.
  await connection();
  return <SettingsForm ollamaEnabled={isOllamaEnabled()} />;
}

async function McpLoader() {
  // Per request: the workspace comes from the visitor's cookie.
  await connection();
  return <McpCard />;
}
