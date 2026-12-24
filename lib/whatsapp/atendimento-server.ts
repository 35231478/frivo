/**
 * ATENDIMENTO WHATSAPP — a tela de Atendimento e a caixa de Solicitações (lib do servidor). As regras de quem vê e de
 * quem faz o quê são puras (./atendimento); aqui só se busca e grava, SEMPRE pela empresa da sessão.
 *
 *  - "EM ATENDIMENTO POR" sem resposta dupla: assumir, tomar e transferir são UPDATEs condicionais (o dono que a pessoa
 *    viu na tela). Dois ao mesmo tempo: um ganha, o outro recebe "Fulano assumiu agora" — e a tela relê.
 *  - Responder uma conversa SEM DONO faz de quem respondeu o dono, no mesmo passo condicional, ANTES de mandar à Meta.
 *  - Lido/não lido é POR PESSOA (whatsapp_leituras).
 *  - Cada mudança de dono e de situação fica na própria conversa como uma linha de evento (quem e quando): a conversa
 *    conta a sua história, e o PR 4 leva essa história para a OS.
 */
import { ignorarAcento } from "@/lib/busca-sem-acento";
import { prisma } from "@/lib/prisma";
import { permissoesDoUsuario } from "@/lib/permissoes";
import {
  acoesPermitidas, filtroDaBusca, filtroDaLista, filtroDeVisibilidade, motivoSemResposta, naoLida, papelNoAtendimento, podeVer,
  type Acao, type Filtro, type PapelAtendimento,
} from "./atendimento";
import { enviarNaConversa, type Conteudo, type ResultadoEnvio } from "./enviar-server";
import { janela, MSG_JANELA_FECHADA } from "./janela";
import { formatarTelefone } from "./telefone";
import { alarmesAbertos, idsEmAlarme } from "./alarmes-server";
import type { TipoAlarme } from "./alarmes";

export const LIMITE_LISTA = 200;
export const LIMITE_MENSAGENS = 150;
export const MOTIVO_MAX = 200;

/** Linha de evento na conversa (não vai para a Meta, não muda a prévia) */
export const DIRECAO_EVENTO = "INTERNA";

const selectLista = (usuarioId: string) => ({
  id: true, telefone: true, nomePerfil: true, situacao: true, atendenteId: true, ultimaEntradaEm: true, ultimaSaidaEm: true,
  ultimaMensagemEm: true, ultimaPrevia: true, abertaEm: true, clienteId: true,
  atendente: { select: { nome: true } },
  cliente: { select: { nome: true, nomeFantasia: true } },
  leituras: { where: { usuarioId }, select: { lidaAte: true } },
}) as const;

type LinhaLista = {
  id: string; telefone: string; nomePerfil: string | null; situacao: string; atendenteId: string | null; ultimaEntradaEm: Date | null;
  ultimaSaidaEm: Date | null; ultimaMensagemEm: Date | null; ultimaPrevia: string | null; abertaEm: Date; clienteId: string | null;
  atendente: { nome: string } | null; cliente: { nome: string; nomeFantasia: string | null } | null; leituras: { lidaAte: Date }[];
};

export interface ItemLista {
  id: string;
  telefone: string;
  telefoneFormatado: string;
  nomePerfil: string | null;
  clienteId: string | null;
  cliente: string | null;
  situacao: string;
  atendenteId: string | null;
  atendenteNome: string | null;
  ultimaMensagemEm: string | null;
  ultimaPrevia: string | null;
  /** O cliente escreveu por último (esperando resposta) */
  aguardandoResposta: boolean;
  naoLida: boolean;
  abertaEm: string;
  /** PR 5: os alarmes da conversa agora (sem resposta, sem OS), contados só no horário comercial */
  alarmes: { tipo: TipoAlarme; desde: string }[];
}

function paraItem(c: LinhaLista): ItemLista {
  return {
    id: c.id, telefone: c.telefone, telefoneFormatado: formatarTelefone(c.telefone), nomePerfil: c.nomePerfil,
    clienteId: c.clienteId,
    cliente: c.cliente ? c.cliente.nomeFantasia?.trim() || c.cliente.nome : null,
    situacao: c.situacao, atendenteId: c.atendenteId, atendenteNome: c.atendente?.nome ?? null,
    ultimaMensagemEm: c.ultimaMensagemEm?.toISOString() ?? null, ultimaPrevia: c.ultimaPrevia,
    aguardandoResposta: !!c.ultimaEntradaEm && (!c.ultimaSaidaEm || c.ultimaEntradaEm > c.ultimaSaidaEm),
    naoLida: naoLida(c.ultimaEntradaEm, c.leituras[0]?.lidaAte ?? null),
    abertaEm: c.abertaEm.toISOString(),
    alarmes: [],
  };
}

/** O papel de quem está na sessão (as permissões do token) */
export const papelDaSessao = (u: { id: string; permissoes: unknown; role?: string | null }) => papelNoAtendimento(u);

/* ───────── a lista ───────── */

/** Ids das conversas abertas NÃO LIDAS por esta pessoa, entre as que ela vê (uma consulta, com a leitura dela) */
async function idsNaoLidas(empresaId: string, p: PapelAtendimento): Promise<string[]> {
  const linhas = await prisma.$queryRaw<{ id: string }[]>`
    SELECT c."id" FROM "whatsapp_conversas" c
    LEFT JOIN "whatsapp_leituras" l ON l."conversa_id" = c."id" AND l."usuario_id" = ${p.usuarioId}
    WHERE c."empresa_id" = ${empresaId} AND c."situacao" = 'ABERTA' AND c."ultima_entrada_em" IS NOT NULL
      AND (l."lida_ate" IS NULL OR c."ultima_entrada_em" > l."lida_ate")
      AND (${p.verTodas} OR c."atendente_id" IS NULL OR c."atendente_id" = ${p.usuarioId})
    ORDER BY c."ultima_mensagem_em" DESC NULLS LAST`;
  return linhas.map((l) => l.id);
}

export interface Contagens { abertas: number; naoLidas: number; minhas: number; semDono: number; alarmes: number }

export async function contagens(empresaId: string, p: PapelAtendimento): Promise<Contagens> {
  const vis = filtroDeVisibilidade(p);
  if (!vis) return { abertas: 0, naoLidas: 0, minhas: 0, semDono: 0, alarmes: 0 };
  const base = { empresaId, ...vis };
  const [abertas, minhas, semDono, naoLidasRows, emAlarme] = await Promise.all([
    prisma.whatsappConversa.count({ where: { ...base, ...filtroDaLista("abertas", p.usuarioId) } }),
    prisma.whatsappConversa.count({ where: { empresaId, ...filtroDaLista("minhas", p.usuarioId) } }),
    prisma.whatsappConversa.count({ where: { empresaId, ...filtroDaLista("semDono", p.usuarioId) } }),
    idsNaoLidas(empresaId, p),
    idsEmAlarme(empresaId, p),
  ]);
  return { abertas, minhas, semDono, naoLidas: naoLidasRows.length, alarmes: emAlarme.length };
}

export async function listarConversas(empresaId: string, p: PapelAtendimento, op: { filtro: Filtro; busca?: string | null; /** quantas trazer; null = todas */ limite?: number | null }): Promise<ItemLista[]> {
  const vis = filtroDeVisibilidade(p);
  if (!vis) return [];
  const busca = filtroDaBusca(op.busca);
  const and: Record<string, unknown>[] = [vis, filtroDaLista(op.filtro, p.usuarioId)];
  if (busca) and.push(await ignorarAcento("WhatsappConversa", empresaId, busca));
  if (op.filtro === "naoLidas") and.push({ id: { in: await idsNaoLidas(empresaId, p) } });
  // Os alarmes (PR 5): a etiqueta de cada conversa e o filtro "Em alarme" (só as abertas, só no horário comercial)
  const alarmes = op.filtro === "encerradas" ? [] : await alarmesAbertos(empresaId, new Date(), p);
  if (op.filtro === "alarmes") and.push({ id: { in: [...new Set(alarmes.map((a) => a.conversaId))] } });
  const linhas = await prisma.whatsappConversa.findMany({
    where: { empresaId, AND: and },
    select: selectLista(p.usuarioId),
    orderBy: [{ ultimaMensagemEm: { sort: "desc", nulls: "last" } }, { criadoEm: "desc" }],
    take: op.limite === null ? undefined : op.limite ?? LIMITE_LISTA,
  });
  const porConversa = new Map<string, ItemLista["alarmes"]>();
  for (const a of alarmes) porConversa.set(a.conversaId, [...(porConversa.get(a.conversaId) ?? []), { tipo: a.tipo, desde: a.desde.toISOString() }]);
  // Sempre na mesma ordem na tela: "Sem resposta" antes de "Sem OS"
  const ordem = (t: TipoAlarme) => (t === "SEM_RESPOSTA" ? 0 : 1);
  return (linhas as LinhaLista[]).map((c) => ({ ...paraItem(c), alarmes: (porConversa.get(c.id) ?? []).sort((x, y) => ordem(x.tipo) - ordem(y.tipo)) }));
}

/* ───────── a conversa aberta ───────── */

export interface MensagemTela {
  id: string;
  direcao: "ENTRADA" | "SAIDA" | "INTERNA";
  tipo: string;
  texto: string | null;
  status: string;
  erro: string | null;
  enviadaEm: string;
  autor: string | null;
  modeloNome: string | null;
  respostaAWamid: string | null;
  wamid: string | null;
  midia: { url: string | null; mime: string | null; nome: string | null; tamanho: number | null; situacao: string | null } | null;
}

export interface DetalheConversa {
  conversa: ItemLista & { contaAtiva: boolean; numeroDaEmpresa: string | null; encerradaEm: string | null; motivoEncerramento: string | null; encerradaPor: string | null };
  mensagens: MensagemTela[];
  acoes: Record<Acao, boolean>;
  motivoSemResposta: string | null;
  janela: { aberta: boolean; fechaEm: string | null; restanteMs: number };
  /** Importações (21/12): quem vê pode mandar a foto ou o PDF recebido para a fila de despesas (a rota do detalhe põe) */
  importacoes?: boolean;
}

export const urlMidia = (mensagemId: string) => `/api/atendimento/mensagens/${encodeURIComponent(mensagemId)}/midia`;

export async function detalheDaConversa(empresaId: string, p: PapelAtendimento, id: string, agora: Date = new Date()): Promise<DetalheConversa | null> {
  const c = await prisma.whatsappConversa.findFirst({
    where: { id, empresaId },
    select: {
      ...selectLista(p.usuarioId), encerradaEm: true, motivoEncerramento: true, encerradaPor: { select: { nome: true } },
      conta: { select: { ativo: true, numeroExibicao: true } },
    },
  });
  if (!c || !podeVer(p, c)) return null;
  const msgs = await prisma.whatsappMensagem.findMany({
    where: { conversaId: c.id, empresaId },
    orderBy: [{ enviadaEm: "desc" }, { criadoEm: "desc" }],
    take: LIMITE_MENSAGENS,
    select: {
      id: true, direcao: true, tipo: true, texto: true, status: true, erro: true, enviadaEm: true, modeloNome: true, respostaAWamid: true,
      wamid: true, midiaMime: true, midiaNome: true, midiaTamanho: true, midiaSituacao: true, autor: { select: { nome: true } },
    },
  });
  const j = janela(c.ultimaEntradaEm, agora);
  return {
    conversa: {
      ...paraItem(c as LinhaLista), contaAtiva: c.conta.ativo, numeroDaEmpresa: c.conta.numeroExibicao,
      encerradaEm: c.encerradaEm?.toISOString() ?? null, motivoEncerramento: c.motivoEncerramento, encerradaPor: c.encerradaPor?.nome ?? null,
    },
    mensagens: msgs.reverse().map((m) => ({
      id: m.id, direcao: m.direcao as MensagemTela["direcao"], tipo: m.tipo, texto: m.texto, status: m.status, erro: m.erro,
      enviadaEm: m.enviadaEm.toISOString(), autor: m.autor?.nome ?? null, modeloNome: m.modeloNome, respostaAWamid: m.respostaAWamid, wamid: m.wamid,
      midia: m.midiaSituacao || m.midiaMime
        ? { url: m.midiaSituacao === "OK" ? urlMidia(m.id) : null, mime: m.midiaMime, nome: m.midiaNome, tamanho: m.midiaTamanho, situacao: m.midiaSituacao }
        : null,
    })),
    acoes: acoesPermitidas(p, c),
    motivoSemResposta: motivoSemResposta(p, { ...c, atendenteNome: c.atendente?.nome }),
    janela: { aberta: j.aberta, fechaEm: j.fechaEm?.toISOString() ?? null, restanteMs: j.restanteMs },
  };
}

/** Lida (até agora) ou de volta a não lida. Só a conversa que a pessoa vê. */
export async function marcarLida(empresaId: string, p: PapelAtendimento, id: string, lida: boolean, agora: Date = new Date()): Promise<boolean> {
  const c = await prisma.whatsappConversa.findFirst({ where: { id, empresaId }, select: { id: true, atendenteId: true, situacao: true } });
  if (!c || !podeVer(p, c)) return false;
  if (!lida) {
    await prisma.whatsappLeitura.deleteMany({ where: { conversaId: c.id, usuarioId: p.usuarioId } });
    return true;
  }
  await prisma.whatsappLeitura.upsert({
    where: { conversaId_usuarioId: { conversaId: c.id, usuarioId: p.usuarioId } },
    create: { empresaId, conversaId: c.id, usuarioId: p.usuarioId, lidaAte: agora },
    update: { lidaAte: agora },
  });
  return true;
}

/* ───────── as ações ───────── */

export type ResultadoAcao = { ok: true } | { ok: false; status: number; erro: string };

const falha = (status: number, erro: string): ResultadoAcao => ({ ok: false, status, erro });

/** Uma linha de evento na conversa (assumiu, transferiu, vinculou o cliente…): nunca vai para o cliente */
export async function evento(empresaId: string, conversaId: string, autorId: string | null, texto: string, agora: Date) {
  const conta = await prisma.whatsappConversa.findUnique({ where: { id: conversaId }, select: { contaId: true } });
  if (!conta) return;
  await prisma.whatsappMensagem.create({
    data: { empresaId, contaId: conta.contaId, conversaId, direcao: DIRECAO_EVENTO, tipo: "evento", texto, status: "REGISTRADA", autorId, enviadaEm: agora },
  });
}

/** Quem pode receber a conversa: ativo, da empresa, com "Atender" */
export async function atendentesDaEmpresa(empresaId: string): Promise<{ id: string; nome: string }[]> {
  const usuarios = await prisma.usuario.findMany({
    where: { empresaId, ativo: true },
    select: { id: true, nome: true, role: true, perfilAcesso: { select: { ativo: true, permissoes: true } } },
    orderBy: { nome: "asc" },
  });
  return usuarios
    .filter((u) => papelNoAtendimento({ id: u.id, role: u.role, permissoes: permissoesDoUsuario(u) }).atender)
    .map((u) => ({ id: u.id, nome: u.nome }));
}

export interface PedidoAcao {
  acao: Exclude<Acao, "responder">;
  /** O dono que a pessoa viu na tela (tomar/transferir/soltar só valem se ele ainda for o dono) */
  donoVisto?: string | null;
  paraUsuarioId?: string | null;
  motivo?: string | null;
}

/**
 * Assumir, tomar, devolver à fila, transferir, encerrar e reabrir. Cada mudança de dono é condicional ao dono que a
 * pessoa viu: se outro mexeu no meio, nada muda e a resposta diz quem está com a conversa agora.
 */
export async function executarAcao(empresaId: string, p: PapelAtendimento, id: string, pedido: PedidoAcao, nomeDeQuem: string, agora: Date = new Date()): Promise<ResultadoAcao> {
  const c = await prisma.whatsappConversa.findFirst({
    where: { id, empresaId }, select: { id: true, atendenteId: true, situacao: true, atendente: { select: { nome: true } } },
  });
  if (!c) return falha(404, "Conversa não encontrada. Atualize a página.");
  // Quem atende e viu a conversa SEM DONO há pouco: ela foi assumida no meio — diz por quem (e não "não encontrada")
  if (!podeVer(p, c)) return assumidaNoMeio(p, c) ? falha(409, `${c.atendente!.nome} assumiu esta conversa agora há pouco.`) : falha(404, "Conversa não encontrada. Atualize a página.");
  const pode = acoesPermitidas(p, c);
  if (!pode[pedido.acao]) {
    if (c.atendenteId && c.atendenteId !== p.usuarioId && pedido.acao === "assumir") return falha(409, `${c.atendente?.nome ?? "Outra pessoa"} já assumiu esta conversa.`);
    return falha(403, "Sem permissão para isso nesta conversa. Fale com o administrador.");
  }
  const visto = pedido.donoVisto === undefined ? c.atendenteId : pedido.donoVisto;
  const conflito = async () => {
    const agoraC = await prisma.whatsappConversa.findUnique({ where: { id: c.id }, select: { atendente: { select: { nome: true } }, situacao: true } });
    if (agoraC?.situacao !== "ABERTA") return falha(409, "A conversa foi encerrada agora há pouco.");
    return falha(409, agoraC?.atendente ? `${agoraC.atendente.nome} assumiu esta conversa agora há pouco.` : "A conversa voltou para a fila agora há pouco.");
  };
  const motivo = pedido.motivo?.trim().slice(0, MOTIVO_MAX) || null;

  switch (pedido.acao) {
    case "assumir":
    case "tomar": {
      const de = pedido.acao === "assumir" ? null : visto;
      if (pedido.acao === "tomar" && !de) return falha(409, "A conversa não tem atendente: use Assumir.");
      const r = await prisma.whatsappConversa.updateMany({
        where: { id: c.id, empresaId, situacao: "ABERTA", atendenteId: de },
        data: { atendenteId: p.usuarioId, atendenteDesde: agora },
      });
      if (!r.count) return conflito();
      await evento(empresaId, c.id, p.usuarioId, pedido.acao === "assumir" ? `${nomeDeQuem} assumiu a conversa` : `${nomeDeQuem} assumiu a conversa (estava com ${c.atendente?.nome ?? "outra pessoa"})`, agora);
      return { ok: true };
    }
    case "soltar": {
      const r = await prisma.whatsappConversa.updateMany({
        where: { id: c.id, empresaId, situacao: "ABERTA", atendenteId: visto }, data: { atendenteId: null, atendenteDesde: null },
      });
      if (!r.count) return conflito();
      await evento(empresaId, c.id, p.usuarioId, `${nomeDeQuem} devolveu a conversa para a fila`, agora);
      return { ok: true };
    }
    case "transferir": {
      if (!pedido.paraUsuarioId) return falha(400, "Escolha para quem transferir.");
      if (pedido.paraUsuarioId === c.atendenteId) return falha(400, "A conversa já está com essa pessoa. Atualize a página.");
      const destino = (await atendentesDaEmpresa(empresaId)).find((u) => u.id === pedido.paraUsuarioId);
      if (!destino) return falha(400, "Essa pessoa não atende o WhatsApp (precisa da permissão Atender).");
      const r = await prisma.whatsappConversa.updateMany({
        where: { id: c.id, empresaId, situacao: "ABERTA", atendenteId: visto }, data: { atendenteId: destino.id, atendenteDesde: agora },
      });
      if (!r.count) return conflito();
      await evento(empresaId, c.id, p.usuarioId, `${nomeDeQuem} transferiu a conversa para ${destino.nome}${motivo ? `: ${motivo}` : ""}`, agora);
      return { ok: true };
    }
    case "encerrar": {
      const r = await prisma.whatsappConversa.updateMany({
        where: { id: c.id, empresaId, situacao: "ABERTA", atendenteId: visto },
        data: { situacao: "ENCERRADA", encerradaEm: agora, encerradaPorId: p.usuarioId, motivoEncerramento: motivo, atendenteId: null, atendenteDesde: null },
      });
      if (!r.count) return conflito();
      await evento(empresaId, c.id, p.usuarioId, `${nomeDeQuem} encerrou a conversa${motivo ? `: ${motivo}` : ""}`, agora);
      return { ok: true };
    }
    case "reabrir": {
      const r = await prisma.whatsappConversa.updateMany({
        where: { id: c.id, empresaId, situacao: "ENCERRADA" },
        data: { situacao: "ABERTA", abertaEm: agora, encerradaEm: null, encerradaPorId: null, motivoEncerramento: null, atendenteId: p.usuarioId, atendenteDesde: agora },
      });
      if (!r.count) return falha(409, "A conversa já foi reaberta. Atualize a página.");
      await evento(empresaId, c.id, p.usuarioId, `${nomeDeQuem} reabriu a conversa`, agora);
      return { ok: true };
    }
  }
}

/** A conversa aberta que a pessoa (que atende) deixou de ver porque outra pessoa assumiu */
function assumidaNoMeio(p: PapelAtendimento, c: { atendenteId: string | null; situacao: string; atendente: { nome: string } | null }): boolean {
  return p.atender && c.situacao === "ABERTA" && c.atendenteId !== null && c.atendenteId !== p.usuarioId && !!c.atendente;
}

/**
 * Responder: só quem pode (o dono, ou a conversa sem dono — e aí quem responde vira o dono ANTES de mandar à Meta,
 * condicional: se outro assumiu no meio, nada sai e a pessoa sabe quem está atendendo).
 */
export async function responder(
  empresaId: string, p: PapelAtendimento, id: string, conteudo: Conteudo, nomeDeQuem: string, respostaAWamid?: string | null, agora: Date = new Date(),
): Promise<ResultadoEnvio | { ok: false; codigo: "SEM_PERMISSAO" | "CONFLITO"; erro: string; status: number }> {
  const c = await prisma.whatsappConversa.findFirst({
    where: { id, empresaId },
    select: { id: true, atendenteId: true, situacao: true, ultimaEntradaEm: true, atendente: { select: { nome: true } }, conta: { select: { ativo: true } } },
  });
  if (c && !podeVer(p, c) && assumidaNoMeio(p, c)) {
    return { ok: false, codigo: "CONFLITO", status: 409, erro: `${c.atendente!.nome} assumiu esta conversa agora há pouco: nada foi enviado.` };
  }
  if (!c || !podeVer(p, c)) return { ok: false, codigo: "NAO_ENCONTRADA", erro: "Conversa não encontrada. Atualize a página." };
  if (!acoesPermitidas(p, c).responder) {
    return { ok: false, codigo: "SEM_PERMISSAO", status: c.atendenteId ? 409 : 403, erro: motivoSemResposta(p, { ...c, atendenteNome: c.atendente?.nome })! };
  }
  // O que o envio recusaria de qualquer jeito é recusado ANTES de assumir (ninguém vira dono de uma resposta que não saiu)
  if (!c.conta.ativo) return { ok: false, codigo: "DESCONECTADA", erro: "O WhatsApp da empresa está desconectado (Configurações › WhatsApp)." };
  if (conteudo.tipo !== "modelo" && !janela(c.ultimaEntradaEm, agora).aberta) return { ok: false, codigo: "JANELA_FECHADA", erro: MSG_JANELA_FECHADA };
  if (c.atendenteId === null) {
    const r = await prisma.whatsappConversa.updateMany({
      where: { id: c.id, empresaId, situacao: "ABERTA", atendenteId: null }, data: { atendenteId: p.usuarioId, atendenteDesde: agora },
    });
    if (!r.count) {
      const agoraC = await prisma.whatsappConversa.findUnique({ where: { id: c.id }, select: { atendente: { select: { nome: true } } } });
      return { ok: false, codigo: "CONFLITO", status: 409, erro: `${agoraC?.atendente?.nome ?? "Outra pessoa"} assumiu esta conversa agora há pouco: nada foi enviado.` };
    }
    await evento(empresaId, c.id, p.usuarioId, `${nomeDeQuem} assumiu a conversa`, agora);
  }
  const r = await enviarNaConversa({ empresaId, conversaId: c.id, autorId: p.usuarioId, conteudo, respostaAWamid: respostaAWamid ?? null, agora });
  // Responder é ler: o que o cliente mandou até aqui deixa de ser "não lida" para quem respondeu
  if (r.ok) await marcarLida(empresaId, p, c.id, true, agora);
  return r;
}

/* ───────── a caixa de Solicitações ───────── */

export interface ItemCaixa {
  id: string;
  titulo: string;
  telefone: string;
  cliente: string | null;
  previa: string | null;
  ultimaMensagemEm: string | null;
  abertaEm: string;
  atendenteNome: string | null;
  minha: boolean;
  naoLida: boolean;
  aguardandoResposta: boolean;
}

/** As conversas ABERTAS que a pessoa vê — o canal "WhatsApp" da caixa de Solicitações */
export async function conversasDaCaixa(empresaId: string, p: PapelAtendimento): Promise<ItemCaixa[]> {
  const lista = await listarConversas(empresaId, p, { filtro: "abertas", limite: null });
  return lista.map((c) => ({
    id: c.id, titulo: c.nomePerfil?.trim() || c.telefoneFormatado, telefone: c.telefoneFormatado, cliente: c.cliente, previa: c.ultimaPrevia,
    ultimaMensagemEm: c.ultimaMensagemEm, abertaEm: c.abertaEm, atendenteNome: c.atendenteNome, minha: c.atendenteId === p.usuarioId,
    naoLida: c.naoLida, aguardandoResposta: c.aguardandoResposta,
  }));
}

/** O contador da caixa: quantas conversas abertas a pessoa vê e quando abriu a mais recente (o "vigia" da gaveta) */
export async function contadorDaCaixa(empresaId: string, p: PapelAtendimento): Promise<{ total: number; maisRecenteEm: Date | null }> {
  const vis = filtroDeVisibilidade(p);
  if (!vis) return { total: 0, maisRecenteEm: null };
  const where = { empresaId, situacao: "ABERTA", ...vis };
  const [total, ultima] = await Promise.all([
    prisma.whatsappConversa.count({ where }),
    prisma.whatsappConversa.findFirst({ where, orderBy: { abertaEm: "desc" }, select: { abertaEm: true } }),
  ]);
  return { total, maisRecenteEm: ultima?.abertaEm ?? null };
}
