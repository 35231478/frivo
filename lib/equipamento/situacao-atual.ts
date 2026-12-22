/**
 * Anotação do Edione (varredura operacional, PR 3): filtro de situação Parado e Atenção na lista de equipamentos.
 *
 * A SITUAÇÃO ATUAL de um equipamento é a do atendimento mais recente em que ele foi atendido ou teve a situação
 * marcada (atividade_equipamentos: `feito` ou `situacao` preenchida), em atividade não cancelada. A data do
 * atendimento: quando foi marcado como atendido; sem ela, a conclusão, o início ou o agendamento da atividade.
 *  - Um atendimento depois do Parado sem situação marcada tira o equipamento do filtro (não fica Parado para sempre).
 *  - Nada é gravado: a situação continua só onde o técnico e o escritório já gravam (lib/relatorio-os/situacao).
 *  - "Atenção" é a informada (COM_RESTRICAO). A que o relatório calcula pelo checklist não entra: é sugestão.
 * Sem campo novo no banco e sem UPDATE.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { SituacaoEquipamento } from "@/lib/relatorio-os/situacao";
import { BUSCA_SEM_ACENTO } from "@/lib/busca-sem-acento";
import { montarWhere, type FiltrosListagem } from "@/lib/equipamento-listagem";
import { idsDoFiltroSituacao } from "@/lib/equipamento/situacao-filtro";

/**
 * Os equipamentos da empresa cuja situação atual é Parado ou Atenção (id → situação). Os demais (Normal ou sem
 * situação) não voltam: o conjunto costuma ser pequeno e serve ao filtro e aos contadores da lista.
 */
export async function equipamentosComDefeito(empresaId: string): Promise<Map<string, SituacaoEquipamento>> {
  const linhas = await prisma.$queryRaw<{ id: string; situacao: SituacaoEquipamento }[]>(Prisma.sql`
    SELECT u.id, u.situacao FROM (
      SELECT DISTINCT ON (ae.equipamento_id) ae.equipamento_id AS id, ae.situacao
      FROM atividade_equipamentos ae
      JOIN atividades_os a ON a.id = ae.atividade_id
      WHERE a.empresa_id = ${empresaId} AND a.status <> 'CANCELADA'
        AND (ae.feito OR ae.situacao IS NOT NULL)
      ORDER BY ae.equipamento_id,
        COALESCE(ae.feito_em, a.concluida_em, a.iniciada_em, a.data_agendada, ae.criado_em) DESC, ae.id DESC
    ) u
    WHERE u.situacao IN ('PARADO', 'COM_RESTRICAO')
  `);
  return new Map(linhas.map((l) => [l.id, l.situacao]));
}

/**
 * O `where` da lista com o filtro de situação já resolvido (a página e a seleção "todos os filtrados" das ações em
 * massa usam o mesmo). `defeito`: o mapa, quando a página já o buscou para os contadores.
 */
export async function whereListaEquipamentos(
  empresaId: string, f: FiltrosListagem, defeito?: Map<string, SituacaoEquipamento>,
): Promise<Prisma.EquipamentoWhereInput> {
  const semAcento = f.q ? await BUSCA_SEM_ACENTO.equipamentos(empresaId, f.q) : [];
  if (!f.situacao) return montarWhere(empresaId, f, {}, undefined, semAcento);
  const mapa = defeito ?? (await equipamentosComDefeito(empresaId));
  return montarWhere(empresaId, f, {}, idsDoFiltroSituacao(mapa, f.situacao), semAcento);
}
