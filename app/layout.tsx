import type { Metadata } from "next";
import localFont from "next/font/local";
import { HavenDatePickers } from "@/components/ui/haven-date-pickers";
import "./globals.css";
import "./guest-booking.css";
import "./responsive.css";
import "@/components/ui/Modal.css";
import "@/components/ui/popups.css";
import "@/components/ui/haven-select.css";
import "@/components/ui/haven-data-controls.css";
import "@/components/booking/room-details.css";
import "./design-tokens.css";
import "./ui-primitives.css";
import "@/components/auth/key-walk.css";











// Smaller Latin copies for the browser. The TTF originals stay for the PDF documents.
const inter = localFont({ src: "./fonts/Inter-Variable.woff2", weight: "100 900", display: "swap", variable: "--font-sans", adjustFontFallback: "Arial" });
const playfair = localFont({ src: "./fonts/HavenDisplay-Variable.woff2", weight: "400 900", display: "swap", variable: "--font-display", adjustFontFallback: "Times New Roman" });

export const metadata: Metadata = { title: "Haven Hotel Management", description: "Thoughtful stays, seamlessly managed.", icons: { icon: "/haven-logo-small.png", apple: "/haven-logo-small.png" } };
export const viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  viewportFit: "cover" as const,
};

// Runs before first paint so the default light theme (and a saved one) never flashes
// the dark base palette. Key and rule must match lib/theme.ts: only a stored 'dark'
// paints dark — every other value (missing, junk, legacy 'system') is light.
const themeScript = `(function(){try{if(localStorage.getItem('haven-dashboard-theme')!=='dark')document.documentElement.classList.add('theme-light')}catch(e){}})()`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en" suppressHydrationWarning>
    <body className={`${inter.variable} ${playfair.variable}`}>
      {/* Raw markup, not a React <script>: React never executes scripts it renders
          on the client, so it warns whenever it renders one. Inside
          dangerouslySetInnerHTML there is no script fiber — the HTML parser runs
          it while parsing <body>, still before first paint. */}
      <div hidden dangerouslySetInnerHTML={{ __html: `<script>${themeScript}</script>` }} />
      {children}
      <HavenDatePickers />
    </body>
  </html>;
}
