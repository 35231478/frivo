"use client";

/**
 * G10 (teste de campo 19/12, OS-4479): os ícones da barra fina da OS ganham um rótulo curto embaixo ("Enviado",
 * "Câmera", "Mais", "Chat"), como a barra de baixo do app (11 px). A barra que pede rótulos (BarraInterna com
 * `rotulos`) avisa os ícones por este contexto: a sincronização e a localização (da casca) e as ações da OS (câmera,
 * "Mais ações", chat) mostram o rótulo; nas outras telas, só o ícone, como antes. O nome inteiro continua no
 * aria-label de cada ícone.
 */
import { createContext, useContext } from "react";
import { cn } from "@/lib/utils";

const RotulosNaBarra = createContext(false);
export const ProvedorRotulosNaBarra = RotulosNaBarra.Provider;
/** A barra em volta pede o rótulo embaixo do ícone? */
export const useRotulosNaBarra = () => useContext(RotulosNaBarra);

/** O ícone com rótulo: um em cima do outro (o toque continua com 44 px de largura, no mínimo) */
export const COM_ROTULO = "flex-col gap-0.5 w-auto px-0.5";

/** O rótulo curto embaixo do ícone (o leitor de tela lê o aria-label do botão, não este texto) */
export function RotuloDaBarra({ texto, className }: { texto: string; className?: string }) {
  if (!useRotulosNaBarra()) return null;
  return <span className={cn("text-[11px] leading-none font-semibold whitespace-nowrap", className)} aria-hidden data-rotulo-barra>{texto}</span>;
}
