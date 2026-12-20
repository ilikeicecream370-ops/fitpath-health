import type { Metadata } from "next";
import "./style.css";
export const metadata: Metadata = {
  title: "FitPath · 个人健康测评",
  description: "五步了解身体数据和目标趋势，支持中途保存与恢复。",
  robots: { index: false, follow: false },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
