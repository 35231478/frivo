/**
 * FRIVO IA, FASE 3 (Entrega C) — o preço pelo custo no servidor: a configuração da empresa, os custos (custo médio do
 * estoque, última nota de compra, custo-hora da equipe) e o preço de cada linha da lista dos documentos.
 *
 * Toda leitura é filtrada pela empresa da sessão (vem da rota, nunca do corpo). Quem chama confere antes se a pessoa
 * pode ver custo de compra (lib/estoque/custo-acesso): sem a permissão, nada daqui chega à tela nem ao editor.
 */
import { prisma } from "@/lib/prisma";
import { custosMedios } from "@/lib/estoque/custo";
import { custosPorHora } from "@/lib/projetos/custo-real-server";
import { chaveCatalogo } from "@/lib/precos/trava-tabela";
import { precosDaTabelaDoCliente } from "@/lib/precos/trava-tabela-server";
import {
  CONFIG_PRECO_PADRAO, custoHoraMedio, precoDaLinha,
  type ConfigPreco, type InsumosDeCusto, type LinhaParaCusto, type PrecoDaLinha,
} from "@/lib/ia/orcamento/preco";

/** A configuração da empresa; sem linha gravada, o padrão (margem e impostos zerados, sem deslocamento) */
export async function lerConfigPreco(empresaId: string): Promise<ConfigPreco> {
  const c = await prisma.orcamentoPrecoCusto.findUnique({ where: { empresaId } });
  if (!c) return { ...CONFIG_PRECO_PADRAO };
  return {
    margemPct: Number(c.margemPct), impostosPct: Number(c.impostosPct),
    custoKm: c.custoKm == null ? null : Number(c.custoKm), custoVisita: c.custoVisita == null ? null : Number(c.custoVisita),
  };
}

export async function salvarConfigPreco(empresaId: string, usuarioId: string, c: ConfigPreco): Promise<ConfigPreco> {
  const data = { margemPct: c.margemPct, impostosPct: c.impostosPct, custoKm: c.custoKm, custoVisita: c.custoVisita, atualizadoPor: usuarioId };
  await prisma.orcamentoPrecoCusto.upsert({ where: { empresaId }, create: { empresaId, ...data }, update: data });
  return lerConfigPreco(empresaId);
}

/**
 * O custo-hora médio da equipe de campo: os colaboradores ativos do tipo técnico de campo, com o custo por hora do
 * Custo de pessoal (custosPorHora); quem está sem salário e sem folha fica fora da média.
 */
export async function custoHoraDaEquipe(empresaId: string): Promise<{ custoHora: number | null; pessoas: number }> {
  const tecnicos = await prisma.tecnico.findMany({ where: { empresaId, ativo: true, tipo: "TECNICO_CAMPO" }, select: { id: true } });
  if (!tecnicos.length) return { custoHora: null, pessoas: 0 };
  const custos = [...(await custosPorHora(prisma, empresaId, tecnicos.map((t) => t.id))).values()].map((c) => c.custoHora).filter((c) => c > 0);
  return { custoHora: custoHoraMedio(custos), pessoas: custos.length };
}

/**
 * O custo da última nota de compra de cada produto (por unidade do produto: valor unitário ÷ fator de conversão),
 * para o produto que ainda não tem entrada com custo no estoque. Só notas da empresa.
 */
export async function custosDeNota(empresaId: string, produtoIds: readonly string[]): Promise<Map<string, number>> {
  const ids = [...new Set(produtoIds)];
  const mapa = new Map<string, number>();
  if (!ids.length) return mapa;
  const itens = await prisma.notaCompraItem.findMany({
    where: { produtoId: { in: ids }, nota: { empresaId } },
    orderBy: [{ nota: { dataEmissao: "desc" } }, { criadoEm: "desc" }],
    select: { produtoId: true, valorUnitario: true, fatorConversao: true },
  });
  for (const it of itens) {
    if (!it.produtoId || mapa.has(it.produtoId)) continue;
    const fator = Number(it.fatorConversao) > 0 ? Number(it.fatorConversao) : 1;
    const custo = Number(it.valorUnitario) / fator;
    if (custo > 0) mapa.set(it.produtoId, custo);
  }
  return mapa;
}

/** Tudo o que a regra precisa para as linhas dadas (uma consulta por fonte) */
export async function insumosDeCusto(empresaId: string, produtoIds: readonly string[]): Promise<InsumosDeCusto & { pessoas: number }> {
  const ids = [...new Set(produtoIds)];
  const [config, medios, equipe] = await Promise.all([lerConfigPreco(empresaId), custosMedios(empresaId, ids), custoHoraDaEquipe(empresaId)]);
  const semMedio = ids.filter((id) => !medios.has(id));
  const notas = semMedio.length ? await custosDeNota(empresaId, semMedio) : new Map<string, number>();
  return { config, custosMedios: medios, custosDeNota: notas, custoHora: equipe.custoHora, pessoas: equipe.pessoas };
}

/** A linha da lista como a regra lê */
export const linhaParaCusto = (i: { tipo: string; cadastro: { id: string } | null; quantidade: number | null; horas: number | null; km: number | null }): LinhaParaCusto => ({
  tipo: i.tipo === "MATERIAL" ? "MATERIAL" : i.tipo === "SERVICO" ? "SERVICO" : "DESLOCAMENTO",
  cadastroId: i.cadastro?.id ?? null, quantidade: i.quantidade, horas: i.horas, km: i.km,
});

/** O resumo que a tela mostra no alto da lista */
export interface ResumoPreco {
  config: ConfigPreco;
  custoHora: number | null;
  pessoas: number;
}

/** As linhas com o custo e o preço; o resumo da configuração. Só para quem pode ver custo de compra. */
export async function comPreco<T extends { tipo: string; cadastro: { id: string } | null; quantidade: number | null; horas: number | null; km: number | null }>(
  empresaId: string, itens: T[],
): Promise<{ itens: (T & { preco: PrecoDaLinha })[]; resumo: ResumoPreco }> {
  const ins = await insumosDeCusto(empresaId, itens.filter((i) => i.tipo === "MATERIAL" && i.cadastro).map((i) => i.cadastro!.id));
  return {
    itens: itens.map((i) => ({ ...i, preco: precoDaLinha(linhaParaCusto(i), ins) })),
    resumo: { config: ins.config, custoHora: ins.custoHora, pessoas: ins.pessoas },
  };
}

/** Os itens do cadastro que estão na tabela de preço do cliente do orçamento (o preço de contrato fica travado) */
export async function chavesDaTabelaDoCliente(empresaId: string, orcamentoId: string): Promise<Set<string>> {
  const o = await prisma.orcamento.findFirst({ where: { id: orcamentoId, empresaId }, select: { clienteId: true } });
  return new Set((await precosDaTabelaDoCliente(empresaId, o?.clienteId)).keys());
}

export const chaveDaLinha = (tipo: string, cadastroId: string | null) =>
  cadastroId ? chaveCatalogo(tipo === "MATERIAL" ? "produto" : "servico", cadastroId) : null;
