/**
 * CONFIRMAÇÃO DA VISITA: o banco. As regras estão em lib/visitas/confirmacao.
 *
 * A trava contra o envio dobrado é o índice único (visita, dia, hora): quem grava o pedido primeiro envia; o segundo toque,
 * ou a outra pessoa, recebe "já foi enviado". Se o e-mail falha, a marca do envio é desfeita e a visita volta para "A pedir".
 */
import { randomBytes } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { baseUrl, enviarEmail } from "@/lib/email";
import { comEscopo, type QuemVe, filtroOrdens } from "@/lib/escopo/proprios";
import { destinatariosDaOs, destinoDoWhatsapp } from "@/lib/execucao/aviso-cliente";
import { MOTIVO_EMPRESA_SEM_EMAIL, PREFIXO_FALHA_ENVIO } from "@/lib/os/aviso-chegada";
import { SELECT_ACESSO_DO_AVISO } from "@/lib/portal/avisos-local";
import { getPortalBranding } from "@/lib/portal-server";
import { inicioHojeBR } from "@/lib/fuso";
import { rotuloDaOs } from "@/lib/os/rotulo";
import { whatsappLink } from "@/lib/utils";
import type { DiasDoCliente } from "@/lib/orcamentos/dias-do-cliente";
import {
  ACAO_PEDIDO, ACAO_PEDIDO_FALHOU, ACAO_RESPOSTA, ESPERA_REENVIO_MS, MSG_ACABOU_DE_SAIR, MSG_JA_PEDIDA, MSG_JA_RESPONDIDA, MSG_NAO_CABE, MSG_SEM_CELULAR,
  TEMPLATE_CONFIRMAR_VISITA, aceitaResposta, caminhoDaConfirmacao, estadoDoLink, mensagemDoPedido, quandoPorExtenso, situacaoDaConfirmacao, textoDosIndicados,
  type CanalConfirmacao, type EstadoDoLink, type RespostaVisita, type SituacaoConfirmacao, type VisitaAConfirmar,
} from "@/lib/visitas/confirmacao";

/** O que a lista, a OS e o app leem de cada pedido */
export const SELECT_CONFIRMACAO = {
  dataAgendada: true, semHorario: true, canal: true, enviadaPara: true, enviadaEm: true, resposta: true, respondidaEm: true, origem: true,
  diasIndicados: true, periodoIndicado: true, encerradaEm: true,
} satisfies Prisma.AtividadeConfirmacaoSelect;
/** Só os pedidos que ainda podem valer: o da data antiga já está encerrado */
export const CONFIRMACOES_DA_VISITA = { where: { encerradaEm: null }, select: SELECT_CONFIRMACAO } as const;

const SELECT_VISITA = {
  id: true, status: true, dataAgendada: true, semHorario: true, tipoOs: { select: { nome: true } }, confirmacoes: { select: { id: true, token: true, ...SELECT_CONFIRMACAO } },
  ordemServico: {
    select: {
      id: true, numero: true, chamadoNumero: true, status: true, clienteId: true, unidadeId: true, tipoOs: { select: { nome: true } },
      unidade: { select: { nome: true, contatoResponsavel: { select: { nome: true, whatsapp: true, ativo: true, ...SELECT_ACESSO_DO_AVISO } } } },
      cliente: { select: { id: true, nome: true, nomeFantasia: true, celular: true, emailReceberOs: true, emailsCopia: true } },
      contatoOrigem: { select: { nome: true, email: true, whatsapp: true, ativo: true, ...SELECT_ACESSO_DO_AVISO } },
    },
  },
} satisfies Prisma.AtividadeOsSelect;
type Visita = Prisma.AtividadeOsGetPayload<{ select: typeof SELECT_VISITA }>;

const comoVisita = (v: { status: string; dataAgendada: Date | null; semHorario: boolean; ordemServico: { status: string } }): VisitaAConfirmar =>
  ({ status: v.status, dataAgendada: v.dataAgendada, semHorario: v.semHorario, osStatus: v.ordemServico.status });
const limpo = (v: string | null | undefined) => (v ?? "").trim();
const maiuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const servicoDa = (v: { tipoOs: { nome: string } | null; ordemServico: { tipoOs: { nome: string } | null } }) => v.tipoOs?.nome ?? v.ordemServico.tipoOs?.nome ?? "Visita técnica";
const novoToken = () => randomBytes(32).toString("base64url");

export interface Ator { empresaId: string; usuarioId: string; /** O escopo de quem pede ("Ver só os próprios") */ quem: QuemVe }

/** As visitas pedidas, só da empresa e do escopo de quem pede */
const lerVisitas = (ator: Ator, ids: string[]) => prisma.atividadeOs.findMany({
  where: { id: { in: ids }, empresaId: ator.empresaId, ordemServico: comEscopo({ empresaId: ator.empresaId }, filtroOrdens(ator.quem)) },
  select: SELECT_VISITA, take: ids.length,
});

async function emPartes<T, R>(lista: T[], f: (x: T) => Promise<R>, porVez = 5): Promise<R[]> {
  const saida: R[] = [];
  for (let i = 0; i < lista.length; i += porVez) saida.push(...await Promise.all(lista.slice(i, i + porVez).map(f)));
  return saida;
}

/* ───────── a janela: para quem vai ───────── */

export interface PreviaDoPedido {
  id: string; osId: string; rotulo: string; cliente: string; quando: string; situacao: SituacaoConfirmacao | null;
  email: string | null; semEmail: string | null; temWhatsapp: boolean;
}

/** Para quem vai cada pedido, antes de enviar. Nada sai aqui */
export async function previaDosPedidos(ator: Ator, ids: string[], agora = new Date()): Promise<PreviaDoPedido[]> {
  const visitas = (await lerVisitas(ator, ids)).sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
  return emPartes(visitas, async (v) => {
    const os = v.ordemServico;
    const [email, whats] = await Promise.all([destinatariosDaOs(os), destinoDoWhatsapp(os)]);
    return {
      id: v.id, osId: os.id, rotulo: rotuloDaOs(os.chamadoNumero || os.numero), cliente: limpo(os.cliente.nomeFantasia) || os.cliente.nome,
      quando: v.dataAgendada ? quandoPorExtenso(v.dataAgendada, v.semHorario) : "", situacao: situacaoDaConfirmacao(comoVisita(v), v.confirmacoes, agora),
      email: "para" in email ? email.para : null, semEmail: "motivo" in email ? maiuscula(email.motivo) : null, temWhatsapp: !!whats,
    };
  });
}

/* ───────── pedir ───────── */

export type ResultadoPedido = { id: string; rotulo: string; ok: true; para: string; whatsappUrl?: string } | { id: string; rotulo: string; ok: false; motivo: string; jaPedida?: boolean };

type Marca = { ok: true; id: string; token: string; desfazer: () => Promise<unknown> } | { ok: false; motivo: string; jaPedida?: boolean };

/** Reserva o envio: só quem marca `enviadaEm` envia. `deNovo`: a pessoa pediu para enviar outra vez */
async function marcarEnvio(ator: Ator, v: Visita, canal: CanalConfirmacao, para: string, deNovo: boolean, agora: Date): Promise<Marca> {
  const daVisita = { atividadeId: v.id, dataAgendada: v.dataAgendada!, semHorario: v.semHorario };
  const envio = { canal, enviadaPara: para.slice(0, 200), enviadaEm: agora, pedidaPorId: ator.usuarioId };
  const nova = { id: undefined as string | undefined, token: novoToken() };
  const { count } = await prisma.atividadeConfirmacao.createMany({ data: [{ empresaId: ator.empresaId, token: nova.token, ...daVisita, ...envio }], skipDuplicates: true });
  const p = await prisma.atividadeConfirmacao.findFirst({ where: { empresaId: ator.empresaId, ...daVisita }, select: { id: true, token: true, canal: true, enviadaPara: true, enviadaEm: true, pedidaPorId: true, resposta: true, encerradaEm: true } });
  if (!p) return { ok: false, motivo: MSG_NAO_CABE };
  const desfazerPara = (antes: Prisma.AtividadeConfirmacaoUpdateManyMutationInput) => () =>
    prisma.atividadeConfirmacao.updateMany({ where: { id: p.id, empresaId: ator.empresaId, enviadaEm: agora, resposta: null }, data: antes });
  const semEnvio = { canal: null, enviadaPara: null, enviadaEm: null, pedidaPorId: null };
  if (count && p.token === nova.token) return { ok: true, id: p.id, token: p.token, desfazer: desfazerPara(semEnvio) };

  // A visita saiu deste dia e voltou: o pedido antigo está encerrado. Começa outro, com outro link
  if (p.encerradaEm) {
    const r = await prisma.atividadeConfirmacao.updateMany({
      where: { id: p.id, empresaId: ator.empresaId, encerradaEm: p.encerradaEm },
      data: { ...envio, token: nova.token, encerradaEm: null, resposta: null, respondidaEm: null, origem: null, registradaPorId: null, diasIndicados: [], periodoIndicado: null },
    });
    return r.count ? { ok: true, id: p.id, token: nova.token, desfazer: desfazerPara(semEnvio) } : { ok: false, motivo: MSG_JA_PEDIDA, jaPedida: true };
  }
  if (p.resposta) return { ok: false, motivo: MSG_JA_RESPONDIDA };
  if (p.enviadaEm && !deNovo) return { ok: false, motivo: MSG_JA_PEDIDA, jaPedida: true };
  if (p.enviadaEm && agora.getTime() - p.enviadaEm.getTime() < ESPERA_REENVIO_MS) return { ok: false, motivo: MSG_ACABOU_DE_SAIR, jaPedida: true };
  const r = await prisma.atividadeConfirmacao.updateMany({ where: { id: p.id, empresaId: ator.empresaId, enviadaEm: p.enviadaEm, resposta: null, encerradaEm: null }, data: envio });
  return r.count ? { ok: true, id: p.id, token: p.token, desfazer: desfazerPara({ canal: p.canal, enviadaPara: p.enviadaPara, enviadaEm: p.enviadaEm, pedidaPorId: p.pedidaPorId }) }
    : { ok: false, motivo: MSG_JA_PEDIDA, jaPedida: true };
}

const historico = (v: { id: string; ordemServico: { id: string } }, usuarioId: string, acao: string, detalhes: string, destinatarios?: string[]) =>
  prisma.osHistorico.create({ data: { ordemServicoId: v.ordemServico.id, usuarioId, acao, detalhes: detalhes.slice(0, 500), alteracoes: { atividadeId: v.id, ...(destinatarios?.length && { destinatarios }) } } });

/**
 * Pede a confirmação de uma ou de várias visitas. E-mail: sai agora, pelo envio da empresa. WhatsApp: devolve a mensagem
 * pronta (wa.me); quem envia é a pessoa. Cada visita volta com o resultado dela.
 */
export async function pedirConfirmacoes(ator: Ator, ids: string[], canal: CanalConfirmacao, { deNovo = false, agora = new Date() } = {}): Promise<ResultadoPedido[]> {
  const visitas = new Map((await lerVisitas(ator, ids)).map((v) => [v.id, v]));
  const marca = await getPortalBranding(ator.empresaId);
  return emPartes(ids, async (id): Promise<ResultadoPedido> => {
    const v = visitas.get(id);
    if (!v) return { id, rotulo: "Visita", ok: false, motivo: "Visita não encontrada. Atualize a página." };
    const os = v.ordemServico, rotulo = rotuloDaOs(os.chamadoNumero || os.numero);
    const recusa = (motivo: string, jaPedida?: boolean): ResultadoPedido => ({ id, rotulo, ok: false, motivo: maiuscula(motivo), ...(jaPedida && { jaPedida }) });
    if (!aceitaResposta(comoVisita(v), agora)) return recusa(MSG_NAO_CABE);
    const quando = quandoPorExtenso(v.dataAgendada!, v.semHorario), local = limpo(os.unidade?.nome) || null;

    if (canal === "WHATSAPP") {
      const destino = await destinoDoWhatsapp(os);
      if (!destino || destino.whatsapp.replace(/\D/g, "").length < 10) return recusa(MSG_SEM_CELULAR);
      const para = [destino.nome, destino.whatsapp].filter(Boolean).join(" · ");
      const m = await marcarEnvio(ator, v, canal, para, deNovo, agora);
      if (!m.ok) return recusa(m.motivo, m.jaPedida);
      await historico(v, ator.usuarioId, ACAO_PEDIDO, `Mensagem pronta no WhatsApp para ${para}: visita em ${quando}.`, [para]);
      const link = `${baseUrl()}${caminhoDaConfirmacao(m.token)}`;
      return { id, rotulo, ok: true, para, whatsappUrl: whatsappLink(destino.whatsapp, mensagemDoPedido({ empresa: marca.empresaNome, quando, local, link })) };
    }

    const dest = await destinatariosDaOs(os);
    if ("motivo" in dest) return recusa(dest.motivo);
    const m = await marcarEnvio(ator, v, canal, dest.para, deNovo, agora);
    if (!m.ok) return recusa(m.motivo, m.jaPedida);
    const envio = await enviarEmail(ator.empresaId, {
      tipo: TEMPLATE_CONFIRMAR_VISITA, para: dest.para, cc: dest.cc, referenciaId: os.id, referenciaTipo: "OrdemServico",
      variaveis: {
        cliente_nome: limpo(os.cliente.nomeFantasia) || os.cliente.nome, numero_os: os.chamadoNumero || os.numero, data_visita: quando,
        link_documento: `${baseUrl()}${caminhoDaConfirmacao(m.token)}`,
      },
      dados: [{ rotulo: "Serviço", valor: servicoDa(v) }, { rotulo: "Local", valor: local }],
    }).catch((e): { ok: boolean; erro?: string } => { console.error("[confirmação da visita] falha ao enviar o e-mail", e); return { ok: false, erro: "erro inesperado" }; });
    if (!envio.ok) {
      await m.desfazer();
      const motivo = /não configurado/i.test(envio.erro ?? "") ? MOTIVO_EMPRESA_SEM_EMAIL : `${PREFIXO_FALHA_ENVIO}: ${envio.erro ?? "erro no envio"}`;
      await historico(v, ator.usuarioId, ACAO_PEDIDO_FALHOU, `${maiuscula(motivo)}.`);
      return recusa(motivo);
    }
    await historico(v, ator.usuarioId, ACAO_PEDIDO, `E-mail para ${dest.para}: visita em ${quando}.`, [dest.para, ...(dest.cc ?? [])]);
    return { id, rotulo, ok: true, para: dest.para };
  });
}

/* ───────── a resposta ───────── */

/** A visita continua como no pedido, na hora de gravar: outra pessoa pode ter remarcado neste meio-tempo */
const visitaComoNoPedido = (p: { dataAgendada: Date; semHorario: boolean }): Prisma.AtividadeOsWhereInput =>
  ({ status: "AGENDADA", dataAgendada: p.dataAgendada, semHorario: p.semHorario, ordemServico: { status: { notIn: ["CANCELADA", "CONCLUIDA"] } } });

const textoDaResposta = (como: string, quando: string, resposta: RespostaVisita, d: DiasDoCliente) => {
  const dias = resposta === "OUTRO_DIA" ? textoDosIndicados({ dias: d.dias, periodo: d.periodo }) : null;
  return `${como}: visita em ${quando}.${dias ? ` Dias indicados: ${dias}.` : ""}`;
};

/**
 * A resposta dada por telefone, com ou sem pedido enviado. Pode corrigir a anterior; `vista` é a hora da resposta que a
 * pessoa tinha na tela: se o cliente respondeu pelo link neste meio-tempo, a dele não é trocada sem ninguém ver.
 */
export async function registrarResposta(ator: Ator, atividadeId: string, d: DiasDoCliente & { resposta: RespostaVisita; vista: string | null }, agora = new Date()): Promise<{ ok: true } | { ok: false; status: number; erro: string }> {
  const [v] = await lerVisitas(ator, [atividadeId]);
  if (!v) return { ok: false, status: 404, erro: "Visita não encontrada. Atualize a página." };
  if (!aceitaResposta(comoVisita(v), agora)) return { ok: false, status: 422, erro: "Só a visita marcada e ainda não iniciada recebe resposta." };
  const daVisita = { atividadeId: v.id, dataAgendada: v.dataAgendada!, semHorario: v.semHorario };
  const resposta = {
    resposta: d.resposta, respondidaEm: agora, origem: "TELEFONE", registradaPorId: ator.usuarioId,
    diasIndicados: d.resposta === "OUTRO_DIA" ? d.dias : [], periodoIndicado: d.resposta === "OUTRO_DIA" ? d.periodo : null,
  };
  const novo = await prisma.atividadeConfirmacao.createMany({ data: [{ empresaId: ator.empresaId, token: novoToken(), ...daVisita, ...resposta }], skipDuplicates: true });
  if (!novo.count) {
    const p = v.confirmacoes.find((x) => x.dataAgendada.getTime() === daVisita.dataAgendada.getTime() && x.semHorario === v.semHorario);
    const reaberta = p?.encerradaEm ? { encerradaEm: null, token: novoToken(), canal: null, enviadaPara: null, enviadaEm: null, pedidaPorId: null } : {};
    const naTela = d.vista ? new Date(d.vista) : null;
    const { count } = await prisma.atividadeConfirmacao.updateMany({
      where: { empresaId: ator.empresaId, ...daVisita, ...(p?.encerradaEm ? { encerradaEm: p.encerradaEm } : { encerradaEm: null, respondidaEm: naTela }), atividade: visitaComoNoPedido(daVisita) },
      data: { ...resposta, ...reaberta },
    });
    if (!count) return { ok: false, status: 409, erro: MSG_JA_RESPONDIDA };
  }
  await historico(v, ator.usuarioId, ACAO_RESPOSTA[d.resposta], textoDaResposta("Por telefone", quandoPorExtenso(v.dataAgendada!, v.semHorario), d.resposta, d));
  return { ok: true };
}

/* ───────── o link ───────── */

const SELECT_LINK = {
  id: true, empresaId: true, pedidaPorId: true, registradaPorId: true, ...SELECT_CONFIRMACAO,
  atividade: {
    select: {
      id: true, status: true, dataAgendada: true, semHorario: true, tipoOs: { select: { nome: true } },
      ordemServico: { select: { id: true, status: true, criadoPorId: true, tipoOs: { select: { nome: true } }, unidade: { select: { nome: true } } } },
    },
  },
} satisfies Prisma.AtividadeConfirmacaoSelect;

/** O pedido pelo token do link (null = não existe). Só o que a página mostra: nada do cliente, do endereço nem do técnico */
export async function pedidoDoLink(token: string, agora = new Date()) {
  if (!token || token.length > 100) return null;
  // sem-empresa: a busca é pelo token único do link público, e é do pedido que a empresa sai
  const p = await prisma.atividadeConfirmacao.findUnique({ where: { token }, select: SELECT_LINK });
  if (!p) return null;
  return { pedido: p, estado: estadoDoLink(p, comoVisita(p.atividade), agora), servico: servicoDa(p.atividade), local: limpo(p.atividade.ordemServico.unidade?.nome) || null };
}

export type ResultadoDoLink = { ok: true; id: string; respondidaEm: Date; empresaId: string } | { ok: false; estado: EstadoDoLink | null };

/** O toque do cliente em "Confirmar" ou "Pedir outro dia". Uma resposta por pedido; a agenda não muda */
export async function responderPeloLink(token: string, d: DiasDoCliente & { resposta: RespostaVisita }, agora = new Date()): Promise<ResultadoDoLink> {
  const lido = await pedidoDoLink(token, agora);
  if (!lido) return { ok: false, estado: null };
  if (lido.estado !== "ABERTO") return { ok: false, estado: lido.estado };
  const p = lido.pedido, outroDia = d.resposta === "OUTRO_DIA";
  const { count } = await prisma.atividadeConfirmacao.updateMany({
    where: { id: p.id, empresaId: p.empresaId, resposta: null, encerradaEm: null, atividade: visitaComoNoPedido(p) },
    data: { resposta: d.resposta, respondidaEm: agora, origem: "LINK", diasIndicados: outroDia ? d.dias : [], periodoIndicado: outroDia ? d.periodo : null },
  });
  if (count !== 1) return { ok: false, estado: (await pedidoDoLink(token, agora))?.estado ?? null };
  // O histórico é de um usuário: quem pediu ou, sem ele, quem abriu a OS (como no aceite pelo link)
  await historico(p.atividade, p.pedidaPorId ?? p.atividade.ordemServico.criadoPorId, ACAO_RESPOSTA[d.resposta], textoDaResposta("Pelo link", quandoPorExtenso(p.dataAgendada, p.semHorario), d.resposta, d));
  return { ok: true, id: p.id, respondidaEm: agora, empresaId: p.empresaId };
}

/* ───────── o filtro da lista ───────── */

/** As visitas de hoje em diante em cada situação: a mesma regra do selo (lib/visitas/confirmacao › situacaoDaConfirmacao) */
export async function wherePelaConfirmacao(empresaId: string, situacao: SituacaoConfirmacao, agora: Date): Promise<Prisma.AtividadeOsWhereInput> {
  const hoje = inicioHojeBR(agora);
  const validos = await prisma.$queryRaw<{ id: string; resposta: string | null }[]>`
    SELECT c.atividade_id AS id, c.resposta FROM atividade_confirmacoes c
    JOIN atividades_os a ON a.id = c.atividade_id AND a.data_agendada = c.data_agendada AND a.sem_horario = c.sem_horario
    WHERE c.empresa_id = ${empresaId} AND c.encerrada_em IS NULL AND c.data_agendada >= ${hoje} AND (c.resposta IS NOT NULL OR c.enviada_em IS NOT NULL)`;
  const com = (f: (r: string | null) => boolean) => validos.filter((x) => f(x.resposta)).map((x) => x.id);
  if (situacao === "CONFIRMADA" || situacao === "OUTRO_DIA")
    return { id: { in: com((r) => r === situacao) }, status: { not: "CANCELADA" }, ordemServico: { status: { not: "CANCELADA" } } };
  const recebeResposta: Prisma.AtividadeOsWhereInput = {
    status: "AGENDADA", ordemServico: { status: { notIn: ["CANCELADA", "CONCLUIDA"] } },
    OR: [{ semHorario: false, dataAgendada: { gt: agora } }, { semHorario: true, dataAgendada: { gte: hoje } }],
  };
  return { AND: [recebeResposta, { id: situacao === "ENVIADO" ? { in: com((r) => !r) } : { notIn: com(() => true) } }] };
}
