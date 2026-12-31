import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Plus_Jakarta_Sans } from "next/font/google";
import { ClientBootProvider } from "../components/ClientBootProvider";
import "./globals.css";

const bricolage = Bricolage_Grotesque({
  subsets: ["latin"],
  weight: ["600", "700", "800"],
  variable: "--font-bricolage",
});

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-jakarta",
});

export const metadata: Metadata = {
  title: "KRYPT — End-to-End Encrypted Messenger",
  description:
    "Zero-knowledge encrypted chat with X3DH Double Ratchet, Sender Keys groups, encrypted voice notes, QR friend links, and WebRTC calls.",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: "/icon-light.png",
    apple: "/icon-light.png",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover",
  themeColor: "#630ed4",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      data-theme="light"
      className={`${bricolage.variable} ${jakarta.variable}`}
      suppressHydrationWarning
    >
      <body>
        <ClientBootProvider>{children}</ClientBootProvider>
      </body>
    </html>
  );
}
