/**
 * T5 (leva de campo 05/12) — DESVINCULAR equipamento da OS, lado do SERVIDOR. A mesma ação para o app (a fila de
 * sincronização, `canal: "app"`) e o escritório (a tela da OS, `canal: "escritorio"`); as regras puras e os textos ficam
 * em lib/tecnico/desvincular.
 *
 *  - `desvincular`: sem nada lançado, só o vínculo sai. Se o servidor já tem algo (de outro aparelho, do escritório),
 *    recusa (409) — nada se apaga calado.
 *  - `apagar`: o vínculo, as respostas do checklist, as fotos e o formulário saem das tabelas da execução (então nunca
 *    entram no relatório) e ficam guardados em `os_equipamentos_removidos`, recuperáveis pelo escritório até a OS ser
 *    concluída. Os materiais ficam na OS, sem o equipamento (o material foi usado; a baixa do estoque não muda).
 *  - `mover`: tudo vai para outro equipamento DESTA atividade (respostas, fotos, formulário, observação, materiais e as
 *    fotos do serviço que apontavam para ele). Item respondido nos dois: recusa (409).
 *  - App: só o vinculado EM CAMPO (a coluna `vinculado_em_campo_por_id`; o cadastro em campo dele de antes da coluna
 *    também), por quem vinculou ou pelo responsável (líder) da atividade; com fotos ou respostas de um colega, só o
 *    responsável; a permissão da empresa (Equipes › App do colaborador). O escritório segue a permissão da OS.
 *  - OS (ou atividade) concluída: não desvincula. Fica no histórico da OS (quem, quando, o quê). A comissão da OS é
 *    refeita na hora (a mesma conta do retrato: lib/comissoes/executor-server › sincronizarExecutor).
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { espelharRespostasDaAtividade } from "@/lib/formularios/modelo-novo";
import { espelharChecklistDaAtividade } from "@/lib/formularios/checklist-novo";
import { STATUS_BLOQUEADOS } from "@/lib/execucao/dados";
import { osEncerrada } from "@/lib/os/prazo-execucao";
import { carregarConfigApp } from "@/lib/tecnico/config-app-server";
import { ehLiderDaAtividade } from "@/lib/execucao/autoria";
import { cadastradosEmCampoPor } from "@/lib/execucao/desfazer-cadastro";
import { nomeEquipamento } from "@/lib/execucao/vinculos";
import { sincronizarExecutor } from "@/lib/comissoes/executor-server";
import { semDerrubar, sincronizarOcorrenciaDaResposta } from "@/lib/pmoc-ocorrencias-auto-server";
import { ACAO_AUTO_DESFEITA, ORIGENS_DO_CHECKLIST } from "@/lib/pmoc-ocorrencias-auto";
import { registrarHistorico } from "@/lib/pmoc-documento-server";
import {
  ACAO_DESVINCULADO, ACAO_DESVINCULADO_APAGADO, ACAO_DESVINCULADO_MOVIDO, ACAO_REMOVIDO_RECUPERADO, MSG_CONFLITO_MOVER, MSG_DESTINO_FORA,
  MSG_DESVINCULAR_DESLIGADO, MSG_JA_FORA, MSG_OS_CONCLUIDA, MSG_PREVISTO, MSG_SO_QUEM_VINCULOU, MSG_TEM_REGISTROS, msgSoResponsavel, nadaLancado,
  textoContagem, type Desvincular, type DesvinculoRetrato, type ModoDesvincular, type OQueExiste,
} from "@/lib/tecnico/desvincular";
import type { ContextoExecucao } from "@/lib/execucao/contexto";
import type { ResultadoAcao } from "@/lib/execucao/acoes";
import { NOME_APP } from "@/lib/colaborador/app";

const ok = <T>(dados: T, status = 200): ResultadoAcao<T> => ({ ok: true, status, dados });
const erro = (status: number, mensagem: string, extra?: Record<string, unknown>): ResultadoAcao<never> => ({ ok: false, status, erro: mensagem, extra });
const json = (v: unknown) => JSON.parse(JSON.stringify(v ?? null)) as Prisma.InputJsonValue;
const juntarObs = (a: string | null, b: string | null) => [a, b].map((v) => (v ?? "").trim()).filter(Boolean).join("\n") || null;

export interface ResultadoDesvincular {
  equipamentoId: string; modo: ModoDesvincular; destinoId: string | null;
  /** O registro do que foi apagado (recuperável pelo escritório); null = nada foi apagado */
  removidoId: string | null;
  /** O que havia no equipamento nesta atividade */
  existia: OQueExiste;
  /** Já estava fora da OS: nada a fazer, só avisa */
  aviso: string | null;
}

/** O que o equipamento tem nesta atividade (as linhas inteiras: o apagar as guarda) */
async function linhasDoEquipamento(db: Prisma.TransactionClient | typeof prisma, empresaId: string, atividadeId: string, equipamentoId: string) {
  const onde = { atividadeId, equipamentoId };
  const [respostas, fotos, formulario, materiais] = await Promise.all([
    db.checklistResposta.findMany({ where: onde }),
    db.fotoAtendimento.findMany({ where: onde }),
    db.respostaFormularioEquipamento.findMany({ where: onde }),
    db.atividadeMaterial.findMany({ where: { ...onde, empresaId, removidoEm: null }, select: { id: true } }),
  ]);
  return { respostas, fotos, formulario, materiais };
}

/** Quem, além de `usuarioId` (e do técnico dele), lançou foto ou resposta nas linhas — o nome de cada um */
async function colegasNasLinhas(l: Awaited<ReturnType<typeof linhasDoEquipamento>>, usuarioId: string, tecnicoId: string | null): Promise<string[]> {
  const usuarios = new Set<string>();
  for (const r of l.respostas) if (r.respondidoPorId && r.respondidoPorId !== usuarioId) usuarios.add(r.respondidoPorId);
  for (const f of l.fotos) if (f.criadoPorId && f.criadoPorId !== usuarioId) usuarios.add(f.criadoPorId);
  const tecnicos = new Set(l.formulario.map((f) => f.respondidoPorId).filter((t): t is string => !!t && t !== tecnicoId));
  const [us, ts] = await Promise.all([
    usuarios.size ? prisma.usuario.findMany({ where: { id: { in: [...usuarios] } }, select: { nome: true } }) : [],
    tecnicos.size ? prisma.tecnico.findMany({ where: { id: { in: [...tecnicos] } }, select: { nome: true } }) : [],
  ]);
  return [...new Set([...us, ...ts].map((p) => p.nome.trim().split(/\s+/)[0]).filter(Boolean))];
}

/** A ocorrência automática do PMOC que nasceu de uma resposta apagada e ninguém viu ainda sai junto (a regra do PMOC) */
async function desfazerOcorrenciasDasRespostas(tx: Prisma.TransactionClient, respostaIds: string[], usuarioId: string) {
  if (!respostaIds.length) return;
  const ocorrencias = await tx.pmocOcorrencia.findMany({
    where: { checklistRespostaId: { in: respostaIds }, vistaEm: null, origem: { in: [...ORIGENS_DO_CHECKLIST] } },
    select: { id: true, pmocId: true, descricao: true },
  });
  for (const o of ocorrencias) {
    await tx.pmocOcorrencia.delete({ where: { id: o.id } });
    await registrarHistorico(tx, { pmocId: o.pmocId, usuarioId, acao: ACAO_AUTO_DESFEITA, detalhes: o.descricao.slice(0, 400) });
  }
}

/** A comissão da OS é refeita (o equipamento que saiu deixa de contar; a parte dos outros muda) */
const refazerComissao = (empresaId: string, osId: string) => semDerrubar("comissao", () => sincronizarExecutor(empresaId, { osIds: [osId] }));

export async function desvincularEquipamento(ctx: ContextoExecucao, d: Desvincular): Promise<ResultadoAcao<ResultadoDesvincular>> {
  const { empresaId, usuarioId } = ctx;
  const osId = ctx.atividade.ordemServico.id;
  const atividadeId = ctx.atividade.id;
  const doApp = ctx.canal === "app";
  const base = { equipamentoId: d.equipamentoId, modo: d.modo, destinoId: d.destinoId ?? null, removidoId: null };
  const vazio: OQueExiste = { fotos: 0, respostas: 0, materiais: 0, observacao: false };

  const os = await prisma.ordemServico.findFirst({ where: { id: osId, empresaId }, select: { status: true } });
  if (!os || osEncerrada(os.status) || STATUS_BLOQUEADOS.includes(ctx.atividade.status)) return erro(409, MSG_OS_CONCLUIDA);

  const selVinculo = {
    id: true, feito: true, feitoEm: true, feitoPorId: true, observacao: true, criadoEm: true, vinculadoEmCampoPorId: true,
    equipamento: { select: { nome: true, marca: true, modelo: true } },
  } as const;
  const vinculo = await prisma.atividadeEquipamento.findFirst({ where: { atividadeId, equipamentoId: d.equipamentoId, equipamento: { empresaId } }, select: selVinculo });
  // Já fora da OS (desvinculado por outro caminho): nada a fazer — quem pediu só fica sabendo
  if (!vinculo) return ok({ ...base, existia: vazio, aviso: MSG_JA_FORA });

  // App: a permissão da empresa, o previsto, quem vinculou ou o responsável
  const lider = doApp ? await ehLiderDaAtividade({ empresaId, usuarioId, tecnicoId: ctx.escopo.tecnicoId }, atividadeId) : true;
  if (doApp) {
    if (!(await carregarConfigApp(empresaId)).desvincularEquipamento) return erro(403, MSG_DESVINCULAR_DESLIGADO);
    // Cadastrado em campo por ele antes desta coluna existir: vale o histórico do cadastro (N6)
    const cadastroMeu = !vinculo.vinculadoEmCampoPorId && (await cadastradosEmCampoPor(empresaId, osId, usuarioId, [d.equipamentoId])).has(d.equipamentoId);
    if (!vinculo.vinculadoEmCampoPorId && !cadastroMeu) return erro(403, MSG_PREVISTO);
    if (vinculo.vinculadoEmCampoPorId !== usuarioId && !cadastroMeu && !lider) return erro(403, MSG_SO_QUEM_VINCULOU);
  }

  const linhas = await linhasDoEquipamento(prisma, empresaId, atividadeId, d.equipamentoId);
  const existia: OQueExiste = {
    fotos: linhas.fotos.length, respostas: linhas.respostas.length + linhas.formulario.length, materiais: linhas.materiais.length,
    observacao: !!(vinculo.observacao ?? "").trim(),
  };
  // Fotos ou respostas de um colega: só o responsável confirma
  if (doApp && !lider) {
    const colegas = await colegasNasLinhas(linhas, usuarioId, ctx.escopo.tecnicoId);
    if (colegas.length) return erro(403, msgSoResponsavel(colegas));
  }
  const titulo = nomeEquipamento(vinculo.equipamento);
  const deOnde = doApp ? NOME_APP : "escritório";

  if (d.modo === "desvincular" || nadaLancado(existia)) {
    // Nada se apaga calado: o que chegou ao servidor por outro caminho pede a pergunta de novo
    if (!nadaLancado(existia)) return erro(409, MSG_TEM_REGISTROS, { existe: existia });
    await prisma.atividadeEquipamento.delete({ where: { id: vinculo.id } });
    await prisma.osHistorico.create({ data: { ordemServicoId: osId, usuarioId, acao: ACAO_DESVINCULADO, detalhes: `"${ctx.atividade.titulo}": ${titulo} (${deOnde}). Nada lançado nele.`.slice(0, 1000) } });
    await refazerComissao(empresaId, osId);
    return ok({ ...base, modo: "desvincular", destinoId: null, existia, aviso: null });
  }

  if (d.modo === "mover") {
    const destino = await prisma.atividadeEquipamento.findFirst({ where: { atividadeId, equipamentoId: d.destinoId!, equipamento: { empresaId } }, select: selVinculo });
    if (!destino) return erro(409, MSG_DESTINO_FORA);
    const [itensDestino, camposDestino] = await Promise.all([
      prisma.checklistResposta.findMany({ where: { atividadeId, equipamentoId: d.destinoId! }, select: { itemId: true } }),
      prisma.respostaFormularioEquipamento.findMany({ where: { atividadeId, equipamentoId: d.destinoId! }, select: { campoId: true } }),
    ]);
    const itens = new Set(itensDestino.map((r) => r.itemId));
    const campos = new Set(camposDestino.map((r) => r.campoId));
    if (linhas.respostas.some((r) => itens.has(r.itemId)) || linhas.formulario.some((f) => campos.has(f.campoId))) return erro(409, MSG_CONFLITO_MOVER);
    const onde = { atividadeId, equipamentoId: d.equipamentoId };
    const para = { equipamentoId: d.destinoId! };
    await prisma.$transaction(async (tx) => {
      await tx.checklistResposta.updateMany({ where: onde, data: para });
      await tx.fotoAtendimento.updateMany({ where: onde, data: para });
      await tx.respostaFormularioEquipamento.updateMany({ where: onde, data: para });
      await espelharRespostasDaAtividade(tx, empresaId, atividadeId);
      await espelharChecklistDaAtividade(tx, empresaId, atividadeId);
      await tx.atividadeMaterial.updateMany({ where: { ...onde, empresaId }, data: para });
      await tx.osAnexo.updateMany({ where: { ...onde, ordemServicoId: osId }, data: para });
      // A ocorrência automática ainda não vista acompanha a resposta (o escritório vê o equipamento certo)
      if (linhas.respostas.length) await tx.pmocOcorrencia.updateMany({ where: { checklistRespostaId: { in: linhas.respostas.map((r) => r.id) }, vistaEm: null }, data: para });
      const feito = destino.feito || vinculo.feito;
      await tx.atividadeEquipamento.update({
        where: { id: destino.id },
        data: { observacao: juntarObs(destino.observacao, vinculo.observacao), feito, feitoEm: destino.feitoEm ?? vinculo.feitoEm ?? (feito ? new Date() : null), feitoPorId: destino.feitoPorId ?? vinculo.feitoPorId },
      });
      await tx.atividadeEquipamento.delete({ where: { id: vinculo.id } });
    });
    await prisma.osHistorico.create({ data: {
      ordemServicoId: osId, usuarioId, acao: ACAO_DESVINCULADO_MOVIDO,
      detalhes: `"${ctx.atividade.titulo}": ${titulo} → ${nomeEquipamento(destino.equipamento)} (${deOnde}). Movido: ${textoContagem(existia)}.`.slice(0, 1000),
    } });
    await refazerComissao(empresaId, osId);
    return ok({ ...base, existia, aviso: null });
  }

  // apagar: o que havia vai para os removidos (recuperável até concluir a OS) e sai da execução
  const removidoId = await prisma.$transaction(async (tx) => {
    const r = await tx.osEquipamentoRemovido.create({
      data: {
        empresaId, ordemServicoId: osId, atividadeId, equipamentoId: d.equipamentoId,
        fotos: existia.fotos, respostas: existia.respostas, materiais: existia.materiais, canal: ctx.canal, removidoPorId: usuarioId,
        dados: json({
          vinculo: { feito: vinculo.feito, feitoEm: vinculo.feitoEm, feitoPorId: vinculo.feitoPorId, observacao: vinculo.observacao, criadoEm: vinculo.criadoEm, vinculadoEmCampoPorId: vinculo.vinculadoEmCampoPorId },
          respostas: linhas.respostas, fotos: linhas.fotos, formulario: linhas.formulario, materiais: linhas.materiais.map((m) => m.id),
        }),
      },
      select: { id: true },
    });
    await desfazerOcorrenciasDasRespostas(tx, linhas.respostas.map((x) => x.id), usuarioId);
    const onde = { atividadeId, equipamentoId: d.equipamentoId };
    await tx.checklistResposta.deleteMany({ where: onde });
    await tx.fotoAtendimento.deleteMany({ where: onde });
    await tx.respostaFormularioEquipamento.deleteMany({ where: onde });
    await espelharRespostasDaAtividade(tx, empresaId, atividadeId);
      await espelharChecklistDaAtividade(tx, empresaId, atividadeId);
    if (linhas.materiais.length) await tx.atividadeMaterial.updateMany({ where: { id: { in: linhas.materiais.map((m) => m.id) } }, data: { equipamentoId: null } });
    await tx.atividadeEquipamento.delete({ where: { id: vinculo.id } });
    return r.id;
  });
  await prisma.osHistorico.create({ data: {
    ordemServicoId: osId, usuarioId, acao: ACAO_DESVINCULADO_APAGADO,
    detalhes: `"${ctx.atividade.titulo}": ${titulo} (${deOnde}). Apagado: ${textoContagem(existia)}.${existia.materiais ? " Os materiais ficam na OS, sem o equipamento." : ""}`.slice(0, 1000),
  } });
  await refazerComissao(empresaId, osId);
  return ok({ ...base, removidoId, existia, aviso: null });
}

/* ───────── O retrato do app ───────── */

/**
 * Para o retrato do app: por equipamento, se foi vinculado em campo (e por quem está com o aparelho) e os colegas com
 * fotos ou respostas nele; e se ele é o responsável (líder) da atividade.
 */
export async function desvinculoParaRetrato(empresaId: string, osId: string, atividadeId: string, usuarioId: string, tecnicoId: string | null): Promise<{ porEquipamento: Map<string, DesvinculoRetrato>; lider: boolean }> {
  const [vinculos, respostas, fotos, lider] = await Promise.all([
    prisma.atividadeEquipamento.findMany({ where: { atividadeId }, select: { equipamentoId: true, vinculadoEmCampoPorId: true } }),
    prisma.checklistResposta.findMany({ where: { atividadeId, respondidoPorId: { not: null } }, select: { equipamentoId: true, respondidoPorId: true } }),
    prisma.fotoAtendimento.findMany({ where: { atividadeId, criadoPorId: { not: null } }, select: { equipamentoId: true, criadoPorId: true } }),
    ehLiderDaAtividade({ empresaId, usuarioId, tecnicoId }, atividadeId),
  ]);
  const meusCadastros = await cadastradosEmCampoPor(empresaId, osId, usuarioId, vinculos.filter((v) => !v.vinculadoEmCampoPorId).map((v) => v.equipamentoId));
  const outros = new Map<string, Set<string>>();
  for (const x of [...respostas.map((r) => ({ e: r.equipamentoId, u: r.respondidoPorId! })), ...fotos.map((f) => ({ e: f.equipamentoId, u: f.criadoPorId! }))]) {
    if (x.u === usuarioId) continue;
    (outros.get(x.e) ?? outros.set(x.e, new Set()).get(x.e)!).add(x.u);
  }
  const ids = [...new Set([...outros.values()].flatMap((s) => [...s]))];
  const nomes = new Map((ids.length ? await prisma.usuario.findMany({ where: { id: { in: ids }, empresaId }, select: { id: true, nome: true } }) : []).map((u) => [u.id, u.nome.trim().split(/\s+/)[0]]));
  const porEquipamento = new Map<string, DesvinculoRetrato>();
  for (const v of vinculos) {
    const meu = v.vinculadoEmCampoPorId === usuarioId || meusCadastros.has(v.equipamentoId);
    porEquipamento.set(v.equipamentoId, {
      emCampo: !!v.vinculadoEmCampoPorId || meusCadastros.has(v.equipamentoId), porMim: meu,
      colegas: [...(outros.get(v.equipamentoId) ?? [])].map((u) => nomes.get(u) ?? "Outra pessoa"),
    });
  }
  return { porEquipamento, lider };
}

/* ───────── Escritório: os removidos e a recuperação ───────── */

export interface RemovidoNaTela {
  id: string; atividadeId: string; atividade: string; equipamentoId: string; equipamento: string;
  fotos: number; respostas: number; materiais: number; removidoEm: string; removidoPor: string | null; canal: string;
}

/** Os removidos ainda não recuperados desta OS (a lista do escritório) */
export async function removidosDaOs(empresaId: string, osId: string): Promise<RemovidoNaTela[]> {
  const lista = await prisma.osEquipamentoRemovido.findMany({
    where: { empresaId, ordemServicoId: osId, recuperadoEm: null },
    orderBy: { removidoEm: "desc" },
    select: {
      id: true, atividadeId: true, equipamentoId: true, fotos: true, respostas: true, materiais: true, removidoEm: true, removidoPorId: true, canal: true,
      atividade: { select: { titulo: true } }, equipamento: { select: { nome: true, marca: true, modelo: true } },
    },
  });
  const quem = new Map((await prisma.usuario.findMany({ where: { empresaId, id: { in: [...new Set(lista.map((r) => r.removidoPorId))] } }, select: { id: true, nome: true } })).map((u) => [u.id, u.nome]));
  return lista.map((r) => ({
    id: r.id, atividadeId: r.atividadeId, atividade: r.atividade.titulo, equipamentoId: r.equipamentoId, equipamento: nomeEquipamento(r.equipamento),
    fotos: r.fotos, respostas: r.respostas, materiais: r.materiais, removidoEm: r.removidoEm.toISOString(), removidoPor: quem.get(r.removidoPorId) ?? null, canal: r.canal,
  }));
}

export const MSG_REMOVIDO_NAO_ACHADO = "Registro removido não encontrado. Atualize a página.";
export const MSG_JA_RECUPERADO = "Este registro já foi recuperado. Atualize a página.";
export const MSG_RECUPERAR_CONCLUIDA = "OS concluída: o que foi apagado não volta mais.";
export const MSG_RECUPERAR_CONFLITO = "O equipamento voltou à OS com respostas nos mesmos itens: as respostas antigas não podem ser recuperadas por cima.";
export const MSG_REMOVIDO_INCOMPLETO = "O registro está incompleto e não pode ser recuperado. Preencha de novo.";

interface DadosRemovidos {
  vinculo: { feito: boolean; feitoEm: string | null; feitoPorId: string | null; observacao: string | null; criadoEm: string; vinculadoEmCampoPorId: string | null };
  respostas: Prisma.ChecklistRespostaCreateManyInput[];
  fotos: Prisma.FotoAtendimentoCreateManyInput[];
  formulario: Prisma.RespostaFormularioEquipamentoCreateManyInput[];
  materiais: string[];
}
/** O guardado na remoção tem todas as partes? Um registro incompleto (gravado à mão, importado) não se recupera */
const removidoCompleto = (d: unknown): d is DadosRemovidos => {
  const x = d as Partial<DadosRemovidos> | null;
  return !!x && typeof x === "object" && !!x.vinculo && typeof x.vinculo === "object"
    && [x.respostas, x.fotos, x.formulario, x.materiais].every(Array.isArray);
};

/**
 * O escritório recupera o que foi apagado (até a OS ser concluída): o vínculo volta (ou junta com o que voltou a ser
 * vinculado), as respostas, as fotos e o formulário voltam às tabelas da execução, os materiais voltam ao equipamento.
 */
export async function recuperarRemovido(ator: { empresaId: string; usuarioId: string }, osId: string, removidoId: string): Promise<ResultadoAcao<{ equipamentoId: string; atividadeId: string }>> {
  const r = await prisma.osEquipamentoRemovido.findFirst({
    where: { id: removidoId, empresaId: ator.empresaId, ordemServicoId: osId },
    select: { id: true, atividadeId: true, equipamentoId: true, dados: true, recuperadoEm: true, ordemServico: { select: { status: true } }, atividade: { select: { status: true, titulo: true } }, equipamento: { select: { nome: true, marca: true, modelo: true } } },
  });
  if (!r) return erro(404, MSG_REMOVIDO_NAO_ACHADO);
  if (r.recuperadoEm) return erro(409, MSG_JA_RECUPERADO);
  if (osEncerrada(r.ordemServico.status) || STATUS_BLOQUEADOS.includes(r.atividade.status)) return erro(409, MSG_RECUPERAR_CONCLUIDA);
  const d: unknown = r.dados;
  if (!removidoCompleto(d)) return erro(400, MSG_REMOVIDO_INCOMPLETO);
  const onde = { atividadeId: r.atividadeId, equipamentoId: r.equipamentoId };
  const atual = await prisma.atividadeEquipamento.findFirst({ where: onde, select: { id: true, feito: true, feitoEm: true, observacao: true } });
  if (atual) {
    const [itens, campos] = await Promise.all([
      prisma.checklistResposta.findMany({ where: onde, select: { itemId: true } }),
      prisma.respostaFormularioEquipamento.findMany({ where: onde, select: { campoId: true } }),
    ]);
    const i = new Set(itens.map((x) => x.itemId));
    const c = new Set(campos.map((x) => x.campoId));
    if (d.respostas.some((x) => i.has(x.itemId)) || d.formulario.some((x) => c.has(x.campoId))) return erro(409, MSG_RECUPERAR_CONFLITO);
  }
  try {
    await prisma.$transaction(async (tx) => {
      if (atual) {
        await tx.atividadeEquipamento.update({ where: { id: atual.id }, data: {
          observacao: juntarObs(atual.observacao, d.vinculo.observacao), feito: atual.feito || d.vinculo.feito, feitoEm: atual.feitoEm ?? d.vinculo.feitoEm,
        } });
      } else {
        await tx.atividadeEquipamento.create({ data: {
          ...onde, feito: d.vinculo.feito, feitoEm: d.vinculo.feitoEm, feitoPorId: d.vinculo.feitoPorId, observacao: d.vinculo.observacao,
          criadoEm: d.vinculo.criadoEm, vinculadoEmCampoPorId: d.vinculo.vinculadoEmCampoPorId,
        } });
      }
      if (d.respostas.length) await tx.checklistResposta.createMany({ data: d.respostas });
      if (d.fotos.length) await tx.fotoAtendimento.createMany({ data: d.fotos });
      if (d.formulario.length) await tx.respostaFormularioEquipamento.createMany({ data: d.formulario });
      await espelharRespostasDaAtividade(tx, ator.empresaId, r.atividadeId);
      await espelharChecklistDaAtividade(tx, ator.empresaId, r.atividadeId);
      if (d.materiais.length) await tx.atividadeMaterial.updateMany({ where: { id: { in: d.materiais }, atividadeId: r.atividadeId, empresaId: ator.empresaId, equipamentoId: null }, data: { equipamentoId: r.equipamentoId } });
      await tx.osEquipamentoRemovido.update({ where: { id: r.id }, data: { recuperadoEm: new Date(), recuperadoPorId: ator.usuarioId } });
    });
  } catch (e) {
    console.error("[desvincular] falha ao recuperar", r.id, e);
    return erro(409, "Não foi possível recuperar: algo do que foi apagado mudou no cadastro (item ou formulário).");
  }
  for (const x of d.respostas) await semDerrubar("resposta", () => sincronizarOcorrenciaDaResposta({ empresaId: ator.empresaId, ...onde, itemId: x.itemId, usuarioId: ator.usuarioId, canal: "escritorio" }));
  await prisma.osHistorico.create({ data: {
    ordemServicoId: osId, usuarioId: ator.usuarioId, acao: ACAO_REMOVIDO_RECUPERADO,
    detalhes: `"${r.atividade.titulo}": ${nomeEquipamento(r.equipamento)} (escritório). Voltou: ${textoContagem({ fotos: d.fotos.length, respostas: d.respostas.length + d.formulario.length, materiais: d.materiais.length, observacao: !!(d.vinculo.observacao ?? "").trim() })}.`.slice(0, 1000),
  } });
  await refazerComissao(ator.empresaId, osId);
  return ok({ equipamentoId: r.equipamentoId, atividadeId: r.atividadeId });
}
