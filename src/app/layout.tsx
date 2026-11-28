import type { Metadata } from "next";
import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import { SiteHeader } from "@/components/site-header";
import { Providers } from "./providers";
import "./globals.css";

const SITE_URL = process.env.VERCEL_PROJECT_PRODUCTION_URL
  ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
  : "http://localhost:3000";

const DESCRIPTION =
  "Turn every 'Unfortunately' into a 'Fortunately'. Open-source AI job-fit copilot: every requirement matched to your CV, with the line that proves it.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "Fortunately — AI job-fit copilot",
  description: DESCRIPTION,
  openGraph: {
    type: "website",
    siteName: "Fortunately",
    title: "Fortunately — AI job-fit copilot",
    description: DESCRIPTION,
  },
  twitter: { card: "summary_large_image" },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${GeistSans.variable} ${GeistMono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">
        <Providers>
          <SiteHeader />
          {children}
        </Providers>
      </body>
    </html>
  );
}
