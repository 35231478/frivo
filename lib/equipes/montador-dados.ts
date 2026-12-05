/**
 * O que o montador de equipes (a gaveta "Equipes" da tela de Colaboradores) mostra: as equipes ATIVAS da empresa com
 * líder, membros e veículos, e os colaboradores ativos (com função, ausência e foto sob demanda). Um lugar só para a
 * carga: a gaveta busca por GET /api/equipes/montador.
 * Decisão D19 (auditoria 05/12, E12): a gaveta é o lugar das equipes, então também traz as INATIVAS (só nome e cor,
 * para abrir a ficha e reativar), que antes só a lista /equipes mostrava.
 */
import { prisma } from "@/lib/prisma";
import { LABELS_FUNCAO } from "@/lib/colaborador-listagem";
import type { ColabMontador, EquipeMontador } from "@/components/equipes/montador-equipes";

export interface EquipeInativa { id: string; nome: string; cor: string }

export async function dadosMontador(empresaId: string): Promise<{ equipes: EquipeMontador[]; colaboradores: ColabMontador[]; inativas: EquipeInativa[] }> {
  const [equipes, colaboradores, inativas] = await Promise.all([
    prisma.equipe.findMany({
      where: { empresaId, status: "ATIVA" },
      select: {
        id: true, nome: true, cor: true, liderId: true,
        membros: { select: { id: true } },
        veiculos: { where: { status: { not: "INATIVO" } }, select: { placa: true } },
      },
      orderBy: { nome: "asc" },
    }),
    prisma.tecnico.findMany({
      where: { empresaId, ativo: true },
      select: { id: true, nome: true, tipo: true, statusColaborador: true, atualizadoEm: true, cargo: { select: { nome: true } } },
      orderBy: { nome: "asc" },
    }),
    prisma.equipe.findMany({ where: { empresaId, status: { not: "ATIVA" } }, select: { id: true, nome: true, cor: true }, orderBy: { nome: "asc" } }),
  ]);
  // Foto sob demanda (sem trafegar o base64 de todo mundo)
  const comFoto = new Set(
    colaboradores.length
      ? (await prisma.$queryRaw<{ id: string }[]>`SELECT id FROM tecnicos WHERE empresa_id = ${empresaId} AND ativo = true AND avatar IS NOT NULL AND avatar <> ''`).map((r) => r.id)
      : [],
  );
  const colabs: ColabMontador[] = colaboradores.map((c) => ({
    id: c.id, nome: c.nome,
    funcao: c.cargo?.nome ?? LABELS_FUNCAO[c.tipo] ?? c.tipo,
    ausente: c.statusColaborador === "FERIAS" || c.statusColaborador === "AFASTADO" ? (c.statusColaborador === "FERIAS" ? "Férias" : "Afastado") : null,
    foto: comFoto.has(c.id) ? `/api/tecnicos/${c.id}/avatar?v=${c.atualizadoEm.getTime()}` : null,
  }));
  const ativos = new Set(colabs.map((c) => c.id));
  const eqs: EquipeMontador[] = equipes.map((e) => ({
    chave: e.id, id: e.id, nome: e.nome, cor: e.cor,
    liderId: e.liderId && ativos.has(e.liderId) ? e.liderId : null,
    // O líder conta como membro; colaboradores inativos não aparecem no quadro (e continuam vinculados)
    membros: [...new Set([...(e.liderId ? [e.liderId] : []), ...e.membros.map((m) => m.id)])].filter((id) => ativos.has(id)),
    veiculos: e.veiculos.map((v) => v.placa),
  }));
  return { equipes: eqs, colaboradores: colabs, inativas };
}
