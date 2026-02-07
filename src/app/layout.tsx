import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Image Scraper Dashboard",
  description: "Discover, download, and store high-resolution images from any website",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="antialiased bg-black font-sans">
        {children}
      </body>
    </html>
  );
}
