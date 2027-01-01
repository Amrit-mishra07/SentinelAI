import type { Metadata } from "next";
import { ToastProvider } from "../components/ui/ToastProvider";
import { AppShell } from "../components/layout/AppShell";
import { ErrorBoundary } from "../components/ui/ErrorBoundary";
import { ThemeProvider } from "../components/ui/ThemeProvider";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    template: '%s | SentinelAI',
    default: 'SentinelAI — AI-Powered Security Code Review',
  },
  description: 'Secure your code at the speed of thought. SentinelAI automatically scans your repositories, identifies critical vulnerabilities, and generates AI-powered patches with a configured AI provider.',
  keywords: ['security', 'code review', 'ai', 'vulnerability scanner', 'devsecops'],
  robots: {
    index: false,
    follow: false,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased min-h-screen bg-sentinel-base text-sentinel-text-primary">
        <ThemeProvider>
          <ToastProvider>
            <ErrorBoundary>
              <AppShell>
                {children}
              </AppShell>
            </ErrorBoundary>
          </ToastProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
