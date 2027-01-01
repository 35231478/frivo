/**
 * O formulário escolhido para UMA atividade (atividade_formularios): vale no lugar do vínculo do tipo de OS, por tipo de
 * equipamento. Sem escolha, o vínculo do tipo de OS, como sempre. Usado pelas OS da obra (teste e start-up).
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { campoFormularioSchema } from "@/lib/formulario-schema";
import { modelosDaAtividade } from "@/lib/checklist/modelos-server";
import { BIBLIOTECA, modeloDaBiblioteca, modeloDaOrigem, nomeLivre, origemDoModelo } from "@/lib/formularios/biblioteca";
import { criarFormulario } from "@/lib/formularios/criar-server";
import { SO_FORMULARIO, vinculosDosTipos, type VinculoLido } from "@/lib/formularios/modelo-novo";
import { SERVICO_DA_FINALIDADE, familiaDoTipo, type FinalidadeFormulario, type FormulariosDaObra } from "@/lib/formularios/da-atividade";

type Db = Prisma.TransactionClient | typeof prisma;

/** Os vínculos que valem nesta atividade: os escolhidos para ela e, nos outros tipos, os do tipo de OS */
export async function vinculosDaAtividade(empresaId: string, atividadeId: string, tipoOsId: string | null, tipoIds: readonly string[], db: Db = prisma): Promise<VinculoLido[]> {
  return (await vinculosDasAtividades(empresaId, [{ id: atividadeId, tipoOsId, tipoIds }], db)).get(atividadeId)!;
}

/** Os de várias atividades, com as mesmas consultas de uma só: atividadeId → os vínculos dela */
export async function vinculosDasAtividades(
  empresaId: string, atividades: readonly { id: string; tipoOsId: string | null; tipoIds: readonly string[] }[], db: Db = prisma, novo?: boolean,
): Promise<Map<string, VinculoLido[]>> {
  const comTipo = atividades.filter((a) => a.tipoIds.length);
  const tipoIds = [...new Set(comTipo.flatMap((a) => a.tipoIds))], tipoOsIds = [...new Set(comTipo.flatMap((a) => a.tipoOsId ?? []))];
  const [escolhidos, dosTipos] = comTipo.length ? await Promise.all([
    db.atividadeFormulario.findMany({ where: { empresaId, atividadeId: { in: comTipo.map((a) => a.id) }, tipoEquipamentoId: { in: tipoIds } }, select: { atividadeId: true, tipoEquipamentoId: true, formularioId: true } }),
    vinculosDosTipos(empresaId, tipoOsIds, tipoIds, db, novo),
  ]) : [[], []];
  return new Map(atividades.map((a) => {
    const daAtividade = (x: { tipoEquipamentoId: string }) => a.tipoIds.includes(x.tipoEquipamentoId);
    return [a.id, juntarVinculos(a.tipoOsId,
      escolhidos.filter((x) => x.atividadeId === a.id && daAtividade(x)).map(({ tipoEquipamentoId, formularioId }) => ({ tipoEquipamentoId, formularioId })),
      a.tipoOsId ? dosTipos.filter((v) => v.tipoOsId === a.tipoOsId && daAtividade(v)) : [])];
  }));
}

function juntarVinculos(tipoOsId: string | null, escolhidos: { tipoEquipamentoId: string; formularioId: string }[], doTipo: VinculoLido[]): VinculoLido[] {
  if (!escolhidos.length) return doTipo;
  const tem = new Set(escolhidos.map((x) => x.tipoEquipamentoId));
  return [
    ...doTipo.filter((v) => !tem.has(v.tipoEquipamentoId)),
    // a obrigação de concluir é do vínculo do tipo de OS: a do mesmo formulário continua valendo
    ...escolhidos.map((x) => {
      const igual = doTipo.find((v) => v.tipoEquipamentoId === x.tipoEquipamentoId && v.formularioId === x.formularioId);
      return { ...x, tipoOsId: tipoOsId ?? "", obrigatorioConcluir: igual?.obrigatorioConcluir ?? false, obrigatorioImpedir: igual?.obrigatorioImpedir ?? false };
    }),
  ];
}

/** O que a janela oferece: os formulários da empresa e, da biblioteca, os do serviço que ela ainda não tem */
export async function formulariosParaEscolher(empresaId: string, tipoIds: readonly string[], finalidade: FinalidadeFormulario): Promise<FormulariosDaObra> {
  const [tipos, formularios] = await Promise.all([
    prisma.tipoEquipamentoCustom.findMany({ where: { empresaId, id: { in: [...tipoIds] } }, orderBy: { nome: "asc" }, select: { id: true, nome: true } }),
    prisma.formularioTemplate.findMany({ where: { empresaId, ativo: true, arquivadoEm: null, ...SO_FORMULARIO }, orderBy: [{ nome: "asc" }, { id: "asc" }], select: { id: true, nome: true, origemBiblioteca: true } }),
  ]);
  const servico = SERVICO_DA_FINALIDADE[finalidade];
  const copia = new Map(formularios.flatMap((f) => { const m = modeloDaOrigem(f.origemBiblioteca); return m ? [[m, f.id] as const] : []; }).reverse());
  return {
    tipos: tipos.map((t) => { const m = `${familiaDoTipo(t.nome)}/${servico}`; return { ...t, sugestao: copia.has(m) ? `f:${copia.get(m)}` : `b:${m}` }; }),
    opcoes: [
      ...formularios.map((f) => ({ valor: `f:${f.id}`, nome: f.nome })),
      ...BIBLIOTECA.filter((m) => m.servico === servico && !copia.has(m.id)).map((m) => ({ valor: `b:${m.id}`, nome: m.nome })),
    ],
  };
}

export class FormularioInvalido extends Error {}
export const MSG_FORMULARIO_INVALIDO = "Formulário não encontrado. Atualize a página.";

/** O id do formulário da escolha; o modelo da biblioteca vira cópia da empresa uma vez só (com a trava, sem duplicar) */
async function idDaEscolha(tx: Prisma.TransactionClient, ctx: { empresaId: string; usuarioId?: string | null }, valor: string, finalidade: FinalidadeFormulario): Promise<string> {
  const { empresaId } = ctx;
  if (valor.startsWith("f:")) {
    const f = await tx.formularioTemplate.findFirst({ where: { id: valor.slice(2), empresaId, ativo: true, arquivadoEm: null, ...SO_FORMULARIO }, select: { id: true } });
    if (!f) throw new FormularioInvalido(MSG_FORMULARIO_INVALIDO);
    return f.id;
  }
  const modelo = valor.startsWith("b:") ? modeloDaBiblioteca(valor.slice(2)) : null;
  if (!modelo || modelo.servico !== SERVICO_DA_FINALIDADE[finalidade]) throw new FormularioInvalido(MSG_FORMULARIO_INVALIDO);
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`biblioteca:${empresaId}:${modelo.id}`}))`;
  const ja = await tx.formularioTemplate.findFirst({ where: { empresaId, ativo: true, arquivadoEm: null, origemBiblioteca: { startsWith: `${modelo.id}@` } }, orderBy: { criadoEm: "asc" }, select: { id: true } });
  if (ja) return ja.id;
  const nomes = await tx.formularioTemplate.findMany({ where: { empresaId, origemLegado: null, nome: { startsWith: modelo.nome, mode: "insensitive" } }, select: { nome: true } });
  const f = await criarFormulario(tx, ctx, { nome: nomeLivre(modelo.nome, nomes.map((x) => x.nome)), descricao: modelo.descricao, origemBiblioteca: origemDoModelo(modelo) },
    modelo.perguntas.map(({ fonte: _f, ...p }) => campoFormularioSchema.parse(p)), "importou o formulário da biblioteca pela obra");
  return f.id;
}

/** Grava o formulário de cada tipo de equipamento nesta atividade (o tipo já escolhido troca de formulário) */
export async function definirFormulariosDaAtividade(tx: Prisma.TransactionClient, ctx: { empresaId: string; usuarioId?: string | null }, atividadeId: string,
  escolhas: Readonly<Record<string, string>>, tiposPresentes: readonly string[], finalidade: FinalidadeFormulario) {
  const ids = new Map<string, string>();
  for (const tipoEquipamentoId of new Set(tiposPresentes)) {
    const valor = escolhas[tipoEquipamentoId];
    if (!valor) continue;
    if (!ids.has(valor)) ids.set(valor, await idDaEscolha(tx, ctx, valor, finalidade));
    const formularioId = ids.get(valor)!;
    await tx.atividadeFormulario.upsert({
      where: { atividadeId_tipoEquipamentoId: { atividadeId, tipoEquipamentoId } },
      create: { empresaId: ctx.empresaId, atividadeId, tipoEquipamentoId, formularioId, finalidade },
      update: { formularioId, finalidade },
    });
  }
}

/**
 * O tipo com formulário escolhido não responde o checklist GERAL (a rotina da preventiva) nesta atividade: fica guardado
 * "sem checklist". O modelo próprio do tipo de OS continua valendo, porque a empresa o escolheu para este serviço.
 */
export async function semChecklistGeral(empresaId: string, atividadeId: string) {
  const a = await prisma.atividadeOs.findFirst({
    where: { id: atividadeId, empresaId },
    select: { id: true, empresaId: true, tipoOsId: true, status: true, iniciadaEm: true, criadoEm: true, formulariosDaAtividade: { select: { tipoEquipamentoId: true } } },
  });
  if (!a?.formulariosDaAtividade.length) return;
  const modelos = await modelosDaAtividade(a, a.formulariosDaAtividade.map((x) => x.tipoEquipamentoId), { congelar: false });
  const gerais = [...modelos].filter(([, m]) => m === null).map(([t]) => t);
  if (gerais.length) await prisma.atividadeChecklistModelo.createMany({ data: gerais.map((tipoEquipamentoId) => ({ empresaId, atividadeId, tipoEquipamentoId, modeloId: null, semChecklist: true })), skipDuplicates: true });
}
