import type { ReactNode } from "react";
import "./globals.css";

export const metadata = {
  title: "The Human API",
  description: "Giving AI agents access to the physical world.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
