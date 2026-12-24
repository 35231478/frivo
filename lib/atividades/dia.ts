/**
 * OPERAÇÕES › ATIVIDADES DO DIA (Field): a regra pura da lista de um dia (sem banco nem React).
 *
 * Os parâmetros do endereço: `dia` (AAAA-MM-DD; sem ele, hoje), `situacao` (a do Painel, da Linha do tempo e do Mapa,
 * lib/operacao/situacao), `pagina`, `por` e os da gaveta Filtros, os mesmos de Atividades (lib/atividades/lista).
 */
import { faixasDoDia, situacaoNoPainel, type AtividadePainel } from "@/lib/dashboard/operacao-dia";
import { SITUACOES, type Situacao } from "@/lib/operacao/situacao";
import type { LinhaAtividade } from "@/lib/atividades/lista";

/** Os parâmetros que a gaveta Filtros do dia liga (o dia não é filtro: "Limpar filtros" não sai dele) */
export const PARAMS_FILTROS_DIA = ["numero", "descricao", "tipoOsId", "clienteId", "tecnicoId", "projetoId", "situacao"] as const;

/** As situações do filtro: a pendente conta como agendada, como na contagem do dia */
export const SITUACOES_DO_DIA = SITUACOES.filter((s) => s !== "PENDENTE");
export const lerSituacaoDoDia = (v: unknown): Situacao | null => (SITUACOES_DO_DIA as readonly unknown[]).includes(v) ? (v as Situacao) : null;

/** Uma visita da lista: a linha de Atividades com a situação do dia e quem executa */
export interface VisitaDoDia extends LinhaAtividade {
  situacaoDia: Situacao;
  /** O responsável e os outros da visita, com a foto */
  executores: { id: string; nome: string; foto: string | null }[];
  /** Em curso desde outro dia ("31/12") */
  desde: string | null;
}

/** A ordem do roteiro: as em curso desde outro dia, as com horário (da primeira para a última) e as sem horário no fim */
export function ordemDoRoteiro(atividades: readonly AtividadePainel[], situacao: Situacao | null): AtividadePainel[] {
  return faixasDoDia(atividades).flatMap((f) => f.grupos.flatMap((g) => g.atividades))
    .filter((a) => !situacao || situacaoNoPainel(a.situacao) === situacao);
}
