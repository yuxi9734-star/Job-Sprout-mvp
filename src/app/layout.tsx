import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "职芽-智能选岗",
  description: "从真实岗位来源出发，核对简历证据，生成可执行的简历修改草稿。",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // Browser translation extensions can add a class to <html> before React hydrates.
  return <html lang="zh-CN" suppressHydrationWarning><body>{children}</body></html>;
}
