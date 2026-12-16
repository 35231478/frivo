"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { FILTROS_RETORNOS, LABEL_FILTRO_RETORNOS, URL_RETORNOS_PREVISTOS, type FiltroRetornos } from "@/lib/retornos/regras";

/** O endereço da lista com o filtro e a busca (o filtro de fábrica não vai na URL) */
const urlDaLista = (filtro: FiltroRetornos, busca: string) => {
  const p = new URLSearchParams();
  if (filtro !== "aConfirmar") p.set("filtro", filtro);
  if (busca.trim()) p.set("busca", busca.trim());
  const q = p.toString();
  return q ? `${URL_RETORNOS_PREVISTOS}?${q}` : URL_RETORNOS_PREVISTOS;
};

/** RETORNO PROGRAMADO, PR 4: a busca por cliente ou local e o filtro de situação da lista "Retornos previstos" */
export function FiltroListaRetornos({ filtro, busca: inicial }: { filtro: FiltroRetornos; busca: string }) {
  const router = useRouter();
  const [busca, setBusca] = useState(inicial);
  const [pendente, iniciar] = useTransition();
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center" data-filtro-retornos aria-busy={pendente || undefined}>
      <form role="search" className="relative flex-1 min-w-0 sm:max-w-sm"
        onSubmit={(e) => { e.preventDefault(); iniciar(() => router.push(urlDaLista(filtro, busca))); }}>
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle" aria-hidden />
        <Input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} maxLength={100}
          placeholder="Pesquisar cliente ou local" aria-label="Pesquisar cliente ou local" className="pl-9" />
      </form>
      <nav aria-label="Situação" className="flex flex-wrap gap-1.5">
        {FILTROS_RETORNOS.map((f) => (
          <Link key={f} href={urlDaLista(f, inicial)} aria-current={f === filtro ? "page" : undefined} data-filtro={f}
            className={cn("rounded-lg border px-3 py-1.5 text-sm transition-colors",
              f === filtro ? "border-acento bg-acento-claro/50 text-ink font-medium" : "border-surface-border bg-white text-ink-muted hover:border-primary-200")}>
            {LABEL_FILTRO_RETORNOS[f]}
          </Link>
        ))}
      </nav>
    </div>
  );
}
