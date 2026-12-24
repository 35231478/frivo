import type { Viewport } from "next";

/** O cliente amplia a página com os dedos (letra pequena de um documento); no resto do sistema o zoom segue travado */
export const viewport: Viewport = { maximumScale: 5, userScalable: true };

export default function PublicoLayout({ children }: { children: React.ReactNode }) {
  // Na impressão: fundo branco e sem altura mínima (min-h-screen esticava a última página com fundo cinza)
  return <div className="tela-do-cliente min-h-screen bg-surface-page print:min-h-0 print:bg-white">{children}</div>;
}
