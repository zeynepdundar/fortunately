import type { ReactNode } from "react";
import { ProfileTabs } from "./profile-tabs";
import { Page, PageHeader } from "@/components/page";

export default function ProfileLayout({ children }: { children: ReactNode }) {
  return (
    <Page>
      <PageHeader
        title="Profile"
        description="Who you are and how postings should be judged. Nothing here calls a model."
      />
      <ProfileTabs />
      {children}
    </Page>
  );
}
