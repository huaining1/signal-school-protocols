import type { Metadata } from "next";
import "./globals.css";

const configuredSiteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
const baseUrl = new URL(configuredSiteUrl.endsWith("/") ? configuredSiteUrl : `${configuredSiteUrl}/`);
const imageUrl = new URL("og.png", baseUrl).toString();
const faviconUrl = new URL("favicon.svg", baseUrl).toString();

export const metadata: Metadata = {
  metadataBase: baseUrl,
  title: "信号小课堂｜从零看懂常用通信协议",
  description: "用清晰、可交互的时序图学习 UART、I²C、SPI、CAN、RS-232 与 RS-485。面向零基础，逐位拆解每一种协议。",
  icons: {
    icon: faviconUrl,
    shortcut: faviconUrl,
  },
  openGraph: {
    title: "信号小课堂｜从零看懂常用通信协议",
    description: "不背缩写，先看波形。零基础学习 UART、I²C、SPI、CAN、RS-232 与 RS-485。",
    type: "website",
    locale: "zh_CN",
    url: baseUrl.toString(),
    images: [{ url: imageUrl, width: 1536, height: 1024, alt: "信号小课堂通信协议学习网站" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "信号小课堂｜从零看懂常用通信协议",
    description: "用可交互时序图学习常用通信协议。",
    images: [imageUrl],
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
