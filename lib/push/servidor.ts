/**
 * O ENVIO das notificações push (servidor). Um caminho só para todo evento:
 *   enviarPush({ empresaId, tipo, alcance, usuarios, chave, mensagem })
 *  1. sem as chaves VAPID no ambiente, só registra o aviso (o sino e a Central de notificações): nenhum aparelho toca;
 *  2. confere cada pessoa: ativa, da empresa, com permissão para o tipo, com o tipo ligado na preferência
 *     e — no alcance "escritorio" — fora do modo técnico (o técnico nunca recebe o que é da empresa inteira);
 *  3. registra o envio em push_envios ANTES de mandar: a chave única (usuário, chave do evento) impede
 *     repetir o mesmo aviso (o mesmo evento de novo, ou o sino e o agendador vendo a mesma coisa);
 *  4. manda para cada aparelho da pessoa e ESPERA a resposta do serviço de push; o resultado de cada aparelho (status
 *     e motivo) fica no envio (push_envios.resultados/falhas). O que não vai funcionar nunca mais (404/410, ou a
 *     inscrição feita com outra chave VAPID) é apagado na hora — lib/push/diagnostico.
 *  5. muitos avisos juntos viram um RESUMO (lib/push/resumo): dentro de `comResumoDePush` (ação em massa, rotina, plano de
 *     visitas) os avisos do lote esperam o fim e cada pessoa recebe um só; soltos, o limite por janela faz o mesmo.
 * Nunca lança: falha de push não pode derrubar quem gravou a OS (o erro vai para o log).
 */
import { AsyncLocalStorage } from "node:async_hooks";
import webpush from "web-push";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { permissoesDoUsuario } from "@/lib/permissoes";
import { emModoTecnico } from "@/lib/tecnico/modo";
import { noEscopo, pedidoVisivel } from "@/lib/escopo/proprios-server";
import { chavesVapid } from "@/lib/push/config";
import { apagarInscricao, motivoDaResposta, servicoDoEndpoint, situacaoDaResposta, trechoDoCorpo, type ResultadoAparelho } from "@/lib/push/diagnostico";
import { CHAVE_PREFERENCIA_PUSH, deveReceber, lerPreferenciaPush, type MensagemPush, type QuemRecebe, type TipoPush } from "@/lib/push/tipos";
import { lerRegrasApp } from "@/lib/push/regras-app";
import { JANELA_RESUMO_MS, decidirEnvio, msgResumo } from "@/lib/push/resumo";
import { temModulo } from "@/lib/modulos/servidor";

/** "pessoal": é destas pessoas (os técnicos da atividade, quem enviou a despesa); "escritorio": da empresa (sem o modo técnico) */
export type AlcancePush = "pessoal" | "escritorio";

export interface PedidoPush {
  empresaId: string;
  tipo: TipoPush;
  alcance: AlcancePush;
  usuarios: string[];
  /** Identifica o evento (ex.: "os-nova:<atividade>"): a mesma chave não vai duas vezes para a mesma pessoa */
  chave: string;
  /** A mensagem; pode depender de quem recebe (o técnico abre o app na atividade DELE, o escritório abre a OS) */
  mensagem: MensagemPush | ((q: QuemRecebe, usuarioId: string) => MensagemPush);
  /**
   * Do que o aviso fala: no alcance "escritorio", quem tem "Ver só os próprios" só recebe o do próprio escopo (a mesma
   * regra da lista, da busca e do sino: o aviso leva o nome do cliente e abriria um "Não encontrado").
   */
  registro?: { tipo: "ordem" | "orcamento" | "pedido"; id: string };
}

/** O módulo da empresa de cada aviso do escritório: desligado, o aviso não sai (o toque abriria uma tela desligada) */
const MODULO_DO_TIPO: Partial<Record<TipoPush, string>> = {
  DESPESA: "financeiro", PAGAMENTO_RECEBIDO: "financeiro", CONTA_VENCE: "financeiro", IA_LIMITE: "frivoIa", ORCAMENTO_RESPOSTA: "orcamentos", ORCAMENTO_DESCONTO: "orcamentos", ESTOQUE_NEGATIVO: "estoque", WHATSAPP_ALARME: "whatsapp",
};

async function registroNoEscopo(usuarioId: string, q: QuemRecebe, pedido: PedidoPush): Promise<boolean> {
  if (!pedido.registro) return true;
  const u = { id: usuarioId, role: q.role, permissoes: q.permissoes, empresaId: pedido.empresaId };
  const { tipo, id } = pedido.registro;
  return tipo === "pedido" ? !!(await pedidoVisivel(u, id)) : noEscopo(u, tipo, id);
}

export interface ResultadoPush {
  /** Quem recebeu, em quantos aparelhos, e em quantos o serviço de push recusou */
  enviados: { usuarioId: string; aparelhos: number; falhas?: number }[];
  /** Pulados: sem permissão/preferência, ou já recebido antes (chave repetida) */
  pulados: number;
  desligado?: boolean;
}

const VAZIO: ResultadoPush = { enviados: [], pulados: 0 };
/** Falhas seguidas (não definitivas) até desistir do aparelho */
export const MAX_FALHAS_APARELHO = 5;
/** Quanto tempo o serviço de push guarda a notificação se o aparelho estiver desligado */
const TTL_SEGUNDOS = 12 * 60 * 60;

/**
 * Quem é cada pessoa para o push (permissões, modo técnico e técnico ligado). Fica de fora quem não recebe mais nada: o
 * usuário inativo, o de empresa inativa e o EX-COLABORADOR (o login do app cuja ficha está inativa: inativar a ficha não
 * inativa o login, e o aviso continuava chegando no celular de quem saiu).
 */
export async function quemSao(empresaId: string, usuarioIds: string[]): Promise<Map<string, QuemRecebe>> {
  const ids = [...new Set(usuarioIds.filter(Boolean))];
  if (!ids.length) return new Map();
  const usuarios = await prisma.usuario.findMany({
    where: { id: { in: ids }, empresaId, ativo: true, empresa: { ativo: true } },
    select: { id: true, email: true, role: true, perfilAcesso: { select: { permissoes: true, ativo: true } } },
  });
  const emails = usuarios.map((u) => u.email.trim().toLowerCase());
  const tecnicos = emails.length ? await prisma.tecnico.findMany({
    where: { empresaId, email: { in: emails, mode: "insensitive" } }, select: { id: true, email: true, ativo: true },
  }) : [];
  const daFicha = (t: { email: string | null }) => (t.email ?? "").trim().toLowerCase();
  const tecnicoDe = new Map(tecnicos.filter((t) => t.ativo).map((t) => [daFicha(t), t.id]));
  const comFicha = new Set(tecnicos.map(daFicha));
  const exColaborador = (u: { email: string; role: string }) => {
    const e = u.email.trim().toLowerCase();
    return u.role === "TECNICO" && comFicha.has(e) && !tecnicoDe.has(e);
  };
  return new Map(usuarios.filter((u) => !exColaborador(u)).map((u) => {
    const permissoes = permissoesDoUsuario(u);
    const tecnicoId = tecnicoDe.get(u.email.trim().toLowerCase()) ?? null;
    return [u.id, { permissoes, role: u.role, restrito: emModoTecnico({ role: u.role, permissoes, tecnicoId }), temTecnico: !!tecnicoId }];
  }));
}

/** O usuário de cada técnico (mesmo e-mail, os dois ativos, da empresa): o ex-colaborador não tem. */
export async function usuarioDeCadaTecnico(empresaId: string, tecnicoIds: string[]): Promise<Map<string, string>> {
  const ids = [...new Set(tecnicoIds.filter(Boolean))];
  if (!ids.length) return new Map();
  const tecnicos = (await prisma.tecnico.findMany({ where: { id: { in: ids }, empresaId, ativo: true }, select: { id: true, email: true } }))
    .map((t) => ({ id: t.id, email: (t.email ?? "").trim().toLowerCase() })).filter((t) => t.email);
  if (!tecnicos.length) return new Map();
  const usuarios = await prisma.usuario.findMany({
    where: { empresaId, ativo: true, OR: tecnicos.map((t) => ({ email: { equals: t.email, mode: "insensitive" as const } })) },
    select: { id: true, email: true },
  });
  const porEmail = new Map(usuarios.map((u) => [u.email.trim().toLowerCase(), u.id]));
  return new Map(tecnicos.flatMap((t) => { const u = porEmail.get(t.email); return u ? [[t.id, u] as const] : []; }));
}

/** Os usuários ligados a estes técnicos — o "para você" do técnico. */
export async function usuariosDosTecnicos(empresaId: string, tecnicoIds: string[]): Promise<string[]> {
  return [...new Set((await usuarioDeCadaTecnico(empresaId, tecnicoIds)).values())];
}

/** Todos os usuários ativos da empresa: o aviso aparece no sino de cada um (o filtro de permissão vem depois). */
export async function usuariosDaEmpresa(empresaId: string): Promise<string[]> {
  return (await prisma.usuario.findMany({ where: { empresaId, ativo: true }, select: { id: true }, orderBy: { criadoEm: "asc" } })).map((u) => u.id);
}

/** Todos os usuários ativos da empresa que têm algum aparelho inscrito (o filtro de permissão vem depois). */
export async function usuariosComAparelho(empresaId: string): Promise<string[]> {
  const subs = await prisma.pushSubscription.findMany({
    where: { usuario: { empresaId, ativo: true } }, select: { userId: true }, distinct: ["userId"],
  });
  return subs.map((s) => s.userId);
}

export function configurar(): boolean {
  const chaves = chavesVapid();
  if (!chaves) return false;
  webpush.setVapidDetails(chaves.assunto, chaves.publica, chaves.privada);
  return true;
}

/**
 * Manda a mensagem para todos os aparelhos de UMA pessoa e devolve o RESULTADO de cada um (o status e o motivo do
 * serviço de push). Apaga a inscrição que não vai funcionar nunca mais (expirou, ou foi feita com outra chave VAPID:
 * o app reinscreve sozinho ao abrir). Registra o último status no aparelho e escreve a recusa no log (só o serviço e o
 * status — o endpoint e as chaves nunca vão para o log).
 */
export async function mandarParaAparelhos(usuarioId: string, mensagem: MensagemPush): Promise<ResultadoAparelho[]> {
  const aparelhos = await prisma.pushSubscription.findMany({ where: { userId: usuarioId } });
  const corpo = JSON.stringify(mensagem);
  return Promise.all(aparelhos.map(async (a): Promise<ResultadoAparelho> => {
    const servico = servicoDoEndpoint(a.endpoint);
    let resposta: { status: number | null; corpo: string | null };
    try {
      const r = await webpush.sendNotification({ endpoint: a.endpoint, keys: { p256dh: a.p256dh, auth: a.auth } }, corpo, { TTL: mensagem.validadeSegundos ?? TTL_SEGUNDOS, urgency: "high" });
      resposta = { status: r?.statusCode ?? 201, corpo: null };
    } catch (e) {
      const err = e as { statusCode?: number; body?: string; message?: string };
      resposta = { status: typeof err?.statusCode === "number" ? err.statusCode : null, corpo: err?.body ?? err?.message ?? null };
    }
    const situacao = situacaoDaResposta(resposta);
    const ok = situacao === "ok";
    const motivo = motivoDaResposta(resposta);
    const detalhe = ok ? null : trechoDoCorpo(resposta.corpo);
    let removido = false;
    if (ok) {
      await prisma.pushSubscription.update({ where: { id: a.id }, data: { ultimoEnvioEm: new Date(), falhas: 0, ultimoStatus: resposta.status, ultimoErro: null } }).catch(() => null);
    } else {
      console.error("[push] recusado", servico, resposta.status, situacao);
      removido = apagarInscricao(situacao) || (situacao === "temporario" && a.falhas + 1 >= MAX_FALHAS_APARELHO);
      if (removido) await prisma.pushSubscription.deleteMany({ where: { id: a.id } });
      else await prisma.pushSubscription.update({ where: { id: a.id }, data: { falhas: { increment: 1 }, ultimoStatus: resposta.status, ultimoErro: `${motivo}${detalhe ? ` (${detalhe})` : ""}`.slice(0, 400), ultimoErroEm: new Date() } }).catch(() => null);
    }
    return { aparelho: a.id, servico, ok, status: resposta.status, situacao, motivo, detalhe, removido };
  }));
}

/* ───────── O lote: os avisos de uma ação só esperam o fim e viram resumo ───────── */

interface AvisoRegistrado { envioId: string; empresaId: string; usuarioId: string; tipo: TipoPush; q: QuemRecebe; msg: MensagemPush }
const lote = new AsyncLocalStorage<AvisoRegistrado[]>();

/**
 * Tudo o que `fn` avisar sai junto no fim: até o limite, um por um; acima dele, um resumo por pessoa e tipo. Um lote
 * dentro de outro usa o de fora. Os avisos registrados saem mesmo que `fn` falhe no meio.
 */
export async function comResumoDePush<T>(fn: () => Promise<T>): Promise<T> {
  if (lote.getStore()) return fn();
  const avisos: AvisoRegistrado[] = [];
  try { return await lote.run(avisos, fn); }
  finally {
    const grupos = new Map<string, AvisoRegistrado[]>();
    for (const a of avisos) { const k = `${a.usuarioId}|${a.tipo}`; grupos.set(k, [...(grupos.get(k) ?? []), a]); }
    for (const g of grupos.values()) await mandarRegistrados(g).catch((e) => console.error("[push] lote", (e as Error)?.message));
  }
}

/** Manda os avisos (já registrados) de UMA pessoa e UM tipo: um por um, ou o resumo de tudo o que chegou na janela */
async function mandarRegistrados(avisos: AvisoRegistrado[]): Promise<{ aparelhos: number; falhas: number }> {
  if (!configurar()) return { aparelhos: 0, falhas: 0 };
  const { usuarioId, empresaId, tipo, q } = avisos[0];
  const meus = avisos.map((a) => a.envioId);
  const primeiro = await prisma.pushEnvio.findFirst({ where: { id: { in: meus } }, orderBy: [{ criadoEm: "asc" }, { id: "asc" }], select: { id: true, criadoEm: true } });
  // Só os de ANTES dos meus: em envios ao mesmo tempo, cada um sabe a sua vez e só um deles é o primeiro resumo
  const anteriores = !primeiro || tipo === "TESTE" ? [] : await prisma.pushEnvio.findMany({
    where: {
      usuarioId, empresaId, tipo, id: { notIn: meus }, criadoEm: { gte: new Date(primeiro.criadoEm.getTime() - JANELA_RESUMO_MS) },
      OR: [{ criadoEm: { lt: primeiro.criadoEm } }, { criadoEm: primeiro.criadoEm, id: { lt: primeiro.id } }],
    },
    orderBy: { criadoEm: "asc" }, take: 500, select: { url: true, titulo: true },
  });
  const decisao = decidirEnvio(tipo, anteriores.map((a) => a.url), avisos.map((a) => a.msg.url));
  const gravar = async (ids: string[], msg: MensagemPush) => {
    const resultados = await mandarParaAparelhos(usuarioId, msg);
    const aparelhos = resultados.filter((x) => x.ok).length, falhas = resultados.length - aparelhos;
    await prisma.pushEnvio.updateMany({
      where: { id: { in: ids } },
      data: { aparelhos, falhas, resultados: resultados.map(({ aparelho, servico, ok, status, motivo }) => ({ aparelho, servico, ok, status, motivo })) },
    });
    return { aparelhos, falhas };
  };
  if (decisao.modo === "resumo") {
    const titulos = [...avisos.map((a) => a.msg.titulo), ...anteriores.map((a) => a.titulo)];
    return gravar(meus, msgResumo(tipo, decisao.total, titulos, q, decisao.silencioso));
  }
  let r = { aparelhos: 0, falhas: 0 };
  for (const a of avisos) r = await gravar([a.envioId], a.msg);
  return r;
}

/** Grava o aviso com o texto (a lista do sino). Sem o SQL do sino aplicado (P2022), grava como antes, sem o texto. */
async function registrarAviso(data: { empresaId: string; usuarioId: string; tipo: string; chave: string; titulo: string; url: string }, corpo: string): Promise<string> {
  const criar = (d: Prisma.PushEnvioUncheckedCreateInput) => prisma.pushEnvio.create({ data: d, select: { id: true } }).then((e) => e.id);
  try { return await criar({ ...data, corpo: corpo.slice(0, 500) }); }
  catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2022") return criar(data);
    throw e;
  }
}

export async function enviarPush(pedido: PedidoPush): Promise<ResultadoPush> {
  try {
    const desligado = !configurar();
    const quem = await quemSao(pedido.empresaId, pedido.usuarios);
    if (!quem.size) return VAZIO;
    const [prefs, cfg] = await Promise.all([
      prisma.preferenciaUsuario.findMany({ where: { usuarioId: { in: [...quem.keys()] }, chave: CHAVE_PREFERENCIA_PUSH }, select: { usuarioId: true, valor: true } }),
      // A regra da empresa para os avisos do app (obrigatório envia mesmo com preferência antiga desligada; desligado nunca)
      prisma.configuracao.findUnique({ where: { empresaId: pedido.empresaId }, select: { appPushRegras: true, appExibirDadosCliente: true } }),
    ]);
    const regras = lerRegrasApp(cfg?.appPushRegras);
    const semCliente = cfg?.appExibirDadosCliente === false;
    // Loja de Módulos: com o App do colaborador desligado, quem está no modo técnico não recebe (o aviso abriria o app,
    // que mostra só "desligado"). Não fica registrado: religando, não chega nada atrasado. O escritório recebe igual.
    const semApp = [...quem.values()].some((q) => q.restrito) && !(await temModulo(pedido.empresaId, "app-tecnico"));
    const modulo = pedido.alcance === "escritorio" ? MODULO_DO_TIPO[pedido.tipo] : undefined;
    if (modulo && !(await temModulo(pedido.empresaId, modulo))) return VAZIO;
    const prefDe = new Map(prefs.map((p) => [p.usuarioId, lerPreferenciaPush(p.valor)]));
    const r: ResultadoPush = { enviados: [], pulados: 0, ...(desligado ? { desligado } : {}) };
    for (const [usuarioId, q] of quem) {
      if (pedido.alcance === "escritorio" && q.restrito) { r.pulados++; continue; }
      if (semApp && q.restrito) { r.pulados++; continue; }
      if (!deveReceber(q, prefDe.get(usuarioId) ?? {}, pedido.tipo, regras)) { r.pulados++; continue; }
      if (pedido.alcance === "escritorio" && !(await registroNoEscopo(usuarioId, q, pedido))) { r.pulados++; continue; }
      const msg = typeof pedido.mensagem === "function" ? pedido.mensagem(semCliente && q.restrito ? { ...q, semCliente } : q, usuarioId) : pedido.mensagem;
      // Registra antes de mandar: a chave única barra a repetição (P2002 = já foi)
      let envioId: string;
      try {
        envioId = await registrarAviso({ empresaId: pedido.empresaId, usuarioId, tipo: pedido.tipo, chave: pedido.chave.slice(0, 300), titulo: msg.titulo.slice(0, 200), url: msg.url }, msg.corpo);
      } catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") { r.pulados++; continue; }
        throw e;
      }
      const aviso: AvisoRegistrado = { envioId, empresaId: pedido.empresaId, usuarioId, tipo: pedido.tipo, q, msg };
      // Sem as chaves, o aviso fica só no sino
      if (desligado) continue;
      // Dentro de um lote, espera o fim dele (o resumo); `aparelhos` do resultado fica 0 e o do envio é gravado no fim
      const doLote = lote.getStore();
      if (doLote) { doLote.push(aviso); r.enviados.push({ usuarioId, aparelhos: 0, falhas: 0 }); continue; }
      // O envio termina AQUI (await): na Vercel nada fica rodando depois que a função responde
      r.enviados.push({ usuarioId, ...(await mandarRegistrados([aviso])) });
    }
    return r;
  } catch (e) {
    console.error("[push] envio", pedido.tipo, (e as Error)?.message);
    return VAZIO;
  }
}
