"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/avisos";
import { cn } from "@/lib/utils";
import { reais, textoNumero } from "@/lib/projetos/planilha";
import type { CustoReal } from "@/lib/projetos/custo-real";

const horasTexto = (h: number) => `${textoNumero(Math.round(h * 10) / 10, 1)} h`;

/**
 * O custo real da obra até agora (O-3, PR B), por grupo, e de onde veio cada parte. Só chega à tela de quem vê o custo da
 * obra; as horas e o custo de cada pessoa, só a quem tem Custo de pessoal (o servidor não manda para os demais).
 * As horas antigas, sem o custo congelado na conclusão, contam pelo custo de hoje: Recalcular congela (com trilha).
 */
export function CustoRealCartao({ custo, className, projetoId, podeRecalcular = false }: { custo: CustoReal; className?: string; projetoId?: string; podeRecalcular?: boolean }) {
  const m = custo.material, mo = custo.maoDeObra;
  const router = useRouter();
  const [recalculando, setRecalculando] = useState(false);
  async function recalcular() {
    if (!projetoId) return;
    setRecalculando(true);
    try {
      const r = await fetch(`/api/projetos/${projetoId}/custo-real/recalcular`, { method: "POST" }).catch(() => null);
      const j = r ? await r.json().catch(() => ({})) : {};
      if (!r?.ok) { toast(j.erro ?? "Não foi possível recalcular. Tente de novo.", "erro"); return; }
      toast("Custo da mão de obra recalculado.");
      router.refresh();
    } finally { setRecalculando(false); }
  }
  const fontes = [
    ["estoque", "Material do estoque", m.estoque],
    ["notas", "Compras fora do estoque", m.notas],
    ["compras-campo", "Compras em campo", m.despesas],
    ["mao-de-obra", `Mão de obra · ${horasTexto(mo.horas)}`, mo.valor],
    ["despesas", "Despesas de campo", custo.despesas],
    ["servicos", "Serviços comprados", custo.servicos],
    ["contas", "Contas a pagar da obra", custo.contas.total],
  ] as const;
  return (
    <section className={cn("card p-4 space-y-3", className)} data-custo-real>
      <div className="flex items-baseline justify-between gap-2 flex-wrap">
        <h2 className="text-sm font-semibold text-ink">Custo real</h2>
        <span className="text-base font-semibold tabular-nums text-ink" data-custo-real-total>{reais(custo.total)}</span>
      </div>
      <ul className="grid grid-cols-1 sm:grid-cols-5 gap-x-3 gap-y-1 text-xs" data-custo-real-grupos>
        {custo.grupos.map((g) => (
          <li key={g.grupo} className="flex justify-between gap-2 sm:block" data-grupo-real={g.grupo}>
            <span className="text-ink-muted">{g.rotulo}</span> <span className="tabular-nums text-ink sm:block">{reais(g.valor)}</span>
          </li>
        ))}
      </ul>
      <ul className="border-t border-surface-border pt-2 space-y-1 text-xs" data-custo-real-fontes>
        {fontes.filter(([, , v]) => v !== 0).map(([k, rotulo, v]) => (
          <li key={k} className="flex justify-between gap-2" data-fonte={k}><span className="text-ink-muted">{rotulo}</span><span className="tabular-nums text-ink">{reais(v)}</span></li>
        ))}
        {mo.horasSemCusto > 0 && <li className="text-atencao-texto" data-horas-sem-custo>{horasTexto(mo.horasSemCusto)} sem custo no Custo de pessoal</li>}
        {mo.horasCustoDeHoje > 0 && (
          <li className="flex items-center justify-between gap-2 text-atencao-texto" data-horas-custo-de-hoje>
            <span>{horasTexto(mo.horasCustoDeHoje)} pelo custo de hoje</span>
            {podeRecalcular && projetoId && <Button size="sm" variant="secondary" onClick={recalcular} loading={recalculando} data-recalcular-mao-de-obra>Recalcular</Button>}
          </li>
        )}
        {m.semCusto > 0 && <li className="text-atencao-texto" data-material-sem-custo>{m.semCusto === 1 ? "1 material sem custo de compra" : `${m.semCusto} materiais sem custo de compra`}</li>}
      </ul>
      {mo.pessoas && mo.pessoas.length > 0 && (
        <details className="text-xs" data-custo-pessoas>
          <summary className="cursor-pointer text-acento">Mão de obra por pessoa</summary>
          <ul className="mt-1 space-y-0.5">
            {mo.pessoas.map((p) => (
              <li key={p.tecnicoId} className="flex justify-between gap-2" data-pessoa={p.tecnicoId}>
                <span className="text-ink-muted min-w-0 break-words">{p.nome} · {horasTexto(p.horas)}{p.custoHora ? ` × ${reais(p.custoHora)}` : ""}</span>
                <span className="tabular-nums text-ink shrink-0">{p.custoHora ? reais(p.valor) : "—"}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {custo.contas.itens.length > 0 && (
        <details className="text-xs" data-custo-contas>
          <summary className="cursor-pointer text-acento">Contas a pagar</summary>
          <ul className="mt-1 space-y-0.5">
            {custo.contas.itens.map((c) => (
              <li key={c.id} className="flex justify-between gap-2">
                {c.numero
                  ? <Link href={`/financeiro/contas-pagar/${c.id}`} className="text-acento hover:underline min-w-0 break-words">{c.numero} · {c.descricao}</Link>
                  : <span className="text-ink min-w-0 break-words">{c.descricao}</span>}
                <span className="tabular-nums text-ink shrink-0">{reais(c.valor)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
