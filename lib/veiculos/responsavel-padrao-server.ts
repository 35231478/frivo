/**
 * QA-57: "Usar o responsável como veículo padrão" (regra em lib/veiculos/responsavel-padrao.ts). Só preenche o
 * veículo padrão de quem não tem nenhum; o `veiculoId: null` no where garante isso mesmo com outra pessoa editando.
 */
import { prisma } from "@/lib/prisma";
import { trilhaDoVeiculo } from "./trilha-server";
import { sugestaoResponsavelComoPadrao, type SugestaoPadrao } from "./responsavel-padrao";

export async function carregarSugestaoPadrao(empresaId: string): Promise<SugestaoPadrao> {
  const [veiculos, colaboradores] = await Promise.all([
    prisma.veiculo.findMany({ where: { empresaId, responsavelId: { not: null } }, select: { id: true, placa: true, status: true, responsavelId: true } }),
    prisma.tecnico.findMany({ where: { empresaId, ativo: true, veiculoId: null }, select: { id: true, nome: true, ativo: true, veiculoId: true } }),
  ]);
  return sugestaoResponsavelComoPadrao(veiculos, colaboradores);
}

export async function aplicarResponsavelComoPadrao(empresaId: string, usuarioId?: string): Promise<{ aplicados: string[]; sugestao: SugestaoPadrao }> {
  const { aplicar } = await carregarSugestaoPadrao(empresaId);
  const trilha = await trilhaDoVeiculo({ empresaId, usuarioId }, aplicar.map((a) => a.veiculoId));
  const contagens = await prisma.$transaction(aplicar.map((a) =>
    prisma.tecnico.updateMany({ where: { id: a.tecnicoId, empresaId, ativo: true, veiculoId: null }, data: { veiculoId: a.veiculoId } })));
  await trilha.gravar();
  const aplicados = aplicar.filter((_, i) => contagens[i].count > 0).map((a) => a.nome);
  return { aplicados, sugestao: await carregarSugestaoPadrao(empresaId) };
}
