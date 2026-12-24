"use client";

import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

const ID = "acoes-da-pagina";

/** O lugar dos botões da tela na linha do título (`actions` do PageHeader), quando eles moram no componente da lista */
export function LugarDasAcoes() {
  return <div id={ID} className="contents" />;
}

/**
 * Os botões da tela, postos na linha do título da página (um portal: o estado continua no componente). Sem `noTopo` (a
 * mesma lista aberta em Configurações), ficam na barra dela, como estavam.
 */
export function AcoesDaPagina({ noTopo, className, children }: { noTopo?: boolean; className?: string; children: ReactNode }) {
  const [lugar, setLugar] = useState<HTMLElement | null>(null);
  useEffect(() => { if (noTopo) setLugar(document.getElementById(ID)); }, [noTopo]);
  if (!noTopo) return <div className={cn("flex flex-wrap sm:flex-nowrap gap-2 sm:ml-auto shrink-0 empty:hidden", className)}>{children}</div>;
  return lugar ? createPortal(children, lugar) : null;
}
