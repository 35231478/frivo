"use client";

/**
 * A sombra na base de uma folha que rola (decisão do Edione, 23/12): enquanto há conteúdo para baixo, a base escurece;
 * no fim, some. Vai como último filho da folha (components/ui/modal, `data-corpo-janela`). Não pega toque nem ocupa
 * lugar: a base da janela tem 20 px de margem (p-5), por isso o -bottom-5.
 */
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/** Falta mais que a margem de baixo da janela para o fim da rolagem */
export function haConteudoAbaixo(e: { scrollHeight: number; scrollTop: number; clientHeight: number }, margem = 24): boolean {
  return e.scrollHeight - e.scrollTop - e.clientHeight > margem;
}

export function SombraRolagem() {
  const ref = useRef<HTMLDivElement>(null);
  const [visivel, setVisivel] = useState(false);
  useEffect(() => {
    const area = ref.current?.closest<HTMLElement>("[data-corpo-janela]");
    if (!area) return;
    const medir = () => setVisivel(haConteudoAbaixo(area));
    medir();
    area.addEventListener("scroll", medir, { passive: true });
    // O conteúdo cresce depois de aberto (resumo, materiais, teclado)
    const obs = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(medir);
    obs?.observe(area);
    for (const f of Array.from(area.children)) obs?.observe(f);
    return () => { area.removeEventListener("scroll", medir); obs?.disconnect(); };
  }, []);
  return (
    <div ref={ref} className="sticky -bottom-5 z-10 h-0 pointer-events-none" aria-hidden data-sombra-rolagem={visivel ? "visivel" : "fim"}>
      <div className={cn("absolute bottom-0 -inset-x-5 h-10 bg-gradient-to-t from-ink/25 to-transparent transition-opacity duration-150", visivel ? "opacity-100" : "opacity-0")} />
    </div>
  );
}
