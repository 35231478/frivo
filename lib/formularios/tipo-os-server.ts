/**
 * O formulário vinculado ao TIPO DE OS (formulario_vinculos, alvo TIPO_OS): respondido uma vez por atividade, sem
 * equipamento. As respostas ficam em atividade_respostas, que o relatório já lê, e são espelhadas no modelo novo.
 *  - Um tipo de OS pode ter mais de um formulário; o mesmo formulário entra uma vez só.
 *  - O formulário arquivado some de quem não respondeu; quem respondeu continua vendo, sem exigir.
 *  - Na atividade já concluída, só o que foi respondido ou o que já estava vinculado quando ela terminou, sem exigir.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { SELECT_CONDICOES } from "@/lib/formularios/condicoes-server";
import { condicaoDoCampo, type CondicaoPergunta } from "@/lib/formularios/perguntas";
import { SO_FORMULARIO } from "@/lib/formularios/modelo-novo";
import { faltasDosFormularios, mensagemFaltaFormularios, type FaltaFormulario, type FormularioDaAtividade } from "@/lib/execucao/pendencias";

export interface VinculoTipoOs { formularioId: string; obrigatorioIniciar: boolean; obrigatorioConcluir: boolean; obrigatorioImpedir: boolean; criadoEm: Date }

/** Os formulários vinculados a este tipo de OS (o repetido junta as obrigações) */
export async function vinculosDoTipoOs(empresaId: string, tipoOsId: string | null): Promise<VinculoTipoOs[]> {
  return tipoOsId ? (await vinculosDosTiposOs(empresaId, [tipoOsId])).get(tipoOsId) ?? [] : [];
}

/** Os de vários tipos de OS, numa leitura só: tipoOsId → os vínculos dele (o tipo sem formulário não aparece) */
async function vinculosDosTiposOs(empresaId: string, tipoOsIds: string[]): Promise<Map<string, VinculoTipoOs[]>> {
  const linhas = tipoOsIds.length ? await prisma.formularioVinculo.findMany({
    where: { empresaId, alvo: "TIPO_OS", tipoOsId: { in: tipoOsIds }, formulario: { empresaId, ...SO_FORMULARIO } },
    orderBy: [{ criadoEm: "asc" }, { id: "asc" }],
    select: { tipoOsId: true, formularioId: true, obrigatorioIniciar: true, obrigatorioConcluir: true, obrigatorioImpedir: true, criadoEm: true },
  }) : [];
  const porTipo = new Map<string, Omit<(typeof linhas)[number], "tipoOsId">[]>();
  for (const { tipoOsId, ...v } of linhas) porTipo.set(tipoOsId!, [...(porTipo.get(tipoOsId!) ?? []), v]);
  return new Map([...porTipo].map(([t, vs]) => [t, juntarRepetidos(vs)]));
}

function juntarRepetidos(linhas: VinculoTipoOs[]): VinculoTipoOs[] {
  const porForm = new Map<string, VinculoTipoOs>();
  for (const v of linhas) {
    const ja = porForm.get(v.formularioId);
    porForm.set(v.formularioId, !ja ? v : {
      ...ja, obrigatorioIniciar: ja.obrigatorioIniciar || v.obrigatorioIniciar, obrigatorioConcluir: ja.obrigatorioConcluir || v.obrigatorioConcluir,
      obrigatorioImpedir: ja.obrigatorioImpedir || v.obrigatorioImpedir,
    });
  }
  return [...porForm.values()];
}

export type CampoDaAtividade = {
  id: string; label: string; descricao?: string | null; tipo: string; obrigatorio: boolean; ordem: number; opcoes: unknown; ativo: boolean; condicao?: CondicaoPergunta | null;
};
export type FormularioDaAtividadeCarregado = Omit<FormularioDaAtividade, "campos"> & { campos: CampoDaAtividade[] };

export interface AtividadeComFormularios { id: string; tipoOsId: string | null; status: string; concluidaEm?: Date | null }

/** Os formulários do tipo de OS nesta atividade, com as respostas dela. Vazio = o tipo não tem formulário */
export async function formulariosDaAtividade(empresaId: string, a: AtividadeComFormularios): Promise<FormularioDaAtividadeCarregado[]> {
  return (await formulariosDasAtividades(empresaId, [a])).get(a.id)!;
}

/** Os de várias atividades, com as mesmas consultas de uma só: atividadeId → os formulários dela */
export async function formulariosDasAtividades(empresaId: string, atividades: readonly AtividadeComFormularios[]): Promise<Map<string, FormularioDaAtividadeCarregado[]>> {
  const doTipoOs = await vinculosDosTiposOs(empresaId, [...new Set(atividades.flatMap((a) => a.tipoOsId ?? []))]);
  const vinculosDe = (a: AtividadeComFormularios) => (a.tipoOsId ? doTipoOs.get(a.tipoOsId) ?? [] : []);
  const ids = atividades.filter((a) => vinculosDe(a).length).map((a) => a.id);
  if (!ids.length) return new Map(atividades.map((a) => [a.id, []]));
  const formularioIds = [...new Set(atividades.flatMap((a) => vinculosDe(a).map((v) => v.formularioId)))];
  const [respostas, formularios] = await Promise.all([
    prisma.atividadeResposta.findMany({ where: { atividadeId: { in: ids }, formularioId: { in: formularioIds } }, select: { atividadeId: true, formularioId: true, campoId: true, resposta: true, arquivoUrl: true } }),
    prisma.formularioTemplate.findMany({
      where: { empresaId, id: { in: formularioIds } },
      select: {
        id: true, nome: true, ativo: true,
        campos: {
          where: { OR: [{ ativo: true }, { respostas: { some: { atividadeId: { in: ids } } } }] }, orderBy: { ordem: "asc" },
          select: { id: true, label: true, descricao: true, tipo: true, obrigatorio: true, ordem: true, opcoes: true, ativo: true, condicoes: SELECT_CONDICOES },
        },
      } satisfies Prisma.FormularioTemplateSelect,
    }),
  ]);
  const porId = new Map(formularios.map((f) => [f.id, f]));
  return new Map(atividades.map((a) => [a.id, montarDaAtividade(a, vinculosDe(a), porId, respostas.filter((r) => r.atividadeId === a.id))]));
}

type FormularioLido = { id: string; nome: string; ativo: boolean; campos: (Omit<CampoDaAtividade, "condicao"> & Parameters<typeof condicaoDoCampo>[0])[] };
type RespostaDaAtividade = { formularioId: string; campoId: string; resposta: string | null; arquivoUrl: string | null };

/** Os formulários de uma atividade, com o que já foi lido */
function montarDaAtividade(a: AtividadeComFormularios, vinculos: VinculoTipoOs[], porId: Map<string, FormularioLido>, respostas: RespostaDaAtividade[]): FormularioDaAtividadeCarregado[] {
  // O campo removido só aparece na atividade que já o respondeu
  const respondidos = new Set(respostas.map((r) => r.campoId));
  const fim = a.status === "CONCLUIDA" ? a.concluidaEm ?? null : null;
  return vinculos.flatMap((v) => {
    const f = porId.get(v.formularioId);
    if (!f) return [];
    const minhas = respostas.filter((r) => r.formularioId === f.id);
    if (!minhas.length && (!f.ativo || (fim && v.criadoEm > fim))) return [];
    const cobra = f.ativo && a.status !== "CONCLUIDA";
    return [{
      id: f.id, nome: f.nome,
      obrigatorioIniciar: v.obrigatorioIniciar && cobra, obrigatorioConcluir: v.obrigatorioConcluir && cobra, obrigatorioImpedir: v.obrigatorioImpedir && cobra,
      campos: f.campos.filter((c) => c.ativo || respondidos.has(c.id)).map(({ condicoes, ...c }) => ({ ...c, ...(c.ativo ? {} : { obrigatorio: false }), condicao: condicaoDoCampo({ condicoes }) })),
      respostas: Object.fromEntries(minhas.map((r) => [r.campoId, { resposta: r.resposta, arquivoUrl: r.arquivoUrl }])),
    }];
  });
}

/** O que falta nos formulários obrigatórios deste momento, pronto para a recusa; null = nada falta */
export const travaDosFormularios = async (empresaId: string, atividadeId: string, quando: "iniciar" | "impedir") => mensagemFaltaFormularios(await faltamNosFormularios(empresaId, atividadeId, quando), quando);

/** O mesmo, formulário por formulário */
export async function faltamNosFormularios(empresaId: string, atividadeId: string, quando: "iniciar" | "impedir", /** Só estas perguntas (D-81) */ so?: (campoId: string) => boolean): Promise<FaltaFormulario[]> {
  const a = await prisma.atividadeOs.findFirst({ where: { id: atividadeId, empresaId }, select: { id: true, tipoOsId: true, status: true, concluidaEm: true } });
  if (!a?.tipoOsId) return [];
  const chave = quando === "iniciar" ? "obrigatorioIniciar" : "obrigatorioImpedir";
  if (!(await prisma.formularioVinculo.findFirst({ where: { empresaId, alvo: "TIPO_OS", tipoOsId: a.tipoOsId, [chave]: true }, select: { id: true } }))) return [];
  const forms = await formulariosDaAtividade(empresaId, a);
  return faltasDosFormularios(so ? forms.map((f) => ({ ...f, campos: f.campos.map((c) => (so(c.id) ? c : { ...c, obrigatorio: false })) })) : forms, quando);
}
