import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Enterprise RAG System — Client Operations Dashboard",
  description:
    "Multi-tenant AI-powered Client Operations Dashboard with Advanced RAG Pipeline, secure document management, and intelligent search.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-surface text-white antialiased">
        {children}
      </body>
    </html>
  );
}
