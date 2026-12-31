import { codigoDoProduto, type CodigoVisto } from "@/lib/produtos/codigo";
import { ignorarAcento } from "@/lib/busca-sem-acento";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { lerPaginacao, paginaValida, um, type ParamsUrl } from "@/lib/listagem";
import { lerPeriodo } from "@/lib/periodo";
import { arred } from "@/lib/estoque/regras";
import { locaisDaEmpresa, nomesDosLocais } from "@/lib/estoque/locais-server";
import { MANUAL_NO_RAZAO, movimentacaoManual } from "@/lib/estoque/movimentacao-manual-server";
import { ABAS_MANUAIS, ehAbaManual, idDaTela, semPrefixo, tipoDoLancamento, type AbaManual, type FonteManual, type TipoManual } from "@/lib/estoque/movimentacao-manual";
import { ORIGEM_MANUAL, outrasPontas, paresDeVeiculos, SELECT_PONTA } from "@/lib/estoque/transferencia-par";

/** MOVIMENTAÇÕES MANUAIS (padrão Conta Azul): o que foi lançado à mão, num período, com a transferência no meio. */
export interface LinhaManual {
  id: string; tipo: TipoManual; data: Date; produtoId: string; produto: string; codigo: CodigoVisto; unidade: string;
  /** Com sinal na entrada, na saída e no ajuste; positiva na transferência */
  quantidade: number;
  /** Só para quem vê custo de compra */
  custo: number | null;
  local: string; paraLocal: string | null; observacao: string | null; por: string | null;
}

type Chave = { fonte: FonteManual; id: string; data: Date; criadoEm: Date; aba: Exclude<AbaManual, "todos"> };

export async function listarManuais(empresaId: string, sp: ParamsUrl, { comCusto = false }: { comCusto?: boolean } = {}, agora = new Date()) {
  const periodo = lerPeriodo(sp, agora, { permitirTodos: true });
  const abaPedida = um(sp.aba), aba: AbaManual = ehAbaManual(abaPedida) ? abaPedida : "todos";
  const produtoId = um(sp.produto), q = um(sp.q).trim().slice(0, 100);
  const [nomes, locais] = await Promise.all([nomesDosLocais(empresaId), locaisDaEmpresa(empresaId, prisma, { inativos: true })]);
  const localId = locais.some((l) => l.id === um(sp.local)) ? um(sp.local) : "";
  const noPrincipal = localId === nomes.principalId;
  const data = periodo.gte || periodo.lt ? { ...(periodo.gte && { gte: periodo.gte }), ...(periodo.lt && { lt: periodo.lt }) } : undefined;
  const comum = { empresaId, ...(produtoId && { produtoId }) };
  const texto = q ? [{ observacao: { contains: q, mode: "insensitive" as const } }, { produto: { nome: { contains: q, mode: "insensitive" as const } } }] : null;

  const [movs, entreLocais, comVeiculo] = await Promise.all([
    prisma.movimentacaoEstoque.findMany({
      where: { ...comum, ...MANUAL_NO_RAZAO, ...(data && { data }), ...(localId && { localId: noPrincipal ? null : localId }), ...(texto && { OR: await ignorarAcento("MovimentacaoEstoque", empresaId, texto) }) },
      select: { id: true, data: true, criadoEm: true, tipo: true, quantidade: true },
    }),
    prisma.estoqueTransferenciaLocal.findMany({
      where: { ...comum, ...(data && { data }), AND: [...(localId ? [{ OR: [{ deLocalId: localId }, { paraLocalId: localId }] }] : []), ...(texto ? [{ OR: await ignorarAcento("EstoqueTransferenciaLocal", empresaId, texto) }] : [])] },
      select: { id: true, data: true, criadoEm: true },
    }),
    prisma.estoqueTransferencia.findMany({
      where: { ...comum, origem: ORIGEM_MANUAL, ...(data && { criadoEm: data }), ...(texto && { OR: await ignorarAcento("EstoqueTransferencia", empresaId, texto) }) },
      select: SELECT_PONTA,
    }),
  ]);
  // De um veículo para outro é uma linha só, a da entrada. O local é filtrado depois de juntar as duas pontas
  const pares = paresDeVeiculos(comVeiculo);
  const doVeiculo = comVeiculo.filter((t) => {
    const par = pares.get(t.id);
    if (par && Number(t.quantidade) < 0) return false;
    return !localId || [t.veiculoId, par ? par.veiculoId : t.localId ?? nomes.principalId].includes(localId);
  });
  const chaves: Chave[] = [
    ...movs.map((m) => {
      const n = Number(m.quantidade), t = tipoDoLancamento({ tipo: m.tipo, quantidade: n });
      return { fonte: "mov" as const, id: m.id, data: m.data, criadoEm: m.criadoEm, aba: t === "CUSTO_MEDIO" ? "custo" as const : n > 0 ? "entradas" as const : "saidas" as const };
    }),
    ...entreLocais.map((t) => ({ fonte: "loc" as const, id: t.id, data: t.data, criadoEm: t.criadoEm, aba: "transferencias" as const })),
    ...doVeiculo.map((t) => ({ fonte: "vei" as const, id: t.id, data: t.criadoEm, criadoEm: t.criadoEm, aba: "transferencias" as const })),
  ];
  const contagem = Object.fromEntries(ABAS_MANUAIS.map((a) => [a.id, a.id === "todos" ? chaves.length : chaves.filter((c) => c.aba === a.id).length])) as Record<AbaManual, number>;
  const daAba = (aba === "todos" ? chaves : chaves.filter((c) => c.aba === aba))
    .sort((a, b) => b.data.getTime() - a.data.getTime() || b.criadoEm.getTime() - a.criadoEm.getTime() || (a.id < b.id ? 1 : -1));
  const { pagina: pedida, porPagina } = lerPaginacao(sp);
  const total = daAba.length, pagina = paginaValida(pedida, porPagina, total);
  const linhas = await montar(empresaId, daAba.slice((pagina - 1) * porPagina, pagina * porPagina), nomes, comCusto);
  return { linhas, total, pagina, porPagina, periodo, aba, contagem, produtoId, localId, locais };
}

async function montar(empresaId: string, chaves: Chave[], nomes: Awaited<ReturnType<typeof nomesDosLocais>>, comCusto: boolean): Promise<LinhaManual[]> {
  const ids = (f: FonteManual) => chaves.filter((c) => c.fonte === f).map((c) => c.id);
  const produto = { select: { nome: true, codigo: true, sku: true, unidade: true } } satisfies Prisma.ProdutoDefaultArgs;
  const [movs, locs, veis] = await Promise.all([
    prisma.movimentacaoEstoque.findMany({ where: { empresaId, id: { in: ids("mov") } }, include: { produto, usuario: { select: { nome: true } } } }),
    prisma.estoqueTransferenciaLocal.findMany({ where: { empresaId, id: { in: ids("loc") } }, include: { produto } }),
    prisma.estoqueTransferencia.findMany({ where: { empresaId, id: { in: ids("vei") } }, include: { produto } }),
  ]);
  const pares = await outrasPontas(empresaId, veis);
  const quem = [...new Set([...locs, ...veis].map((t) => t.criadoPorId).filter((x): x is string => !!x))];
  const pessoas = new Map((quem.length ? await prisma.usuario.findMany({ where: { empresaId, id: { in: quem } }, select: { id: true, nome: true } }) : []).map((p) => [p.id, p.nome]));
  const porId = new Map<string, LinhaManual>();
  const comum = (t: { produtoId: string; produto: { nome: string; codigo: number | null; sku: string | null; unidade: string } }) => ({ produtoId: t.produtoId, produto: t.produto.nome, codigo: codigoDoProduto(t.produto), unidade: t.produto.unidade });
  for (const m of movs) {
    const quantidade = arred(Number(m.quantidade));
    porId.set(`mov${m.id}`, {
      id: idDaTela("mov", m.id), tipo: tipoDoLancamento({ tipo: m.tipo, quantidade }), data: m.data, ...comum(m), quantidade, custo: comCusto && m.custoUnitario != null ? Number(m.custoUnitario) : null,
      local: nomes.de(m.localId), paraLocal: null, observacao: semPrefixo(m.observacao), por: m.usuario?.nome ?? null,
    });
  }
  for (const t of locs) porId.set(`loc${t.id}`, {
    id: idDaTela("loc", t.id), tipo: "TRANSFERENCIA", data: t.data, ...comum(t), quantidade: arred(Number(t.quantidade)), custo: null,
    local: nomes.de(t.deLocalId), paraLocal: nomes.de(t.paraLocalId), observacao: t.observacao, por: t.criadoPorId ? pessoas.get(t.criadoPorId) ?? null : null,
  });
  for (const t of veis) {
    const q = Number(t.quantidade), outro = pares.get(t.id)?.veiculoId ?? t.localId, [de, para] = q > 0 ? [outro, t.veiculoId] : [t.veiculoId, outro];
    porId.set(`vei${t.id}`, {
      id: idDaTela("vei", t.id), tipo: "TRANSFERENCIA", data: t.criadoEm, ...comum(t), quantidade: arred(Math.abs(q)), custo: null,
      local: nomes.de(de), paraLocal: nomes.de(para), observacao: t.observacao, por: t.criadoPorId ? pessoas.get(t.criadoPorId) ?? null : null,
    });
  }
  return chaves.flatMap((c) => porId.get(c.fonte + c.id) ?? []);
}

/** Uma movimentação para Editar: os campos do formulário, com o local como id (o principal também) */
export async function manualParaEditar(empresaId: string, idTela: string) {
  const [m, nomes] = await Promise.all([movimentacaoManual(empresaId, idTela), nomesDosLocais(empresaId)]);
  if (!m) return null;
  return {
    id: idTela, tipo: m.tipo, data: m.data, localId: m.localId ?? nomes.principalId, paraLocalId: m.tipo === "TRANSFERENCIA" ? m.paraLocalId ?? nomes.principalId : null,
    observacao: semPrefixo(m.observacao) ?? "", quantidade: Math.abs(m.quantidade), custo: m.custo,
    produto: { id: m.produtoId, nome: m.produto.nome, codigo: codigoDoProduto(m.produto), unidade: m.produto.unidade },
  };
}
