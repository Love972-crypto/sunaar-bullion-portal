import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import "./globals.css";

const title = "Sunaar Bullion Control — Sandbox";
const description =
  "A role-aware sandbox operations portal for 999 fine-gold rates, bookings, payments, delivery, reconciliation and audit.";

function safeOrigin(host: string | null, forwardedProtocol: string | null): URL {
  const fallback = new URL("http://localhost:3001");
  if (!host || !/^[a-z0-9.-]+(?::\d+)?$/i.test(host)) return fallback;

  const protocol = forwardedProtocol === "http" || host.includes("localhost")
    ? "http"
    : "https";
  try {
    return new URL(`${protocol}://${host}`);
  } catch {
    return fallback;
  }
}

export async function generateMetadata(): Promise<Metadata> {
  const requestHeaders = await headers();
  const origin = safeOrigin(
    requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host"),
    requestHeaders.get("x-forwarded-proto"),
  );
  const socialImage = new URL("/og.png", origin).toString();

  return {
    metadataBase: origin,
    title,
    description,
    applicationName: "Sunaar Bullion Desk",
    keywords: ["bullion rate booking", "999 fine gold", "vendor portal", "Sunaar"],
    icons: { icon: "/favicon.png", shortcut: "/favicon.png", apple: "/favicon.png" },
    robots: { index: false, follow: false, nocache: true },
    openGraph: {
      type: "website",
      locale: "en_IN",
      url: origin,
      siteName: "Sunaar Bullion Desk",
      title,
      description,
      images: [{ url: socialImage, width: 1200, height: 630, alt: "Sunaar Bullion Desk — 999 gold rate booking" }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [socialImage],
    },
  };
}

export const viewport: Viewport = {
  colorScheme: "dark",
  themeColor: "#0a0b0d",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en-IN">
      <body>{children}</body>
    </html>
  );
}
