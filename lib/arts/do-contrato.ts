/**
 * A ART ATUAL do contrato (decisão do Edione, 31/12/2026): a do cadastro, com o item do contrato e a própria ART abertos.
 * Encerrada, ela deixa de ser a atual e fica como a anterior. O contrato guarda uma cópia do número (`artNumero`), que
 * continua com a encerrada: por isso, quem mostra a ART do contrato lê daqui, e não da cópia.
 */
import { prisma } from "@/lib/prisma";
import { mesmoNumero } from "@/lib/arts/sem-uso";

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

export async function artsDoContrato(empresaId: string, contratos: { id: string; clienteId: string; artNumero: string | null }[]): Promise<Map<string, ArtsDoContrato>> {
  const saida = new Map<string, ArtsDoContrato>();
  if (!contratos.length) return saida;
  const itens = await prisma.artItem.findMany({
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
  const encerradas = soNumero.length ? await prisma.art.findMany({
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
