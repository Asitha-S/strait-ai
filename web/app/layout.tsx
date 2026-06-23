import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { cn } from "@/lib/utils";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono-data",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Strait AI",
  description: "Parking-induced congestion intelligence for Bengaluru",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning className={cn("dark", "h-full", inter.variable, jetbrainsMono.variable, "font-sans")}>
      <body suppressHydrationWarning className="min-h-full bg-slate-0 text-text-primary antialiased font-sans">
        <div id="root" className="flex min-h-screen flex-col">
          {children}
        </div>
      </body>
    </html>
  );
}
