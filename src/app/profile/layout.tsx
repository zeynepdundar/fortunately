import type { ReactNode } from "react";
import { ProfileTabs } from "./profile-tabs";
import { Page } from "@/components/page";

export default function ProfileLayout({ children }: { children: ReactNode }) {
  return (
    <Page width="form">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Profile</h1>
        <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
          Who you are and how postings should be judged. Nothing here calls a
          model.
        </p>
      </div>
      <ProfileTabs />
      {children}
    </Page>
  );
}
