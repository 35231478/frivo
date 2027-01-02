"use client";

import { useSearchParams } from "next/navigation";
import { CalendarClock, ClipboardCheck, Clock, Hourglass, ShieldCheck } from "lucide-react";
import { useListaUrl } from "@/components/listagem/lista-url";
import { ContadoresLista, type Contador } from "@/components/listagem/filtros-lista";
import { FaixaQuantidade } from "@/components/listagem/faixa-quantidade";
import type { CARDS_PERIODO_ORCAMENTOS } from "@/lib/listas/filtros";
import { FILTRO_AGUARDANDO_PEDIDO } from "@/lib/pedido-cliente/where";
import { PRAZOS_SEM_RESPOSTA, type PrazoSemResposta } from "@/lib/orcamentos/ciclo";
import { DICA_FILTRO_ORCAMENTO } from "@/lib/orcamentos/pendencia";
import { FILTRO_RETORNO, ROTULO_RETORNOS } from "@/lib/orcamentos/retorno";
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

/** Até este tanto, os atalhos cabem na barra da tabela, ao lado das ações em lote, a partir de 1366 px */
const CABEM_NA_BARRA = 3;

/**
 * Os atalhos no fim da linha dos filtros de Orçamentos (com poucos, no computador, na barra da tabela): "Vistorias sem orçamento" (as OS que esperam orçamento, de
 * qualquer período) e "Aguardando pedido", quando a empresa usa. A lista é do servidor: isto só mexe na URL.
 */
export function AtalhosOrcamentos({ resumoPedido = null, vistorias = null, descontos = null, semResposta = null, retornos = null, vendoVistorias = false, lugar = "filtros", naBarra = false }: {
  /** O atalho "Aguardando pedido" (contagem e R$); null = a empresa não tem cliente que exige pedido */
  resumoPedido?: { quantidade: number; total: number } | null;
  /** Quantas OS esperam orçamento; null = a pessoa não vê OS */
  vistorias?: number | null;
  /** Quantos enviados estão sem resposta há 7 e há 15 dias ou mais, de qualquer período */
  semResposta?: Record<PrazoSemResposta, number> | null;
  /** Quantos enviados têm o retorno para hoje ou atrasado, de qualquer período */
  retornos?: number | null;
  /** Quantos esperam a aprovação do desconto, de qualquer período; null = nenhum */
  descontos?: number | null;
  /** Com o filtro das vistorias ligado, o período e o tipo de negociação não valem: saem da linha */
  vendoVistorias?: boolean;
  /** Onde esta cópia está: na linha dos filtros ou na barra da tabela. Só uma aparece por vez */
  lugar?: "filtros" | "barra";
  /** A tela também põe os atalhos na barra da tabela */
  naBarra?: boolean;
}) {
  const { navegar } = useListaUrl();
  const sp = useSearchParams();
  const pedido = sp.get("pedido") === FILTRO_AGUARDANDO_PEDIDO;
  const desconto = sp.get("desconto") === "AGUARDANDO";
  const retorno = sp.get("retorno") === FILTRO_RETORNO;
  const contadores: Contador[] = [
        ...(vistorias != null ? [{
          id: "vistorias", rotulo: vistorias === 1 ? "Vistoria sem orçamento" : "Vistorias sem orçamento", valor: vistorias, icone: ClipboardCheck, dica: DICA_FILTRO_ORCAMENTO,
          ativo: vendoVistorias, onClick: () => navegar({ vistorias: vendoVistorias ? null : "sem-orcamento" }),
        }] : []),
        ...(retornos != null && !vendoVistorias ? [{
          id: "retornos", rotulo: ROTULO_RETORNOS, valor: retornos, icone: CalendarClock, dica: "Enviados sem resposta com o retorno para hoje ou antes, de qualquer período.",
          ativo: retorno, onClick: () => navegar({ retorno: retorno ? null : FILTRO_RETORNO, mes: null, de: null, ate: null, periodo: retorno ? null : "todos" }),
        }] : []),
        ...(semResposta && !vendoVistorias ? PRAZOS_SEM_RESPOSTA.map((dias) => ({ dias, ativo: sp.get("semResposta") === String(dias) }))
          .filter(({ dias, ativo }) => ativo || semResposta[dias] > 0).map(({ dias, ativo }) => ({
            id: `sem-resposta-${dias}`, rotulo: `Sem resposta há ${dias} dias`, valor: semResposta[dias], icone: Hourglass, dica: "Enviados que o cliente ainda não respondeu, de qualquer período.",
            // De qualquer período: quem não respondeu costuma ser do mês passado
            ativo, onClick: () => navegar({ semResposta: ativo ? null : String(dias), mes: null, de: null, ate: null, periodo: ativo ? null : "todos" }),
          })) : []),
        ...(descontos != null && !vendoVistorias ? [{
          id: "desconto", rotulo: "Desconto a aprovar", valor: descontos, icone: ShieldCheck, dica: "Orçamentos com desconto acima do limite do perfil, de qualquer período.",
          ativo: desconto, onClick: () => navegar(desconto ? { desconto: null } : { desconto: "AGUARDANDO", mes: null, de: null, ate: null, periodo: "todos" }),
        }] : []),
        ...(resumoPedido && !vendoVistorias ? [{
          id: "pedido", rotulo: `Aguardando pedido · ${formatarMoeda(resumoPedido.total)}`, valor: resumoPedido.quantidade, icone: Clock, dica: DICA_FILTRO_AGUARDANDO,
          ativo: pedido, onClick: () => navegar({ pedido: pedido ? null : FILTRO_AGUARDANDO_PEDIDO }),
        }] : []),
  ].filter((c) => c.valor > 0 || c.ativo);
  const cabem = contadores.length <= CABEM_NA_BARRA;
  if (lugar === "barra") return cabem ? <ContadoresLista className="hidden min-[1366px]:flex" contadores={contadores} /> : null;
  return <ContadoresLista className={cn("sm:min-h-9", naBarra && cabem && "min-[1366px]:hidden")} contadores={contadores} />;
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
