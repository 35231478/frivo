"use client";

import { useSearchParams } from "next/navigation";
import { ClipboardCheck, Clock } from "lucide-react";
import { BarraPeriodo, type PeriodoTela } from "@/components/listagem/periodo-cards";
import { useListaUrl } from "@/components/listagem/lista-url";
import { ContadoresLista } from "@/components/listagem/filtros-lista";
import { FaixaQuantidade } from "@/components/listagem/faixa-quantidade";
import type { CARDS_PERIODO_ORCAMENTOS } from "@/lib/listas/filtros";
import { SeletorNegociacao } from "@/components/orcamento/seletor-negociacao";
import { FILTRO_AGUARDANDO_PEDIDO } from "@/lib/pedido-cliente/where";
import { DICA_FILTRO_ORCAMENTO } from "@/lib/orcamentos/pendencia";
import { DICA_FILTRO_AGUARDANDO } from "@/lib/pedido-cliente/regra";
import { cn, formatarMoeda } from "@/lib/utils";

type CardKey = (typeof CARDS_PERIODO_ORCAMENTOS)[number];
/** Os quadros do período (lib/listas/filtros: CARDS_PERIODO_ORCAMENTOS): quantidade + R$ */
export type ResumoOrcamentos = Record<CardKey, { v: number; q: number }>;

const QUADROS: { key: CardKey; rotulo: string; cor: string; dica: string }[] = [
  { key: "CANCELADO", rotulo: "Cancelados", cor: "text-atrasado", dica: "Cancelados e recusados pelo cliente." },
  { key: "PREVISTO", rotulo: "Previstos", cor: "text-atencao-texto", dica: "Rascunhos e enviados, ainda sem aprovação." },
  { key: "APROVADO", rotulo: "Aprovados", cor: "text-success-600", dica: "Aprovados, inclusive os que já viraram contrato." },
  { key: "TOTAL", rotulo: "Total do período", cor: "text-acento", dica: "Previstos e aprovados. Cancelados e recusados ficam fora." },
];
/** O nome do filtro na etiqueta: os quadros de agora e os de antes (links de outras telas) */
export const ROTULO_CARD_ORCAMENTOS: Record<string, string> = {
  ...Object.fromEntries(QUADROS.map((c) => [c.key, c.rotulo])), EM_ABERTO: "Em aberto", RECUSADO: "Recusados", VENCIDO: "Vencidos",
};

/**
 * A faixa da tabela de Orçamentos: o período (pela DATA do orçamento ou da venda: mês com ‹ ›, intervalo ou todo o período),
 * Todos/Vendas/Orçamentos e os atalhos "Vistorias sem orçamento" (as OS que esperam orçamento, de qualquer período) e
 * "Aguardando pedido", quando a empresa usa. A lista é do servidor: isto só mexe na URL.
 */
export function FaixaOrcamentos({ periodo, resumoPedido = null, vistorias = null, vendoVistorias = false }: {
  periodo: PeriodoTela;
  /** O atalho "Aguardando pedido" (contagem e R$); null = a empresa não tem cliente que exige pedido */
  resumoPedido?: { quantidade: number; total: number } | null;
  /** Quantas OS esperam orçamento; null = a pessoa não vê OS */
  vistorias?: number | null;
  /** Com o filtro das vistorias ligado, o período e o tipo de negociação não valem: saem da faixa */
  vendoVistorias?: boolean;
}) {
  const { navegar } = useListaUrl();
  const pedido = useSearchParams().get("pedido") === FILTRO_AGUARDANDO_PEDIDO;
  return (
    <div className="flex items-center gap-2 min-w-0 max-md:flex-wrap" data-faixa-orcamentos>
      {!vendoVistorias && <><BarraPeriodo rotulo="Data" periodo={periodo} navegar={navegar} permitirTodos dica="Pela data do orçamento ou da venda."
        className="shrink-0 [&>[data-periodo-rotulo-tela]]:sr-only" />
      <SeletorNegociacao /></>}
      <ContadoresLista className="max-md:basis-full" contadores={[
        ...(vistorias != null ? [{
          id: "vistorias", rotulo: vistorias === 1 ? "Vistoria sem orçamento" : "Vistorias sem orçamento", valor: vistorias, icone: ClipboardCheck, dica: DICA_FILTRO_ORCAMENTO,
          ativo: vendoVistorias, onClick: () => navegar({ vistorias: vendoVistorias ? null : "sem-orcamento" }),
        }] : []),
        ...(resumoPedido && !vendoVistorias ? [{
          id: "pedido", rotulo: `Aguardando pedido · ${formatarMoeda(resumoPedido.total)}`, valor: resumoPedido.quantidade, icone: Clock, dica: DICA_FILTRO_AGUARDANDO,
          ativo: pedido, onClick: () => navegar({ pedido: pedido ? null : FILTRO_AGUARDANDO_PEDIDO }),
        }] : []),
      ]} />
    </div>
  );
}

/** No celular, dois em cima e dois embaixo: os quatro à vista sem rolar */
const DOIS_POR_LINHA = "max-md:[&_[data-cards]]:grid max-md:[&_[data-cards]]:min-w-0 max-md:[&_[data-cards]]:grid-cols-2 max-md:[&_[data-card-caixa]]:w-auto max-md:[&_[data-card-caixa]:nth-child(3)]:border-l-0 max-md:[&_[data-card-caixa]:nth-child(n+3)]:border-t";

/** Os quatro quadros do período, como no Conta Azul: sempre à vista, zerados também. O clique filtra a lista; outro clique limpa */
export function QuadrosOrcamentos({ resumo }: { resumo: ResumoOrcamentos }) {
  const { navegar } = useListaUrl();
  const card = useSearchParams().get("card") ?? "";
  return (
    <div className={cn("border-b border-surface-border px-3 py-2", DOIS_POR_LINHA)} data-quadros-orcamentos>
      <FaixaQuantidade rotuloAcessivel="Resumo do período" ativa={card || "TOTAL"} onEscolher={(id) => navegar({ card: id === "TOTAL" || card === id ? null : id })}
        partes={QUADROS.map((c) => ({ id: c.key, rotulo: c.rotulo, q: resumo[c.key].q, v: resumo[c.key].v, cor: c.cor, dica: c.dica }))} />
    </div>
  );
}

/** Nada no período: oferece todo o período (orçamento antigo, link de outra tela) */
export function VerTodoPeriodo() {
  const { navegar } = useListaUrl();
  return (
    <button type="button" onClick={() => navegar({ mes: null, de: null, ate: null, periodo: "todos" })} className="btn-secondary" data-ver-todo-periodo>
      Ver todo o período
    </button>
  );
}
