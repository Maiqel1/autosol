import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { HumanizerBadge } from "@/components/humanizer-badge";
import { LogoutButton } from "@/components/logout-button";
import "./globals.css";

export const metadata: Metadata = {
  title: "Study Tool",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-neutral-50 text-neutral-900 antialiased">
        <header className="border-b border-neutral-200 bg-white">
          <nav className="mx-auto flex max-w-4xl flex-wrap items-center gap-x-5 gap-y-1 px-4 py-3 text-sm sm:px-6">
            <Link href="/" className="font-semibold">
              Study Tool
            </Link>
            <Link href="/jobs/new" className="text-neutral-600 hover:text-neutral-900">
              New job
            </Link>
            <Link href="/kb" className="text-neutral-600 hover:text-neutral-900">
              Knowledge bases
            </Link>
            <span className="ml-auto flex items-center gap-4">
              <HumanizerBadge />
              <LogoutButton />
            </span>
          </nav>
        </header>
        {children}
      </body>
    </html>
  );
}
