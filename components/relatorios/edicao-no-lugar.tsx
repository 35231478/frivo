"use client";

import { useEffect, useState } from "react";
import { AcoesEdicao } from "@/components/relatorios/acoes-edicao";
import { API_PERSONALIZADOS } from "@/components/financeiro/relatorios-personalizados";
import type { PersonalizadoAberto } from "@/lib/financeiro/relatorios-personalizados";

/**
 * A edição do relatório que não é do montador (DRE, fluxos, análises, estoque…; diferenças do Conta Azul, linha 181): os
 * filtros se mudam na própria tela, e a barra tem Salvar, Excluir e Fechar edição. O estado fica na tela e não no
 * endereço, porque cada relatório refaz o endereço dele ao trocar um filtro.
 */
export function useEdicaoNoLugar(sp: { get(k: string): string | null } | null) {
  const pedido = sp?.get("personalizado") ?? null;
  const [id, setId] = useState(pedido);
  const [personalizado, setPersonalizado] = useState<PersonalizadoAberto | null>(null);
  const [editando, setEditando] = useState(sp?.get("editar") === "1");
  useEffect(() => { if (pedido) setId(pedido); }, [pedido]);
  useEffect(() => {
    if (!id) { setPersonalizado(null); return; }
    let vale = true;
    fetch(`${API_PERSONALIZADOS}/${encodeURIComponent(id)}`).then((r) => (r.ok ? r.json() : null)).then((d) => { if (vale) setPersonalizado(d?.personalizado ?? null); }).catch(() => {});
    return () => { vale = false; };
  }, [id]);
  return { personalizado, editando, setEditando, abrir: setId };
}

export function BarraEdicao({ nome, personalizado, aoFechar, aoSalvar }: { nome: string; personalizado: PersonalizadoAberto | null; aoFechar: () => void; aoSalvar: (id?: string) => void }) {
  return (
    <section aria-label="Editar relatório" className="basis-full order-last my-2 rounded-lg border border-surface-border bg-surface-alt px-3 py-2 flex items-center justify-between gap-x-6 gap-y-2 flex-wrap print:hidden" data-barra-edicao>
      <p className="text-sm text-ink"><span className="font-semibold">Editar relatório</span> <span className="text-ink-muted">Salvar guarda o período e os filtros da tela.</span></p>
      <div className="flex items-center gap-2 flex-wrap"><AcoesEdicao personalizado={personalizado} nome={nome} aoFechar={aoFechar} aoSalvar={aoSalvar} /></div>
    </section>
  );
}
