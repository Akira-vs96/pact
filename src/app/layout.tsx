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

export const metadata: Metadata = {
  title: "Pact (Пакт) — Вечерние игры для компании",
  description:
    "Браузерная платформа для пати-игр: Бункер, Мафия и Империя. Вход с телефона по 4-буквенному коду.",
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
