/**
 * A ART ATUAL do contrato (decisão do Edione, 31/12/2026): a do cadastro, com o item do contrato e a própria ART abertos.
 * Encerrada, ela deixa de ser a atual e fica como a anterior. O contrato guarda uma cópia do número (`artNumero`), que
 * continua com a encerrada: por isso, quem mostra a ART do contrato lê daqui, e não da cópia.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { itemQueCobre } from "@/lib/arts/art";
import { definirArtDoContrato, ErroArt, ondeArtDoCliente } from "@/lib/arts/art-server";
import { numeroArt } from "@/lib/arts/rotulo";
import { mesmoNumero } from "@/lib/arts/sem-uso";
import { dataISO, efeitoDoContrato, hojeISO } from "@/lib/pmoc";

type Db = Prisma.TransactionClient;

/** A ART que já cobriu o contrato. `encerrada`: false = a ART segue aberta e o contrato saiu dela */
export interface ArtAnterior { id: string; numero: string; em: Date; encerrada: boolean }
export interface ArtAtual { id: string; numero: string; tipo: string; clienteId: string; /** O do item, na múltipla */ termino: Date | null }
export interface ArtsDoContrato {
  atual: ArtAtual | null;
  /** Sem ART do cadastro: o número que alguém digitou no contrato */
  digitada: string | null;
  /** Só sem a atual e sem número digitado */
  anterior: ArtAnterior | null;
}
export const SEM_ART_NO_CONTRATO: ArtsDoContrato = { atual: null, digitada: null, anterior: null };

export async function artsDoContrato(empresaId: string, contratos: { id: string; clienteId: string; artNumero: string | null }[], db: Db = prisma): Promise<Map<string, ArtsDoContrato>> {
  const saida = new Map<string, ArtsDoContrato>();
  if (!contratos.length) return saida;
  const itens = await db.artItem.findMany({
    where: { empresaId, contratoId: { in: contratos.map((c) => c.id) } }, orderBy: { criadoEm: "desc" },
    select: { contratoId: true, clienteId: true, termino: true, encerradoEm: true, art: { select: { id: true, numero: true, tipo: true, clienteId: true, termino: true, encerradaEm: true } } },
  });
  const atuais = new Map<string, ArtAtual>();
  for (const i of itens) {
    if (i.encerradoEm || i.art.encerradaEm || atuais.has(i.contratoId!)) continue;
    const { id, numero, tipo } = i.art;
    atuais.set(i.contratoId!, { id, numero, tipo, clienteId: i.clienteId ?? i.art.clienteId, termino: tipo === "MULTIPLA" ? i.termino ?? i.art.termino : i.art.termino });
  }
  // O número digitado também pode ser o de uma ART do cliente que foi encerrada sem nunca ter o contrato como item
  const soNumero = contratos.filter((c) => !atuais.has(c.id) && c.artNumero?.trim());
  const encerradas = soNumero.length ? await db.art.findMany({
    where: { empresaId, clienteId: { in: [...new Set(soNumero.map((c) => c.clienteId))] }, encerradaEm: { not: null } }, select: { id: true, numero: true, clienteId: true, encerradaEm: true },
  }) : [];

  for (const c of contratos) {
    const atual = atuais.get(c.id) ?? null;
    if (atual) { saida.set(c.id, { atual, digitada: null, anterior: null }); continue; }
    const passadas: ArtAnterior[] = itens.filter((i) => i.contratoId === c.id).map((i) => ({
      id: i.art.id, numero: i.art.numero, em: (i.art.encerradaEm ?? i.encerradoEm)!, encerrada: !!i.art.encerradaEm || i.art.tipo === "MULTIPLA",
    }));
    const numero = c.artNumero?.trim() || null;
    const mesma = passadas.find((p) => mesmoNumero(numero, p.numero)) ?? null;
    const pelaBusca = mesma ? null : encerradas.find((a) => a.clienteId === c.clienteId && mesmoNumero(numero, a.numero));
    if (numero && !mesma && !pelaBusca) { saida.set(c.id, { atual: null, digitada: numero, anterior: null }); continue; }
    const anterior = mesma ?? (pelaBusca ? { id: pelaBusca.id, numero: pelaBusca.numero, em: pelaBusca.encerradaEm!, encerrada: true } : passadas[0] ?? null);
    saida.set(c.id, { atual: null, digitada: null, anterior });
  }
  return saida;
}

/** A ART de um plano vigente do contrato, para a pessoa usar no contrato. `termino`: o do item, na múltipla ("AAAA-MM-DD") */
export interface ArtSugerida { id: string; numero: string; termino: string | null; planos: string[] }

/**
 * A ART SUGERIDA (decisão do Edione, 31/12/2026): sem ART atual, o contrato mostra a do plano vigente, e quem confirma
 * é sempre a pessoa. Fica fora a encerrada, a vencida e a que já saiu deste contrato. Com número digitado, só entra a de
 * mesmo número: a sugestão não troca o que alguém escreveu.
 */
export async function artsSugeridas(empresaId: string, c: { id: string; clienteId: string; status: string }, { atual, digitada }: ArtsDoContrato, agora = new Date(), db: Db = prisma): Promise<ArtSugerida[]> {
  if (atual || efeitoDoContrato(c) === "ENCERRADO") return [];
  const hoje = hojeISO(agora), dia = new Date(`${hoje}T00:00:00Z`);
  const planos = await db.pmoc.findMany({
    where: {
      empresaId, contratoId: c.id, clienteId: c.clienteId, status: "PUBLICADO", ativo: true, dataInicio: { lte: dia }, dataExpiracao: { gte: dia },
      art: { empresaId, encerradaEm: null, ...ondeArtDoCliente(c.clienteId, { abertos: true }), NOT: { itens: { some: { contratoId: c.id } } } },
    },
    orderBy: [{ dataExpiracao: "desc" }, { nome: "asc" }, { id: "asc" }],
    select: { nome: true, clienteId: true, contratoId: true, unidadeId: true, art: { select: {
      id: true, numero: true, tipo: true, termino: true, clienteId: true, itens: { where: { encerradoEm: null }, select: { clienteId: true, contratoId: true, unidadeId: true, termino: true } },
    } } },
  });
  const saida = new Map<string, ArtSugerida>();
  for (const { art, ...p } of planos) {
    if (!art || (digitada && !mesmoNumero(digitada, art.numero))) continue;
    const termino = dataISO((art.tipo === "MULTIPLA" ? itemQueCobre(art, p)?.termino : null) ?? art.termino);
    if (termino && termino < hoje) continue;
    const ja = saida.get(art.id);
    if (ja) ja.planos.push(p.nome); else saida.set(art.id, { id: art.id, numero: art.numero, termino, planos: [p.nome] });
  }
  return [...saida.values()];
}

/** A pessoa confirmou a sugestão: confere de novo, com o contrato trancado, liga a ART e escreve no Histórico do contrato */
export async function usarArtSugerida(empresaId: string, contratoId: string, artId: string, usuarioId: string): Promise<{ numero: string }> {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM contratos WHERE id = ${contratoId} AND empresa_id = ${empresaId} FOR UPDATE`;
    const c = await tx.contrato.findFirst({ where: { id: contratoId, empresaId }, select: { id: true, clienteId: true, artNumero: true, status: true } });
    if (!c) throw new ErroArt("Contrato não encontrado. Atualize a página.", 404);
    const arts = (await artsDoContrato(empresaId, [c], tx)).get(c.id)!;
    if (arts.atual?.id === artId) return { numero: arts.atual.numero };
    if (arts.atual) throw new ErroArt(`O contrato já está na ART ${numeroArt(arts.atual.numero)}. Atualize a página.`, 409);
    const art = (await artsSugeridas(empresaId, c, arts, new Date(), tx)).find((a) => a.id === artId);
    if (!art) throw new ErroArt("Esta ART não é mais a do plano vigente. Atualize a página.", 409);
    await definirArtDoContrato(tx, empresaId, c.id, c.clienteId, art.id);
    await tx.contratoHistoricoStatus.create({ data: {
      empresaId, contratoId: c.id, statusAnterior: c.status, statusNovo: c.status, usuarioId,
      motivo: `ART: ${arts.digitada ?? arts.anterior?.numero ?? "—"} → ${art.numero}`.slice(0, 500),
    } });
    return { numero: art.numero };
  });
}
