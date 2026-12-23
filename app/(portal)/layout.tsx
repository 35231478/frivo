import type { Metadata } from "next";
import { METADATA_NEUTRA } from "@/lib/publico/previa";

/** G5: o portal é do cliente: nada do Frivo na aba nem na prévia do link (a área logada põe a empresa) */
export const metadata: Metadata = { ...METADATA_NEUTRA, title: { default: "Portal do cliente", template: "%s" } };

export default function PortalRootLayout({ children }: { children: React.ReactNode }) {
  return <div className="tela-do-cliente min-h-screen bg-surface-page">{children}</div>;
}
