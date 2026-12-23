"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronDown, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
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
          {itens.map((i) => (
            <Link key={i.item} href={HREF_NOVO[i.item]} onClick={() => setAberto(false)} data-novo={i.item}
              className="flex items-center min-h-11 px-3 rounded-lg border border-surface-border text-sm text-ink hover:bg-surface-page">{i.rotulo}</Link>
          ))}
        </div>
      )}
    </div>
  );
}
