/**
 * A revisão e a assinatura do responsável técnico (servidor). Vale para o relatório cujo modelo exige
 * (relatorio_modelos.exige_rt, guardado no relatório na emissão). Quem assina: o RT do plano PMOC da OS, o do contrato ou
 * o principal da empresa, nesta ordem, logado com o usuário dele.
 *
 * A assinatura vale para o serviço que foi lido: a marca do conteúdo (relatorios_os.rt_conteudo) sai do que foi gravado
 * na execução. Reabriu a OS, outra visita concluiu ou alguém mudou o conteúdo: o relatório volta a esperar.
 */
import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { modeloDoRelatorio } from "@/lib/relatorio-os/modelo-server";
import { MSG_RT_MUDOU, MSG_RT_OS_ABERTA, MSG_SEM_ASSINATURA_RT, MSG_SO_O_RT, type RevisaoRt } from "@/lib/relatorio-os/revisao-rt";
import { registroRt } from "@/lib/rt/registro";
import { minhaAssinaturaAtual } from "@/lib/tecnico/assinatura-tecnico";

export const ACAO_RT_ASSINOU = "Relatório revisado e assinado pelo responsável técnico";

const porId = { orderBy: { id: "asc" as const } };
const FOTO = { id: true, legenda: true, noRelatorio: true } as const;
/**
 * O que a assinatura cobre, como está gravado (não como a tela mostra: mudar o desenho do relatório não derruba o
 * assinado). Campo novo aqui muda a marca de todos: os já assinados voltariam a esperar.
 */
const SELECT_EXECUCAO = {
  id: true, titulo: true, tipoOsId: true, tecnicoId: true, iniciadaEm: true, concluidaEm: true, observacao: true, resumo: true,
  acompanhanteNome: true, acompanhanteFuncao: true, relatorioConclusao: true, relatorioProximoPasso: true, relatorioTexto: true,
  higienizacaoProduto: true, higienizacaoFabricante: true, higienizacaoRegistro: true, higienizacaoMetodo: true,
  equipamentos: { ...porId, select: { equipamentoId: true, feito: true, observacao: true, situacao: true, necessidade: true } },
  checklistRespostas: { ...porId, select: { itemId: true, equipamentoId: true, textoItem: true, status: true, valor: true, observacao: true } },
  respostas: { ...porId, select: { campoId: true, resposta: true, respondidoEm: true } },
  respostasEquipamento: { ...porId, select: { campoId: true, equipamentoId: true, resposta: true, respondidoEm: true } },
  fotosAtendimento: { ...porId, select: { ...FOTO, equipamentoId: true, itemId: true, momento: true } },
  anexosOs: { ...porId, where: { tipo: { startsWith: "image/" } }, select: { id: true, legenda: true, noRelatorio: true } },
  servicosAdicionais: { ...porId, select: { equipamentoId: true, descricao: true, fotos: { ...porId, select: FOTO } } },
  materiaisCampo: { ...porId, where: { removidoEm: null }, select: { equipamentoId: true, descricao: true, unidade: true, quantidade: true } },
} as const;

/** A marca do conteúdo da OS: muda quando muda o que foi feito */
export async function marcaDoConteudo(osId: string, empresaId: string): Promise<string> {
  const [os, atividades] = await Promise.all([
    prisma.ordemServico.findFirst({ where: { id: osId, empresaId }, select: { descricao: true, observacoes: true } }),
    prisma.atividadeOs.findMany({ where: { ordemServicoId: osId, empresaId, status: "CONCLUIDA" }, ...porId, select: SELECT_EXECUCAO }),
  ]);
  return createHash("sha256").update(JSON.stringify([os, atividades])).digest("hex");
}

const RT = { select: { id: true, nome: true, crea: true, ativo: true, email: true } } as const;
/** Quem responde pelo serviço da OS: o do plano PMOC, o do contrato ou o principal da empresa */
async function responsavelDaOs(osId: string, empresaId: string) {
  const os = await prisma.ordemServico.findFirst({
    where: { id: osId, empresaId },
    select: {
      status: true, empresa: { select: { responsavelTecnico: RT } },
      contrato: { select: { artNumero: true, responsavelTecnico: RT } },
      pmocExecucoes: { take: 1, orderBy: { criadoEm: "asc" }, select: { pmoc: { select: { artNumero: true, responsavelTecnico: RT } } } },
    },
  });
  if (!os) return null;
  const plano = os.pmocExecucoes[0]?.pmoc, vinculo = [plano, os.contrato].find((v) => v?.responsavelTecnico);
  return { concluida: os.status === "CONCLUIDA", rt: vinculo?.responsavelTecnico ?? os.empresa.responsavelTecnico, art: vinculo?.artNumero?.trim() || null };
}

/** O responsável técnico assina com o usuário dele, ligado pelo e-mail do cadastro (lib/tecnico/sessao) */
async function semAcesso(rt: { ativo: boolean; email: string | null }, empresaId: string): Promise<boolean> {
  const email = rt.email?.trim();
  if (!rt.ativo || !email) return true;
  return !(await prisma.usuario.findFirst({ where: { empresaId, ativo: true, email: { equals: email, mode: "insensitive" } }, select: { id: true } }));
}

const doRelatorio = (osId: string, empresaId: string) => prisma.relatorioOs.findFirst({
  where: { ordemServicoId: osId, empresaId, escopo: "GERAL" }, orderBy: { criadoEm: "desc" },
  select: { id: true, rtRevisadoEm: true, rtNome: true, rtRegistro: true, rtAssinatura: true, rtConteudo: true },
});

/** A situação da revisão; null = o modelo da OS não exige responsável técnico */
export async function revisaoRtDaOs(osId: string, empresaId: string): Promise<RevisaoRt | null> {
  if (!(await modeloDoRelatorio(osId, empresaId))?.exigeRt) return null;
  const [r, os] = await Promise.all([doRelatorio(osId, empresaId), responsavelDaOs(osId, empresaId)]);
  if (!os) return null;
  const assinado = !!r?.rtRevisadoEm && !!r.rtAssinatura;
  if (assinado && os.concluida && r.rtConteudo === (await marcaDoConteudo(osId, empresaId))) {
    return { situacao: "ASSINADO", assinatura: { nome: r.rtNome ?? "", registro: r.rtRegistro, art: os.art, em: r.rtRevisadoEm!, url: r.rtAssinatura! } };
  }
  return { situacao: "PENDENTE", rt: os.rt && { id: os.rt.id, nome: os.rt.nome, semAcesso: await semAcesso(os.rt, empresaId) }, osConcluida: os.concluida, mudou: assinado };
}

/** O relatório ainda não pode sair para o cliente */
export const aguardaRt = async (osId: string, empresaId: string): Promise<boolean> => (await revisaoRtDaOs(osId, empresaId))?.situacao === "PENDENTE";

/** O mesmo, para o relatório já lido pelo link do cliente: só o da OS inteira espera a revisão */
export const linkAguardaRt = async (r: { ordemServicoId: string; empresaId: string; escopo: string }): Promise<boolean> =>
  r.escopo === "GERAL" && (await aguardaRt(r.ordemServicoId, r.empresaId));

type Recusa = { erro: string; status: number };
/** O responsável técnico assina. `marca`: a do relatório que a pessoa leu; mudou no meio, nada é gravado */
export async function assinarComoRt(
  ator: { empresaId: string; usuarioId: string; tecnicoId: string | null }, osId: string, marca: string,
): Promise<Recusa | { ok: true; nome: string }> {
  const { empresaId, usuarioId, tecnicoId } = ator;
  const [r, os, modelo] = await Promise.all([doRelatorio(osId, empresaId), responsavelDaOs(osId, empresaId), modeloDoRelatorio(osId, empresaId)]);
  if (!r || !os || !modelo?.exigeRt) return { erro: "Registro não encontrado. Atualize a página.", status: 404 };
  if (!os.rt || os.rt.id !== tecnicoId) return { erro: MSG_SO_O_RT, status: 403 };
  if (!os.concluida) return { erro: MSG_RT_OS_ABERTA, status: 409 };
  const [atual, assinatura] = await Promise.all([marcaDoConteudo(osId, empresaId), minhaAssinaturaAtual(empresaId, os.rt.id)]);
  if (atual !== marca) return { erro: MSG_RT_MUDOU, status: 409 };
  if (!assinatura) return { erro: MSG_SEM_ASSINATURA_RT, status: 409 };
  const { nome, crea } = os.rt;
  await prisma.$transaction([
    prisma.relatorioOs.update({
      where: { id: r.id },
      data: { rtRevisadoEm: new Date(), rtRevisadoPorId: usuarioId, rtNome: nome, rtRegistro: registroRt(crea), rtAssinatura: assinatura.url, rtConteudo: marca },
    }),
    prisma.osHistorico.create({ data: { ordemServicoId: osId, usuarioId, acao: ACAO_RT_ASSINOU, detalhes: nome } }),
  ]);
  return { ok: true, nome };
}
