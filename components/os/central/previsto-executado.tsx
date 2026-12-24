"use client";

import { AlertTriangle, ClipboardCheck } from "lucide-react";
import { Card, CardTitulo } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { previstoExecutado, type EntradaPrevisto } from "@/lib/os/previsto-executado";
import { PrimeiraVez } from "@/components/ui/sem-dado";

/** Vinculados diferente do previsto: atenção. Equipamento sem atender: atraso. */
const COR_DO_NUMERO = { atencao: "text-atencao-texto", atrasado: "text-atrasado-texto" } as const;
const qtd = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 2, useGrouping: false });

/**
 * Teste de campo 05/12 (R3): na conferência da OS, PREVISTO x EXECUTADO em poucas linhas: equipamentos vinculados,
 * atendidos e não atendidos (com os nomes) e, se a OS veio de orçamento, o que ele previa. OS sem equipamento, sem
 * previsto e sem orçamento de origem não mostra nada.
 * A25: com o previsto informado na OS, ele entra primeiro e, diferente dos vinculados, o aviso "Previstos 16,
 * vinculados 15" sai no alto do cartão (o mesmo texto do relatório).
 */
export function PrevistoExecutado({ os }: { os: EntradaPrevisto }) {
  const r = previstoExecutado(os);
  if (!r) return null;
  const numeros: { chave: string; rotulo: string; valor: number; alerta: keyof typeof COR_DO_NUMERO | null }[] = [
    ...(r.previsto !== null ? [{ chave: "previsto", rotulo: "Previstos", valor: r.previsto, alerta: null }] : []),
    { chave: "vinculados", rotulo: "Vinculados", valor: r.vinculados, alerta: r.aviso ? "atencao" : null },
    { chave: "atendidos", rotulo: "Atendidos", valor: r.atendidos, alerta: null },
    { chave: "nao-atendidos", rotulo: "Não atendidos", valor: r.naoAtendidos.length, alerta: r.naoAtendidos.length > 0 ? "atrasado" : null },
  ];
  return (
    <Card as="section" data-cartao="previsto-executado">
      <CardTitulo icone={ClipboardCheck}>Previsto x executado</CardTitulo>
      <div className="space-y-3 text-sm">
        {r.aviso && (
          <p role="status" className="flex items-start gap-1.5 rounded-lg border border-atencao/30 bg-atencao-claro px-3 py-2 font-medium text-atencao-texto" data-pe-aviso>
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden /> {r.aviso}
          </p>
        )}
        {r.vinculados > 0 || r.previsto !== null ? (
          <dl className={cn("grid gap-2", numeros.length === 4 ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3")} data-pe-numeros>
            {numeros.map((n) => (
              <div key={n.chave} className="rounded-lg bg-surface-page px-3 py-2 min-w-0" data-pe={n.chave}>
                <dt className="text-xs text-ink-muted leading-tight break-words">{n.rotulo}</dt>
                <dd className={cn("text-lg font-semibold tabular-nums", n.alerta ? COR_DO_NUMERO[n.alerta] : "text-ink")}>{n.valor}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <PrimeiraVez compacto frase="Nenhum equipamento vinculado à OS." data-pe-sem-equipamento />
        )}
        {r.naoAtendidos.length > 0 && (
          <div data-pe-lista-nao-atendidos>
            <p className="text-xs font-medium text-ink-muted mb-1">Não atendidos</p>
            <ul className="space-y-0.5">
              {r.naoAtendidos.map((e) => <li key={e.id} className="text-ink break-words">{e.nome}</li>)}
            </ul>
          </div>
        )}
        {r.orcamento && (
          <p className="text-xs text-ink-muted" data-pe-orcamento>
            Orçamento {r.orcamento.codigo}: {qtd(r.orcamento.servicos)} {r.orcamento.servicos === 1 ? "item de serviço" : "itens de serviço"}
            {r.orcamento.equipamentos > 0 && ` · ${r.orcamento.equipamentos} ${r.orcamento.equipamentos === 1 ? "equipamento coberto" : "equipamentos cobertos"}`}
            {r.orcamento.foraDaOs > 0 && ` (${r.orcamento.foraDaOs} fora da OS)`}
          </p>
        )}
      </div>
    </Card>
  );
}
