/**
 * Cada relatório como tabela, para o que não passa pela tela (o Agendador de relatórios): a mesma busca e o mesmo
 * montador do Exportar da tela, com os filtros do endereço (`sp`) e o período já traduzido para os parâmetros dela.
 *
 * Quem chama já conferiu que a pessoa abre o relatório (podeAbrirRelatorio); aqui valem os recortes por pessoa: os
 * lados que ela vê, a folha de pagamento, o custo de compra e os orçamentos próprios.
 */
import { chaveDiaCivil, hojeDiaCivil } from "@/lib/fuso";
import type { QuemVe } from "@/lib/escopo/proprios";
import { usuarioVeCustoDeCompra } from "@/lib/estoque/custo-acesso";
import { arquivoEstoque, BASE_ARQUIVO_GIRO, visaoGiroDaUrl, tabelaGiro, tabelaMovimentacoes } from "@/lib/estoque/relatorios-estoque";
import { giroDaEmpresa, movimentacoesDaEmpresa } from "@/lib/estoque/relatorios-estoque-server";
import { arquivoBaixas, tabelaBaixas } from "@/lib/financeiro/baixas";
import { baixasDaEmpresa, ladosDasBaixas } from "@/lib/financeiro/baixas-server";
import { arquivoCategoriasMes, tabelaCategoriasMes } from "@/lib/financeiro/categorias-mensal";
import { categoriasMensalDaEmpresa } from "@/lib/financeiro/categorias-mensal-server";
import { arquivoCentros, tabelaCentros } from "@/lib/financeiro/centros-analise";
import { analiseCentrosDaEmpresa, lancamentosCentrosDaEmpresa } from "@/lib/financeiro/centros-analise-server";
import { arquivoLancamentosCentros, tabelaLancamentosCentros } from "@/lib/financeiro/centros-lancamentos";
import { arquivoComprasVisao, tabelaComprasProduto, tabelaRelacaoItens, tabelaRelacaoNotas } from "@/lib/financeiro/compras-detalhe";
import { arquivoCompras, tabelaCompras } from "@/lib/financeiro/compras-relatorio";
import { comprasDaEmpresa, comprasDetalheDaEmpresa } from "@/lib/financeiro/compras-relatorio-server";
import { arquivoDreCentros, tabelaDreCentros } from "@/lib/financeiro/dre-centros";
import { dreCentrosDaEmpresa } from "@/lib/financeiro/dre-centros-server";
import { analiseCategoriasDaEmpresa } from "@/lib/financeiro/analise-categorias-server";
import { fluxoDiarioDaEmpresa, fluxoMensalDaEmpresa } from "@/lib/financeiro/fluxo-caixa-server";
import { tabelaAnaliseCategorias, tabelaFluxoDiario, tabelaFluxoMensal } from "@/lib/financeiro/fluxo-exportar";
import { arquivoImpostosNotas, tabelaImpostosNotas } from "@/lib/financeiro/impostos-notas";
import { impostosNotasDaEmpresa } from "@/lib/financeiro/impostos-notas-server";
import {
  ehAbaInadimplentes, ehFaixaAtraso, filtrarInadimplentes, filtrarResolvidas, filtrosInadimplentesEmTexto, tabelaInadimplentes, tabelaResolvidas,
} from "@/lib/financeiro/inadimplentes";
import { periodoEmTexto } from "@/lib/financeiro/analise-base";
import { relatorioInadimplentes } from "@/lib/financeiro/inadimplentes-server";
import { arquivoMargem, tabelaMargem } from "@/lib/financeiro/margem";
import { margemDaEmpresa } from "@/lib/financeiro/margem-server";
import { arquivoPosicao, tabelaPosicao } from "@/lib/financeiro/posicao-contas";
import { ladosDaPosicao, posicaoDaEmpresa } from "@/lib/financeiro/posicao-contas-server";
import { tabelaRetencoes } from "@/lib/financeiro/relatorio-retencoes";
import { relatorioRetencoesDaEmpresa } from "@/lib/financeiro/relatorio-retencoes-server";
import { semFolhaPara } from "@/lib/financeiro/sigilo-folha-server";
import { podeVerFolha } from "@/lib/financeiro/sigilo-folha";
import { arquivoSituacaoContratos, tabelaSituacaoContratos } from "@/lib/financeiro/situacao-contratos";
import { situacaoContratosDaEmpresa } from "@/lib/financeiro/situacao-contratos-server";
import { arquivoSituacaoOrcamentos, tabelaSituacaoOrcamentos } from "@/lib/financeiro/situacao-orcamentos";
import { situacaoOrcamentosDaEmpresa } from "@/lib/financeiro/situacao-orcamentos-server";
import { ROTULO_SITUACAO, tabelaItensVendidos, tabelaRelacaoVendas } from "@/lib/financeiro/vendas-detalhe";
import { arquivoVendas, tabelaMaioresClientes, tabelaSemComprar, tabelaVendedores } from "@/lib/financeiro/vendas-relatorios";
import { itensVendidosDaEmpresa, relacaoVendasDaEmpresa, vendasClientesDaEmpresa, vendasVendedoresDaEmpresa } from "@/lib/financeiro/vendas-relatorios-server";
import type { Permissoes } from "@/lib/permissoes";
import { LIVRES, MODELOS } from "@/lib/relatorios/modelos";
import { relatorioMontado, tabelaDoMontado } from "@/lib/relatorios/montado-server";
import { filtrosEmTexto } from "@/lib/relatorios/montador";
import { OPERACIONAIS } from "@/lib/relatorios/operacionais-server";
import type { RelatorioTabela } from "@/lib/relatorios/tabela";

export interface QuemGera extends QuemVe { permissoes: Permissoes | null | undefined; role?: string }
export interface PedidoTabela { empresaId: string; sp: Record<string, string>; quem: QuemGera; agora: Date }

type Gerador = (p: PedidoTabela) => Promise<RelatorioTabela[]>;

const GERADORES: Record<string, Gerador> = {
  "dre-centro-custo": async ({ empresaId, sp, quem, agora }) => {
    const d = await dreCentrosDaEmpresa(empresaId, sp, agora, undefined, { semFolha: semFolhaPara(quem) });
    return [tabelaDreCentros(d, { rotuloPeriodo: d.periodo.rotulo, arquivo: arquivoDreCentros(d.periodo.dias ?? null, d.periodo.mes, d.base), base: d.base, filtros: filtrosEmTexto(d.filtros) })];
  },
  "visao-caixa-centro": (p) => GERADORES["dre-centro-custo"]({ ...p, sp: { ...p.sp, regime: "caixa" } }),
  "fluxo-diario": async ({ empresaId, sp, agora }) => [tabelaFluxoDiario(await fluxoDiarioDaEmpresa(empresaId, sp, agora))],
  "fluxo-mensal": async ({ empresaId, sp, agora }) => [tabelaFluxoMensal(await fluxoMensalDaEmpresa(empresaId, { ...sp, visao: "mensal" }, agora))],
  "analise-categorias": async ({ empresaId, sp, quem, agora }) => [tabelaAnaliseCategorias(await analiseCategoriasDaEmpresa(empresaId, sp, agora, undefined, semFolhaPara(quem)))],
  "categorias-mensal": async ({ empresaId, sp, quem, agora }) => {
    const c = await categoriasMensalDaEmpresa(empresaId, sp, agora, undefined, semFolhaPara(quem));
    return [tabelaCategoriasMes(c, { rotuloPeriodo: c.periodo.rotulo, base: c.base, filtros: filtrosEmTexto(c.filtros), arquivo: arquivoCategoriasMes(c.tipo, c.periodo.dias, c.periodo.mes) })];
  },
  "analise-centros": async ({ empresaId, sp, quem, agora }) => {
    const a = await analiseCentrosDaEmpresa(empresaId, sp, agora, undefined, semFolhaPara(quem));
    return [tabelaCentros(a, { base: a.base, filtros: filtrosEmTexto(a.filtros), rotuloPeriodo: a.periodo.rotulo, arquivo: arquivoCentros(a.periodo.dias, a.periodo.mes) })];
  },
  "lancamentos-centros": async ({ empresaId, sp, quem, agora }) => {
    const l = await lancamentosCentrosDaEmpresa(empresaId, sp, { exportar: true, semFolha: semFolhaPara(quem) }, agora);
    return [tabelaLancamentosCentros(l, { base: l.base, pilulas: filtrosEmTexto(l.pilulas), rotuloPeriodo: l.periodo.rotulo, arquivo: arquivoLancamentosCentros(l.periodo.dias, l.periodo.mes) })];
  },
  // Sem o lado no endereço, um arquivo por lado que a pessoa vê (os recebimentos e os pagamentos)
  "baixas-pagar": (p) => GERADORES.baixas({ ...p, sp: { ...p.sp, lado: "pagar" } }),
  baixas: async ({ empresaId, sp, quem, agora }) => {
    const permitidos = ladosDasBaixas(quem);
    const saida: RelatorioTabela[] = [];
    for (const lado of permitidos.some((l) => l === sp.lado) ? permitidos.filter((l) => l === sp.lado) : permitidos) {
      const b = await baixasDaEmpresa(empresaId, { ...sp, lado }, [lado], agora, undefined, semFolhaPara(quem));
      saida.push(tabelaBaixas(b, { rotuloPeriodo: b.periodo.rotulo, arquivo: arquivoBaixas(b.lado, b.periodo.dias, b.periodo.mes), nomeConta: b.nomeConta, base: b.base, filtros: filtrosEmTexto(b.filtros) }));
    }
    return saida;
  },
  "posicao-contas": async ({ empresaId, sp, quem, agora }) => {
    const permitidos = ladosDaPosicao(quem);
    const saida: RelatorioTabela[] = [];
    for (const lado of permitidos.some((l) => l === sp.lado) ? permitidos.filter((l) => l === sp.lado) : permitidos) {
      const p = await posicaoDaEmpresa(empresaId, { ...sp, lado }, [lado], agora, semFolhaPara(quem));
      saida.push(tabelaPosicao(p, { rotuloPeriodo: p.periodo.rotulo, busca: p.busca, base: p.base, valor: p.valor, filtros: filtrosEmTexto(p.filtros), arquivo: arquivoPosicao(p.lado, p.periodo.dias, p.periodo.mes) }));
    }
    return saida;
  },
  inadimplentes: async ({ empresaId, sp, agora }) => {
    const o = { aba: ehAbaInadimplentes(sp.aba) ? sp.aba : "atrasadas" as const, faixa: ehFaixaAtraso(sp.faixa) ? sp.faixa : null, busca: sp.busca ?? "", hoje: chaveDiaCivil(hojeDiaCivil(agora)) };
    const r = await relatorioInadimplentes(empresaId, sp, agora);
    const filtros = filtrosInadimplentesEmTexto({ ...o, periodo: periodoEmTexto(r), pilulas: filtrosEmTexto(r.filtros) });
    return [o.aba === "resolvidas"
      ? tabelaResolvidas(filtrarResolvidas(r.resolvidas, o.busca), filtros, o.hoje)
      : tabelaInadimplentes(filtrarInadimplentes(r.analise, { busca: o.busca, faixa: o.faixa, aba: o.aba }), filtros, o.hoje)];
  },
  retencoes: async ({ empresaId, sp, agora }) => [tabelaRetencoes(await relatorioRetencoesDaEmpresa(empresaId, sp, agora))],
  "impostos-notas": async ({ empresaId, sp, agora }) => {
    const r = await impostosNotasDaEmpresa(empresaId, sp, agora);
    return [tabelaImpostosNotas(r, { rotuloPeriodo: r.periodo.rotulo, filtro: r.filtro, situacao: r.situacao, cliente: r.cliente?.nome ?? null, arquivo: arquivoImpostosNotas(r.periodo.dias, r.periodo.mes) })];
  },
  margem: async ({ empresaId, sp, agora, quem }) => {
    const m = await margemDaEmpresa(empresaId, sp, agora, undefined, podeVerFolha(quem));
    return [tabelaMargem(m, { rotuloPeriodo: m.periodo.rotulo, arquivo: arquivoMargem(m.visao, m.periodo.dias, m.periodo.mes) })];
  },
  "vendas-clientes": async ({ empresaId, sp, agora }) => {
    const r = await vendasClientesDaEmpresa(empresaId, sp, agora);
    return [r.maiores
      ? tabelaMaioresClientes(r.maiores, { rotuloPeriodo: r.periodo.rotulo, arquivo: arquivoVendas("vendas-por-cliente", r.periodo.dias, r.periodo.mes) })
      : tabelaSemComprar(r.semComprar!.linhas, { minimo: r.minimo, arquivo: r.minimo ? `clientes-sem-comprar-${r.minimo}-dias` : "clientes-sem-comprar" })];
  },
  "vendas-vendedores": async ({ empresaId, sp, agora }) => {
    const r = await vendasVendedoresDaEmpresa(empresaId, sp, agora);
    return [tabelaVendedores(r, { rotuloPeriodo: r.periodo.rotulo, arquivo: arquivoVendas("vendas-por-vendedor", r.periodo.dias, r.periodo.mes) })];
  },
  "vendas-relacao": async ({ empresaId, sp, agora }) => {
    const r = await relacaoVendasDaEmpresa(empresaId, sp, { exportar: true }, agora);
    const filtros = [...(r.situacao ? [`Situação: ${ROTULO_SITUACAO[r.situacao]}`] : []), ...(r.nomeVendedor ? [`Vendedor: ${r.nomeVendedor}`] : [])];
    return [tabelaRelacaoVendas(r, { rotuloPeriodo: r.periodo.rotulo, filtros, arquivo: arquivoVendas("relacao-de-vendas", r.periodo.dias, r.periodo.mes) })];
  },
  "servicos-prestados": (p) => itensVendidos(p, "servico"),
  "produtos-vendidos": (p) => itensVendidos(p, "produto"),
  "situacao-contratos": async ({ empresaId, sp, agora }) => {
    const s = await situacaoContratosDaEmpresa(empresaId, sp, agora);
    return [tabelaSituacaoContratos(s, { rotuloPeriodo: s.periodo.rotulo, arquivo: arquivoSituacaoContratos(s.periodo.dias, s.periodo.mes) })];
  },
  "situacao-orcamentos": async ({ empresaId, sp, quem, agora }) => {
    const s = await situacaoOrcamentosDaEmpresa(empresaId, quem, sp, agora);
    return [tabelaSituacaoOrcamentos(s, { rotuloPeriodo: s.periodo.rotulo, arquivo: arquivoSituacaoOrcamentos(s.periodo.dias, s.periodo.mes) })];
  },
  "compras-categorias": async ({ empresaId, sp, agora }) => {
    const r = await comprasDaEmpresa(empresaId, sp, agora);
    return [tabelaCompras(r, { rotuloPeriodo: r.periodo.rotulo, arquivo: arquivoCompras(r.periodo.dias, r.periodo.mes) })];
  },
  "compras-produtos": (p) => comprasDetalhe(p, "produtos"),
  "compras-notas": (p) => comprasDetalhe(p, "notas"),
  "compras-itens": (p) => comprasDetalhe(p, "itens"),
  "giro-abc": async ({ empresaId, sp, agora }) => {
    const r = await giroDaEmpresa(empresaId, sp, agora), visao = visaoGiroDaUrl(sp.visao);
    return [tabelaGiro(r, { rotuloPeriodo: r.periodo.rotulo, classe: r.classe, visao, arquivo: arquivoEstoque(BASE_ARQUIVO_GIRO[visao], r.periodo.dias, r.periodo.mes) })];
  },
  "curva-abc": (p) => GERADORES["giro-abc"]({ ...p, sp: { ...p.sp, visao: "abc" } }),
  "movimentacoes-estoque": async ({ empresaId, sp, quem, agora }) => {
    const comCusto = usuarioVeCustoDeCompra(quem);
    const r = await movimentacoesDaEmpresa(empresaId, sp, { comCusto, exportar: true }, agora);
    const t = tabelaMovimentacoes(r.linhas, r.resumo, {
      rotuloPeriodo: r.periodo.rotulo, tipo: r.tipo, origem: r.origem, comCusto, arquivo: arquivoEstoque("movimentacoes-de-estoque", r.periodo.dias, r.periodo.mes),
    });
    if (r.truncado) t.filtros.push(`As ${r.linhas.length.toLocaleString("pt-BR")} mais recentes de ${r.total.toLocaleString("pt-BR")}`);
    return [t];
  },
};

// As telas de trabalho: a mesma tabela do Exportar delas. Nas Manutenções o endereço leva o mês e o ano separados
for (const id of Object.keys(OPERACIONAIS)) {
  GERADORES[id] = async ({ empresaId, sp, quem, agora }) => {
    const [ano, mes] = id === "manutencoes" && sp.mes?.includes("-") ? sp.mes.split("-") : [];
    return [await OPERACIONAIS[id].tabela({ id: quem.id ?? undefined, empresaId, permissoes: quem.permissoes, role: quem.role }, ano ? { ...sp, ano, mes: String(Number(mes)) } : sp, agora)];
  };
}

for (const m of [...MODELOS, ...LIVRES]) GERADORES[m.id] = async ({ empresaId, sp, quem, agora }) => [tabelaDoMontado(await relatorioMontado(empresaId, m, sp, quem, agora))];

async function itensVendidos({ empresaId, sp, agora }: PedidoTabela, tipo: "servico" | "produto"): Promise<RelatorioTabela[]> {
  const r = await itensVendidosDaEmpresa(empresaId, { ...sp, tipo }, agora);
  return [tabelaItensVendidos(r, r.tipo, { rotuloPeriodo: r.periodo.rotulo, arquivo: arquivoVendas(tipo === "servico" ? "servicos-prestados" : "produtos-vendidos", r.periodo.dias, r.periodo.mes) })];
}
async function comprasDetalhe({ empresaId, sp, agora }: PedidoTabela, visao: "produtos" | "notas" | "itens"): Promise<RelatorioTabela[]> {
  const d = await comprasDetalheDaEmpresa(empresaId, { ...sp, visao }, { exportar: true }, agora);
  const o = { rotuloPeriodo: d.periodo.rotulo, arquivo: arquivoComprasVisao(visao, d.periodo.dias, d.periodo.mes) };
  return [d.produtos ? tabelaComprasProduto(d.produtos, o) : d.notas ? tabelaRelacaoNotas(d.notas, o) : tabelaRelacaoItens(d.itens!, o)];
}

/** O relatório sai como tabela por aqui (a DRE, a Visão de caixa e a Relação de contas têm o seu próprio desenho) */
export const temGerador = (id: string) => id in GERADORES;
export const tabelasDoRelatorio = (id: string, p: PedidoTabela): Promise<RelatorioTabela[]> => GERADORES[id](p);
