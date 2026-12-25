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
import { faltasDosFormularios, mensagemFaltaFormularios, type FormularioDaAtividade } from "@/lib/execucao/pendencias";

export interface VinculoTipoOs { formularioId: string; obrigatorioIniciar: boolean; obrigatorioConcluir: boolean; obrigatorioImpedir: boolean; criadoEm: Date }

/** Os formulários vinculados a este tipo de OS (o repetido junta as obrigações) */
export async function vinculosDoTipoOs(empresaId: string, tipoOsId: string | null): Promise<VinculoTipoOs[]> {
  if (!tipoOsId) return [];
  const linhas = await prisma.formularioVinculo.findMany({
    where: { empresaId, alvo: "TIPO_OS", tipoOsId, formulario: { empresaId, ...SO_FORMULARIO } },
    orderBy: [{ criadoEm: "asc" }, { id: "asc" }],
    select: { formularioId: true, obrigatorioIniciar: true, obrigatorioConcluir: true, obrigatorioImpedir: true, criadoEm: true },
  });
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

/** Os formulários do tipo de OS nesta atividade, com as respostas dela. Vazio = o tipo não tem formulário */
export async function formulariosDaAtividade(
  empresaId: string, a: { id: string; tipoOsId: string | null; status: string; concluidaEm?: Date | null },
): Promise<FormularioDaAtividadeCarregado[]> {
  const vinculos = await vinculosDoTipoOs(empresaId, a.tipoOsId);
  if (!vinculos.length) return [];
  const [respostas, formularios] = await Promise.all([
    prisma.atividadeResposta.findMany({ where: { atividadeId: a.id, formularioId: { in: vinculos.map((v) => v.formularioId) } }, select: { formularioId: true, campoId: true, resposta: true, arquivoUrl: true } }),
    prisma.formularioTemplate.findMany({
      where: { empresaId, id: { in: vinculos.map((v) => v.formularioId) } },
      select: {
        id: true, nome: true, ativo: true,
        campos: {
          where: { OR: [{ ativo: true }, { respostas: { some: { atividadeId: a.id } } }] }, orderBy: { ordem: "asc" },
          select: { id: true, label: true, descricao: true, tipo: true, obrigatorio: true, ordem: true, opcoes: true, ativo: true, condicoes: SELECT_CONDICOES },
        },
      } satisfies Prisma.FormularioTemplateSelect,
    }),
  ]);
  const porId = new Map(formularios.map((f) => [f.id, f]));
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
      campos: f.campos.map(({ condicoes, ...c }) => ({ ...c, ...(c.ativo ? {} : { obrigatorio: false }), condicao: condicaoDoCampo({ condicoes }) })),
      respostas: Object.fromEntries(minhas.map((r) => [r.campoId, { resposta: r.resposta, arquivoUrl: r.arquivoUrl }])),
    }];
  });
}

/** O que falta nos formulários obrigatórios deste momento, pronto para a recusa; null = nada falta */
export async function travaDosFormularios(empresaId: string, atividadeId: string, quando: "iniciar" | "impedir"): Promise<string | null> {
  const a = await prisma.atividadeOs.findFirst({ where: { id: atividadeId, empresaId }, select: { id: true, tipoOsId: true, status: true, concluidaEm: true } });
  if (!a?.tipoOsId) return null;
  const chave = quando === "iniciar" ? "obrigatorioIniciar" : "obrigatorioImpedir";
  if (!(await prisma.formularioVinculo.findFirst({ where: { empresaId, alvo: "TIPO_OS", tipoOsId: a.tipoOsId, [chave]: true }, select: { id: true } }))) return null;
  return mensagemFaltaFormularios(faltasDosFormularios(await formulariosDaAtividade(empresaId, a), quando), quando);
}
