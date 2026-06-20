import type { Metadata } from "next";
import "./globals.css";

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
    <html lang="en" className="dark h-full">
      <body className="min-h-full bg-black text-zinc-50 antialiased">
        <div id="root" className="flex min-h-screen flex-col">
          {children}
        </div>
      </body>
    </html>
  );
}
