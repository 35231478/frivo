"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Camera, ChevronDown, Loader2, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { ACEITA_CONTA_POR_FOTO, useContaPorFoto } from "@/components/layout/use-conta-por-foto";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { useModulos } from "@/components/providers/modulos-provider";
import { ATALHOS_NOVO, itensNovoPermitidos } from "@/lib/atalhos/novo";
import { HREF_NOVO } from "@/lib/dashboard/visao-geral";

/** Criar de qualquer tela no celular (o ⊕ do aplicativo do Conta Azul): a mesma lista e as mesmas permissões do Alt + letra */
export function NovoCelular() {
  const { pode } = usePermissoes();
  const { tem } = useModulos();
  const [aberto, setAberto] = useState(false);
  const itens = useMemo(() => {
    const ok = itensNovoPermitidos(pode, tem);
    return ATALHOS_NOVO.filter((a) => ok.includes(a.item));
  }, [pode, tem]);
  // Conta por foto: a câmera ou a galeria abre daqui, e a Nova despesa já abre preenchida
  const { disponivel: porFoto, lendo, ler } = useContaPorFoto(itens.some((i) => i.item === "pagar"), () => {
    setAberto(false);
    window.dispatchEvent(new Event("frivo:close-menu"));
  });
  if (!itens.length) return null;
  return (
    <div className="mb-4" data-novo-celular>
      <button type="button" onClick={() => setAberto((v) => !v)} aria-expanded={aberto}
        className="flex w-full items-center gap-2 min-h-11 px-3 rounded-lg bg-acento text-white text-sm font-semibold">
        <Plus className="w-4 h-4" aria-hidden /> Novo
        <ChevronDown className={cn("ml-auto w-4 h-4 transition-transform", aberto && "rotate-180")} aria-hidden />
      </button>
      {aberto && (
        <div className="mt-1 grid grid-cols-2 gap-1">
          {porFoto && (
            <label className="col-span-2 flex items-center gap-2 min-h-11 px-3 rounded-lg border border-surface-border text-sm text-ink hover:bg-surface-page focus-within:ring-2 focus-within:ring-acento" data-conta-por-foto aria-busy={lendo}>
              {lendo ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <Camera className="w-4 h-4 text-acento" aria-hidden />}
              {lendo ? "Lendo a foto…" : "Conta por foto"}
              <input type="file" accept={ACEITA_CONTA_POR_FOTO} className="sr-only" disabled={lendo}
                onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; void ler(f); }} />
            </label>
          )}
          {itens.map((i) => (
            <Link key={i.item} href={HREF_NOVO[i.item]} onClick={() => setAberto(false)} data-novo={i.item}
              className="flex items-center min-h-11 px-3 rounded-lg border border-surface-border text-sm text-ink hover:bg-surface-page">{i.rotulo}</Link>
          ))}
        </div>
      )}
    </div>
  );
}
