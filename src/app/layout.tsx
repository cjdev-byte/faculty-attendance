import type { Metadata } from "next";
import { Inter, Geist_Mono } from "next/font/google";
import "./globals.css";
import { FormValidation } from "./(app)/FormValidation";
import { Toaster } from "sonner";
import logo2 from "@/app/logo/logo2.png";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Faculty Attendance and Time Log System",
  description: "Ramon Magsaysay Memorial Colleges — Faculty Attendance and Time Log System",
  icons: {
    icon: logo2.src,
    shortcut: logo2.src,
    apple: logo2.src,
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${geistMono.variable}`}>
      <body className="min-h-screen antialiased">
        <FormValidation />
        {children}
        <Toaster
          position="bottom-right"
          duration={4000}
          closeButton
          toastOptions={{
            // Unstyled here so the institutional navy palette is the only source
            // of toast visuals, instead of Sonner's default light/richColors theme.
            unstyled: true,
            classNames: {
              toast:
                "no-print flex w-[min(92vw,22rem)] items-start gap-2.5 rounded-lg border border-navy-2 bg-navy-deep px-4 py-3 text-sm text-white shadow-lg",
              title: "font-medium leading-5",
              description: "text-xs text-slate-300",
              icon: "mt-0.5 shrink-0 text-white [&_svg]:h-4 [&_svg]:w-4",
              closeButton:
                "ml-2 shrink-0 rounded p-0.5 text-slate-300 hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white",
            },
          }}
        />
      </body>
    </html>
  );
}
