"use client";

import { ClipboardCheck } from "lucide-react";
import { Card, CardTitulo } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { previstoExecutado, type EntradaPrevisto } from "@/lib/os/previsto-executado";

const qtd = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 2, useGrouping: false });

/**
 * Teste de campo 05/12 (R3): na conferência da OS, PREVISTO x EXECUTADO em poucas linhas: equipamentos previstos,
 * atendidos e não atendidos (com os nomes) e, se a OS veio de orçamento, o que ele previa. OS sem equipamento e sem
 * orçamento de origem não mostra nada.
 */
export function PrevistoExecutado({ os }: { os: EntradaPrevisto }) {
  const r = previstoExecutado(os);
  if (!r) return null;
  const numeros = [
    { chave: "previstos", rotulo: "Previstos", valor: r.previstos, alerta: false },
    { chave: "atendidos", rotulo: "Atendidos", valor: r.atendidos, alerta: false },
    { chave: "nao-atendidos", rotulo: "Não atendidos", valor: r.naoAtendidos.length, alerta: r.naoAtendidos.length > 0 },
  ];
  return (
    <Card as="section" data-cartao="previsto-executado">
      <CardTitulo icone={ClipboardCheck}>Previsto x executado</CardTitulo>
      <div className="space-y-3 text-sm">
        {r.previstos > 0 ? (
          <dl className="grid grid-cols-3 gap-2" data-pe-numeros>
            {numeros.map((n) => (
              <div key={n.chave} className="rounded-lg bg-surface-page px-3 py-2 min-w-0" data-pe={n.chave}>
                <dt className="text-xs text-ink-muted leading-tight break-words">{n.rotulo}</dt>
                <dd className={cn("text-lg font-semibold tabular-nums", n.alerta ? "text-atrasado-texto" : "text-ink")}>{n.valor}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="text-ink-muted" data-pe-sem-equipamento>Nenhum equipamento vinculado à OS.</p>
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
