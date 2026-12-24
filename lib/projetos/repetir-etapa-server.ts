/**
 * PROJETOS / OBRAS (D-54) — repetir a etapa por andar, no banco: as cópias entram logo depois da etapa, numa transação.
 * Vão junto peso, quem executa, tipo de OS, frequência, quantidade e descrição. Não vão: valor no contrato, avanço
 * ajustado à mão, OS, material nem medição.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { paraData, textoPercentual } from "@/lib/projetos/regras";
import { MSG_ETAPA_JA_EXISTE, nomesRepetidos, type CopiaDaEtapa } from "@/lib/projetos/repetir-etapa";
import { ErroProjeto, MSG_ETAPA_NAO_ENCONTRADA, MSG_PROJETO_INATIVO, registrar, validarVinculosEtapa, type QuemFez } from "@/lib/projetos/servidor";

/** Os feriados que a empresa cadastrou (os nacionais já estão na conta da tela) */
export async function feriadosParaRepetir(empresaId: string): Promise<{ datas: string[]; todoAno: string[] }> {
  const fs = await prisma.feriado.findMany({ where: { empresaId, ativo: true }, select: { data: true, todoAno: true } });
  const dias = (t: boolean) => fs.filter((f) => f.todoAno === t).map((f) => f.data.toISOString().slice(0, 10));
  return { datas: dias(false), todoAno: dias(true).map((d) => d.slice(5)) };
}

export async function repetirEtapa(empresaId: string, projetoId: string, etapaId: string, copias: CopiaDaEtapa[], quem: QuemFez) {
  const e = await prisma.projetoEtapa.findFirst({ where: { id: etapaId, projetoId, empresaId }, include: { projeto: { select: { ativo: true } } } });
  if (!e) throw new ErroProjeto(null, MSG_ETAPA_NAO_ENCONTRADA, 404);
  if (!e.projeto.ativo) throw new ErroProjeto(null, MSG_PROJETO_INATIVO, 409);
  // O técnico, a equipe ou o tipo de OS que ficou inativo não vai para etapa nova
  await validarVinculosEtapa(empresaId, e, { tecnicoId: null, equipeId: null, tipoOsId: null });
  return prisma.$transaction(async (tx) => {
    // Um pedido por vez na mesma obra: o segundo clique encontra os nomes já criados
    await tx.$queryRaw(Prisma.sql`SELECT id FROM "projetos" WHERE id = ${projetoId} FOR UPDATE`);
    const etapas = await tx.projetoEtapa.findMany({ where: { projetoId }, orderBy: [{ ordem: "asc" }, { criadoEm: "asc" }, { id: "asc" }], select: { id: true, nome: true } });
    const ja = nomesRepetidos(copias.map((c) => c.nome), etapas.map((x) => x.nome)).indexOf(true);
    if (ja >= 0) throw new ErroProjeto(null, MSG_ETAPA_JA_EXISTE(copias[ja].nome), 409);
    const pos = etapas.findIndex((x) => x.id === etapaId);
    // sem-empresa: as etapas são da obra conferida com a empresa acima
    for (const [i, x] of etapas.entries()) await tx.projetoEtapa.update({ where: { id: x.id }, data: { ordem: i + 1 + (i > pos ? copias.length : 0) } });
    await tx.projetoEtapa.createMany({ data: copias.map((c, k) => ({
      empresaId, projetoId, ordem: pos + 2 + k, nome: c.nome, dataInicio: paraData(c.dataInicio), dataFim: paraData(c.dataFim),
      descricao: e.descricao, peso: e.peso, tecnicoId: e.tecnicoId, equipeId: e.equipeId, tipoOsId: e.tipoOsId,
      quantidadePrevista: e.quantidadePrevista, unidadeQuantidade: e.unidadeQuantidade, frequenciaOs: e.frequenciaOs,
    })) });
    await registrar(tx, empresaId, projetoId, quem, "ETAPA_CRIADA", `Repetição de ${e.nome} (peso ${textoPercentual(Number(e.peso))} cada): ${copias.map((c) => c.nome).join("; ")}`);
    return { criadas: copias.length };
  });
}
