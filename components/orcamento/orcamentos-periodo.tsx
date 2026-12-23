"use client";

import type { ComponentType } from "react";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, Clock, Send, Sigma, ThumbsDown, TimerOff } from "lucide-react";
import { BarraPeriodo, type PeriodoTela } from "@/components/listagem/periodo-cards";
import { useListaUrl } from "@/components/listagem/lista-url";
import { ContadoresLista, type Contador } from "@/components/listagem/filtros-lista";
import { SeletorNegociacao } from "@/components/orcamento/seletor-negociacao";
import { FILTRO_AGUARDANDO_PEDIDO } from "@/lib/pedido-cliente/where";
import { DICA_FILTRO_AGUARDANDO } from "@/lib/pedido-cliente/regra";
import { formatarMoeda } from "@/lib/utils";

type CardKey = "EM_ABERTO" | "APROVADO" | "RECUSADO" | "VENCIDO" | "TOTAL";
/** Os números do funil do período (lib/listas/filtros: CARDS_PERIODO_ORCAMENTOS): quantidade + R$ */
export type ResumoOrcamentos = Record<CardKey, { v: number; q: number }>;

export const CARDS_ORCAMENTOS: { key: CardKey; rotulo: string; icone: ComponentType<{ className?: string }>; cor: string; dica: string }[] = [
  { key: "EM_ABERTO", rotulo: "Em aberto", icone: Send, cor: "text-acento", dica: "Enviados ao cliente e ainda na validade (vistos ou não), esperando resposta." },
  { key: "APROVADO", rotulo: "Aprovados", icone: CheckCircle2, cor: "text-success-600", dica: "Aprovados pelo cliente, inclusive os que já viraram contrato." },
  { key: "RECUSADO", rotulo: "Recusados", icone: ThumbsDown, cor: "text-atrasado", dica: "Recusados pelo cliente." },
  { key: "VENCIDO", rotulo: "Vencidos", icone: TimerOff, cor: "text-atencao-texto", dica: "Enviados que passaram da validade sem resposta." },
  { key: "TOTAL", rotulo: "Total do período", icone: Sigma, cor: "text-ink", dica: "Todos os orçamentos e vendas do período (rascunhos inclusive), menos os cancelados." },
];

/**
 * A faixa da tabela de Orçamentos: o período (pela DATA do orçamento ou da venda: mês com ‹ ›, intervalo ou todo o período) e os
 * contadores do funil do período (quantidade e R$), compactos: só os que têm orçamento, o Total sempre. O clique no
 * contador filtra a lista (o mesmo `card` de antes); o atalho "Aguardando pedido" fica ao lado, quando a empresa usa.
 * A lista é do servidor: isto só mexe na URL.
 */
export function FaixaOrcamentos({ periodo, resumo, resumoPedido = null }: {
  periodo: PeriodoTela; resumo: ResumoOrcamentos;
  /** O atalho "Aguardando pedido" (contagem e R$); null = a empresa não tem cliente que exige pedido */
  resumoPedido?: { quantidade: number; total: number } | null;
}) {
  const { navegar } = useListaUrl();
  const sp = useSearchParams();
  const card = sp.get("card") ?? "";
  const pedido = sp.get("pedido") === FILTRO_AGUARDANDO_PEDIDO;
  const contadores: Contador[] = [
    ...CARDS_ORCAMENTOS.map((c): Contador => ({
      id: c.key, rotulo: `${c.rotulo} · ${formatarMoeda(resumo[c.key].v)}`, valor: resumo[c.key].q, icone: c.icone, cor: c.cor, dica: c.dica,
      ativo: card === c.key, principal: c.key === "TOTAL", onClick: () => navegar({ card: card === c.key ? null : c.key }),
    })),
    ...(resumoPedido ? [{
      id: "pedido", rotulo: `Aguardando pedido · ${formatarMoeda(resumoPedido.total)}`, valor: resumoPedido.quantidade, icone: Clock, dica: DICA_FILTRO_AGUARDANDO,
      ativo: pedido, onClick: () => navegar({ pedido: pedido ? null : FILTRO_AGUARDANDO_PEDIDO }),
    }] : []),
  ];
  return (
    // Celular: os contadores descem para a linha de baixo, com a largura toda e rolagem para o lado (ao lado do período
    // sobravam 19 px e o funil sumia); no computador, na mesma linha, como antes
    <div className="flex items-center gap-2 min-w-0 max-md:flex-wrap" data-faixa-orcamentos>
      <BarraPeriodo rotulo="Data" periodo={periodo} navegar={navegar} permitirTodos dica="Pela data do orçamento ou da venda."
        className="shrink-0 [&>[data-periodo-rotulo-tela]]:sr-only" />
      <SeletorNegociacao />
      <ContadoresLista contadores={contadores} className="max-md:basis-full" />
    </div>
  );
}

/** Nada no período: oferece todo o período (orçamento antigo, link de outra tela) */
export function VerTodoPeriodo() {
  const { navegar } = useListaUrl();
  return (
    <button type="button" onClick={() => navegar({ mes: null, de: null, ate: null, periodo: "todos" })} className="text-sm text-primary-600 hover:underline" data-ver-todo-periodo>
      Ver todo o período
    </button>
  );
}
