import type { Metadata, Viewport } from "next";
import { Archivo } from "next/font/google";
import { DISCLAIMER, SITE_NAME } from "@/content/site";
import "lenis/dist/lenis.css";
import "./globals.css";

const wide = Archivo({
  subsets: ["latin"],
  axes: ["wdth"],
  variable: "--font-wide",
});

export const metadata: Metadata = {
  title: `${SITE_NAME} | Six cars in a 3D showroom`,
  description: DISCLAIMER,
};

export const viewport: Viewport = {
  themeColor: "#020713",
  colorScheme: "dark",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={wide.variable}>
      <body>{children}</body>
    </html>
  );
}
