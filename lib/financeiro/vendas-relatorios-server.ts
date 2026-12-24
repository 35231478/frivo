/**
 * Vendas por cliente e por vendedor no servidor (regras em vendas-relatorios.ts). As vendas são as contas a receber da
 * empresa pela competência, com o mesmo filtro da Visão de competência (competencia-server.ts) e as retenções na fonte
 * somadas de volta (retencoesDoPeriodo, como a Margem). O vendedor: o da fatura, o do orçamento, o do contrato.
 * Sem período na URL, o ano de hoje. Permissão do Contas a receber.
 */
import { precosDoOrcamento } from "@/lib/financeiro/desconto-itens";
import { precosDasFaturas } from "@/lib/financeiro/desconto-itens-server";
import { prisma } from "@/lib/prisma";
import { hojeBR, lerPeriodo, periodoTela } from "@/lib/periodo";
import { NAO_E_RENEGOCIACAO } from "@/lib/listas/filtros";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { diaDaReceita } from "@/lib/financeiro/competencia";
import { ondeCompetenciaDaReceita, type Db } from "@/lib/financeiro/movimentos-server";
import { retencoesDoPeriodo } from "@/lib/financeiro/relatorio-retencoes-server";
import { hrefContaReceber } from "@/lib/financeiro/conta-receber-gestao";
import { rotuloNumero } from "@/lib/financeiro/margem";
import {
  itensVendidos, quantidadeDaConta, relacaoVendas, situacaoDaUrl, tipoItemDaUrl, type ItemBruto,
} from "@/lib/financeiro/vendas-detalhe";
import { detalhesDasVendas } from "@/lib/financeiro/vendas-notas-server";
import { lerPaginacao, paginaValida } from "@/lib/listagem";
import {
  clientesSemComprar, faixaSemComprarDaUrl, vendasPorCliente, vendasPorVendedor, visaoClientesDaUrl, type Venda,
} from "@/lib/financeiro/vendas-relatorios";
import { nomeDoCliente } from "@/lib/financeiro/sem-cliente";
import { totalDaConta } from "@/lib/arredondar";
import { SITUACAO_DA_CONTA, situacoesDasVendas } from "@/lib/financeiro/vendas-situacao-server";

type Sp = Record<string, string | undefined>;
const nomeCliente = nomeDoCliente;
const cent = (v: number) => Math.round(v * 100);
/** Todo o histórico, para a última compra de cada cliente */
const DESDE_SEMPRE = "2000-01-01";

/** Sem nada na URL, o ano de hoje (como a Margem) */
function periodoDoAno(sp: Sp, agora: Date) {
  const semPeriodo = !sp.mes && !sp.de && !sp.ate && !sp.periodo;
  return lerPeriodo(semPeriodo ? { ...sp, periodo: "ano" } : sp, agora, { permitirTodos: true });
}

/** A origem da venda como a pessoa lê */
function origemDaVenda(c: { medicao: { numero: string } | null; orcamento: { codigo: string } | null; contrato: { numero: string } | null; projetoId: string | null }) {
  if (c.medicao) return rotuloNumero("Fatura", c.medicao.numero);
  if (c.orcamento) return rotuloNumero("Orçamento", c.orcamento.codigo);
  if (c.contrato) return rotuloNumero("Contrato", c.contrato.numero);
  if (c.projetoId) return "Obra";
  return "Lançamento";
}

/**
 * O valor do lançamento parcelado: a soma das parcelas que valem, como na Competência, na DRE e no Gráfico de vendas
 * (vendas-periodo-server). A parcela cancelada leva a parte dela da venda; o lançamento guarda o valor de origem.
 */
async function valorDosParcelados(empresaId: string, contas: readonly { id: string; status: string }[], db: Db): Promise<Map<string, number>> {
  const ids = contas.filter((c) => c.status === "PARCELADO").map((c) => c.id);
  if (!ids.length) return new Map();
  const somas = await db.contaReceber.groupBy({
    by: ["lancamentoId"], where: { empresaId, lancamentoId: { in: ids }, excluidaEm: null, status: { not: "CANCELADO" } }, _sum: { valor: true },
  });
  const porLancamento = new Map(somas.map((s) => [s.lancamentoId!, cent(Number(s._sum.valor ?? 0))]));
  return new Map(ids.map((id) => [id, porLancamento.get(id) ?? 0]));
}

/** As contas que são venda, com competência no período (o filtro largo; o dia exato é o de diaDaReceita) */
const ondeVendas = (empresaId: string, periodo: ReturnType<typeof lerPeriodo>) => ({
  empresaId, excluidaEm: null, status: { not: "CANCELADO" as const }, lancamentoId: null,
  AND: [NAO_E_RENEGOCIACAO, ondeCompetenciaDaReceita(periodo)],
});

type ContaVendida = Parameters<typeof diaDaReceita>[0] & { id: string; status: string; valor: unknown };
/** As contas do período com o valor de cada venda em centavos: as parcelas que valem e o imposto retido somado de volta */
async function comValorDaVenda<T extends ContaVendida>(
  empresaId: string, contas: readonly T[], retencoes: readonly { contaId: string; total: number }[], dias: { de: string; ate: string }, db: Db,
): Promise<{ conta: T; dia: string; centavos: number }[]> {
  const retido = new Map<string, number>();
  for (const r of retencoes) retido.set(r.contaId, (retido.get(r.contaId) ?? 0) + cent(r.total));
  const doDia = contas.map((conta) => ({ conta, dia: diaDaReceita(conta) })).filter(({ dia }) => dia >= dias.de && dia <= dias.ate);
  const parcelados = await valorDosParcelados(empresaId, doDia.map((x) => x.conta), db);
  // Com todas as parcelas canceladas, não sobra venda
  return doDia.filter(({ conta }) => parcelados.get(conta.id) !== 0)
    .map((x) => ({ ...x, centavos: (parcelados.get(x.conta.id) ?? cent(Number(x.conta.valor))) + (retido.get(x.conta.id) ?? 0) }));
}

/**
 * Só o dia e o valor de cada venda do período: os mesmos da Relação de vendas, sem os nomes e a situação. É a conta do
 * Gráfico de vendas do Painel financeiro, para a barra e a lista que ela abre darem o mesmo total.
 */
export async function valoresDasVendas(empresaId: string, dias: { de: string; ate: string }, agora: Date = new Date(), db: Db = prisma): Promise<{ dia: string; valor: number }[]> {
  const [contas, retencoes] = await Promise.all([
    db.contaReceber.findMany({
      where: ondeVendas(empresaId, lerPeriodo(dias, agora)),
      select: { id: true, status: true, valor: true, dataCompetencia: true, dataVencimento: true, criadoEm: true, refAno: true, refMes: true },
    }),
    retencoesDoPeriodo(empresaId, dias, agora, db),
  ]);
  return (await comValorDaVenda(empresaId, contas, retencoes, dias, db)).map((v) => ({ dia: v.dia, valor: v.centavos / 100 }));
}

/**
 * As vendas com competência entre `de` e `ate` (o filtro largo no banco; o dia exato, pela regra da competência).
 * `comSituacao`: com o recebido, o em aberto e o vencido de cada uma (a lista de "sem comprar" não precisa).
 */
export async function vendasDaEmpresa(
  empresaId: string, dias: { de: string; ate: string }, agora: Date = new Date(), db: Db = prisma, o: { comSituacao?: boolean } = { comSituacao: true },
): Promise<Venda[]> {
  const periodo = lerPeriodo(dias, agora);
  const [contas, retencoes] = await Promise.all([
    db.contaReceber.findMany({
      where: ondeVendas(empresaId, periodo),
      select: {
        ...SITUACAO_DA_CONTA, dataCompetencia: true, criadoEm: true, refAno: true, refMes: true, clienteId: true, descricao: true, projetoId: true,
        cliente: { select: { nome: true, nomeFantasia: true } },
        medicao: { select: { numero: true, vendedor: { select: { id: true, nome: true } }, contrato: { select: { vendedor: { select: { id: true, nome: true } } } } } },
        orcamento: { select: { codigo: true, vendedor: { select: { id: true, nome: true } } } },
        contrato: { select: { numero: true, vendedor: { select: { id: true, nome: true } } } },
      },
    }),
    retencoesDoPeriodo(empresaId, dias, agora, db),
  ]);
  const noPeriodo = await comValorDaVenda(empresaId, contas, retencoes, dias, db);
  const sit = o.comSituacao ? await situacoesDasVendas(empresaId, noPeriodo.map((v) => v.conta), hojeBR(agora), db) : null;
  return noPeriodo.map(({ conta: c, dia, centavos }) => {
    const vendedor = c.medicao?.vendedor ?? c.orcamento?.vendedor ?? c.contrato?.vendedor ?? c.medicao?.contrato?.vendedor ?? null;
    return {
      contaId: c.id, clienteId: c.clienteId ?? "", cliente: nomeCliente(c.cliente), dia,
      valor: centavos / 100,
      vendedorId: vendedor?.id ?? null, vendedor: vendedor?.nome ?? null,
      descricao: c.descricao, origem: origemDaVenda(c), href: hrefContaReceber(c.id),
      ...(sit ? { situacao: sit.get(c.id) } : {}),
    };
  });
}

/** Os dias do período para a busca (o "Todo o período" vai de sempre até o fim do ano que vem) */
export function diasDaBusca(dias: { de: string | null; ate: string | null } | null, agora: Date) {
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
    vendasDaEmpresa(empresaId, { de: DESDE_SEMPRE, ate: hoje }, agora, db, { comSituacao: false }),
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

/* ── Relação de vendas, Serviços prestados e Produtos vendidos (vendas-detalhe.ts) ── */

/** Os dias do período; no "Todo o período", da primeira à última venda */
function diasDoRelatorio(dias: { de: string | null; ate: string | null } | null, vendas: readonly Venda[], hoje: string) {
  const ordenados = vendas.map((v) => v.dia).sort();
  return { de: dias?.de ?? ordenados[0] ?? hoje, ate: dias?.ate ?? ordenados[ordenados.length - 1] ?? hoje };
}

export async function relacaoVendasDaEmpresa(empresaId: string, sp: Sp, o: { exportar?: boolean } = {}, agora: Date = new Date(), db: Db = prisma) {
  const periodo = periodoDoAno(sp, agora);
  const vendas = await vendasDaEmpresa(empresaId, diasDaBusca(periodo.dias, agora), agora, db);
  const dias = diasDoRelatorio(periodo.dias, vendas, hojeBR(agora));
  const vendedores = [...new Map(vendas.filter((v) => v.vendedorId && v.dia >= dias.de && v.dia <= dias.ate).map((v) => [v.vendedorId!, v.vendedor ?? "Vendedor"])).entries()]
    .map(([id, nome]) => ({ id, nome })).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  const pedido = sp.vendedor ?? null;
  const vendedor = pedido === "sem" || vendedores.some((v) => v.id === pedido) ? pedido : null;
  const situacao = situacaoDaUrl(sp.situacao);
  const r = relacaoVendas(vendas, dias, { situacao, vendedor }, await detalhesDasVendas(empresaId, vendas.filter((v) => v.dia >= dias.de && v.dia <= dias.ate), db));
  const { pagina: pedida, porPagina } = lerPaginacao(sp);
  const pagina = o.exportar ? 1 : paginaValida(pedida, porPagina, r.linhas.length);
  const linhas = o.exportar ? r.linhas : r.linhas.slice((pagina - 1) * porPagina, pagina * porPagina);
  return {
    periodo: periodoTela(periodo), dias, situacao, vendedor, vendedores,
    ...r, linhas, linhasTotal: r.linhas.length, pagina, porPagina,
    nomeVendedor: vendedor === "sem" ? "Sem vendedor" : vendedores.find((v) => v.id === vendedor)?.nome ?? null,
  };
}

const chaveDescricao = (d: string) => `d:${d.trim().toLowerCase().replace(/\s+/g, " ")}`;

/**
 * Os itens de cada venda: os da fatura; sem fatura, os do orçamento (serviços e produtos) ou do contrato (serviços).
 * O nome é o do cadastro (serviço ou produto); sem ele, a descrição do item.
 */
export async function itensDasVendas(empresaId: string, vendas: readonly Venda[], db: Db = prisma): Promise<Map<string, ItemBruto[]>> {
  if (!vendas.length) return new Map();
  const contas = await db.contaReceber.findMany({
    where: { empresaId, id: { in: vendas.map((v) => v.contaId) } },
    select: { id: true, medicaoId: true, orcamentoId: true, contratoId: true, orcamento: { select: { totalGeral: true } },
      // As contas da mesma fatura (a de vários contratos tem uma por contrato): a quantidade é da fatura, não de cada conta
      medicao: { select: { contasReceber: {
        where: { empresaId, excluidaEm: null, status: { not: "CANCELADO" }, lancamentoId: null, AND: [NAO_E_RENEGOCIACAO] },
        select: { id: true, valor: true }, orderBy: { id: "asc" },
      } } },
    },
  });
  // O orçamento cobrado em mais de uma conta (a entrada e o saldo): cada uma leva a parte dela da quantidade
  const valorDaVenda = new Map(vendas.map((v) => [v.contaId, v.valor]));
  const parteDaQuantidade = (contaId: string, total: number, quantidade: number) => {
    const parte = total > 0 ? (valorDaVenda.get(contaId) ?? total) / total : 1;
    return parte >= 0.995 ? quantidade : Math.round(quantidade * parte * 1_000_000) / 1_000_000;
  };
  const medicoes = [...new Set(contas.map((c) => c.medicaoId).filter((x): x is string => !!x))];
  const orcamentos = [...new Set(contas.filter((c) => !c.medicaoId).map((c) => c.orcamentoId).filter((x): x is string => !!x))];
  const contratos = [...new Set(contas.filter((c) => !c.medicaoId && !c.orcamentoId).map((c) => c.contratoId).filter((x): x is string => !!x))];
  const [itensMed, servOrc, prodOrc, itensCt, despOrc, descontosOrc, precosMed] = await Promise.all([
    medicoes.length ? db.medicaoItem.findMany({
      where: { medicaoId: { in: medicoes }, medicao: { empresaId } },
      select: { id: true, medicaoId: true, orcamentoId: true, ordemServicoId: true, tipo: true, servicoId: true, produtoId: true, descricao: true, quantidade: true, valorTotal: true, servico: { select: { nome: true } }, produto: { select: { nome: true } } },
      orderBy: [{ ordem: "asc" }, { id: "asc" }],
    }) : [],
    orcamentos.length ? db.orcamentoServico.findMany({
      where: { orcamentoId: { in: orcamentos }, orcamento: { empresaId } },
      select: { orcamentoId: true, servicoId: true, descricao: true, quantidade: true, valorTotal: true, servico: { select: { nome: true } } },
      orderBy: [{ ordem: "asc" }, { id: "asc" }],
    }) : [],
    orcamentos.length ? db.orcamentoProduto.findMany({
      where: { orcamentoId: { in: orcamentos }, orcamento: { empresaId } },
      select: { orcamentoId: true, produtoId: true, descricao: true, quantidade: true, valorTotal: true, produto: { select: { nome: true } } },
      orderBy: [{ ordem: "asc" }, { id: "asc" }],
    }) : [],
    contratos.length ? db.contratoItem.findMany({
      where: { contratoId: { in: contratos }, contrato: { empresaId } },
      select: { contratoId: true, servicoId: true, descricao: true, quantidade: true, valorUnitario: true, servico: { select: { nome: true } } },
      orderBy: [{ ordem: "asc" }, { id: "asc" }],
    }) : [],
    // As despesas entram no total do orçamento: sem elas, o valor delas ia para os outros itens
    orcamentos.length ? db.orcamentoDespesa.findMany({
      where: { orcamentoId: { in: orcamentos }, orcamento: { empresaId } }, select: { orcamentoId: true, descricao: true, quantidade: true, valorTotal: true, frete: true },
      orderBy: [{ ordem: "asc" }, { id: "asc" }],
    }) : [],
    orcamentos.length ? db.orcamento.findMany({
      where: { empresaId, id: { in: orcamentos } },
      select: { id: true, descontoServicos: true, tipoDescontoServicos: true, descontoProdutos: true, tipoDescontoProdutos: true, issAliquota: true },
    }) : [],
    precosDasFaturas(db, empresaId, medicoes),
  ]);
  const agrupar = <T,>(lista: T[], chave: (x: T) => string) => {
    const m = new Map<string, T[]>();
    for (const x of lista) m.set(chave(x), [...(m.get(chave(x)) ?? []), x]);
    return m;
  };
  const porMedicao = agrupar(itensMed, (i) => i.medicaoId);
  const porOrcServ = agrupar(servOrc, (i) => i.orcamentoId);
  const porOrcProd = agrupar(prodOrc, (i) => i.orcamentoId);
  const porContrato = agrupar(itensCt, (i) => i.contratoId);
  const porOrcDesp = agrupar(despOrc, (i) => i.orcamentoId);
  const descontoDoOrc = new Map(descontosOrc.map((o) => [o.id, o]));
  const saida = new Map<string, ItemBruto[]>();
  for (const c of contas) {
    let itens: ItemBruto[] = [];
    if (c.medicaoId) {
      itens = (porMedicao.get(c.medicaoId) ?? []).map((i) => {
        const produto = i.tipo === "PRODUTO";
        const id = produto ? i.produtoId : i.servicoId;
        const nome = (produto ? i.produto?.nome : i.servico?.nome) ?? i.descricao;
        return { tipo: produto ? "produto" : "servico", chave: id ?? chaveDescricao(i.descricao), nome, quantidade: Number(i.quantidade), valorTotal: Number(i.valorTotal), ...precosMed.get(i.id), ...(produto && id && { produtoId: id, saiuPor: { medicaoId: i.medicaoId, orcamentoId: i.orcamentoId, ordemServicoId: i.ordemServicoId } }) };
      });
    } else if (c.orcamentoId) {
      const total = Number(c.orcamento?.totalGeral ?? 0);
      const servicos = porOrcServ.get(c.orcamentoId) ?? [], produtos = porOrcProd.get(c.orcamentoId) ?? [];
      const precos = precosDoOrcamento({ ...descontoDoOrc.get(c.orcamentoId), servicos: servicos.map((i) => Number(i.valorTotal)), produtos: produtos.map((i) => Number(i.valorTotal)) });
      const doItem = (i: { quantidade: unknown; valorTotal: unknown }) => ({ quantidade: parteDaQuantidade(c.id, total, Number(i.quantidade)), valorTotal: Number(i.valorTotal) });
      itens = [
        ...servicos.map((i, k): ItemBruto => ({ tipo: "servico", chave: i.servicoId ?? chaveDescricao(i.descricao), nome: i.servico?.nome ?? i.descricao, ...doItem(i), ...precos.servicos[k] })),
        ...produtos.map((i, k): ItemBruto => ({ tipo: "produto", chave: i.produtoId ?? chaveDescricao(i.descricao), nome: i.produto?.nome ?? i.descricao, ...doItem(i), ...precos.produtos[k], ...(i.produtoId && { produtoId: i.produtoId, saiuPor: { orcamentoId: c.orcamentoId } }) })),
        // O mesmo nome da linha na fatura (lib/faturamento/fatura.ts)
        ...(porOrcDesp.get(c.orcamentoId) ?? []).map((i): ItemBruto => {
          const nome = i.frete ? i.descricao.trim() : `Despesa — ${i.descricao.trim()}`;
          return { tipo: "servico", chave: chaveDescricao(nome), nome, ...doItem(i) };
        }),
      ];
    } else if (c.contratoId) {
      itens = (porContrato.get(c.contratoId) ?? []).map((i): ItemBruto => ({
        tipo: "servico", chave: i.servicoId ?? chaveDescricao(i.descricao), nome: i.servico?.nome ?? i.descricao,
        quantidade: Number(i.quantidade), valorTotal: totalDaConta(Number(i.quantidade), Number(i.valorUnitario)),
      }));
    }
    const daFatura = c.medicaoId ? c.medicao?.contasReceber ?? [] : [];
    const irmas = daFatura.map((x) => ({ id: x.id, valor: Number(x.valor) }));
    saida.set(c.id, irmas.length > 1 ? itens.map((i) => ({ ...i, quantidade: quantidadeDaConta(i.quantidade, irmas, c.id) })) : itens);
  }
  return saida;
}

export async function itensVendidosDaEmpresa(empresaId: string, sp: Sp, agora: Date = new Date(), db: Db = prisma) {
  const tipo = tipoItemDaUrl(sp.tipo);
  const periodo = periodoDoAno(sp, agora);
  const vendas = await vendasDaEmpresa(empresaId, diasDaBusca(periodo.dias, agora), agora, db);
  const dias = diasDoRelatorio(periodo.dias, vendas, hojeBR(agora));
  const doPeriodo = vendas.filter((v) => v.dia >= dias.de && v.dia <= dias.ate);
  const itens = await itensDasVendas(empresaId, doPeriodo, db);
  return { tipo, periodo: periodoTela(periodo), ...itensVendidos(doPeriodo, itens, tipo, dias) };
}
