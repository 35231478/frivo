/**
 * ACEITE DO CLIENTE na conclusão da OS — o lado do SERVIDOR. As regras estão em lib/os/aceite.
 *
 *  - `garantirAceite`: a OS concluiu → nasce o aceite PENDENTE (uma linha por OS, com o token do link);
 *  - `registrarAceiteLocal`: o responsável assinou na tela do técnico (ou do escritório);
 *  - `pedirAceite`: UM clique manda o link — e-mail pelo envio da empresa (Resend) e o WhatsApp
 *    aberto com a mensagem pronta, para os mesmos contatos dos avisos de OS;
 *  - `confirmarAceitePublico`: o cliente confirmou pelo link — nome, IP, navegador e data/hora,
 *    com troca ATÔMICA de situação (dois cliques não confirmam duas vezes), como no orçamento;
 *  - `pendenciasDoCliente`: o que o portal mostra a quem vai abrir um chamado;
 *  - `avisosDeAceite` / `marcarAceiteVisto`: o SINO do escritório — o cliente confirmou (com ou sem
 *    ressalva) e ninguém abriu a OS ainda. Mesmo mecanismo da NFS-e e do orçamento ("visto em").
 *
 *  - a AVALIAÇÃO do cliente (1 a 5 estrelas + comentário opcional) entra junto com o aceite, nos três
 *    caminhos, quando a empresa pede (`pedeAvaliacao`); `avaliacoesPorTecnico` entrega o dado por
 *    técnico, para o módulo de Desempenho.
 *
 * Tudo por empresa. Cada passo deixa uma linha no histórico da OS.
 */
import { modeloDoRelatorio } from "@/lib/relatorio-os/modelo-server";
import { SELECT_ACESSO_DO_AVISO, acessoEncerrado } from "@/lib/portal/avisos-local";
import { comEscopo } from "@/lib/escopo/proprios";
import { randomBytes } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { quemConta, SELECT_QUEM_CONTA } from "@/lib/equipes/presentes";
import { agendarPush, notificarAceite } from "@/lib/push/eventos";
import { NOTA_BAIXA_ACEITE } from "@/lib/alertas/sino";
import { whatsappLink } from "@/lib/utils";
import { emailConfigAtiva, enviarEmail } from "@/lib/email";
import { destinatariosDaOs, destinoDoWhatsapp } from "@/lib/execucao/aviso-cliente";
import { carregarConfigApp } from "@/lib/tecnico/config-app-server";
import type { ContextoExecucao } from "@/lib/execucao/contexto";
import type { ResultadoAcao } from "@/lib/execucao/acoes";
import {
  ACAO_ACEITE, ACAO_ACEITE_RESSALVA, ACAO_PEDIDO, ACAO_RECUSA, MOTIVO_AUSENTE, motivoDaRecusa, type ClienteAusente, AVALIACAO_MAX, AVALIACAO_MIN, MSG_JA_CONFIRMADO, MSG_OS_CANCELADA, MSG_OS_NAO_CONCLUIDA, canalDoPedido, caminhoPublicoAceite, mensagemPedido, motivoSemAceite,
  servicoDaOs, textoDaAvaliacao, textoDoCanal, type AceiteLocal, type AceitePublico, type AceiteRetrato, type CanalPedido, type PendenciaAceite, type RecusaDaOs, type RecusaLocal,
} from "@/lib/os/aceite";

export class ErroAceite extends Error {
  constructor(message: string, public status = 400) { super(message); }
}
export const TEMPLATE_ACEITE = "OS_CONFIRMACAO";
const novoToken = () => randomBytes(24).toString("base64url");
const limpo = (v: string | null | undefined) => (v ?? "").trim();

/** O que as telas leem do aceite — a assinatura (imagem) só vem quando pedida */
const SELECT_ACEITE = {
  id: true, token: true, situacao: true, metodo: true, nome: true, ressalva: true, avaliacao: true, avaliacaoComentario: true, ip: true, confirmadoEm: true, vistoEm: true,
  enviadoEm: true, enviadoCanal: true, enviadoPara: true, envios: true, colhidoPor: { select: { nome: true } },
} satisfies Prisma.OsAceiteSelect;
type Linha = Prisma.OsAceiteGetPayload<{ select: typeof SELECT_ACEITE }> & { assinatura?: string | null };

export interface AceiteDaOs {
  token: string; situacao: string; metodo: string | null; nome: string | null; ressalva: string | null; ip: string | null;
  /** A nota do cliente (1 a 5) e o comentário dela; null = confirmou sem avaliar */
  avaliacao: number | null; avaliacaoComentario: string | null;
  confirmadoEm: string | null; vistoEm: string | null; colhidoPor: string | null; assinatura: string | null;
  enviadoEm: string | null; enviadoCanal: string | null; enviadoPara: string | null; envios: number;
  /** O cliente não assinou no local: o motivo mais recente (só enquanto está pendente) */
  recusa: RecusaDaOs | null;
}
const serializar = (a: Linha, recusa: RecusaDaOs | null): AceiteDaOs => ({
  token: a.token, situacao: a.situacao, metodo: a.metodo, nome: a.nome, ressalva: a.ressalva, ip: a.ip,
  avaliacao: a.avaliacao, avaliacaoComentario: a.avaliacaoComentario,
  confirmadoEm: a.confirmadoEm?.toISOString() ?? null, vistoEm: a.vistoEm?.toISOString() ?? null, colhidoPor: a.colhidoPor?.nome ?? null, assinatura: a.assinatura ?? null,
  enviadoEm: a.enviadoEm?.toISOString() ?? null, enviadoCanal: a.enviadoCanal, enviadoPara: a.enviadoPara, envios: a.envios, recusa,
});

/** A última recusa registrada na OS; com o aceite confirmado, nenhuma */
async function recusaDaOs(osId: string, situacao: string | null | undefined): Promise<RecusaDaOs | null> {
  if (situacao === "CONFIRMADO") return null;
  const h = await prisma.osHistorico.findFirst({
    where: { ordemServicoId: osId, acao: ACAO_RECUSA }, orderBy: { criadoEm: "desc" }, select: { detalhes: true, criadoEm: true, usuario: { select: { nome: true } } },
  });
  return h ? { motivo: h.detalhes ?? "", em: h.criadoEm.toISOString(), por: h.usuario?.nome ?? null } : null;
}

/**
 * A OS concluiu: garante o aceite PENDENTE dela. Idempotente (a chave única da OS decide): chamar de
 * novo — OS reaberta e concluída outra vez, duas ações ao mesmo tempo — não cria outro nem mexe no que há.
 */
export async function garantirAceite(osId: string, empresaId: string): Promise<void> {
  await prisma.osAceite.createMany({ data: [{ empresaId, ordemServicoId: osId, token: novoToken() }], skipDuplicates: true });
}

/** O aceite da OS desta empresa (null = OS sem aceite, ou OS de outra empresa) */
export async function aceiteDaOs(osId: string, empresaId: string, op: { comAssinatura?: boolean } = {}): Promise<AceiteDaOs | null> {
  const a = await prisma.osAceite.findFirst({ where: { ordemServicoId: osId, empresaId }, select: { ...SELECT_ACEITE, assinatura: !!op.comAssinatura } });
  return a ? serializar(a, await recusaDaOs(osId, a.situacao)) : null;
}

export interface OrigemDoAceite { ip?: string | null; userAgent?: string | null }

/* ───────── a avaliação do cliente ───────── */

/** A opção da empresa "Pedir avaliação do cliente" (nasce ligada; empresa ainda sem configuração = pede) */
export async function pedeAvaliacao(empresaId: string): Promise<boolean> {
  const c = await prisma.configuracao.findUnique({ where: { empresaId }, select: { aceitePedirAvaliacao: true } });
  return c?.aceitePedirAvaliacao ?? true;
}

/**
 * A avaliação que vai para o registro: só quando a empresa pede (com a opção desligada, o que vier é
 * descartado — o servidor decide, não a tela). Sem nota não há comentário.
 */
async function avaliacaoParaGravar(empresaId: string, d: { avaliacao: number | null; avaliacaoComentario: string | null }) {
  const nota = d.avaliacao !== null && (await pedeAvaliacao(empresaId)) ? d.avaliacao : null;
  return { avaliacao: nota, avaliacaoComentario: nota ? d.avaliacaoComentario : null };
}
const notaNoHistorico = (nota: number | null) => (nota ? `. Avaliação: ${textoDaAvaliacao(nota)}` : "");
const navegador = (ua: string | null | undefined) => limpo(ua).slice(0, 300) || null;

/* ───────── no local ───────── */

/**
 * O responsável do cliente assinou na tela de quem está no local. `exigirOsConcluida`: no escritório
 * a OS tem de estar concluída; pela fila do app do técnico basta a atividade dele estar (o app só
 * oferece o aceite na última atividade da OS — e uma assinatura colhida nunca é jogada fora).
 * Já confirmado: não regrava (devolve o que está, com `jaEstava`). `vistoPeloEscritorio`: quem colheu
 * foi o próprio escritório — não há o que avisar no sino (colhido pelo técnico, o sino avisa).
 */
export async function registrarAceiteLocal(
  quem: { empresaId: string; usuarioId: string; osId: string; atividadeId?: string | null; exigirOsConcluida: boolean; vistoPeloEscritorio?: boolean; /** D-80: assinado antes de a OS ser cancelada */ osCancelada?: boolean },
  dados: AceiteLocal, origem: OrigemDoAceite = {}, agora: Date = new Date(),
): Promise<{ aceite: AceiteDaOs; jaEstava: boolean }> {
  const os = await prisma.ordemServico.findFirst({ where: { id: quem.osId, empresaId: quem.empresaId }, select: { id: true, status: true } });
  if (!os) throw new ErroAceite("OS não encontrada. Atualize a página.", 404);
  if (os.status === "CANCELADA" && !quem.osCancelada) throw new ErroAceite(MSG_OS_CANCELADA, 409);
  if (quem.exigirOsConcluida && os.status !== "CONCLUIDA") throw new ErroAceite(MSG_OS_NAO_CONCLUIDA, 409);
  await garantirAceite(os.id, quem.empresaId);
  const avaliacao = await avaliacaoParaGravar(quem.empresaId, dados);
  const { count } = await prisma.osAceite.updateMany({
    where: { ordemServicoId: os.id, empresaId: quem.empresaId, situacao: "PENDENTE" },
    data: {
      situacao: "CONFIRMADO", metodo: "LOCAL", nome: dados.nome, assinatura: dados.assinatura, confirmadoEm: agora,
      ip: origem.ip ?? null, userAgent: navegador(origem.userAgent), atividadeId: quem.atividadeId ?? null, colhidoPorId: quem.usuarioId,
      vistoEm: quem.vistoPeloEscritorio ? agora : null, ...avaliacao,
    },
  });
  if (count) await prisma.osHistorico.create({ data: { ordemServicoId: os.id, usuarioId: quem.usuarioId, acao: ACAO_ACEITE, detalhes: `No local, por ${dados.nome} (assinatura colhida na tela${origem.ip ? `, IP ${origem.ip}` : ""})${notaNoHistorico(avaliacao.avaliacao)}`.slice(0, 500), criadoEm: agora } });
  // Com comentário ou nota baixa: o técnico da OS e o escritório recebem o push (menos quem colheu)
  if (count) agendarPush(() => notificarAceite(quem.empresaId, os.id));
  return { aceite: (await aceiteDaOs(os.id, quem.empresaId))!, jaEstava: !count };
}

/** O escritório registra que não havia ninguém do cliente para assinar (lib/os/aceite › MOTIVO_AUSENTE). Já confirmado: recusa. */
export async function registrarClienteAusente(quem: { empresaId: string; usuarioId: string; osId: string }, dados: ClienteAusente): Promise<void> {
  const os = await prisma.ordemServico.findFirst({ where: { id: quem.osId, empresaId: quem.empresaId }, select: { id: true, status: true } });
  if (!os) throw new ErroAceite("OS não encontrada. Atualize a página.", 404);
  if (os.status === "CANCELADA") throw new ErroAceite(MSG_OS_CANCELADA, 409);
  if (os.status !== "CONCLUIDA") throw new ErroAceite(MSG_OS_NAO_CONCLUIDA, 409);
  await garantirAceite(os.id, quem.empresaId);
  const aceite = await aceiteDaOs(os.id, quem.empresaId);
  if (aceite?.situacao === "CONFIRMADO") throw new ErroAceite(MSG_JA_CONFIRMADO, 409);
  const detalhes = motivoDaRecusa(MOTIVO_AUSENTE, dados.observacao ?? "");
  // Dois toques no "Registrar" com sinal fraco: um registro só
  if (aceite?.recusa?.motivo === detalhes && Date.now() - Date.parse(aceite.recusa.em) < 60_000) return;
  await prisma.osHistorico.create({ data: { ordemServicoId: os.id, usuarioId: quem.usuarioId, acao: ACAO_RECUSA, detalhes } });
}

/* ───────── remoto: o pedido ───────── */

const SELECT_OS_PEDIDO = {
  id: true, numero: true, chamadoNumero: true, status: true, clienteId: true, unidadeId: true,
  cliente: { select: { id: true, nome: true, nomeFantasia: true, celular: true, emailReceberOs: true, emailsCopia: true } },
  contatoOrigem: { select: { nome: true, email: true, whatsapp: true, ativo: true, ...SELECT_ACESSO_DO_AVISO } },
  empresa: { select: { nome: true, nomeFantasia: true } },
  // G5: o serviço e o local na mensagem do WhatsApp
  unidade: { select: { nome: true, contatoResponsavel: { select: { nome: true, whatsapp: true, ativo: true, ...SELECT_ACESSO_DO_AVISO } } } },
  // G6: "dos aparelhos" só quando a OS teve equipamento
  atividades: { where: { status: { not: "CANCELADA" } }, select: { tipoOs: { select: { nome: true } }, _count: { select: { equipamentos: true } } }, orderBy: { criadoEm: "asc" } },
} satisfies Prisma.OrdemServicoSelect;

export interface PedidoDeAceite {
  publicUrl: string; mensagem: string; canal: CanalPedido;
  /** Abre o WhatsApp de quem clicou, com a mensagem pronta (null = sem número, ou número não liberado para o app) */
  whatsappUrl: string | null;
  emailEnviado: boolean; emailPara: string | null; erroEmail: string | null;
}

/**
 * "Enviar ao cliente": gera (ou reaproveita) o link de confirmação, manda o e-mail pelo envio da
 * empresa e devolve o link do WhatsApp com a mensagem pronta. `restrito` = técnico do app: o número
 * do cliente só vai para o aparelho com "Exibir contatos do cliente" ligado (o e-mail sai do servidor).
 */
/** `so`: a janela Compartilhar (parte 6) manda só por e-mail ou só pelo WhatsApp; sem ele, os dois de uma vez */
export async function pedirAceite(ator: { empresaId: string; usuarioId: string; restrito: boolean }, osId: string, origem: string, agora: Date = new Date(), so?: "email" | "whatsapp"): Promise<PedidoDeAceite> {
  const os = await prisma.ordemServico.findFirst({ where: { id: osId, empresaId: ator.empresaId }, select: SELECT_OS_PEDIDO });
  if (!os) throw new ErroAceite("OS não encontrada. Atualize a página.", 404);
  const atual = await aceiteDaOs(os.id, ator.empresaId);
  const motivo = motivoSemAceite(os.status, atual);
  if (motivo) throw new ErroAceite(motivo, 409);
  await garantirAceite(os.id, ator.empresaId);
  const { token } = (await aceiteDaOs(os.id, ator.empresaId))!;

  const publicUrl = `${origem}${caminhoPublicoAceite(token)}`;
  const empresa = limpo(os.empresa.nomeFantasia) || os.empresa.nome;
  // G6: cumprimenta quem recebe o WhatsApp (o contato do chamado, o de Ordens ou o principal), não só o do chamado
  const destino = await destinoDoWhatsapp(os);
  const mensagem = mensagemPedido({
    contato: destino?.nome ?? (os.contatoOrigem?.ativo && !acessoEncerrado(os.contatoOrigem) ? os.contatoOrigem.nome : null), numeroOs: os.chamadoNumero || os.numero, empresa, url: publicUrl,
    servico: servicoDaOs(os.atividades.map((a) => a.tipoOs?.nome), null), local: os.unidade?.nome,
    comEquipamentos: os.atividades.some((a) => a._count.equipamentos > 0),
  });

  const numero = so === "email" ? null : destino?.whatsapp ?? null;
  const numeroLiberado = !ator.restrito || (await carregarConfigApp(ator.empresaId)).exibirContatosCliente;
  const whatsappUrl = numero && numeroLiberado ? whatsappLink(numero, mensagem) : null;

  let emailEnviado = false, emailPara: string | null = null, erroEmail: string | null = null;
  const dest = so === "whatsapp" ? { motivo: "só pelo WhatsApp" } : await destinatariosDaOs(os);
  if (so === "whatsapp") { /* sem e-mail neste pedido */ }
  else if ("motivo" in dest) erroEmail = dest.motivo;
  else if (!(await emailConfigAtiva(ator.empresaId))) erroEmail = "e-mail da empresa não configurado";
  else {
    let envio: { ok: boolean; erro?: string };
    try {
      envio = await enviarEmail(ator.empresaId, {
        tipo: TEMPLATE_ACEITE, para: dest.para, cc: dest.cc, referenciaId: os.id, referenciaTipo: "OrdemServico",
        variaveis: { cliente_nome: limpo(os.cliente.nomeFantasia) || os.cliente.nome, numero_os: os.chamadoNumero || os.numero, link_documento: publicUrl },
      });
    } catch (e) {
      console.error("[aceite do cliente] falha ao enviar o e-mail", e);
      envio = { ok: false, erro: "erro inesperado" };
    }
    if (envio.ok) { emailEnviado = true; emailPara = dest.para; }
    else erroEmail = `falha no envio: ${envio.erro ?? "sem detalhe"}`;
  }

  const canal = canalDoPedido({ whatsapp: !!whatsappUrl, email: emailEnviado });
  const para = [emailPara, whatsappUrl ? `WhatsApp ${numero}` : null].filter(Boolean).join(" · ") || null;
  await prisma.osAceite.updateMany({ where: { ordemServicoId: os.id, empresaId: ator.empresaId }, data: { enviadoEm: agora, enviadoCanal: canal, enviadoPara: para?.slice(0, 200) ?? null, envios: { increment: 1 } } });
  await prisma.osHistorico.create({
    data: { ordemServicoId: os.id, usuarioId: ator.usuarioId, acao: ACAO_PEDIDO, detalhes: [textoDoCanal(canal), para].filter(Boolean).join(": ").slice(0, 500) },
  });
  // App de campo, item 2: o técnico (restrito) não vê para qual e-mail foi (o escritório vê, aqui e no histórico)
  return { publicUrl, mensagem, canal, whatsappUrl, emailEnviado, emailPara: ator.restrito ? null : emailPara, erroEmail };
}

/* ───────── remoto: a confirmação pelo link ───────── */

const SELECT_PUBLICO = {
  ...SELECT_ACEITE, empresaId: true, contatoId: true,
  ordemServico: { select: { id: true, numero: true, status: true, clienteId: true, criadoPorId: true, dataConclusao: true } },
} satisfies Prisma.OsAceiteSelect;

/** O aceite pelo token do link (null = token que não existe) */
export async function aceitePorToken(token: string) {
  if (!token || token.length > 200) return null;
  return prisma.osAceite.findUnique({ where: { token }, select: SELECT_PUBLICO });
}

/**
 * O cliente confirmou pelo link: grava o nome, o IP, o navegador e a data/hora. Só confirma o que
 * está PENDENTE, de uma OS concluída; a troca é atômica. `contatoId`: quando quem confirma está
 * logado no portal do MESMO cliente. Com RESSALVA o serviço fica confirmado do mesmo jeito, e a
 * ressalva fica no registro; nos dois casos o sino do escritório avisa (`vistoEm` nasce vazio).
 */
export async function confirmarAceitePublico(
  token: string, dados: AceitePublico, origem: OrigemDoAceite & { contato?: { id: string; clienteId: string; empresaId: string } | null } = {}, agora: Date = new Date(),
): Promise<{ confirmadoEm: string; nome: string; comRessalva: boolean; avaliacao: number | null }> {
  const a = await aceitePorToken(token);
  if (!a) throw new ErroAceite("Link de confirmação não encontrado. Atualize a página.", 404);
  const os = a.ordemServico;
  if (os.status === "CANCELADA") throw new ErroAceite(MSG_OS_CANCELADA, 409);
  if (a.situacao === "CONFIRMADO") throw new ErroAceite(MSG_JA_CONFIRMADO, 409);
  if (os.status !== "CONCLUIDA") throw new ErroAceite("Este serviço não está disponível para confirmação agora.", 409);
  const avaliacao = await avaliacaoParaGravar(a.empresaId, dados);
  const doCliente = origem.contato && origem.contato.clienteId === os.clienteId && origem.contato.empresaId === a.empresaId ? origem.contato.id : null;
  const { count } = await prisma.osAceite.updateMany({
    where: { id: a.id, situacao: "PENDENTE" },
    data: { situacao: "CONFIRMADO", metodo: "REMOTO", nome: dados.nome, ressalva: dados.ressalva, confirmadoEm: agora, vistoEm: null, ip: origem.ip ?? null, userAgent: navegador(origem.userAgent), contatoId: doCliente, ...avaliacao },
  });
  if (count !== 1) throw new ErroAceite(MSG_JA_CONFIRMADO, 409);
  // Com ressalva, comentário ou nota baixa: o técnico da OS e o escritório recebem o push
  agendarPush(() => notificarAceite(a.empresaId, os.id));
  await prisma.osHistorico.create({
    data: {
      ordemServicoId: os.id, usuarioId: os.criadoPorId, acao: dados.ressalva ? ACAO_ACEITE_RESSALVA : ACAO_ACEITE,
      detalhes: `Pelo link, por ${dados.nome}${origem.ip ? ` (IP ${origem.ip})` : ""}${dados.ressalva ? `. Ressalva: ${dados.ressalva}` : ""}${notaNoHistorico(avaliacao.avaliacao)}`.slice(0, 1200),
    },
  });
  return { confirmadoEm: agora.toISOString(), nome: dados.nome, comRessalva: !!dados.ressalva, avaliacao: avaliacao.avaliacao };
}

/* ───────── o aviso no sino do escritório ───────── */

/**
 * Alguém do escritório abriu a OS depois da confirmação: o aviso sai do sino. Idempotente (só marca
 * o que está confirmado e ainda não foi visto) — devolve se marcou agora.
 */
export async function marcarAceiteVisto(osId: string, empresaId: string, agora: Date = new Date()): Promise<boolean> {
  const os = await prisma.ordemServico.findFirst({ where: { id: osId, empresaId }, select: { id: true } });
  if (!os) throw new ErroAceite("OS não encontrada. Atualize a página.", 404);
  const { count } = await prisma.osAceite.updateMany({ where: { ordemServicoId: osId, empresaId, situacao: "CONFIRMADO", vistoEm: null }, data: { vistoEm: agora } });
  return count === 1;
}

export interface AvisosDeAceite {
  /** Confirmações COM ressalva que ninguém viu, e a OS da mais recente (o destino do sino) */
  aceitesRessalva: number; aceiteRessalvaOsId: string | null;
  /** Confirmações sem ressalva que ninguém viu, e a OS da mais recente (sem as de nota baixa, quando separadas) */
  aceitesConfirmados: number; aceiteConfirmadoOsId: string | null;
  /** Confirmações sem ressalva com NOTA BAIXA (lib/alertas/sino › NOTA_BAIXA_ACEITE) que ninguém viu — o aviso do gestor */
  avaliacoesBaixas: number; avaliacaoBaixaOsId: string | null;
}
export const SEM_AVISOS_DE_ACEITE: AvisosDeAceite = { aceitesRessalva: 0, aceiteRessalvaOsId: null, aceitesConfirmados: 0, aceiteConfirmadoOsId: null, avaliacoesBaixas: 0, avaliacaoBaixaOsId: null };

/**
 * O sino: um aviso por confirmação ainda não vista — as com ressalva contadas à parte. `daAtividade`
 * é o escopo de quem pede (o técnico só é avisado das OS em que tem atividade); vazio = a empresa toda.
 */
export async function avisosDeAceite(
  empresaId: string, daAtividade: Prisma.AtividadeOsWhereInput = {},
  /** Separar as de nota baixa num aviso próprio (o do escritório); sem separar, elas contam como confirmadas */
  { separarNotaBaixa = false, escopo = {} }: { separarNotaBaixa?: boolean; /** COM-1: "Ver só os próprios" em OS */ escopo?: Prisma.OrdemServicoWhereInput } = {},
): Promise<AvisosDeAceite> {
  const restrito = Object.keys(daAtividade).length > 0;
  const naoVistos: Prisma.OsAceiteWhereInput = {
    empresaId, situacao: "CONFIRMADO", vistoEm: null,
    ordemServico: comEscopo({ empresaId, status: { not: "CANCELADA" }, ...(restrito && { atividades: { some: daAtividade } }) }, escopo),
  };
  // Cada confirmação conta num aviso só: com ressalva › nota baixa (se separada) › confirmada
  const baixa: Prisma.OsAceiteWhereInput = { avaliacao: { gte: 1, lte: NOTA_BAIXA_ACEITE } };
  const comRessalva = { ...naoVistos, ressalva: { not: null } };
  const notaBaixa = { ...naoVistos, ressalva: null, ...baixa };
  const semRessalva: Prisma.OsAceiteWhereInput = separarNotaBaixa
    ? { ...naoVistos, ressalva: null, OR: [{ avaliacao: null }, { avaliacao: { gt: NOTA_BAIXA_ACEITE } }] }
    : { ...naoVistos, ressalva: null };
  const maisRecente = (where: Prisma.OsAceiteWhereInput) => prisma.osAceite.findFirst({ where, orderBy: { confirmadoEm: "desc" }, select: { ordemServicoId: true } });
  const [nRessalva, nConfirmados, uRessalva, uConfirmado, nBaixas, uBaixa] = await Promise.all([
    prisma.osAceite.count({ where: comRessalva }), prisma.osAceite.count({ where: semRessalva }), maisRecente(comRessalva), maisRecente(semRessalva),
    separarNotaBaixa ? prisma.osAceite.count({ where: notaBaixa }) : Promise.resolve(0),
    separarNotaBaixa ? maisRecente(notaBaixa) : Promise.resolve(null),
  ]);
  return {
    aceitesRessalva: nRessalva, aceiteRessalvaOsId: uRessalva?.ordemServicoId ?? null,
    aceitesConfirmados: nConfirmados, aceiteConfirmadoOsId: uConfirmado?.ordemServicoId ?? null,
    avaliacoesBaixas: nBaixas, avaliacaoBaixaOsId: uBaixa?.ordemServicoId ?? null,
  };
}

/* ───────── portal ───────── */

/**
 * As confirmações pendentes do cliente: OS concluídas com o aceite em aberto, da mais recente para a mais antiga.
 * `escopo` é o do contato (`escopoDasOs`, PC-03 e #607): quem só abre chamados vê, confirma e é cobrado só pelo que abriu;
 * o Usuário de local, só o que é dos locais dele.
 */
export async function pendenciasDoCliente(
  empresaId: string, clienteId: string, escopo: { contatoOrigemId?: string; unidade?: { is: { id: { in: string[] } } } } = {},
): Promise<PendenciaAceite[]> {
  const linhas = await prisma.osAceite.findMany({
    // Acessos por local (#607): o Usuário de local confirma só as do local dele (o escopo traz `unidade`)
    where: { empresaId, situacao: "PENDENTE", ordemServico: { clienteId, empresaId, status: "CONCLUIDA", ...escopo } },
    orderBy: { ordemServico: { dataConclusao: "desc" } },
    select: { token: true, ordemServico: { select: { id: true, unidade: { select: { nome: true } }, numero: true, chamadoNumero: true, descricao: true, dataConclusao: true, atividades: { where: { status: { not: "CANCELADA" } }, select: { tipoOs: { select: { nome: true } } } } } } },
  });
  return linhas.map(({ token, ordemServico: os }) => ({
    osId: os.id, numero: os.chamadoNumero || os.numero, token, concluidaEm: os.dataConclusao, servico: servicoDaOs(os.atividades.map((x) => x.tipoOs?.nome), os.descricao), local: os.unidade?.nome ?? null,
  }));
}

/** A opção da empresa: confirmar antes de abrir chamado novo (a saída de emergência existe sempre) */
export async function aceiteObrigatorioNoPortal(empresaId: string): Promise<boolean> {
  const c = await prisma.configuracao.findUnique({ where: { empresaId }, select: { portalAceiteObrigatorio: true } });
  return !!c?.portalAceiteObrigatorio;
}

/* ───────── app do técnico ───────── */

/** O que o retrato da atividade leva para o app decidir se oferece o aceite */
export async function aceiteParaRetrato(empresaId: string, osId: string, atividadeId: string): Promise<AceiteRetrato | null> {
  const os = await prisma.ordemServico.findFirst({
    where: { id: osId, empresaId },
    select: { status: true, aceite: { select: { situacao: true, nome: true, confirmadoEm: true } }, atividades: { where: { id: { not: atividadeId }, status: { notIn: ["CONCLUIDA", "CANCELADA"] } }, select: { id: true }, take: 1 } },
  });
  if (!os || os.status === "CANCELADA") return null;
  const [recusa, modelo] = await Promise.all([recusaDaOs(osId, os.aceite?.situacao), modeloDoRelatorio(osId, empresaId)]);
  return {
    ...(modelo?.assinatura && { noRelatorio: true }),
    situacao: os.aceite?.situacao ?? null, nome: os.aceite?.nome ?? null, confirmadoEm: os.aceite?.confirmadoEm?.toISOString() ?? null,
    osConcluida: os.status === "CONCLUIDA", ultimaDaOs: os.atividades.length === 0, pedirAvaliacao: await pedeAvaliacao(empresaId),
    ...(recusa && { recusa }),
  };
}

/**
 * A operação "aceiteRecusado" da fila do app: o cliente estava no local e não assinou. Fica no histórico da OS com o
 * motivo e a hora do toque; o aceite segue pendente e o link continua valendo. Já confirmado: nada muda.
 */
export async function recusaNoLocal(ctx: ContextoExecucao, dados: RecusaLocal, em: Date): Promise<ResultadoAcao<{ situacao: string; jaEstava: boolean }>> {
  if (ctx.atividade.status !== "CONCLUIDA") return { ok: false, status: 409, erro: "Conclua a atividade antes de registrar que o cliente não assinou." };
  const ordemServicoId = ctx.atividade.ordemServico.id;
  await garantirAceite(ordemServicoId, ctx.empresaId);
  const aceite = await prisma.osAceite.findFirst({ where: { ordemServicoId, empresaId: ctx.empresaId }, select: { situacao: true } });
  if (aceite?.situacao === "CONFIRMADO") return { ok: true, status: 200, dados: { situacao: "CONFIRMADO", jaEstava: true } };
  await prisma.osHistorico.create({ data: { ordemServicoId, usuarioId: ctx.usuarioId, acao: ACAO_RECUSA, detalhes: dados.motivo, criadoEm: em } });
  return { ok: true, status: 201, dados: { situacao: "PENDENTE", jaEstava: false } };
}

/**
 * A operação "aceite" da fila do app: o cliente assinou no aparelho do técnico. A atividade dele já
 * está concluída (a fila manda "concluir" antes); a OS conclui junto quando era a última. Reenviar
 * não regrava, e quem chega depois de um aceite já feito recebe o que está valendo.
 */
export async function aceiteNoLocal(ctx: ContextoExecucao, dados: AceiteLocal, origem: OrigemDoAceite = {}, agora: Date = new Date()): Promise<ResultadoAcao<{ situacao: string; nome: string | null; confirmadoEm: string | null; jaEstava: boolean }>> {
  if (ctx.atividade.status !== "CONCLUIDA") return { ok: false, status: 409, erro: "Conclua a atividade antes de colher o aceite do cliente." };
  try {
    const r = await registrarAceiteLocal(
      { empresaId: ctx.empresaId, usuarioId: ctx.usuarioId, osId: ctx.atividade.ordemServico.id, atividadeId: ctx.atividade.id, exigirOsConcluida: false, osCancelada: ctx.osCancelada }, dados, origem, agora,
    );
    return { ok: true, status: r.jaEstava ? 200 : 201, dados: { situacao: r.aceite.situacao, nome: r.aceite.nome, confirmadoEm: r.aceite.confirmadoEm, jaEstava: r.jaEstava } };
  } catch (e) {
    if (e instanceof ErroAceite) return { ok: false, status: e.status, erro: e.message };
    throw e;
  }
}

/* ───────── a avaliação por técnico (base do módulo de Desempenho) ───────── */

export interface AvaliacaoDoTecnico {
  tecnicoId: string; nome: string;
  /** Quantas OS avaliadas este técnico executou, a média das notas (2 casas) e quantas de cada nota */
  avaliacoes: number; media: number; porNota: Record<number, number>;
}

/** Uma OS avaliada no período: a nota, quem executou (sem repetir) e as equipes das atividades concluídas. */
export interface OsAvaliada { ordemServicoId: string; avaliacao: number; confirmadoEm: Date | null; executores: { id: string; nome: string }[]; equipeIds: string[] }

/**
 * As OS avaliadas do período, com quem as executou — o dado bruto das duas visões do Desempenho (a
 * do colaborador e a das equipes de um encarregado). Mesmo recorte de `avaliacoesPorTecnico`. `os`: o filtro da OS
 * (os Relatórios do Operacional: cliente, tipo, escopo de quem vê); vazio = todas.
 */
export async function osAvaliadas(empresaId: string, periodo: { de?: Date; ate?: Date } = {}, os: Prisma.OrdemServicoWhereInput = {}): Promise<OsAvaliada[]> {
  const linhas = await prisma.osAceite.findMany({
    where: {
      empresaId, situacao: "CONFIRMADO", avaliacao: { gte: AVALIACAO_MIN, lte: AVALIACAO_MAX },
      ...((periodo.de || periodo.ate) && { confirmadoEm: { ...(periodo.de && { gte: periodo.de }), ...(periodo.ate && { lt: periodo.ate }) } }),
      ordemServico: { AND: [{ empresaId, status: { not: "CANCELADA" } }, os] },
    },
    select: {
      avaliacao: true, ordemServicoId: true, confirmadoEm: true,
      ordemServico: { select: { atividades: { where: { status: "CONCLUIDA" }, select: {
        equipeId: true, ...SELECT_QUEM_CONTA, tecnico: { select: { id: true, nome: true } }, tecnicosEquipe: { select: { tecnicoId: true, tecnico: { select: { id: true, nome: true } } } },
      } } } },
    },
  });
  return linhas.map(({ avaliacao, ordemServicoId, confirmadoEm, ordemServico }) => {
    // Quem executou a OS, sem repetir (o mesmo técnico em duas atividades conta a OS uma vez)
    const quem = new Map<string, string>();
    for (const a of ordemServico.atividades) {
      // A9: com os presentes informados pelo app, só eles (como nas horas, no prazo e na comissão): a nota não é de quem não foi
      const contam = new Set(quemConta(a));
      for (const t of [a.tecnico, ...a.tecnicosEquipe.map((e) => e.tecnico)]) if (t && contam.has(t.id)) quem.set(t.id, t.nome);
    }
    return {
      ordemServicoId, avaliacao: avaliacao!, confirmadoEm, executores: [...quem].map(([id, nome]) => ({ id, nome })),
      equipeIds: [...new Set(ordemServico.atividades.map((a) => a.equipeId).filter((x): x is string => !!x))],
    };
  });
}

/**
 * A avaliação do cliente pronta para o módulo de Desempenho. A nota é da OS; cada OS avaliada conta
 * UMA vez para cada técnico que a executou — quem estava (lib/equipes/presentes) nas atividades CONCLUÍDAS da OS
 * (atividade cancelada ou não feita não leva a nota). `periodo`: pela data da confirmação
 * (`de` inclusive, `ate` exclusive). Só a empresa pedida; ordenado pelo nome do técnico.
 */
export async function avaliacoesPorTecnico(empresaId: string, periodo: { de?: Date; ate?: Date } = {}): Promise<AvaliacaoDoTecnico[]> {
  return agruparPorTecnico(await osAvaliadas(empresaId, periodo));
}

/** A conta da avaliação por técnico, das OS avaliadas já lidas (Desempenho e Relatórios usam a mesma) */
export function agruparPorTecnico(avaliadas: readonly OsAvaliada[]): AvaliacaoDoTecnico[] {
  const porTecnico = new Map<string, { nome: string; notas: number[] }>();
  for (const { avaliacao, executores } of avaliadas) {
    for (const { id, nome } of executores) {
      const t = porTecnico.get(id) ?? { nome, notas: [] };
      t.notas.push(avaliacao);
      porTecnico.set(id, t);
    }
  }
  return [...porTecnico.entries()].map(([tecnicoId, { nome, notas }]) => ({
    tecnicoId, nome, avaliacoes: notas.length, media: Math.round((notas.reduce((s, n) => s + n, 0) / notas.length) * 100) / 100,
    porNota: Object.fromEntries([1, 2, 3, 4, 5].map((n) => [n, notas.filter((x) => x === n).length])),
  })).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR") || a.tecnicoId.localeCompare(b.tecnicoId));
}
