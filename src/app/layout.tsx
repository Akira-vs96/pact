import type { Metadata, Viewport } from "next";
import { Unbounded, Manrope } from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "@/components/ThemeProvider";

const unbounded = Unbounded({
  subsets: ["cyrillic", "latin"],
  weight: ["500", "700", "800"],
  variable: "--font-unbounded",
});

const manrope = Manrope({
  subsets: ["cyrillic", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-manrope",
});

const SITE_TITLE = "Pact (Пакт) — Вечерние игры для компании";
const SITE_DESCRIPTION =
  "Браузерная платформа для пати-игр: Бункер, Мафия и Империя. Вход с телефона по 4-буквенному коду.";

export const metadata: Metadata = {
  metadataBase: new URL("https://pact-party-games.onrender.com"),
  title: SITE_TITLE,
  description: SITE_DESCRIPTION,
  icons: {
    icon: [
      { url: "/favicon.ico" },
      { url: "/icon.svg", type: "image/svg+xml" },
    ],
    apple: "/apple-touch-icon.png",
  },
  openGraph: {
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    url: "https://pact-party-games.onrender.com",
    siteName: "Pact (Пакт)",
    locale: "ru_RU",
    type: "website",
    images: [
      {
        url: "/og-image.png",
        width: 1200,
        height: 630,
        alt: "Pact — Вечерние игры для компании",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    images: ["/og-image.png"],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ru" data-theme="dark" suppressHydrationWarning>
      <body
        className={`${unbounded.variable} ${manrope.variable} min-h-screen antialiased`}
        data-game="hub"
      >
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
