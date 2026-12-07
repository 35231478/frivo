import { prisma } from "@/lib/prisma";
import { guardaTecnico } from "@/lib/chat/rotas-server";
import { atividadesDoTecnico } from "@/lib/tecnico/escopo";
import { respostaFotoEquipamento } from "@/lib/arquivos/foto-equipamento";

type Params = { params: Promise<{ id: string }> };

/**
 * A27: a miniatura do seletor de equipamento no app = a capa do cadastro (equipamentos.fotos[0]). O técnico só vê a
 * do equipamento de uma OS em que ele tem atividade (o mesmo escopo do chat), da empresa dele. Fora disso: 404.
 * Lê do banco só a capa (nunca a lista de fotos).
 */
export async function GET(_req: Request, { params }: Params) {
  const g = await guardaTecnico();
  if (g.resposta) return g.resposta;
  const { id } = await params;
  const daAtividade = atividadesDoTecnico(g.tecnicoId);
  const [vinculo, principal] = await Promise.all([
    prisma.atividadeEquipamento.findFirst({ where: { equipamentoId: id, atividade: { empresaId: g.empresaId, ...daAtividade } }, select: { id: true } }),
    prisma.atividadeOs.findFirst({ where: { empresaId: g.empresaId, ...daAtividade, ordemServico: { equipamentoId: id } }, select: { id: true } }),
  ]);
  if (!vinculo && !principal) return respostaFotoEquipamento(g.empresaId, null);
  const linhas = await prisma.$queryRaw<{ foto: string | null }[]>`
    SELECT fotos[1] AS foto FROM equipamentos WHERE id = ${id} AND empresa_id = ${g.empresaId} LIMIT 1`;
  return respostaFotoEquipamento(g.empresaId, linhas[0]?.foto ?? null);
}
