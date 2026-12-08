"use client";

import { useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { SelectFiltro } from "@/components/listagem/listagem-ui";

/**
 * O filtro de local das telas do portal que filtram no servidor (Agenda e Documentos, PC-19). Vai para a URL (`?local=`):
 * voltar de um documento ou de um chamado devolve a mesma tela. Só aparece para o cliente com mais de um local.
 */
export function FiltroLocalPortal({ locais, valor }: { locais: { id: string; nome: string }[]; valor: string }) {
  return locais.length < 2 ? null : <Seletor locais={locais} valor={valor} />;
}

function Seletor({ locais, valor }: { locais: { id: string; nome: string }[]; valor: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [pendente, startTransition] = useTransition();
  function escolher(v: string) {
    const p = new URLSearchParams(sp.toString());
    if (v) p.set("local", v); else p.delete("local");
    const qs = p.toString();
    startTransition(() => router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false }));
  }
  return (
    <div data-filtro-local-portal aria-busy={pendente || undefined}>
      <SelectFiltro valor={valor} onChange={escolher} vazio="Todos os locais" rotulo="Local"
        opcoes={locais.map((l) => ({ value: l.id, label: l.nome }))} className="min-h-[36px] w-full sm:w-auto sm:max-w-[240px]" />
    </div>
  );
}
