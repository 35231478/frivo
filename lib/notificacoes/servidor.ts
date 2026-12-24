/**
 * As notificações de UMA pessoa (sino e Central). Lê o registro único de avisos (push_envios), que já respeita, na hora
 * do acontecimento, a permissão, o "Ver só os próprios" e a preferência de cada um. Aqui a permissão é conferida de
 * novo: quem perdeu o acesso deixa de ver os avisos daquele assunto.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { quemSao } from "@/lib/push/servidor";
import { tiposDaEmpresa } from "@/lib/push/tipos-server";
import { SOLICITACAO_PENDENTE } from "@/lib/solicitacoes";
import { POR_VEZ, caminhoInterno, estaLida, paginaVazia, type AbaNotificacoes, type PaginaNotificacoes } from "@/lib/notificacoes/regras";

export interface DonoDoSino { empresaId: string; usuarioId: string }

/** Sem o SQL do sino aplicado (coluna que falta), a lista fica vazia e o sino segue com as Pendências */
const semColuna = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && (e.code === "P2022" || e.code === "P2021");

const NAO_LIDA = { corpo: { not: null }, lidoEm: null } satisfies Prisma.PushEnvioWhereInput;

async function whereDaPessoa({ empresaId, usuarioId }: DonoDoSino): Promise<Prisma.PushEnvioWhereInput | null> {
  const q = (await quemSao(empresaId, [usuarioId])).get(usuarioId);
  if (!q) return null;
  const tipos = (await tiposDaEmpresa({ empresaId, q })).map((t) => t.id);
  return tipos.length ? { empresaId, usuarioId, tipo: { in: tipos } } : null;
}

export async function listarNotificacoes(dono: DonoDoSino, o: { aba?: AbaNotificacoes; depoisDe?: string | null; limite?: number } = {}): Promise<PaginaNotificacoes> {
  const base = await whereDaPessoa(dono);
  if (!base) return paginaVazia();
  const limite = Math.min(Math.max(o.limite ?? POR_VEZ, 1), 50);
  const where = o.aba === "favoritas" ? { ...base, favorito: true } : o.aba === "nao-lidas" ? { ...base, ...NAO_LIDA } : base;
  try {
    // O ponto de partida é uma notificação da própria pessoa: id de outra não serve
    const ponto = o.depoisDe ? await prisma.pushEnvio.findFirst({ where: { id: o.depoisDe, ...base }, select: { id: true, criadoEm: true } }) : null;
    if (o.depoisDe && !ponto) return paginaVazia();
    const pagina: Prisma.PushEnvioWhereInput = ponto
      ? { AND: [where, { OR: [{ criadoEm: { lt: ponto.criadoEm } }, { criadoEm: ponto.criadoEm, id: { lt: ponto.id } }] }] }
      : where;
    const [linhas, total, naoLidas, favoritas] = await Promise.all([
      prisma.pushEnvio.findMany({
        where: pagina, orderBy: [{ criadoEm: "desc" }, { id: "desc" }], take: limite + 1,
        select: { id: true, titulo: true, corpo: true, url: true, criadoEm: true, lidoEm: true, favorito: true },
      }),
      prisma.pushEnvio.count({ where: base }),
      prisma.pushEnvio.count({ where: { ...base, ...NAO_LIDA } }),
      prisma.pushEnvio.count({ where: { ...base, favorito: true } }),
    ]);
    return {
      itens: linhas.slice(0, limite).map((l) => ({
        id: l.id, titulo: l.titulo, texto: l.corpo ?? "", url: caminhoInterno(l.url), em: l.criadoEm.toISOString(), lida: estaLida(l), favorita: l.favorito === true,
      })),
      total, naoLidas, favoritas, temMais: linhas.length > limite,
    };
  } catch (e) {
    if (semColuna(e)) return paginaVazia();
    throw e;
  }
}

/** Quantas não lidas: o número do sino */
export async function contarNaoLidas(dono: DonoDoSino): Promise<number> {
  const base = await whereDaPessoa(dono);
  if (!base) return 0;
  try { return await prisma.pushEnvio.count({ where: { ...base, ...NAO_LIDA } }); }
  catch (e) { if (semColuna(e)) return 0; throw e; }
}

/** Marca como lida ou não lida, ou com a estrela. Sem `id`, vale para todas as não lidas (só "marcar como lidas"). */
export async function marcarNotificacao(dono: DonoDoSino, m: { id?: string; lida?: boolean; favorita?: boolean }, agora: Date = new Date()): Promise<number> {
  const base = { empresaId: dono.empresaId, usuarioId: dono.usuarioId };
  if (!m.id) return m.lida ? (await prisma.pushEnvio.updateMany({ where: { ...base, ...NAO_LIDA }, data: { lidoEm: agora } })).count : 0;
  const alvo = await prisma.pushEnvio.findFirst({ where: { ...base, id: m.id }, select: { id: true, corpo: true, lidoEm: true } });
  if (!alvo) return 0;
  await prisma.pushEnvio.update({
    where: { id: alvo.id },
    data: {
      ...(m.lida === undefined ? {} : m.lida ? { lidoEm: alvo.lidoEm ?? agora } : { lidoEm: null, corpo: alvo.corpo ?? "" }),
      ...(m.favorita === undefined ? {} : { favorito: m.favorita }),
    },
    select: { id: true },
  });
  return 1;
}

/**
 * A pessoa abriu o registro por qualquer caminho (a lista, a Agenda, a busca): os avisos dela sobre ele contam como lidos.
 * Antes o número do sino só baixava tocando no próprio aviso. Vale o endereço exato e as abas dele ("/ordens/abc?aba=…").
 */
export async function lerAvisosDoRegistro(dono: DonoDoSino, registro: string, agora: Date = new Date()): Promise<number> {
  const r = await prisma.pushEnvio.updateMany({
    where: {
      empresaId: dono.empresaId, usuarioId: dono.usuarioId, ...NAO_LIDA,
      OR: [{ url: registro }, { url: { startsWith: `${registro}${registro.includes("?") ? "&" : "?"}` } }],
    },
    data: { lidoEm: agora },
  });
  return r.count;
}

/** Até quando olhar para trás à procura de aviso já resolvido */
const DIAS_RESOLVIDOS = 30;
/** Uma rodada por vez: num sino com meses de atraso, o resto baixa na conferência seguinte */
const MAX_POR_RODADA = 500;
const idDaChave = (chave: string) => chave.split(":")[1] ?? "";

/**
 * O que outra pessoa já resolveu sai do número de todos: o impedimento retomado, a solicitação triada e a atividade que
 * não está mais esquecida. Lê a situação de agora (não depende de quem resolveu nem por qual tela) e só marca como lido:
 * o aviso continua na lista. Roda junto da conferência das esquecidas (lib/push/eventos), no máximo a cada 5 minutos.
 */
export async function baixarAvisosResolvidos(empresaId: string, esquecidas: ReadonlySet<string>, agora: Date = new Date()): Promise<number> {
  try {
    const abertos = await prisma.pushEnvio.findMany({
      where: {
        empresaId, ...NAO_LIDA, criadoEm: { gte: new Date(agora.getTime() - DIAS_RESOLVIDOS * 86_400_000) },
        OR: [{ chave: { startsWith: "impedimento:" } }, { chave: { startsWith: "portal:" } }, { chave: { startsWith: "esquecida:" } }],
      },
      distinct: ["chave"], select: { chave: true }, orderBy: { criadoEm: "asc" }, take: MAX_POR_RODADA,
    });
    if (!abertos.length) return 0;
    const ids = (prefixo: string) => [...new Set(abertos.filter((a) => a.chave.startsWith(prefixo)).map((a) => idDaChave(a.chave)))];
    const [pausas, solicitacoes] = await Promise.all([
      prisma.atividadePausa.findMany({ where: { empresaId, id: { in: ids("impedimento:") }, fim: null }, select: { id: true } }),
      prisma.ordemServico.findMany({ where: { empresaId, id: { in: ids("portal:") }, ...SOLICITACAO_PENDENTE }, select: { id: true } }),
    ]);
    const dePe = new Set([...pausas, ...solicitacoes].map((x) => x.id));
    const chaves = abertos.map((a) => a.chave).filter((c) => !(c.startsWith("esquecida:") ? esquecidas : dePe).has(idDaChave(c)));
    if (!chaves.length) return 0;
    return (await prisma.pushEnvio.updateMany({ where: { empresaId, ...NAO_LIDA, chave: { in: chaves } }, data: { lidoEm: agora } })).count;
  } catch (e) { if (!semColuna(e)) console.error("[sino] avisos resolvidos", (e as Error)?.name); return 0; }
}

/** A mensagem do chat foi apagada: o aviso dela, no sino de quem recebeu, deixa de mostrar o texto (e deixa de contar). */
export async function apagarTextoDoAviso(empresaId: string, comentarioId: string, texto: string, agora: Date = new Date()): Promise<void> {
  const chave = `comentario:${comentarioId}`;
  try {
    await prisma.pushEnvio.updateMany({ where: { empresaId, chave, corpo: { not: null }, lidoEm: null }, data: { lidoEm: agora } });
    await prisma.pushEnvio.updateMany({ where: { empresaId, chave, corpo: { not: null } }, data: { corpo: texto } });
  } catch (e) { if (!semColuna(e)) console.error("[sino] apagar o texto do aviso", (e as Error)?.name); }
}
