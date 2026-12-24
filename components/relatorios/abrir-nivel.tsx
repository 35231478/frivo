"use client";

import type { ReactNode } from "react";
import { ChevronDown, ChevronRight, ChevronsDownUp, ChevronsUpDown } from "lucide-react";

/** O nome de uma linha que abre as linhas de dentro: a seta ao lado do nome */
export function AbrirNivel({ aberto, nome, aoAlternar, children }: { aberto: boolean; nome: string; aoAlternar: () => void; children: ReactNode }) {
  const Seta = aberto ? ChevronDown : ChevronRight;
  return (
    <span className="inline-flex items-center gap-1.5 min-w-0">
      <button type="button" onClick={aoAlternar} aria-expanded={aberto} aria-label={`${aberto ? "Fechar" : "Abrir"} ${nome}`} data-abrir-nivel={nome}
        className="shrink-0 text-ink-muted hover:text-ink max-lg:-my-3 max-lg:py-3 max-lg:-ml-2 max-lg:pl-2"><Seta className="w-3.5 h-3.5" aria-hidden /></button>
      <span className="min-w-0">{children}</span>
    </span>
  );
}

/** Expandir ou Recolher todos os níveis, no computador (no celular, o botão é o da barra do quadro) */
export function BotaoNiveis({ algumAberto, expandir, recolher }: { algumAberto: boolean; expandir: () => void; recolher: () => void }) {
  const Icone = algumAberto ? ChevronsDownUp : ChevronsUpDown;
  return (
    <button type="button" onClick={algumAberto ? recolher : expandir} data-niveis={algumAberto ? "recolher" : "expandir"}
      className="max-lg:hidden print:hidden inline-flex items-center gap-1 text-xs text-ink-muted hover:text-ink"><Icone className="w-3.5 h-3.5" aria-hidden /> {algumAberto ? "Recolher" : "Expandir"}</button>
  );
}
