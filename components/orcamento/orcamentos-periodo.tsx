"use client";

import { useSearchParams } from "next/navigation";
import { ClipboardCheck, Clock, Hourglass, ShieldCheck } from "lucide-react";
import { useListaUrl } from "@/components/listagem/lista-url";
import { ContadoresLista } from "@/components/listagem/filtros-lista";
import { FaixaQuantidade } from "@/components/listagem/faixa-quantidade";
import type { CARDS_PERIODO_ORCAMENTOS } from "@/lib/listas/filtros";
import { FILTRO_AGUARDANDO_PEDIDO } from "@/lib/pedido-cliente/where";
import { PRAZOS_SEM_RESPOSTA, type PrazoSemResposta } from "@/lib/orcamentos/ciclo";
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
 * Os atalhos no fim da linha dos filtros de Orçamentos: "Vistorias sem orçamento" (as OS que esperam orçamento, de
 * qualquer período) e "Aguardando pedido", quando a empresa usa. A lista é do servidor: isto só mexe na URL.
 */
export function AtalhosOrcamentos({ resumoPedido = null, vistorias = null, descontos = null, semResposta = null, vendoVistorias = false }: {
  /** O atalho "Aguardando pedido" (contagem e R$); null = a empresa não tem cliente que exige pedido */
  resumoPedido?: { quantidade: number; total: number } | null;
  /** Quantas OS esperam orçamento; null = a pessoa não vê OS */
  vistorias?: number | null;
  /** Quantos esperam a aprovação do desconto, de qualquer período; null = nenhum */
  descontos?: number | null;
  /** Quantos enviados estão sem resposta há 7 e há 15 dias ou mais, de qualquer período */
  semResposta?: Record<PrazoSemResposta, number> | null;
  /** Com o filtro das vistorias ligado, o período e o tipo de negociação não valem: saem da linha */
  vendoVistorias?: boolean;
}) {
  const { navegar } = useListaUrl();
  const sp = useSearchParams();
  const pedido = sp.get("pedido") === FILTRO_AGUARDANDO_PEDIDO;
  const desconto = sp.get("desconto") === "AGUARDANDO";
  return (
      <ContadoresLista className="sm:min-h-9" contadores={[
        ...(vistorias != null ? [{
          id: "vistorias", rotulo: vistorias === 1 ? "Vistoria sem orçamento" : "Vistorias sem orçamento", valor: vistorias, icone: ClipboardCheck, dica: DICA_FILTRO_ORCAMENTO,
          ativo: vendoVistorias, onClick: () => navegar({ vistorias: vendoVistorias ? null : "sem-orcamento" }),
        }] : []),
        ...(descontos != null && !vendoVistorias ? [{
          id: "desconto", rotulo: "Aguardando aprovação", valor: descontos, icone: ShieldCheck, dica: "Orçamentos com desconto acima do limite do perfil, de qualquer período.",
          ativo: desconto, onClick: () => navegar(desconto ? { desconto: null } : { desconto: "AGUARDANDO", mes: null, de: null, ate: null, periodo: "todos" }),
        }] : []),
        ...(semResposta && !vendoVistorias ? PRAZOS_SEM_RESPOSTA.map((dias) => ({ dias, ativo: sp.get("semResposta") === String(dias) }))
          .filter(({ dias, ativo }) => ativo || semResposta[dias] > 0).map(({ dias, ativo }) => ({
            id: `sem-resposta-${dias}`, rotulo: `Sem resposta há ${dias} dias`, valor: semResposta[dias], icone: Hourglass, dica: "Enviados que o cliente ainda não respondeu, de qualquer período.",
            // De qualquer período: quem não respondeu costuma ser do mês passado
            ativo, onClick: () => navegar({ semResposta: ativo ? null : String(dias), mes: null, de: null, ate: null, periodo: ativo ? null : "todos" }),
          })) : []),
        ...(resumoPedido && !vendoVistorias ? [{
          id: "pedido", rotulo: `Aguardando pedido · ${formatarMoeda(resumoPedido.total)}`, valor: resumoPedido.quantidade, icone: Clock, dica: DICA_FILTRO_AGUARDANDO,
          ativo: pedido, onClick: () => navegar({ pedido: pedido ? null : FILTRO_AGUARDANDO_PEDIDO }),
        }] : []),
      ]} />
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
