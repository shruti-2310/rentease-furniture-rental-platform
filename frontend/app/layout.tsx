import type { Metadata } from "next";
import { Fraunces, Geist, Geist_Mono } from "next/font/google";
import { Providers } from "@/components/providers";
import "./globals.css";

const body = Geist({ variable: "--font-body", subsets: ["latin"] });
const display = Fraunces({ variable: "--font-display", subsets: ["latin"], axes: ["opsz"] });
const mono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

const description =
  "Rent premium furniture and appliances with flexible monthly plans. Move in, live comfortably, and return whenever you're ready.";

/** Absolute base for link-preview image URLs: the production domain on Vercel, else APP_URL or localhost. */
const siteUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : (process.env.APP_URL ?? "http://localhost:3000");

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: "RentEase – Rent Smart. Live Better.", template: "%s · RentEase" },
  description,
  applicationName: "RentEase",
  openGraph: { type: "website", siteName: "RentEase", title: "RentEase – Rent Smart. Live Better.", description, locale: "en_IN" },
  twitter: { card: "summary_large_image", title: "RentEase – Rent Smart. Live Better.", description },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" suppressHydrationWarning className={`${body.variable} ${display.variable} ${mono.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
