/**
 * Memória da empresa, no cartão (docs/frivo-ia/memoria-da-empresa.md): usar a regra ao preparar, guardar a correção ao
 * confirmar e perguntar na terceira. As regras puras estão em lib/ia/memoria; a tela, em lib/ia/memoria-server.
 *
 *  - Ao preparar, quem monta o cartão anota em `ctx.memoria` a regra que usou e o valor que sugeriu. `selar` põe isso
 *    no selo (o servidor confere depois) e o texto da regra no cartão.
 *  - Ao confirmar, o que a pessoa deixou diferente vira correção, com a referência do cartão: confirmar duas vezes conta uma.
 *  - A memória nunca derruba o cartão nem a gravação: um erro dela fica no log e o resto segue como sem regra.
 */
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { chaveDiaBR } from "@/lib/fuso";
import { ehTecnico, podeCtx, type AnotacoesDoPedido, type ContextoIA, type MemoriaDoPedido, type Sugerido } from "@/lib/ia/base";
import { normalizarFala } from "@/lib/ia/entender";
import {
  doClienteId, ehApelido, formatoDoValor, gatilhoDoNome, MANTIDO, nomeQuePodeAprender, oQueAprendeu, PENDENTE, ROTULO_MEMORIA, textoDaPergunta, textoDoValor, TIPOS_MEMORIA, TODOS,
  vencimentoEscolhido, VEZES_PARA_PERGUNTAR, type Aprendizado, type PerguntaMemoria, type TipoApelido, type TipoMemoria, type TipoPadrao,
} from "@/lib/ia/memoria";
import { conferirValor, gravarRegra, nomesDosCadastros, semTabelaDaMemoria, type ResultadoMemoria } from "@/lib/ia/memoria-server";

/** O nome não resolvido só se liga ao cartão confirmado logo depois */
const PENDENTE_VALE_MS = 15 * 60_000;
/** Nenhum cadastro com o nome: o que vem depois são os outros itens do pedido, que não são a resposta */
const NENHUM = `${PENDENTE}!`;

export const novaMemoria = (acao: string): MemoriaDoPedido => ({ acao, usadas: [], sugeridos: [] });
/** O pedido que chegou sem o coletor (chamado fora do chat) ganha um */
export const comMemoriaDoPedido = (ctx: ContextoIA, acao: string): ContextoIA => (ctx.memoria ? ctx : { ...ctx, memoria: novaMemoria(acao) });

/** Sem a tabela ou com erro na memória, segue o de reserva */
async function semDerrubar<T>(f: () => Promise<T>, reserva: T): Promise<T> {
  try { return await f(); } catch (e) {
    if (!semTabelaDaMemoria(e)) console.error("[frivo-ia] a memória da empresa falhou, e o pedido segue sem ela:", e);
    return reserva;
  }
}

/* ───────── usar a regra ───────── */

export interface RegraAtiva { id: string; valor: string; dito: string | null; gatilho: string }

/** A regra ativa do nome dito, só da empresa */
export const regraDoNome = (empresaId: string, tipo: TipoApelido, dito: string): Promise<RegraAtiva | null> => semDerrubar(async () => {
  const gatilho = gatilhoDoNome(dito);
  return gatilho ? prisma.iaMemoria.findFirst({ where: { empresaId, tipo, gatilho, situacao: "ATIVA" }, select: { id: true, valor: true, dito: true, gatilho: true } }) : null;
}, null);

const anotar = (m: MemoriaDoPedido | undefined, tipo: TipoMemoria, r: RegraAtiva, texto: string) => {
  if (m && !m.usadas.some((x) => x.id === r.id)) m.usadas.push({ id: r.id, tipo, gatilho: r.gatilho, valor: r.valor, texto });
};
export const anotarNome = (m: MemoriaDoPedido | undefined, tipo: TipoApelido, r: RegraAtiva, nome: string) => anotar(m, tipo, r, `"${r.dito ?? r.gatilho}" é ${nome}`);

/** O padrão aprendido do cliente ou, sem ele, o de todos. `soDoCliente`: o cadastro do cliente já diz, e ganha do de todos */
export const padraoAprendido = (ctx: ContextoIA, tipo: TipoPadrao, clienteId: string | null, o: { soDoCliente?: boolean } = {}): Promise<string | null> => semDerrubar(async () => {
  if (ehTecnico(ctx)) return null;
  const gatilhos = [...(clienteId ? [doClienteId(clienteId)] : []), ...(o.soDoCliente ? [] : [TODOS])];
  if (!gatilhos.length) return null;
  const regras = await prisma.iaMemoria.findMany({ where: { empresaId: ctx.empresaId, tipo, gatilho: { in: gatilhos }, situacao: "ATIVA" }, select: { id: true, valor: true, dito: true, gatilho: true } });
  for (const g of gatilhos) {
    const r = regras.find((x) => x.gatilho === g);
    const v = r && await conferirValor(ctx.empresaId, tipo, r.valor);
    if (!r || !v?.ok) continue;
    const quem = g === TODOS ? "todos os clientes" : (await nomesDosCadastros(ctx.empresaId, [{ tipo: "cliente", valor: clienteId!, clienteId: null }])).cliente.get(clienteId!)?.nome;
    const valor = textoDoValor(tipo, r.valor, v.nome), rotulo = tipo === "equipe" ? "" : `${ROTULO_MEMORIA[tipo]} `;
    anotar(ctx.memoria, tipo, r, `${rotulo}${tipo === "vencimento" ? valor.charAt(0).toLowerCase() + valor.slice(1) : valor} (${quem})`);
    return r.valor;
  }
  return null;
}, null);

/** A regra foi lida e não serviu neste cartão: não aparece nele nem conta uso */
export function naoUsou(ctx: ContextoIA, tipo: TipoMemoria) {
  if (ctx.memoria) ctx.memoria.usadas = ctx.memoria.usadas.filter((x) => x.tipo !== tipo);
}

/** O que o cartão sugeriu, para comparar com o que a pessoa confirmar. O que ela disse na frase não se anota: vale só para aquele cartão */
export function sugeriu(ctx: ContextoIA, s: Omit<Sugerido, "dito" | "clienteId"> & Partial<Sugerido>) {
  if (!ctx.memoria || ehTecnico(ctx)) return;
  const dito = s.dito ?? null;
  if (ehApelido(s.tipo) && !(nomeQuePodeAprender(dito) && ditoPelaPessoa(ctx, dito))) return;
  ctx.memoria.sugeridos.push({ tipo: s.tipo, valor: s.valor, dito, clienteId: s.clienteId ?? null });
}

/** O nome está nas palavras da pessoa? O que o modelo escreveu por conta dele não ensina nada */
const ditoPelaPessoa = (ctx: ContextoIA, dito: string) => {
  const g = gatilhoDoNome(dito);
  return !!g && (ctx.falas ?? []).some((f) => ` ${normalizarFala(f)} `.includes(` ${g} `));
};

/** O nome que não se achou, ou se achou em dobro (`opcoes`). Se a pessoa confirmar o mesmo cartão logo depois, vira correção */
export function naoResolveu(ctx: ContextoIA, tipo: TipoApelido, dito: string, opcoes: string[] = []) {
  if (!ctx.memoria || !ctx.anotacoes || ehTecnico(ctx) || !nomeQuePodeAprender(dito) || !ditoPelaPessoa(ctx, dito)) return;
  const outros = ctx.memoria.sugeridos.flatMap((s) => (s.tipo === tipo && s.valor ? [s.valor] : []));
  ctx.anotacoes.naoResolvidos.push({ tipo, gatilho: gatilhoDoNome(dito), dito: dito.trim(), acao: ctx.memoria.acao, valor: opcoes.length ? `${PENDENTE}${opcoes.join(",")}` : `${NENHUM}${outros.join(",")}` });
}

export const novasAnotacoes = (): AnotacoesDoPedido => ({ usos: [], naoResolvidos: [] });
/** A rota do chat, depois de responder: grava o que o pedido anotou. É registro técnico, como o de uso; nenhuma regra nasce aqui */
export const guardarAnotacoes = (ctx: ContextoIA): Promise<void> => semDerrubar(async () => {
  const a = ctx.anotacoes;
  if (!a) return;
  await contarUso(ctx.empresaId, [...new Set(a.usos)], { rotulo: "Consulta no chat" });
  if (a.naoResolvidos.length) await prisma.iaMemoriaCorrecao.createMany({ data: a.naoResolvidos.map(({ acao, ...n }) => ({ ...n, empresaId: ctx.empresaId, usuarioId: ctx.usuarioId, criadoEm: new Date(), ref: `pendente:${acao}:${randomUUID()}` })) });
}, undefined);

/** Mais um uso da regra, com o registro em que ela entrou */
export const contarUso = (empresaId: string, ids: string[], onde: { rotulo: string; href?: string | null }): Promise<void> => semDerrubar(async () => {
  if (ids.length) await prisma.iaMemoria.updateMany({ where: { empresaId, id: { in: ids } }, data: { usos: { increment: 1 }, ultimoUsoEm: new Date(), ultimoUsoRotulo: onde.rotulo.slice(0, 80), ultimoUsoHref: onde.href ?? null } });
}, undefined);

/* ───────── aprender com o cartão confirmado ───────── */

/** O valor confirmado de cada sugestão. undefined: o cartão não gravou aquilo, e nada se aprende */
export type Escolhido = (s: Sugerido) => string | null | undefined;
type Nova = { tipo: TipoMemoria; gatilho: string; dito: string | null; clienteId: string | null; valor: string };

function correcaoDa(s: Sugerido, escolhido: string | null | undefined, hoje: string): Nova | null {
  const gatilho = ehApelido(s.tipo) ? gatilhoDoNome(s.dito ?? "") : s.clienteId ? doClienteId(s.clienteId) : "";
  // Em branco e deixado em branco não diz nada
  if (escolhido === undefined || !gatilho || (!escolhido && !s.valor)) return null;
  const valor = !escolhido || escolhido === s.valor ? MANTIDO : s.tipo === "vencimento" ? vencimentoEscolhido(escolhido, hoje) : formatoDoValor(s.tipo, escolhido) ? escolhido : null;
  return valor ? { tipo: s.tipo, gatilho, dito: s.dito, clienteId: s.clienteId, valor } : null;
}

const doUsuario = (ctx: ContextoIA, tipo?: TipoMemoria) => ({ empresaId: ctx.empresaId, usuarioId: ctx.usuarioId, ...(tipo && { tipo }) });
const RECENTES = [{ criadoEm: "desc" as const }, { id: "desc" as const }];
const semPendentes = { NOT: { valor: { startsWith: PENDENTE } } };
const quantas = VEZES_PARA_PERGUNTAR;
/** As três últimas correções da pessoa: do mesmo nome ou cliente, ou de todos */
const ultimas = (ctx: ContextoIA, tipo: TipoMemoria, gatilho: string) => prisma.iaMemoriaCorrecao.findMany({
  where: { ...doUsuario(ctx, tipo), ...semPendentes, ...(gatilho !== TODOS && { gatilho }) }, orderBy: RECENTES, take: quantas,
});

/** O cartão foi confirmado: guarda as correções, conta o uso das regras e devolve a pergunta, se houver */
export const aprenderComOCartao = (ctx: ContextoIA, c: { ref: string; memoria?: MemoriaDoPedido }, escolhido: Escolhido, onde: { rotulo: string; href?: string }): Promise<PerguntaMemoria | null> => semDerrubar(async () => {
  const m = c.memoria;
  if (!m) return null;
  const hoje = chaveDiaBR(new Date()), corrigidas = new Set<string>();
  const novas = new Map<string, Nova>();
  for (const s of m.sugeridos) {
    const valor = escolhido(s), n = correcaoDa(s, valor, hoje);
    if (valor !== s.valor) corrigidas.add(`${s.tipo}:${s.valor}`);
    if (n) novas.set(`${n.tipo}:${n.gatilho}`, n);
  }
  // A regra que a pessoa trocou no cartão não foi usada
  const trocou = (u: MemoriaDoPedido["usadas"][number]) => (ehApelido(u.tipo) ? corrigidas.has(`${u.tipo}:${u.valor}`) : m.sugeridos.some((s) => s.tipo === u.tipo && corrigidas.has(`${s.tipo}:${s.valor}`)));
  await contarUso(ctx.empresaId, m.usadas.filter((u) => !trocou(u)).map((u) => u.id), onde);
  if (ehTecnico(ctx)) return null;

  const desde = new Date(Date.now() - PENDENTE_VALE_MS);
  const pendentes = await prisma.iaMemoriaCorrecao.findMany({ where: { ...doUsuario(ctx), valor: { startsWith: PENDENTE }, ref: { startsWith: `pendente:${m.acao}:` }, criadoEm: { gte: desde } }, orderBy: RECENTES });
  for (const tipo of ["cliente", "produto"] as const) {
    const confirmados = [...new Set(m.sugeridos.flatMap((s) => { const v = s.tipo === tipo ? escolhido(s) : null; return v ? [v] : []; }))];
    const doTipo = [...new Map(pendentes.filter((p) => p.tipo === tipo).reverse().map((p) => [p.gatilho, p])).values()];
    for (const p of doTipo) {
      const nenhum = p.valor.startsWith(NENHUM), ids = p.valor.slice(nenhum ? NENHUM.length : PENDENTE.length).split(",");
      const resposta = confirmados.filter((v) => ids.includes(v) !== nenhum);
      // Dois nomes sem cadastro, ou dois itens novos: não dá para saber qual é qual
      if (resposta.length !== 1 || (nenhum && doTipo.filter((x) => x.valor.startsWith(NENHUM)).length > 1)) continue;
      novas.set(`${tipo}:${p.gatilho}`, { tipo, gatilho: p.gatilho, dito: p.dito, clienteId: null, valor: resposta[0] });
    }
  }

  // "Mantido" só interessa quando há sequência a interromper
  const guardar: Nova[] = [];
  for (const n of novas.values()) {
    if (n.valor === MANTIDO) {
      const [doMesmo, geral] = await Promise.all([ultimas(ctx, n.tipo, n.gatilho), ultimas(ctx, n.tipo, TODOS)]);
      if ([doMesmo[0], geral[0]].every((x) => !x || x.valor === MANTIDO)) continue;
    }
    guardar.push(n);
  }
  await prisma.$transaction([
    prisma.iaMemoriaCorrecao.deleteMany({ where: { ...doUsuario(ctx), valor: { startsWith: PENDENTE }, OR: [{ criadoEm: { lt: desde } }, { id: { in: pendentes.map((p) => p.id) } }] } }),
    prisma.iaMemoriaCorrecao.createMany({ data: guardar.map((n) => ({ ...n, empresaId: ctx.empresaId, usuarioId: ctx.usuarioId, ref: c.ref, criadoEm: new Date() })), skipDuplicates: true }),
  ]);
  // Uma pergunta por cartão
  for (const tipo of TIPOS_MEMORIA) for (const n of guardar.filter((x) => x.tipo === tipo && x.valor !== MANTIDO)) {
    const p = await montarPergunta(ctx, tipo, n.gatilho) ?? (ehApelido(tipo) ? null : await montarPergunta(ctx, tipo, TODOS));
    if (p) return p;
  }
  return null;
}, null);

/* ───────── perguntar e responder ───────── */

/** A permissão do cartão de onde a regra saiu; a de todos os clientes é de quem gerencia as configurações */
function podeResponder(ctx: ContextoIA, tipo: TipoMemoria, gatilho: string): boolean {
  if (ehTecnico(ctx)) return false;
  if (gatilho === TODOS && !podeCtx(ctx, "configuracoes", "gerenciar")) return false;
  if (tipo === "equipe") return podeCtx(ctx, "ordens", "criar");
  if (tipo === "produto") return podeCtx(ctx, "ordens", "editar") || podeCtx(ctx, "ordens", "concluir") || podeCtx(ctx, "orcamentos", "criar");
  if (tipo === "vencimento") return podeCtx(ctx, "financeiro", "medicoes");
  if (tipo === "forma_pagamento") return podeCtx(ctx, "financeiro", "contasReceber");
  return podeCtx(ctx, "clientes", "visualizar");
}

/** O que as correções da pessoa permitem perguntar agora, sem o que já foi respondido */
async function aPerguntar(ctx: ContextoIA, tipo: TipoMemoria, gatilho: string): Promise<(Aprendizado & { dito: string | null; clienteId: string | null }) | null> {
  const linhas = await ultimas(ctx, tipo, gatilho), a = oQueAprendeu(tipo, linhas);
  if (!a || a.gatilho !== gatilho) return null;
  const ja = await prisma.iaMemoria.findMany({ where: { empresaId: ctx.empresaId, tipo, gatilho, valor: { in: a.valores } }, select: { valor: true } });
  const valores = a.valores.filter((v) => !ja.some((x) => x.valor === v));
  // Entre dois vencimentos que explicam as três, um já respondido encerra a pergunta
  return valores.length === a.valores.length ? { gatilho, valores, dito: linhas[0].dito, clienteId: gatilho === TODOS ? null : linhas[0].clienteId } : null;
}

async function montarPergunta(ctx: ContextoIA, tipo: TipoMemoria, gatilho: string): Promise<PerguntaMemoria | null> {
  if (!podeResponder(ctx, tipo, gatilho)) return null;
  const a = await aPerguntar(ctx, tipo, gatilho);
  if (!a) return null;
  const v = await conferirValor(ctx.empresaId, tipo, a.valores[0]);
  const cliente = a.clienteId ? (await nomesDosCadastros(ctx.empresaId, [{ tipo: "cliente", valor: a.clienteId, clienteId: null }])).cliente.get(a.clienteId) : null;
  if (!v.ok || (a.clienteId && !cliente?.ativo)) return null;
  return {
    tipo, gatilho, texto: textoDaPergunta({ tipo, valores: a.valores, dito: a.dito, cliente: cliente?.nome, nome: v.nome }),
    opcoes: a.valores.map((valor) => ({ valor, rotulo: a.valores.length === 1 ? "Sim" : textoDoValor(tipo, valor, v.nome) })),
  };
}

/**
 * A resposta do cartão. Nada do que a tela manda vale por si: a pergunta é refeita com as correções da pessoa, na empresa
 * da sessão, e só o valor que saiu delas pode virar regra.
 */
export async function responderPergunta(ctx: ContextoIA, r: { tipo: TipoMemoria; gatilho: string; valor: string | null }): Promise<ResultadoMemoria> {
  if (!podeResponder(ctx, r.tipo, r.gatilho)) return { ok: false, erro: "O perfil não permite gravar esta regra.", status: 403 };
  try {
    if (r.valor) {
      const ativa = await prisma.iaMemoria.findFirst({ where: { empresaId: ctx.empresaId, tipo: r.tipo, gatilho: r.gatilho, valor: r.valor, situacao: "ATIVA" }, select: { id: true } });
      if (ativa) return { ok: true, id: ativa.id };
    }
    const a = await aPerguntar(ctx, r.tipo, r.gatilho);
    if (!a || (r.valor && !a.valores.includes(r.valor))) return { ok: false, erro: "A pergunta não vale mais. Ela volta na próxima correção igual.", status: 409 };
    let ultima: ResultadoMemoria = { ok: false, erro: "Nada a gravar.", status: 409 };
    for (const valor of r.valor ? [r.valor] : a.valores) {
      ultima = await gravarRegra({ empresaId: ctx.empresaId, usuarioId: ctx.usuarioId }, { tipo: r.tipo, gatilho: r.gatilho, dito: a.dito, clienteId: a.clienteId, valor, situacao: r.valor ? "ATIVA" : "RECUSADA" });
      if (!ultima.ok) return ultima;
    }
    return ultima;
  } catch (e) {
    console.error("[frivo-ia] a resposta da memória não foi gravada:", e);
    return { ok: false, erro: "Não foi possível gravar agora. Tente de novo.", status: 503 };
  }
}
