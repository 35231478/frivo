/**
 * NOTAS DE COMPRA, uma lista só (como no Conta Azul, linha 660 das diferenças): as NF-e que chegam da SEFAZ e as
 * importadas pelo XML na mesma aba, e as NFS-e tomadas na outra.
 *
 *  - NF-e = as notas de compra (importadas ou geradas) + as recebidas que ainda não viraram compra. As duas partes nunca
 *    repetem a nota: a recebida com compra aparece pela compra, com a manifestação dela junto.
 *  - NFS-e = as recebidas de serviço (lib/notas-recebidas).
 *  - Sem o módulo fiscal ou sem Financeiro › visualizar (`comRecebidas` falso), a lista é só a das notas de compra.
 * Empresa SEMPRE a da sessão (quem chama passa).
 */
import { ignorarAcento } from "@/lib/busca-sem-acento";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { lerPaginacao, paginaValida } from "@/lib/listagem";
import { periodoNotas } from "@/lib/listas/filtros";
import { periodoTela } from "@/lib/periodo";
import { filtroDasNotas, linhasDasNotas, type NotaDaLista } from "@/lib/compras/notas";
import { linhasRecebidas, naSituacao, SEM_LIGACAO, whereRecebidas, type NotaRecebidaLinha } from "@/lib/notas-recebidas/servidor";
import type { TipoNotaRecebida } from "@/lib/notas-recebidas/regras";
import { ehSituacaoDaLista, type SituacaoDaLista } from "@/lib/compras/rotulos";

type SP = Record<string, string | undefined>;

export type LinhaNota =
  | { origem: "compra"; id: string; nota: NotaDaLista; recebida: NotaRecebidaLinha | null }
  | { origem: "recebida"; id: string; nota: null; recebida: NotaRecebidaLinha };

/** Nenhuma nota desta parte (o filtro escolhido não é dela) */
const NENHUMA = { id: { in: [] as string[] } };
const VALIDA_SEM_LIGACAO: Prisma.NotaRecebidaWhereInput = { AND: [SEM_LIGACAO, { situacaoFiscal: { not: "CANCELADA" } }] };

/** A situação da URL; `?status=` é o nome antigo do filtro (link guardado ou aviso) */
export function situacaoDaUrl(sp: SP, tipo: TipoNotaRecebida): SituacaoDaLista | null {
  const s = sp.situacao || sp.status;
  return ehSituacaoDaLista(s, tipo) ? s : null;
}

async function whereDasRecebidas(empresaId: string, sp: SP, tipo: TipoNotaRecebida, situacao: SituacaoDaLista | null, agora: Date): Promise<Prisma.NotaRecebidaWhereInput> {
  const base = await ignorarAcento("NotaRecebida", empresaId, whereRecebidas(empresaId, { periodo: periodoNotas(sp, agora), q: (sp.q ?? "").trim().slice(0, 100) }, tipo));
  // "Sem obra" e o período pela entrada são da nota de compra: a recebida ainda não tem nenhum dos dois
  if (tipo === "NFE" && (sp.semObra === "1" || sp.data === "entrada")) return NENHUMA;
  const partes: Prisma.NotaRecebidaWhereInput[] = [base];
  if (tipo === "NFE") partes.push({ notaCompraId: null });
  if (situacao === "PENDENTES") partes.push(VALIDA_SEM_LIGACAO);
  else if (situacao === "A_INFORMAR" || situacao === "VINCULADA") partes.push(naSituacao(situacao));
  else if (situacao === "IMPORTADA" && tipo === "NFSE") partes.push(naSituacao(situacao));
  else if (situacao) return NENHUMA;
  return { AND: partes };
}

async function whereDasCompras(empresaId: string, sp: SP, situacao: SituacaoDaLista | null, agora: Date): Promise<Prisma.NotaCompraWhereInput> {
  if (situacao === "A_INFORMAR" || situacao === "VINCULADA") return NENHUMA;
  const base = await filtroDasNotas(empresaId, { ...sp, status: situacao && situacao !== "PENDENTES" ? situacao : undefined }, agora);
  return situacao === "PENDENTES" ? { AND: [base, { status: { not: "LANCADA" } }] } : base;
}

const ORDEM = [{ dataEmissao: "desc" as const }, { id: "desc" as const }];
const CHAVE = { id: true, dataEmissao: true } as const;

export async function carregarListaNotas(empresaId: string, sp: SP, { comRecebidas, agora = new Date() }: { comRecebidas: boolean; agora?: Date }) {
  const tipo: TipoNotaRecebida = comRecebidas && sp.tipo?.toLowerCase() === "nfse" ? "NFSE" : "NFE";
  const situacao = situacaoDaUrl(sp, tipo);
  const periodo = periodoNotas(sp, agora);
  const nfse = tipo === "NFSE";
  const recebidas = comRecebidas ? await whereDasRecebidas(empresaId, sp, tipo, situacao, agora) : NENHUMA;
  const compras = nfse ? NENHUMA : await whereDasCompras(empresaId, sp, situacao, agora);
  // O número da outra aba: o mesmo período e a mesma pesquisa, sem a situação (cada aba tem as suas)
  const daOutra = async () => {
    if (!comRecebidas) return 0;
    if (!nfse) return prisma.notaRecebida.count({ where: await whereDasRecebidas(empresaId, sp, "NFSE", null, agora) });
    const [r, c] = await Promise.all([
      prisma.notaRecebida.count({ where: await whereDasRecebidas(empresaId, sp, "NFE", null, agora) }),
      prisma.notaCompra.count({ where: await whereDasCompras(empresaId, sp, null, agora) }),
    ]);
    return r + c;
  };
  // O que ficou sem lançar antes do período aberto: a lista abre no mês e avisa, para nenhuma nota esquecida sumir
  const deAntes = async () => {
    if (!periodo.gte || situacao || sp.q || sp.semObra === "1" || sp.data === "entrada") return 0;
    const antes = { empresaId, dataEmissao: { lt: periodo.gte } };
    const [r, c] = await Promise.all([
      comRecebidas ? prisma.notaRecebida.count({ where: { AND: [antes, { tipo }, ...(nfse ? [] : [{ notaCompraId: null }]), VALIDA_SEM_LIGACAO] } }) : 0,
      nfse ? 0 : prisma.notaCompra.count({ where: { ...antes, status: { not: "LANCADA" } } }),
    ]);
    return r + c;
  };
  const [qRecebidas, qCompras, outra, pendentesAntes] = await Promise.all([
    prisma.notaRecebida.count({ where: recebidas }), prisma.notaCompra.count({ where: compras }), daOutra(), deAntes(),
  ]);
  const total = qRecebidas + qCompras;
  const { pagina: pedida, porPagina } = lerPaginacao(sp);
  const pagina = paginaValida(pedida, porPagina, total);

  // A página das duas partes juntas: as primeiras de cada uma, pela emissão, bastam para saber quais entram
  const take = pagina * porPagina;
  const [cr, cc] = await Promise.all([
    qRecebidas ? prisma.notaRecebida.findMany({ where: recebidas, orderBy: ORDEM, take, select: CHAVE }) : [],
    qCompras ? prisma.notaCompra.findMany({ where: compras, orderBy: ORDEM, take, select: CHAVE }) : [],
  ]);
  const daPagina = [...cr.map((x) => ({ ...x, origem: "recebida" as const })), ...cc.map((x) => ({ ...x, origem: "compra" as const }))]
    .sort((a, b) => b.dataEmissao.getTime() - a.dataEmissao.getTime() || (a.id < b.id ? 1 : -1))
    .slice((pagina - 1) * porPagina, take);
  const ids = (o: LinhaNota["origem"]) => daPagina.filter((x) => x.origem === o).map((x) => x.id);
  const [linhasR, linhasC] = await Promise.all([
    comRecebidas && daPagina.length ? linhasRecebidas(empresaId, { where: { OR: [{ id: { in: ids("recebida") } }, { notaCompraId: { in: ids("compra") } }] } }, agora) : [],
    linhasDasNotas(empresaId, ids("compra")),
  ]);
  const recebida = new Map(linhasR.map((r) => [r.id, r]));
  const daCompra = new Map(linhasR.flatMap((r) => (r.compra ? [[r.compra.id, r] as const] : [])));
  const compra = new Map(linhasC.map((c) => [c.id, c]));
  const linhas = daPagina.flatMap(({ id, origem }): LinhaNota[] => {
    if (origem === "compra") { const nota = compra.get(id); return nota ? [{ origem, id, nota, recebida: daCompra.get(id) ?? null }] : []; }
    const r = recebida.get(id);
    return r ? [{ origem, id, nota: null, recebida: r }] : [];
  });
  return {
    tipo, situacao, periodo: periodoTela(periodo), linhas, total, pagina, porPagina, pendentesAntes,
    porTipo: (nfse ? { NFSE: total, NFE: outra } : { NFE: total, NFSE: outra }) as Record<TipoNotaRecebida, number>,
  };
}
export type ListaNotas = Awaited<ReturnType<typeof carregarListaNotas>>;
