/** Quem está perto do fim da experiência: a mesma lista para o painel de Admissões e para o sino. */
import { prisma } from "@/lib/prisma";
import { hojeDiaCivil } from "@/lib/fuso";
import { PADRAO_ADMISSAO } from "@/lib/config/padroes";
import { AVISO_EXPERIENCIA_DIAS, fimDaExperiencia, type FimDaExperiencia } from "@/lib/admissao/experiencia";

export interface NaExperiencia extends FimDaExperiencia { id: string; nome: string; cargo: string | null }

export async function experienciasTerminando(empresaId: string, agora: Date = new Date()): Promise<NaExperiencia[]> {
  const prazos = (await prisma.admissaoConfig.findUnique({ where: { empresaId }, select: { experienciaDias: true, experienciaProrrogacaoDias: true } })) ?? PADRAO_ADMISSAO;
  if (!(prazos.experienciaDias > 0)) return [];
  // Só as admissões que podem terminar na janela: a empresa inteira não é lida
  const total = prazos.experienciaDias + prazos.experienciaProrrogacaoDias;
  const pessoas = await prisma.tecnico.findMany({
    where: {
      empresaId, ativo: true, dataDemissao: null,
      dataAdmissao: { gte: hojeDiaCivil(agora, -total), lt: hojeDiaCivil(agora, AVISO_EXPERIENCIA_DIAS + 2 - prazos.experienciaDias) },
    },
    select: { id: true, nome: true, dataAdmissao: true, cargo: { select: { nome: true } } },
  });
  return pessoas
    .flatMap((t) => { const f = fimDaExperiencia(t.dataAdmissao, prazos, agora); return f ? [{ ...f, id: t.id, nome: t.nome, cargo: t.cargo?.nome ?? null }] : []; })
    .sort((a, b) => a.faltam - b.faltam || a.nome.localeCompare(b.nome, "pt-BR"));
}

/** O sino: quantos terminam na janela e, para o lido, quem entrou por último nela */
export async function contarExperiencias(empresaId: string, agora: Date = new Date()): Promise<{ fimExperiencia: number; fimExperienciaId: string | null }> {
  const lista = await experienciasTerminando(empresaId, agora);
  const ultimo = lista.at(-1);
  return { fimExperiencia: lista.length, fimExperienciaId: ultimo ? `${ultimo.id}-${ultimo.periodo}` : null };
}
