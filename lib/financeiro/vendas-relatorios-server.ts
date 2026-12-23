/**
 * Vendas por cliente e por vendedor no servidor (regras em vendas-relatorios.ts). As vendas são as contas a receber da
 * empresa pela competência, com o mesmo filtro da Visão de competência (competencia-server.ts) e as retenções na fonte
 * somadas de volta (retencoesDoPeriodo, como a Margem). O vendedor: o da fatura, o do orçamento, o do contrato.
 * Sem período na URL, o ano de hoje. Permissão do Contas a receber.
 */
import { prisma } from "@/lib/prisma";
import { hojeBR, lerPeriodo, periodoTela } from "@/lib/periodo";
import { NAO_E_RENEGOCIACAO } from "@/lib/listas/filtros";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { diaDaReceita } from "@/lib/financeiro/competencia";
import { faixaDaColuna, type Db } from "@/lib/financeiro/movimentos-server";
import { retencoesDoPeriodo } from "@/lib/financeiro/relatorio-retencoes-server";
import {
  clientesSemComprar, faixaSemComprarDaUrl, vendasPorCliente, vendasPorVendedor, visaoClientesDaUrl, type Venda,
} from "@/lib/financeiro/vendas-relatorios";

type Sp = Record<string, string | undefined>;
const nomeCliente = (c: { nome: string; nomeFantasia: string | null }) => nomeExibido(c);
const cent = (v: number) => Math.round(v * 100);
/** Todo o histórico, para a última compra de cada cliente */
const DESDE_SEMPRE = "2000-01-01";

/** Sem nada na URL, o ano de hoje (como a Margem) */
function periodoDoAno(sp: Sp, agora: Date) {
  const semPeriodo = !sp.mes && !sp.de && !sp.ate && !sp.periodo;
  return lerPeriodo(semPeriodo ? { ...sp, periodo: "ano" } : sp, agora, { permitirTodos: true });
}

/** As vendas com competência entre `de` e `ate` (o filtro largo no banco; o dia exato, pela regra da competência) */
export async function vendasDaEmpresa(empresaId: string, dias: { de: string; ate: string }, agora: Date = new Date(), db: Db = prisma): Promise<Venda[]> {
  const faixa = faixaDaColuna(lerPeriodo(dias, agora));
  const [contas, retencoes] = await Promise.all([
    db.contaReceber.findMany({
      where: {
        empresaId, excluidaEm: null, status: { not: "CANCELADO" }, lancamentoId: null,
        AND: [NAO_E_RENEGOCIACAO, { OR: [
          faixa("dataCompetencia"),
          { AND: [{ dataCompetencia: null }, faixa("dataVencimento")] },
          { AND: [{ dataCompetencia: null }, { dataVencimento: null }, faixa("criadoEm")] },
        ] }],
      },
      select: {
        id: true, valor: true, dataCompetencia: true, dataVencimento: true, criadoEm: true, clienteId: true,
        cliente: { select: { nome: true, nomeFantasia: true } },
        medicao: { select: { vendedor: { select: { id: true, nome: true } }, contrato: { select: { vendedor: { select: { id: true, nome: true } } } } } },
        orcamento: { select: { vendedor: { select: { id: true, nome: true } } } },
        contrato: { select: { vendedor: { select: { id: true, nome: true } } } },
      },
    }),
    retencoesDoPeriodo(empresaId, dias, agora, db),
  ]);
  const retido = new Map<string, number>();
  for (const r of retencoes) retido.set(r.contaId, (retido.get(r.contaId) ?? 0) + cent(r.total));
  return contas.flatMap((c) => {
    const dia = diaDaReceita(c);
    if (dia < dias.de || dia > dias.ate) return [];
    const vendedor = c.medicao?.vendedor ?? c.orcamento?.vendedor ?? c.contrato?.vendedor ?? c.medicao?.contrato?.vendedor ?? null;
    return [{
      contaId: c.id, clienteId: c.clienteId, cliente: nomeCliente(c.cliente), dia,
      valor: (cent(Number(c.valor)) + (retido.get(c.id) ?? 0)) / 100,
      vendedorId: vendedor?.id ?? null, vendedor: vendedor?.nome ?? null,
    }];
  });
}

/** Os dias do período para a busca (o "Todo o período" vai de sempre até o fim do ano que vem) */
function diasDaBusca(dias: { de: string | null; ate: string | null } | null, agora: Date) {
  return { de: dias?.de ?? DESDE_SEMPRE, ate: dias?.ate ?? `${Number(hojeBR(agora).slice(0, 4)) + 1}-12-31` };
}

export async function vendasClientesDaEmpresa(empresaId: string, sp: Sp, agora: Date = new Date(), db: Db = prisma) {
  const visao = visaoClientesDaUrl(sp.visao);
  const periodo = periodoDoAno(sp, agora);
  if (visao === "maiores") {
    const vendas = await vendasDaEmpresa(empresaId, diasDaBusca(periodo.dias, agora), agora, db);
    return { visao, periodo: periodoTela(periodo), maiores: vendasPorCliente(vendas, periodo.dias), semComprar: null, minimo: null };
  }
  const hoje = hojeBR(agora);
  const minimo = faixaSemComprarDaUrl(sp.sem);
  const [vendas, clientes] = await Promise.all([
    vendasDaEmpresa(empresaId, { de: DESDE_SEMPRE, ate: hoje }, agora, db),
    db.cliente.findMany({ where: { empresaId, ativo: true }, select: { id: true, nome: true, nomeFantasia: true } }),
  ]);
  const todas = clientesSemComprar(vendas, clientes.map((c) => ({ id: c.id, nome: nomeCliente(c) })), hoje);
  const semComprar = minimo ? todas.filter((l) => l.dias == null || l.dias > minimo) : todas;
  const resumo = {
    ativos: todas.length,
    nunca: todas.filter((l) => l.dias == null).length,
    mais90: todas.filter((l) => l.dias != null && l.dias > 90).length,
    ate30: todas.filter((l) => l.dias != null && l.dias <= 30).length,
  };
  return { visao, periodo: periodoTela(periodo), maiores: null, semComprar: { linhas: semComprar, resumo }, minimo };
}

export async function vendasVendedoresDaEmpresa(empresaId: string, sp: Sp, agora: Date = new Date(), db: Db = prisma) {
  const periodo = periodoDoAno(sp, agora);
  const vendas = await vendasDaEmpresa(empresaId, diasDaBusca(periodo.dias, agora), agora, db);
  return { periodo: periodoTela(periodo), ...vendasPorVendedor(vendas, periodo.dias) };
}
