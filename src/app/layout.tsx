import type { Metadata } from "next";
import { AuthProvider } from "@/components/auth/AuthContext";
import "./globals.css";

export const metadata: Metadata = {
  title: "ECOUNT ERP Clone — Hệ thống ERP nội bộ 7 phân hệ",
  description:
    "Web app ERP nội bộ phong cách ECOUNT với Next.js, TypeScript, Tailwind CSS, TanStack Table, SheetJS và Supabase.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi">
      <body className="overflow-hidden font-sans tabular-nums">
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
