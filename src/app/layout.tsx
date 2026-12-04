import type { Metadata } from "next";
import { Be_Vietnam_Pro } from "next/font/google";
import "./globals.css";

const beVietnamPro = Be_Vietnam_Pro({
  variable: "--font-be-vietnam-pro",
  subsets: ["vietnamese", "latin"],
  weight: ["400", "500", "600", "700", "800", "900"],
});

export const metadata: Metadata = {
  title: "PhucLong 2.0 — Phúc Long Badminton · Giải Nội Bộ lần 2 năm 2026",
  description: "PhucLong 2.0 — Giải Nội Bộ Phúc Long Badminton lần 2 năm 2026 — thể thức Cuộc Đua 80 Điểm. Bốc thăm, lịch thi đấu, nhập điểm và xếp hạng trực tiếp.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="vi" className={`${beVietnamPro.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
