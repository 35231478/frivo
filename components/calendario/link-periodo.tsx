"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type ComponentProps } from "react";
import { CalendarSearch } from "lucide-react";
import { InputData } from "@/components/ui/input-data";
import { hrefComFiltros } from "@/lib/calendario/filtros";

/**
 * CAL-01: link de período ou de visão do calendário que leva os filtros escolhidos agora.
 * Os filtros mudam a URL sem recarregar a tela; o link lê a URL atual na hora de montar o destino.
 */
export function LinkPeriodo({ href, ...resto }: Omit<ComponentProps<typeof Link>, "href"> & { href: string }) {
  const sp = useSearchParams();
  return <Link href={hrefComFiltros(href, new URLSearchParams(sp.toString()))} {...resto} />;
}

/** Vai direto a uma data, na visão que está aberta (o minicalendário do Field), com os filtros de agora */
export function IrParaData({ dia }: { /** O dia de referência da tela, AAAA-MM-DD */ dia: string }) {
  const sp = useSearchParams();
  const router = useRouter();
  const [aberto, setAberto] = useState(false);
  const caixa = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!aberto) return;
    caixa.current?.querySelector("input")?.focus();
    const fora = (e: PointerEvent) => { if (!caixa.current?.contains(e.target as Node)) setAberto(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setAberto(false); };
    document.addEventListener("pointerdown", fora);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", fora); document.removeEventListener("keydown", esc); };
  }, [aberto]);
  const ir = (iso: string) => {
    const [ano, mes, d] = iso.split("-").map(Number);
    if (!d || ano < 2000 || iso === dia) return;
    const p = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries({ ano, mes, dia: d })) p.set(k, String(v));
    setAberto(false);
    router.push(`?${p}`);
  };
  return (
    <span ref={caixa} className="relative inline-flex">
      <button type="button" aria-label="Ir para a data" title="Ir para a data" aria-expanded={aberto} data-ir-para-data onClick={() => setAberto((a) => !a)}
        className="p-1.5 rounded-lg border border-surface-border hover:bg-surface-alt"><CalendarSearch className="w-4 h-4" aria-hidden /></button>
      {aberto && (
        <span className="absolute right-0 sm:left-0 sm:right-auto top-full z-40 mt-1 rounded-lg border border-surface-border bg-white p-2 shadow-lg">
          <InputData value={dia} onChange={ir} aria-label="Data" className="w-40" />
        </span>
      )}
    </span>
  );
}
