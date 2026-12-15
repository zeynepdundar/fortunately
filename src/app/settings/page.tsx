import type { Metadata } from "next";
import { SettingsForm } from "./settings-form";
import { Page } from "@/components/page";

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
      <SettingsForm />
    </Page>
  );
}
