/**
 * O que roda sozinho (docs/rotinas/README.md), num lugar só:
 *  - executarRotina: a rodada inteira da rotina agendada. Pega a trava (a segunda rodada que chega junto pula),
 *    grava o início, o fim, a duração, o resumo e as falhas por empresa, e solta a trava.
 *  - porEmpresa: o laço por empresa. Empresa inativa fica de fora; a falha de uma não para as outras; falha
 *    passageira (tempo esgotado, serviço fora do ar) tenta de novo, com limite; o estado de cada empresa
 *    (último acerto, última falha, quantas seguidas) fica em rotina_estados, de onde sai o aviso ao administrador.
 *  - registrarAviso: o mesmo estado para os avisos que chegam de fora (PlugNotas, WhatsApp, Itaú).
 * Nada daqui derruba a rotina: se o registro falhar, a rotina segue (o erro vai ao console).
 */
import { chamarContinuacao, comRelogio, filaDoDia, juntos, lerParte, MAX_PARTES_DA_ROTINA, relogioDaRodada, temTempo } from "@/lib/rotinas/tempo";
import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ASSINATURA_DA_SESSAO, assinaturaBloqueadaDe } from "@/lib/assinatura/acesso-sessao";
import { defRotina, horarioDaRotina, MOTIVO_POR_TIPO, ROTINAS, tipoDaFalha, type DefRotina, type IdRotina } from "@/lib/rotinas/catalogo";
import { quantoFez } from "@/lib/rotinas/quanto-fez";

/** Prazo da trava: maior que o maxDuration das rotas (300 s), para a rodada que morreu não travar para sempre */
export const PRAZO_TRAVA_MS = 15 * 60 * 1000;
/** Quantas vezes tenta, no total, quando a falha é passageira; e a espera antes de cada nova tentativa */
export const TENTATIVAS = 3;
const ESPERAS_MS = process.env.NODE_ENV === "test" ? [0, 0] : [2000, 6000];
/** O erro gravado na rodada que não chegou ao fim (a seguinte fecha a linha) */
export const ERRO_CORTADA = "A rodada parou antes do fim.";
/** Histórico guardado na tabela de rodadas */
export const DIAS_HISTORICO = 90;
/** O aviso ao administrador vale por estes dias (falha mais velha sem acerto depois some do aviso, mas fica na tela do dono) */
export const DIAS_AVISO = 7;

export type FalhaEmpresa = { empresaId: string; erro: string; tentativas: number };

export interface Contexto {
  /** O laço por empresa (ver o topo do arquivo), uma de cada vez ou `juntas`. Devolve o resultado de cada empresa que deu certo */
  porEmpresa<T>(empresaIds: Iterable<string>, fn: (empresaId: string) => Promise<T>, juntas?: number): Promise<Map<string, T>>;
  /** Marca a falha de uma empresa (para laços que já isolam a empresa por conta própria) */
  falhou(empresaId: string, erro: unknown): Promise<void>;
  /** Marca o acerto de uma empresa (limpa o aviso dela) */
  deuCerto(empresaId: string): Promise<void>;
  falhas: FalhaEmpresa[];
}

export type ResultadoRodada<T> =
  | { situacao: "OK"; resultado: T; falhas: FalhaEmpresa[] }
  | { situacao: "PULADA"; motivo: string }
  | { situacao: "FALHOU"; erro: string; falhas: FalhaEmpresa[] };

export function mensagemDoErro(e: unknown): string {
  const m = e instanceof Error ? e.message : typeof e === "string" ? e : JSON.stringify(e);
  // Nunca guarda segredo que venha na mensagem (cabeçalho, token na URL)
  return (m || "Erro sem mensagem").replace(/(bearer|basic)\s+[\w.\-+/=]+/gi, "$1 ***").replace(/([?&](token|secret|senha|key)=)[^&\s]+/gi, "$1***").slice(0, 2000);
}

/** Falha que costuma passar sozinha: vale tentar de novo na mesma rodada */
export function falhaPassageira(e: unknown): boolean {
  const codigo = (e as { code?: unknown })?.code;
  if (typeof codigo === "string" && ["P1001", "P1002", "P1008", "P1017", "P2024", "P2034", "ECONNRESET", "ECONNREFUSED", "ETIMEDOUT", "EAI_AGAIN", "UND_ERR_CONNECT_TIMEOUT", "UND_ERR_SOCKET"].includes(codigo)) return true;
  const status = (e as { status?: unknown; statusCode?: unknown })?.status ?? (e as { statusCode?: unknown })?.statusCode;
  if (typeof status === "number" && (status === 429 || status >= 500)) return true;
  if ((e as { name?: string })?.name === "AbortError" || (e as { name?: string })?.name === "TimeoutError") return true;
  return tipoDaFalha(mensagemDoErro(e)) === "fora-do-ar";
}

const esperar = (ms: number) => (ms > 0 ? new Promise((r) => setTimeout(r, ms)) : Promise.resolve());

/** Roda `fn`; falha passageira tenta de novo até TENTATIVAS vezes no total. Devolve também quantas tentou */
export async function comNovaTentativa<T>(fn: () => Promise<T>, tentativas = TENTATIVAS): Promise<{ valor: T; tentativas: number }> {
  for (let i = 1; ; i++) {
    try {
      return { valor: await fn(), tentativas: i };
    } catch (e) {
      if (i >= tentativas || !falhaPassageira(e)) throw Object.assign(e instanceof Error ? e : new Error(mensagemDoErro(e)), { tentativas: i });
      await esperar(ESPERAS_MS[i - 1] ?? ESPERAS_MS[ESPERAS_MS.length - 1]);
    }
  }
}

/* ───────── Trava ───────── */

/** Pega a trava da rotina; quem já tem a trava dentro do prazo continua com ela (devolve false) */
export async function pegarTrava(rotina: string, dono: string, agora = new Date(), prazoMs = PRAZO_TRAVA_MS): Promise<boolean> {
  const ate = new Date(agora.getTime() + prazoMs);
  try {
    await prisma.rotinaTrava.create({ data: { rotina, dono, ate } });
    return true;
  } catch (e) {
    if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) throw e;
  }
  // Já existe: só toma se venceu (a rodada que morreu no meio)
  const { count } = await prisma.rotinaTrava.updateMany({ where: { rotina, ate: { lt: agora } }, data: { dono, ate } });
  return count === 1;
}

export async function soltarTrava(rotina: string, dono: string) {
  await prisma.rotinaTrava.deleteMany({ where: { rotina, dono } });
}

/* ───────── Estado por empresa ───────── */

async function semDerrubar(oque: string, fn: () => Promise<unknown>) {
  try {
    await fn();
  } catch (e) {
    console.error(`[rotinas] ${oque}`, mensagemDoErro(e));
  }
}

export async function marcarAcerto(rotina: string, empresaId: string, agora = new Date()) {
  await semDerrubar("acerto", () => prisma.rotinaEstado.upsert({
    where: { rotina_empresaId: { rotina, empresaId } },
    create: { rotina, empresaId, ultimoOkEm: agora, falhasSeguidas: 0 },
    update: { ultimoOkEm: agora, falhasSeguidas: 0 },
  }));
}

export async function marcarFalha(rotina: string, empresaId: string, erro: string, agora = new Date()) {
  await semDerrubar("falha", () => prisma.rotinaEstado.upsert({
    where: { rotina_empresaId: { rotina, empresaId } },
    create: { rotina, empresaId, ultimaFalhaEm: agora, ultimoErro: erro, falhasSeguidas: 1 },
    update: { ultimaFalhaEm: agora, ultimoErro: erro, falhasSeguidas: { increment: 1 } },
  }));
}

/** As empresas ativas, entre as pedidas (empresa inativa: a rotina não faz nada por ela) */
export async function soAtivas(empresaIds: Iterable<string>): Promise<string[]> {
  const ids = [...new Set(empresaIds)];
  if (!ids.length) return [];
  const ativas = await prisma.empresa.findMany({ where: { id: { in: ids }, ativo: true }, select: { id: true } });
  const set = new Set(ativas.map((e) => e.id));
  return ids.filter((id) => set.has(id));
}

/**
 * As ativas que não estão em somente leitura (teste vencido, fatura do Frivo em atraso, assinatura cancelada). A tela
 * recusa toda gravação delas (lib/assinatura/bloqueio); a rotina que cria cobrança, conta, pedido ou OS, ou que manda
 * mensagem ao cliente, também para, e retoma quando a assinatura volta. Seguem para todas as ativas: a conferência do que
 * já saiu (boleto, NFS-e, notas recebidas), os avisos internos e os relatórios.
 */
export async function soEmUso(empresaIds: Iterable<string>, agora: Date = new Date()): Promise<string[]> {
  const ids = [...new Set(empresaIds)];
  if (!ids.length) return [];
  const empresas = await prisma.empresa.findMany({ where: { id: { in: ids }, ativo: true }, select: { id: true, assinaturaFrivo: ASSINATURA_DA_SESSAO } });
  const set = new Set(empresas.filter((e) => !assinaturaBloqueadaDe(e.assinaturaFrivo, agora)).map((e) => e.id));
  return ids.filter((id) => set.has(id));
}

function criarContexto(rotina: string, agora: () => Date): Contexto {
  const falhas: FalhaEmpresa[] = [];
  const ctx: Contexto = {
    falhas,
    async falhou(empresaId, erro) {
      const msg = mensagemDoErro(erro);
      // Vários itens da mesma empresa com erro na mesma rodada: uma falha só ("falhou 3 vezes seguidas" são três rodadas)
      if (falhas.some((f) => f.empresaId === empresaId)) return;
      falhas.push({ empresaId, erro: msg, tentativas: (erro as { tentativas?: number })?.tentativas ?? 1 });
      await marcarFalha(rotina, empresaId, msg, agora());
    },
    async deuCerto(empresaId) {
      await marcarAcerto(rotina, empresaId, agora());
    },
    async porEmpresa(empresaIds, fn, juntas = 1) {
      const saida = new Map();
      await juntos(await filaDoDia(await soAtivas(empresaIds)), juntas, async (empresaId) => {
        try {
          const { valor } = await comNovaTentativa(() => fn(empresaId));
          saida.set(empresaId, valor);
          // O tempo da parte acabou no meio desta empresa: ela volta na parte seguinte
          if (temTempo()) await ctx.deuCerto(empresaId);
        } catch (e) {
          console.error(`[rotinas] ${rotina} empresa ${empresaId}`, mensagemDoErro(e));
          await ctx.falhou(empresaId, e);
        }
      });
      return saida;
    },
  };
  return ctx;
}

/* ───────── A rodada ───────── */

const rodadaAtual = new AsyncLocalStorage<Contexto>();

/**
 * Para os laços que já isolam a empresa por conta própria (o catch de cada empresa): marca a falha ou o acerto
 * na rodada em andamento. Fora de uma rodada (o botão da tela), não faz nada.
 */
export async function falhaNaRotina(empresaId: string, erro: unknown) {
  await rodadaAtual.getStore()?.falhou(empresaId, erro);
}
export async function acertoNaRotina(empresaId: string) {
  await rodadaAtual.getStore()?.deuCerto(empresaId);
}

/**
 * Uma rodada da rotina agendada. Duas rodadas juntas: a segunda pula (PULADA, registrada). Erro que escapa da
 * rotina: FALHOU, registrada, e a resposta da rota vira 500 (o log da Vercel mostra).
 */
export async function executarRotina<T>(id: IdRotina, fn: (ctx: Contexto) => Promise<T>, opcoes: { agora?: () => Date } = {}): Promise<ResultadoRodada<T>> {
  const agora = opcoes.agora ?? (() => new Date());
  const dono = randomUUID().slice(0, 36);
  const inicio = agora();
  let pegou = true;
  try {
    pegou = await pegarTrava(id, dono, inicio);
  } catch (e) {
    // Sem a tabela da trava (SQL ainda não aplicado) ou banco fora: roda como antes, sem trava
    console.error("[rotinas] trava", id, mensagemDoErro(e));
  }
  if (!pegou) {
    const motivo = "Outra rodada desta rotina ainda está rodando.";
    await semDerrubar("pulada", () => prisma.rotinaExecucao.create({ data: { rotina: id, situacao: "PULADA", iniciadaEm: inicio, terminadaEm: inicio, duracaoMs: 0, erro: motivo } }));
    return { situacao: "PULADA", motivo };
  }
  let execId: string | null = null;
  await semDerrubar("início", async () => { execId = (await prisma.rotinaExecucao.create({ data: { rotina: id, situacao: "RODANDO", iniciadaEm: inicio }, select: { id: true } })).id; });
  // Com a trava na mão, a linha que ficou "rodando" é de uma rodada cortada no meio (limite de tempo, servidor caiu)
  if (execId) await semDerrubar("cortadas", () => prisma.rotinaExecucao.updateMany({
    where: { rotina: id, situacao: "RODANDO", id: { not: execId! }, iniciadaEm: { lt: inicio } }, data: { situacao: "FALHOU", erro: ERRO_CORTADA },
  }));
  const ctx = criarContexto(id, agora);
  let saida: ResultadoRodada<T>;
  try {
    const resultado = await rodadaAtual.run(ctx, () => fn(ctx));
    saida = { situacao: "OK", resultado, falhas: ctx.falhas };
  } catch (e) {
    console.error(`[rotinas] ${id}`, mensagemDoErro(e));
    saida = { situacao: "FALHOU", erro: mensagemDoErro(e), falhas: ctx.falhas };
  }
  const fim = agora();
  const resumo = { ...(saida.situacao === "OK" ? { resultado: paraJson(saida.resultado) } : {}), falhas: ctx.falhas } as Prisma.InputJsonValue;
  const dados = {
    situacao: saida.situacao === "FALHOU" ? "FALHOU" : ctx.falhas.length ? "FALHOU" : "OK",
    terminadaEm: fim, duracaoMs: fim.getTime() - inicio.getTime(), resumo,
    erro: saida.situacao === "FALHOU" ? saida.erro : ctx.falhas.length ? `${ctx.falhas.length} ${ctx.falhas.length === 1 ? "empresa falhou" : "empresas falharam"}` : null,
  };
  const idDaRodada: string | null = execId;
  await semDerrubar("fim", async () => {
    if (idDaRodada) await prisma.rotinaExecucao.update({ where: { id: idDaRodada }, data: dados });
    else await prisma.rotinaExecucao.create({ data: { rotina: id, iniciadaEm: inicio, ...dados } });
  });
  await semDerrubar("limpeza", () => prisma.rotinaExecucao.deleteMany({ where: { iniciadaEm: { lt: new Date(fim.getTime() - DIAS_HISTORICO * 86_400_000) } } }));
  await semDerrubar("soltar", () => soltarTrava(id, dono));
  // Alguma rotina que não rodou, parou no meio ou deu erro: avisa quem administra o Frivo (lib/rotinas/vigia). Uma vez por
  // hora em cada instância; a rodada que falhou inteira confere sempre
  await semDerrubar("vigia", async () => {
    const { vezDaVigia, vigiarRotinas } = await import("@/lib/rotinas/vigia");
    if (vezDaVigia(fim.getTime()) || saida.situacao === "FALHOU") await vigiarRotinas(fim);
  });
  return saida;
}

/** O resultado vai para o JSON do registro sem quebrar (Map, Date, BigInt, Decimal) */
function paraJson(v: unknown): unknown {
  try {
    return JSON.parse(JSON.stringify(v, (_k, x) => (x instanceof Map ? Object.fromEntries(x) : typeof x === "bigint" ? Number(x) : x)) ?? "null");
  } catch {
    return null;
  }
}

/** A resposta HTTP da rota a partir da rodada (o corpo de antes continua igual quando deu certo) */
export function corpoDaRodada<T extends object>(r: ResultadoRodada<T>): { status: number; corpo: Record<string, unknown> } {
  if (r.situacao === "PULADA") return { status: 200, corpo: { ok: true, pulada: true, motivo: r.motivo } };
  if (r.situacao === "FALHOU") return { status: 500, corpo: { ok: false, erro: r.erro, falhas: r.falhas.length } };
  return { status: 200, corpo: { ok: true, ...(r.resultado as Record<string, unknown>), ...(r.falhas.length ? { falhasPorEmpresa: r.falhas.length } : {}) } };
}

/* ───────── Avisos que chegam de fora ───────── */

/**
 * O aviso chegou e foi tratado (ok) ou não (erro). Grava o estado da empresa; a falha vai também para o histórico
 * da tela do dono. Sem empresa (aviso que não se sabe de quem é), só o histórico.
 */
export async function registrarAviso(rotina: IdRotina, empresaId: string | null, resultado: { ok: true } | { ok: false; erro: unknown }, agora = new Date()) {
  if (resultado.ok) {
    if (empresaId) await marcarAcerto(rotina, empresaId, agora);
    return;
  }
  const erro = mensagemDoErro(resultado.erro);
  if (empresaId) await marcarFalha(rotina, empresaId, erro, agora);
  await semDerrubar("aviso", () => prisma.rotinaExecucao.create({
    data: { rotina, empresaId, origem: "AVISO", situacao: "FALHOU", iniciadaEm: agora, terminadaEm: agora, duracaoMs: 0, erro },
  }));
}

/* ───────── Marca de "já feito" ───────── */

/** Reserva a marca antes de mandar: devolve false se já existia (a rodada repetida não repete o envio) */
export async function reservarMarca(rotina: string, empresaId: string, chave: string): Promise<boolean> {
  try {
    await prisma.rotinaMarca.create({ data: { rotina, empresaId, chave } });
    return true;
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return false;
    throw e;
  }
}

/** Devolve a marca quando o envio falhou (a próxima rodada tenta de novo) */
export async function devolverMarca(rotina: string, empresaId: string, chave: string) {
  await semDerrubar("devolver marca", () => prisma.rotinaMarca.deleteMany({ where: { rotina, empresaId, chave } }));
}

/* ───────── Aviso ao administrador ───────── */

export interface AvisoRotina { rotina: string; nome: string; quando: Date; vezes: number; motivo: string; acao: string; href: string }

/** As rotinas com falha mais nova que o último acerto, nos últimos DIAS_AVISO dias (a mais recente primeiro) */
export async function avisosDeRotinas(empresaId: string, agora = new Date()): Promise<AvisoRotina[]> {
  const desde = new Date(agora.getTime() - DIAS_AVISO * 86_400_000);
  const estados = await prisma.rotinaEstado.findMany({
    where: { empresaId, ultimaFalhaEm: { gte: desde }, rotina: { in: Object.keys(ROTINAS) } },
    orderBy: { ultimaFalhaEm: "desc" },
  });
  return estados
    .filter((e) => e.ultimaFalhaEm && (!e.ultimoOkEm || e.ultimaFalhaEm > e.ultimoOkEm))
    .map((e) => {
      const def = defRotina(e.rotina)!;
      return { rotina: e.rotina, nome: def.nome, quando: e.ultimaFalhaEm!, vezes: e.falhasSeguidas, motivo: MOTIVO_POR_TIPO[tipoDaFalha(e.ultimoErro)], acao: def.acao, href: def.href };
    });
}

/** A frase do aviso: "Régua de cobrança falhou 2 vezes seguidas. Credencial recusada. Confira ..." */
export function textoDoAviso(a: Pick<AvisoRotina, "nome" | "vezes" | "motivo" | "acao">): string {
  return `${a.nome} falhou${a.vezes > 1 ? ` ${a.vezes} vezes seguidas` : ""}. ${a.motivo} ${a.acao}`;
}

/**
 * A rota agendada inteira: roda a rotina com registro e trava, e responde (200, ou 500 quando a rodada falhou). Com `req`,
 * o que não coube no tempo da função continua numa parte seguinte, chamada depois da resposta (lib/rotinas/tempo).
 */
export async function responderRotina<T extends object>(id: IdRotina, fn: (ctx: Contexto) => Promise<T>, req?: { url: string }) {
  const { NextResponse, after } = await import("next/server");
  const inicio = new Date();
  const { parte, desde } = lerParte(req?.url);
  const relogio = relogioDaRodada(id, parte, desde);
  const rodada = await executarRotina(id, (ctx) => comRelogio(relogio, async () => {
    const r = await fn(ctx);
    // A rodada foi até o fim: a empresa que tinha falhado antes e não falhou agora sai do aviso, mesmo sem nada a fazer hoje
    if (!relogio.faltam) await semDerrubar("recuperadas", () => prisma.rotinaEstado.updateMany({
      where: { rotina: id, falhasSeguidas: { gt: 0 }, ultimaFalhaEm: { lt: desde ?? inicio } }, data: { ultimoOkEm: new Date(), falhasSeguidas: 0 },
    }));
    return relogio.faltam || parte > 1 ? { ...r, parte, faltam: relogio.faltam } : r;
  }));
  if (req && relogio.faltam && parte < MAX_PARTES_DA_ROTINA) after(() => chamarContinuacao(ROTINAS[id].caminho, parte + 1, desde ?? inicio));
  const { status, corpo } = corpoDaRodada(rodada);
  return NextResponse.json(corpo, { status });
}

// ---------------------------------------------------------------------------------------------------------------
// A tela do dono do Frivo (/admin/rotinas): a última rodada de cada rotina e o que falhou nos últimos 7 dias

export type LinhaRotina = {
  id: IdRotina;
  nome: string;
  origem: "AGENDADA" | "AVISO";
  horario: string | null;
  observacao: string | null;
  /** `fez`: o que a rodada fez, em uma linha (lib/rotinas/quanto-fez) */
  ultima: { situacao: string; quando: Date; duracaoMs: number | null; erro: string | null; fez: string | null } | null;
  /** Não rodou no horário, parou no meio ou deu erro (lib/rotinas/vigia) */
  falta: { tipo: string; texto: string } | null;
  falhas: { empresa: string; quando: Date; erro: string; vezes: number }[];
};

/** Só o dono do Frivo chama (a página confere). Lê o registro; o Inter e o Itaú vêm do estado da própria integração */
export async function painelDasRotinas(agora = new Date()): Promise<LinhaRotina[]> {
  const desde = new Date(agora.getTime() - DIAS_AVISO * 24 * 60 * 60 * 1000);
  const ids = Object.keys(ROTINAS) as IdRotina[];
  const { rotinasComFalta } = await import("@/lib/rotinas/vigia");
  const [faltas, ultimas, estados, inter, bancos, okPorRotina, semEmpresa] = await Promise.all([
    rotinasComFalta(agora).catch(() => []),
    Promise.all(ids.map((id) => prisma.rotinaExecucao.findFirst({
      where: { rotina: id, empresaId: null, origem: { not: "AVISO" } }, orderBy: { iniciadaEm: "desc" },
      select: { situacao: true, iniciadaEm: true, duracaoMs: true, erro: true, resumo: true },
    }).catch(() => null))),
    prisma.rotinaEstado.findMany({
      where: { ultimaFalhaEm: { gte: desde } }, orderBy: { ultimaFalhaEm: "desc" }, take: 500,
      select: { rotina: true, empresaId: true, ultimaFalhaEm: true, ultimoOkEm: true, ultimoErro: true, falhasSeguidas: true },
    }).catch(() => []),
    prisma.integracaoInter.findMany({
      where: { ativo: true, ultimoErroEm: { gte: desde } }, select: { empresaId: true, ultimoErro: true, ultimoErroEm: true, ultimoAvisoEm: true },
    }).catch(() => []),
    prisma.integracaoBancaria.findMany({
      where: { ativo: true, banco: "ITAU", ultimoErroEm: { gte: desde } }, select: { empresaId: true, ultimoErro: true, ultimoErroEm: true },
    }).catch(() => []),
    // Aviso de fora: o último que deu certo, de qualquer empresa
    prisma.rotinaEstado.groupBy({ by: ["rotina"], _max: { ultimoOkEm: true } }).catch(() => []),
    // Aviso recusado antes de saber a empresa (token errado, corpo inválido): só o histórico
    prisma.rotinaExecucao.findMany({
      where: { origem: "AVISO", empresaId: null, iniciadaEm: { gte: desde } }, orderBy: { iniciadaEm: "desc" }, take: 50,
      select: { rotina: true, iniciadaEm: true, erro: true },
    }).catch(() => []),
  ]);
  const okDe = new Map(okPorRotina.map((o) => [o.rotina, o._max.ultimoOkEm]));
  const idsEmpresas = [...new Set([...estados.map((e) => e.empresaId), ...inter.map((i) => i.empresaId), ...bancos.map((b) => b.empresaId)].filter((x) => x))];
  const empresas = idsEmpresas.length
    ? await prisma.empresa.findMany({ where: { id: { in: idsEmpresas } }, select: { id: true, nome: true, nomeFantasia: true } })
    : [];
  const nomeDe = new Map(empresas.map((e) => [e.id, e.nomeFantasia || e.nome]));
  const nome = (id: string) => nomeDe.get(id) ?? "Empresa removida";

  return ids.map((id, i) => {
    const def = ROTINAS[id] as DefRotina;
    const u = ultimas[i];
    const falta = faltas.find((f) => f.id === id);
    let falhas = estados
      .filter((e) => e.rotina === id && e.ultimaFalhaEm && (!e.ultimoOkEm || e.ultimoOkEm < e.ultimaFalhaEm))
      .map((e) => ({ empresa: nome(e.empresaId), quando: e.ultimaFalhaEm as Date, erro: e.ultimoErro ?? "", vezes: e.falhasSeguidas }));
    falhas = falhas.concat(semEmpresa.filter((x) => x.rotina === id).map((x) => ({ empresa: "Sem empresa", quando: x.iniciadaEm, erro: x.erro ?? "", vezes: 1 })));
    // O aviso do Inter não grava no registro e cada banco guarda a própria situação: vem da integração (só leitura)
    if (id === "aviso-inter" || id === "conferir-boletos") {
      falhas = falhas.concat(inter.filter((x) => x.ultimoErroEm && (!x.ultimoAvisoEm || x.ultimoAvisoEm < x.ultimoErroEm))
        .map((x) => ({ empresa: `${nome(x.empresaId)} (Inter)`, quando: x.ultimoErroEm as Date, erro: x.ultimoErro ?? "", vezes: 1 })));
      if (id === "conferir-boletos") {
        falhas = falhas.concat(bancos.map((x) => ({ empresa: `${nome(x.empresaId)} (Itaú)`, quando: x.ultimoErroEm as Date, erro: x.ultimoErro ?? "", vezes: 1 })));
      }
    }
    // A rodada que caiu inteira não tem empresa: sem esta linha, a tela dizia "Com falha" ao lado de "Nenhuma falha"
    if (u?.situacao === "FALHOU" && u.iniciadaEm >= desde && !falhas.length) falhas = [{ empresa: "Rodada inteira", quando: u.iniciadaEm, erro: "", vezes: 1 }];
    return {
      id, nome: def.nome, origem: def.origem, horario: horarioDaRotina(def), observacao: def.observacao ?? null,
      falta: falta ? { tipo: falta.tipo, texto: falta.texto } : null,
      ultima: u ? { situacao: falta?.tipo === "INTERROMPIDA" && u.situacao === "RODANDO" ? "INTERROMPIDA" : u.situacao, quando: u.iniciadaEm, duracaoMs: u.duracaoMs, erro: u.erro, fez: quantoFez(id, u.resumo) }
        : def.origem === "AVISO" && okDe.get(id) ? { situacao: "OK", quando: okDe.get(id) as Date, duracaoMs: null, erro: null, fez: null } : null,
      falhas,
    };
  });
}
