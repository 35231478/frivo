import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { Avaria } from "@/lib/veiculos/avarias";

interface Linha { veiculo_id: string; item: string; valor: string | null; checklist_id: string; em: Date; desde: Date; colaborador: string | null; observacao: string | null; tem_foto: boolean }

/**
 * As avarias em aberto da empresa (ou só dos veículos pedidos), da mais recente para a mais antiga. A avaria fecha no
 * dia em que todos os que responderam o item terminam sem alerta: na dupla que sai junta, o OK de um não apaga o que o outro
 * viu minutos antes, e `desde` é o primeiro alerta depois do último dia bom. O fuso é o de Brasília (sem horário de verão). Fica de fora o
 * veículo inativo, o checklist inativado e o item que saiu do modelo. A foto não vem: o detalhe do checklist a mostra.
 */
export async function avariasEmAberto(empresaId: string, veiculoIds?: string[]): Promise<Avaria[]> {
  if (veiculoIds && !veiculoIds.length) return [];
  const linhas = await prisma.$queryRaw<Linha[]>`
    WITH respostas AS (
      SELECT c.veiculo_id, lower(btrim(t.descricao)) AS chave, btrim(t.descricao) AS item, i.valor, i.alerta, c.id AS checklist_id, c.criado_em, (c.criado_em - interval '3 hours')::date AS dia,
             c.colaborador_id, c.observacao_geral, (i.foto IS NOT NULL AND i.foto <> '') AS tem_foto
        FROM checklist_preenchidos c
        JOIN veiculos v ON v.id = c.veiculo_id AND v.status <> 'INATIVO'
        JOIN checklist_item_preenchidos i ON i.checklist_id = c.id AND i.valor IS NOT NULL
        JOIN checklist_item_templates t ON t.id = i.item_template_id AND t.ativo
       WHERE c.empresa_id = ${empresaId} AND c.inativado_em IS NULL
         ${veiculoIds ? Prisma.sql`AND c.veiculo_id = ANY(${veiculoIds})` : Prisma.empty}
    ), finais AS (
      -- A última resposta de cada pessoa em cada dia
      SELECT DISTINCT ON (veiculo_id, chave, dia, colaborador_id) * FROM respostas ORDER BY veiculo_id, chave, dia, colaborador_id, criado_em DESC, alerta DESC
    ), ultimo_bom AS (
      SELECT veiculo_id, chave, max(dia) AS dia
        FROM (SELECT veiculo_id, chave, dia FROM finais GROUP BY veiculo_id, chave, dia HAVING NOT bool_or(alerta)) d GROUP BY veiculo_id, chave
    )
    SELECT * FROM (
      SELECT DISTINCT ON (a.veiculo_id, a.chave) a.veiculo_id, a.item, a.valor, a.checklist_id, a.criado_em AS em, a.observacao_geral AS observacao, a.tem_foto,
             k.nome AS colaborador, min(a.criado_em) OVER (PARTITION BY a.veiculo_id, a.chave) AS desde
        FROM finais a LEFT JOIN ultimo_bom b ON b.veiculo_id = a.veiculo_id AND b.chave = a.chave LEFT JOIN tecnicos k ON k.id = a.colaborador_id
       WHERE a.alerta AND (b.dia IS NULL OR a.dia > b.dia)
       ORDER BY a.veiculo_id, a.chave, a.criado_em DESC
    ) x ORDER BY em DESC, item`;
  return linhas.map((l) => ({
    veiculoId: l.veiculo_id, item: l.item, valor: l.valor, checklistId: l.checklist_id, em: l.em.toISOString(), desde: (l.desde ?? l.em).toISOString(),
    colaborador: l.colaborador, observacao: l.observacao, temFoto: l.tem_foto,
  }));
}
