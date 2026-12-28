import type { Metadata } from "next";
import "./globals.css";

const title = "Kinas militære aktivitet ved Taiwan | Strait Monitor";
const description =
  "Sammenlign Taiwans døgnrapporter med det historiske niveau før USA’s angreb på Cuba. Se flyvninger, flådefartøjer og udviklingen over syv døgn.";
export const metadata: Metadata = {
  title,
  description,
  icons: { icon: "/favicon.svg" },
  openGraph: {
    title,
    description,
    type: "website",
    locale: "da_DK",
    images: [
      {
        url: "https://taiwan-monitor-dd.doriansorian.chatgpt.site/preview.png",
        width: 1200,
        height: 630,
        alt: "Taiwanstrædet med historisk aktivitetskurve",
      },
    ],
  },
};
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="da">
      <body>{children}</body>
    </html>
  );
}
