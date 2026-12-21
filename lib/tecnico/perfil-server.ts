import { prisma } from "@/lib/prisma";
import { temModulo } from "@/lib/modulos/servidor";
import type { VinculosDoPerfil } from "@/lib/tecnico/perfil";

/**
 * Perfil do app: a equipe e o veículo do PRÓPRIO colaborador, só leitura e sempre dentro da empresa da sessão.
 *  - Equipe: as equipes ativas em que ele é líder ou membro (em ordem de nome).
 *  - Veículo: o padrão do cadastro dele; sem padrão, o que ele é responsável (ativo ou em manutenção). Sem o módulo
 *    Veículos, `veiculo` vem `undefined` e a linha não aparece.
 */
export async function vinculosDoPerfil(empresaId: string, tecnicoId: string | null): Promise<VinculosDoPerfil> {
  const comVeiculos = await temModulo(empresaId, "veiculos");
  if (!tecnicoId) return { equipes: [], ...(comVeiculos && { veiculo: null }) };
  const SELECAO = { placa: true, modelo: true, marca: true } as const;
  const [equipes, tecnico, responsavel] = await Promise.all([
    prisma.equipe.findMany({
      where: { empresaId, status: "ATIVA", OR: [{ liderId: tecnicoId }, { membros: { some: { id: tecnicoId } } }] },
      select: { nome: true }, orderBy: { nome: "asc" },
    }),
    comVeiculos
      ? prisma.tecnico.findFirst({ where: { id: tecnicoId, empresaId }, select: { veiculoPadrao: { select: { ...SELECAO, empresaId: true, status: true } } } })
      : null,
    comVeiculos
      ? prisma.veiculo.findFirst({ where: { empresaId, responsavelId: tecnicoId, status: { not: "INATIVO" } }, select: SELECAO, orderBy: { placa: "asc" } })
      : null,
  ]);
  const padrao = tecnico?.veiculoPadrao;
  const valePadrao = padrao && padrao.empresaId === empresaId && padrao.status !== "INATIVO";
  const v = valePadrao ? padrao : responsavel;
  return {
    equipes: equipes.map((e) => e.nome),
    ...(comVeiculos && { veiculo: v ? { placa: v.placa, modelo: [v.marca, v.modelo].filter(Boolean).join(" ") } : null }),
  };
}
