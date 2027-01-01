/**
 * Frivo IA, número certo: as consultas de dinheiro que faltavam (só leitura). Cada uma chama a MESMA função da tela que
 * o link abre, com os mesmos parâmetros, para o número da resposta ser o da tela, no centavo:
 *  - saldo_bancos: Contas financeiras;            - baixas_periodo: Recebimentos e pagamentos (o que entrou e o que saiu);
 *  - gastos_categoria: Análise por categoria;     - resultado_mes: DRE e Visão de caixa;
 *  - margem: Margem por OS, obra e contrato;      - resultado_obra: a obra (previsto, realizado) e a Margem dela;
 *  - vendas: Vendas por cliente e vendedor, Serviços prestados e Produtos vendidos;
 *  - situacao_orcamentos, a_faturar, notas_fiscais, comissoes_mes e desempenho_equipe: as telas com esses nomes.
 * A permissão é a da tela. O perfil técnico nunca recebe valor (mostraValores).
 */
import { valorDaNegociacao } from "@/lib/orcamentos/valor-da-negociacao";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { diaBR, ehTecnico, lista, nomeCli, podeCtx, t, textoCurto, type ContextoIA, type Ferramenta, type ItemListaIA, type Unidade } from "@/lib/ia/base";
import { camposPeriodo, periodoDaTela, schemaPeriodo, type PedidoPeriodo } from "@/lib/ia/periodo-tela";
import { semAcento } from "@/lib/ia/entender";
import { acharObrasIA } from "@/lib/ia/achar-obra-server";
import { acharVendedorIA } from "@/lib/ia/achar-vendedor-server";
import { lerPeriodo, mesAtual, rotuloMes } from "@/lib/periodo";
import { comEscopo, filtroOrcamentos } from "@/lib/escopo/proprios";
import { whereListaOrcamentos } from "@/lib/listas/filtros";
import { etapaCiclo, type EtapaCiclo } from "@/lib/orcamentos/ciclo";
import { chaveDiaBR, chaveDiaCivil } from "@/lib/fuso";
import { semFolhaPara } from "@/lib/financeiro/sigilo-folha-server";
import { contasFinanceirasDaEmpresa } from "@/lib/financeiro/contas-financeiras-server";
import { baixasDaEmpresa, ladosDasBaixas } from "@/lib/financeiro/baixas-server";
import { hrefBaixas } from "@/lib/financeiro/baixas";
import { marcadosParaUrl, PREFIXO_FILTRO } from "@/lib/relatorios/montador";
import { analiseCategoriasDaEmpresa } from "@/lib/financeiro/analise-categorias-server";
import { hrefAnalise, hrefDaCategoria } from "@/lib/financeiro/analise-categorias";
import { relatorioDreDaEmpresa } from "@/lib/financeiro/dre-relatorio-server";
import { hrefDreFiltrada } from "@/lib/financeiro/dre-filtros";
import { margemDaEmpresa } from "@/lib/financeiro/margem-server";
import { hrefMargem, type LinhaMargem } from "@/lib/financeiro/margem";
import { itensVendidosDaEmpresa, vendasClientesDaEmpresa, vendasVendedoresDaEmpresa } from "@/lib/financeiro/vendas-relatorios-server";
import { hrefVendasClientes, hrefVendasVendedores } from "@/lib/financeiro/vendas-relatorios";
import { hrefItensVendidos } from "@/lib/financeiro/vendas-detalhe";
import { situacaoOrcamentosDaEmpresa } from "@/lib/financeiro/situacao-orcamentos-server";
import { hrefSituacaoOrcamentos, montarSituacaoOrcamentos } from "@/lib/financeiro/situacao-orcamentos";
import { contarAFaturar, idsAFaturar } from "@/lib/os/a-faturar-server";
import { ROTULO_OS_A_FATURAR, urlDaOsAFaturar, URL_OS_A_FATURAR } from "@/lib/os/a-faturar";
import { carregarCentral } from "@/lib/nfse/central-server";
import { resultadoDaObra, podeVerCustoDaObra, podeVerOrigemMaoDeObra } from "@/lib/projetos/custo-server";
import { orcadoRealizadoDasObras } from "@/lib/projetos/orcado-realizado-server";
import { financeiroDasObras } from "@/lib/projetos/medicao-financeiro-server";
import { planoMede } from "@/lib/projetos/recebimento";
import { empresaUsaComissao, relatorioDeComissoes } from "@/lib/comissoes/servidor";
import { desempenhoAtivo, painelDoPeriodo } from "@/lib/desempenho/servidor";

const MAX = 10;
const objeto = (properties: Record<string, unknown>, required: string[] = []) => ({ type: "object", properties, required, additionalProperties: false });
const quemDe = (ctx: ContextoIA) => ({ id: ctx.usuarioId, role: ctx.role, permissoes: ctx.permissoes });
const agoraDe = (ctx: ContextoIA) => ctx.agora ?? new Date();
const cent = (n: number) => Math.round(n * 100) / 100;
const contem = (texto: string, busca: string) => semAcento(texto.toLowerCase()).includes(semAcento(busca.trim().toLowerCase()));
const vezes = (n: number, um: string, varios: string) => `${n.toLocaleString("pt-BR")} ${n === 1 ? um : varios}`;
const pct = (n: number | null) => (n === null ? null : `${n.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`);
const MES = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Use AAAA-MM");

/* ───────── saldo das contas ───────── */

async function saldoBancos(ctx: ContextoIA) {
  const d = await contasFinanceirasDaEmpresa(ctx.empresaId, agoraDe(ctx));
  const ativas = d.contas.filter((c) => c.ativo);
  const href = "/financeiro/contas-financeiras";
  if (!ativas.length) return { encontrado: false, mensagem: "Nenhuma conta financeira ativa.", href };
  const abre = podeCtx(ctx, "financeiro", "fluxoCaixa");
  return lista("Saldo das contas", href, ativas.length, ativas.map((c) => ({
    rotulo: c.nome, detalhe: c.bancoNome ?? undefined, valor: c.saldo, href: abre ? `${href}/${c.id}` : href,
  })), 15, d.total, ["conta", "contas"]);
}

/* ───────── o que entrou e o que saiu ───────── */

const entradaBaixas = z.object({ lado: z.enum(["recebido", "pago"]), quem: textoCurto(80).optional(), ...camposPeriodo }).strict();

async function baixasPeriodo(i: z.infer<typeof entradaBaixas>, ctx: ContextoIA) {
  const lado = i.lado === "recebido" ? "receber" as const : "pagar" as const;
  const permitidos = ladosDasBaixas(quemDe(ctx));
  if (!permitidos.includes(lado)) return { erro: `O perfil não vê o que foi ${i.lado}.` };
  const agora = agoraDe(ctx), semFolha = semFolhaPara(ctx);
  const ler = (sp: Record<string, string | undefined>) => baixasDaEmpresa(ctx.empresaId, { lado, ...sp }, permitidos, agora, prisma, semFolha);
  const p = periodoDaTela(i, agora);
  let filtros: Record<string, string> = {};
  let r = await ler(p);
  if (i.quem) {
    const pessoas = (r.filtros.find((f) => f.id === "pessoa")?.opcoes ?? []).filter((o) => contem(o.rotulo, i.quem!));
    if (!pessoas.length) return { encontrado: false, mensagem: `Nada ${i.lado} ${lado === "receber" ? "de" : "a"} "${t(i.quem, 80)}" em ${r.periodo.rotulo}.`, periodo: r.periodo.rotulo };
    if (pessoas.length > 1) return { escolher: lado === "receber" ? "cliente" : "fornecedor", opcoes: pessoas.slice(0, 6).map((x) => x.rotulo) };
    filtros = { [`${PREFIXO_FILTRO}pessoa`]: marcadosParaUrl([pessoas[0].valor])! };
    r = await ler({ ...p, ...filtros });
  }
  const href = hrefBaixas({ lado, ...p, filtros });
  const titulo = `${i.lado === "recebido" ? "Recebido" : "Pago"} em ${r.periodo.rotulo}`;
  if (!r.linhas.length) return { encontrado: false, mensagem: `Nada ${i.lado} em ${r.periodo.rotulo}.`, periodo: r.periodo.rotulo, listas: [lista(titulo, href, 0, [], 0, 0)] };
  const itens: ItemListaIA[] = [...r.linhas].sort((a, b) => b.liquido - a.liquido).map((l) => ({
    rotulo: t(l.nome, 80) || t(l.descricao, 80) || "Sem nome", detalhe: [diaBR(l.dia), t(l.descricao, 80), l.contaNome].filter(Boolean).join(" · "), valor: l.liquido, href: l.href ?? href,
  }));
  return {
    periodo: r.periodo.rotulo, ...lista(titulo, href, r.total.quantidade, itens, MAX, r.total.liquido, ["baixa", "baixas"]),
    ...(r.total.desconto ? { valorDescontos: r.total.desconto } : {}), ...(r.total.juros + r.total.multa ? { valorJurosMulta: cent(r.total.juros + r.total.multa) } : {}),
  };
}

/* ───────── gastos por categoria ───────── */

const entradaGastos = z.object({ categoria: textoCurto(80).optional(), ...camposPeriodo }).strict();

async function gastosCategoria(i: z.infer<typeof entradaGastos>, ctx: ContextoIA) {
  const agora = agoraDe(ctx), p = periodoDaTela(i, agora);
  const a = await analiseCategoriasDaEmpresa(ctx.empresaId, p, agora, prisma, semFolhaPara(ctx));
  const href = hrefAnalise({ ...a.dias, base: a.base });
  const rotulo = a.periodo.rotulo;
  const achadas = i.categoria ? a.despesas.filter((c) => contem(c.nome, i.categoria!)) : a.despesas;
  if (!achadas.length) return { encontrado: false, mensagem: i.categoria ? `Nenhum gasto em "${t(i.categoria, 80)}" em ${rotulo}.` : `Nenhum gasto em ${rotulo}.`, periodo: rotulo, href };
  const itens = achadas.map((c) => ({
    rotulo: c.nome, detalhe: `${vezes(c.quantidade, "lançamento", "lançamentos")} · ${pct(c.percentual)} dos gastos`, valor: c.valor,
    href: hrefDaCategoria(c, "SAIDA", { ...a.dias, base: a.base }) ?? href,
  }));
  // Uma categoria só: a quantidade e o link são os dos lançamentos dela
  if (i.categoria && achadas.length === 1) {
    const [c] = achadas;
    return { periodo: rotulo, participacao: `${pct(c.percentual)} dos gastos`, ...lista(`Gastos em ${c.nome}, ${rotulo}`, itens[0].href, c.quantidade, itens, 1, c.valor, ["lançamento", "lançamentos"]), restantes: 0 };
  }
  const total = i.categoria ? cent(achadas.reduce((s, c) => s + c.valor, 0)) : a.totalDespesas;
  return { periodo: rotulo, ...lista(i.categoria ? `Gastos em "${t(i.categoria, 80)}", ${rotulo}` : `Gastos por categoria, ${rotulo}`, href, achadas.length, itens, MAX, total, ["categoria", "categorias"]) };
}

/* ───────── resultado (DRE e Visão de caixa) ───────── */

const entradaResultado = z.object({ mes: MES.optional(), ano: z.string().regex(/^\d{4}$/, "Use AAAA").optional(), base: z.enum(["competencia", "caixa"]).optional() }).strict();

/** "04T Resultado operacional" → "Resultado operacional": o código é da tabela, não da conversa */
const semCodigo = (rotulo: string) => rotulo.replace(/^\d+T?\s+/, "");

async function resultadoMes(i: z.infer<typeof entradaResultado>, ctx: ContextoIA) {
  const agora = agoraDe(ctx), base = i.base ?? "competencia";
  const mes = i.mes ?? (i.ano ? null : mesAtual(agora));
  const sp = mes ? { ano: mes.slice(0, 4), meses: mes.slice(5, 7) } : { ano: i.ano! };
  const d = await relatorioDreDaEmpresa(ctx.empresaId, base, sp, { semFolha: semFolhaPara(ctx) }, agora);
  const href = hrefDreFiltrada(base, d.params);
  const quando = mes ? rotuloMes(mes) : i.ano!;
  const nome = base === "caixa" ? "Visão de caixa" : "DRE";
  if (!d.quantidade || !d.colunas.length) return { encontrado: false, mensagem: `Nenhum lançamento na ${nome} de ${quando}.`, periodo: quando, href };
  const itens: ItemListaIA[] = d.linhas.flatMap((l) => (l.tipo === "resultado" ? [{ rotulo: semCodigo(l.rotulo), valor: l.valores.at(-1)!, href }] : []));
  const liquido = d.linhas.flatMap((l) => (l.tipo === "resultado" && l.resultado === "RESULTADO_LIQUIDO" ? [l.valores.at(-1)!] : []))[0] ?? itens.at(-1)?.valor ?? 0;
  return {
    periodo: quando, criterio: base === "caixa" ? "pelo dinheiro que entrou e saiu" : "por competência",
    valorReceitaBruta: d.receitaBruta.at(-1) ?? 0, valorResultadoLiquido: liquido,
    // O total ao lado do título seria a soma das linhas: aqui é o resultado líquido, a última linha da tela
    ...lista(`${nome}, ${quando}`, href, itens.length, itens, 12, liquido, ["linha", "linhas"]),
  };
}

/* ───────── margem ───────── */

const entradaMargem = z.object({ visao: z.enum(["os", "obra", "contrato"]), busca: textoCurto(80).optional(), ordem: z.enum(["maior_lucro", "menor_margem"]).optional(), ...camposPeriodo }).strict();
const ITEM_MARGEM: Record<"os" | "obra" | "contrato", Unidade> = { os: ["OS", "OS"], obra: ["obra", "obras"], contrato: ["contrato", "contratos"] };
const detalheMargem = (l: Pick<LinhaMargem, "receita" | "custo" | "margem">) =>
  `receita ${reais(l.receita)} · custo ${reais(l.custo)}${l.margem === null ? "" : ` · margem ${pct(l.margem)}`}`;
const reais = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }).replace(/\u00a0/g, " ");

async function margem(i: z.infer<typeof entradaMargem>, ctx: ContextoIA) {
  const agora = agoraDe(ctx), p = periodoDaTela(i, agora);
  const m = await margemDaEmpresa(ctx.empresaId, { visao: i.visao, ...p }, agora);
  const href = hrefMargem({ visao: i.visao, ...p });
  const linhas = i.busca ? m.linhas.filter((l) => contem(`${l.rotulo} ${l.detalhe ?? ""}`, i.busca!)) : [...m.linhas];
  if (!linhas.length) return { encontrado: false, mensagem: i.busca ? `Nada de "${t(i.busca, 80)}" na margem de ${m.periodo.rotulo}.` : `Sem receita nem custo em ${m.periodo.rotulo}.`, periodo: m.periodo.rotulo, href };
  if (i.ordem === "menor_margem") linhas.sort((a, b) => (a.margem ?? -Infinity) - (b.margem ?? -Infinity) || a.lucro - b.lucro);
  else if (i.ordem === "maior_lucro") linhas.sort((a, b) => b.lucro - a.lucro);
  const itens = linhas.map((l) => ({ rotulo: [l.rotulo, t(l.detalhe, 80)].filter(Boolean).join(" · "), detalhe: detalheMargem(l), valor: l.lucro, href: l.href ?? href }));
  const uma = linhas.length === 1 ? linhas[0] : null;
  const soma = (k: "receita" | "custo" | "lucro") => cent(linhas.reduce((s, l) => s + l[k], 0));
  const alvo = uma ?? (i.busca ? { receita: soma("receita"), custo: soma("custo"), lucro: soma("lucro"), margem: null } : m.total);
  return {
    periodo: m.periodo.rotulo, valorReceita: alvo.receita, valorCusto: alvo.custo, valorLucro: alvo.lucro, ...(alvo.margem !== null && { margem: pct(alvo.margem) }),
    ...lista(`Lucro por ${ITEM_MARGEM[i.visao][0]}, ${m.periodo.rotulo}`, href, linhas.length, itens, MAX, alvo.lucro, ITEM_MARGEM[i.visao]),
  };
}

/* ───────── o resultado de uma obra ───────── */

const entradaObra = z.object({ obra: textoCurto(80) }).strict();

async function resultadoObra(i: z.infer<typeof entradaObra>, ctx: ContextoIA) {
  const achadas = await acharObrasIA(i.obra, ctx.empresaId);
  if (!achadas.length) return { encontrado: false, mensagem: `Nenhuma obra com "${t(i.obra, 80)}".` };
  const nome = (o: (typeof achadas)[number]) => `${o.numero} · ${t(o.titulo, 80)}`;
  if (achadas.length > 1) return {
    escolher: "obra", opcoes: achadas.slice(0, 6).map((o) => `${nome(o)}, ${o.cliente}`),
    listas: [lista("Obras parecidas", "/projetos", achadas.length, achadas.map((o) => ({ rotulo: nome(o), detalhe: o.cliente, href: `/projetos/${o.id}` })), MAX, undefined, ["obra", "obras"])],
  };
  const o = achadas[0], agora = agoraDe(ctx), href = `/projetos/${o.id}`;
  const veCusto = podeVerCustoDaObra(ctx);
  const [previsto, comparacao, medicoes] = await Promise.all([
    veCusto ? resultadoDaObra(ctx.empresaId, o.id) : null,
    veCusto ? orcadoRealizadoDasObras(ctx.empresaId, [o.id], podeVerOrigemMaoDeObra(ctx)) : null,
    planoMede(o.planoRecebimento) ? financeiroDasObras(ctx.empresaId, [o.id]) : null,
  ]);
  const itens: ItemListaIA[] = [];
  const linha = (rotulo: string, valor: number | null | undefined, detalhe?: string | null) => { if (typeof valor === "number") itens.push({ rotulo, valor, ...(detalhe ? { detalhe } : {}), href }); };
  const c = comparacao?.get(o.id)?.comparacao, f = medicoes?.get(o.id);
  linha("Valor da obra", previsto?.receita ?? o.valorFechado);
  if (previsto?.temCusto) { linha("Custo previsto", previsto.custo); linha("Lucro previsto", previsto.lucro, previsto.margem === null ? null : `margem ${pct(previsto.margem)}`); }
  if (c) { linha("Custo realizado", c.total.realizado, c.margemReal === null ? null : `margem até agora ${pct(c.margemReal)}`); linha("Custo comprometido", c.total.comprometido); }
  if (f) { linha("Faturado", f.faturado); linha("Recebido", f.recebido); linha("A medir", f.aMedir); }
  // O lucro do dinheiro lançado: a linha da obra no relatório de Margem, desde o cadastro dela
  let lucro: ReturnType<typeof lista> | null = null;
  if (podeCtx(ctx, "financeiro", "fluxoCaixa") && veCusto) {
    const p = { visao: "obra" as const, item: o.id, de: o.desde, ate: chaveDiaBR(agora) };
    const m = await margemDaEmpresa(ctx.empresaId, p, agora);
    const l = m.linhas.find((x) => x.id === o.id);
    if (l) lucro = lista(`Lucro de ${o.numero} até agora`, hrefMargem(p), 1, [{ rotulo: nome(o), detalhe: detalheMargem(l), valor: l.lucro, href: hrefMargem(p) }], 1, l.lucro);
  }
  return {
    obra: nome(o), cliente: o.cliente, ...(lucro && { valorLucroAteAgora: lucro.total }),
    ...(!veCusto && { observacao: "O perfil não vê o custo nem a margem da obra." }),
    listas: [lista(`Obra ${o.numero}`, href, itens.length, itens, MAX), ...(lucro ? [lucro] : [])],
  };
}

/* ───────── vendas ───────── */

const VISOES_VENDA = ["clientes", "sem_comprar", "vendedores", "servicos", "produtos"] as const;
const entradaVendas = z.object({ visao: z.enum(VISOES_VENDA), ...camposPeriodo }).strict();
const VENDAS: Unidade = ["venda", "vendas"];

async function vendas(i: z.infer<typeof entradaVendas>, ctx: ContextoIA) {
  const agora = agoraDe(ctx), p = periodoDaTela(i, agora), e = ctx.empresaId;
  const vazio = (rotulo: string, href: string) => ({ encontrado: false, mensagem: `Nenhuma venda em ${rotulo}.`, periodo: rotulo, href });
  if (i.visao === "vendedores") {
    const r = await vendasVendedoresDaEmpresa(e, p, agora), href = hrefVendasVendedores(p);
    if (!r.linhas.length) return vazio(r.periodo.rotulo, href);
    return { periodo: r.periodo.rotulo, valorTicketMedio: r.total.ticket, ...lista(`Vendas por vendedor, ${r.periodo.rotulo}`, href, r.total.vendas, r.linhas.map((l) => ({
      rotulo: l.nome, detalhe: `${vezes(l.vendas, ...VENDAS)} · ${pct(l.percentual)}`, valor: l.valor, href,
    })), MAX, r.total.valor, VENDAS), restantes: Math.max(0, r.linhas.length - MAX) };
  }
  if (i.visao === "servicos" || i.visao === "produtos") {
    const q = { ...p, tipo: i.visao === "servicos" ? "servico" : "produto" };
    const r = await itensVendidosDaEmpresa(e, q, agora), href = hrefItensVendidos(q);
    const nome = i.visao === "servicos" ? "Serviços prestados" : "Produtos vendidos";
    if (!r.linhas.length) return { encontrado: false, mensagem: `${nome}: nada em ${r.periodo.rotulo}.`, periodo: r.periodo.rotulo, href };
    return { periodo: r.periodo.rotulo, ...lista(`${nome}, ${r.periodo.rotulo}`, href, r.linhas.length, r.linhas.map((l) => ({
      rotulo: t(l.nome, 80)!, detalhe: `${l.quantidade.toLocaleString("pt-BR")} em ${vezes(l.vendas, ...VENDAS)}`, valor: l.valor, href,
    })), MAX, r.total.valor, ["item", "itens"]) };
  }
  if (i.visao === "sem_comprar") {
    const q = { visao: "sem-comprar", sem: "90" };
    const r = await vendasClientesDaEmpresa(e, q, agora), href = hrefVendasClientes(q);
    const linhas = r.semComprar!.linhas;
    if (!linhas.length) return { encontrado: false, mensagem: "Nenhum cliente há mais de 90 dias sem comprar.", href };
    const abre = podeCtx(ctx, "clientes");
    return lista("Clientes há mais de 90 dias sem comprar", href, linhas.length, linhas.map((l) => ({
      rotulo: l.nome, detalhe: l.ultima ? `última compra em ${diaBR(l.ultima)}` : "nunca comprou", ...(l.ultima && { valor: l.valor }), href: abre ? `/clientes/${l.clienteId}` : href,
    })), MAX, undefined, ["cliente", "clientes"]);
  }
  const r = await vendasClientesDaEmpresa(e, p, agora), href = hrefVendasClientes(p);
  const m = r.maiores!;
  if (!m.linhas.length) return vazio(r.periodo.rotulo, href);
  const abre = podeCtx(ctx, "clientes");
  return { periodo: r.periodo.rotulo, valorTicketMedio: m.total.ticket, ...lista(`Vendas por cliente, ${r.periodo.rotulo}`, href, m.total.vendas, m.linhas.map((l) => ({
    rotulo: l.nome, detalhe: `${vezes(l.vendas, ...VENDAS)} · ${pct(l.percentual)}`, valor: l.valor, href: abre && l.clienteId ? `/clientes/${l.clienteId}` : href,
  })), MAX, m.total.valor, VENDAS), restantes: Math.max(0, m.linhas.length - MAX) };
}

/* ───────── orçamentos ───────── */

const ETAPAS = { rascunho: "RASCUNHO", enviado: "ENVIADO", visualizado: "VISUALIZADO", aprovado: "APROVADO", convertido: "CONVERTIDO", recusado: "RECUSADO", expirado: "EXPIRADO" } as const;
const NOMES_ETAPA = Object.keys(ETAPAS) as [keyof typeof ETAPAS, ...(keyof typeof ETAPAS)[]];
const entradaOrcamentos = z.object({ etapa: z.enum(NOMES_ETAPA).optional(), vendedor: textoCurto(80).optional(), ...camposPeriodo }).strict();

/** De um vendedor só: a lista de Orçamentos com o filtro Vendedor (o relatório de situação não separa por vendedor) */
async function orcamentosDoVendedor(ctx: ContextoIA, vendedorId: string, p: ReturnType<typeof periodoDaTela>, etapa: EtapaCiclo | undefined, agora: Date) {
  const sp: Record<string, string> = { ...(Object.keys(p).length ? p : { periodo: "ano" }), vendedorId };
  const periodo = lerPeriodo(sp, agora, { permitirTodos: true });
  const linhas = await prisma.orcamento.findMany({
    where: comEscopo(whereListaOrcamentos(ctx.empresaId, sp, periodo, agora), filtroOrcamentos(quemDe(ctx))),
    select: {
      id: true, codigo: true, nome: true, status: true, validadeEm: true, visualizadoEm: true, criadoEm: true, dataOrcamento: true, tipo: true, totalGeral: true, valorMensal: true,
      cliente: { select: { nome: true, nomeFantasia: true } }, vendedor: { select: { nome: true } },
    },
  });
  return {
    ...montarSituacaoOrcamentos({ etapa, orcamentos: linhas.map((o) => ({
      id: o.id, codigo: o.codigo, nome: o.nome, cliente: nomeCli(o.cliente) ?? "Sem cliente", vendedor: o.vendedor?.nome ?? null,
      criadoEm: o.dataOrcamento ? chaveDiaCivil(o.dataOrcamento) : chaveDiaBR(o.criadoEm), validade: o.validadeEm ? chaveDiaCivil(o.validadeEm) : null,
      etapa: etapaCiclo(o, agora), valor: valorDaNegociacao(o),
    })) }),
    periodo: { rotulo: periodo.rotulo },
    hrefDa: (e?: EtapaCiclo) => `/orcamentos?${new URLSearchParams({ ...sp, ...(e && { situacoes: e }) })}`,
  };
}

async function situacaoOrcamentos(i: z.infer<typeof entradaOrcamentos>, ctx: ContextoIA) {
  const agora = agoraDe(ctx), p = periodoDaTela(i, agora);
  const etapa = i.etapa ? ETAPAS[i.etapa] : undefined;
  const v = i.vendedor ? await acharVendedorIA(i.vendedor, ctx) : null;
  if (v && !("nome" in v)) return v;
  const doVendedor = v ? await orcamentosDoVendedor(ctx, v.id, p, etapa, agora) : null;
  const r = doVendedor ?? await situacaoOrcamentosDaEmpresa(ctx.empresaId, quemDe(ctx), { ...p, ...(etapa && { etapa }) }, agora);
  // O relatório fica em Financeiro: quem não abre o Financeiro recebe a lista de Orçamentos com o mesmo período
  const hrefDa = doVendedor?.hrefDa ?? ((e?: EtapaCiclo) => (podeCtx(ctx, "financeiro") ? hrefSituacaoOrcamentos({ ...p, etapa: e })
    : `/orcamentos?${new URLSearchParams({ ...(Object.keys(p).length ? p : { periodo: "ano" }), ...(e && { situacoes: e }) })}`));
  const de = v ? ` de ${v.nome}` : "";
  const rotulo = r.periodo.rotulo, href = hrefDa(etapa);
  const escolhida = etapa ? r.etapas.find((x) => x.etapa === etapa) : null;
  if (!r.total.quantidade || (etapa && !escolhida)) return { encontrado: false, mensagem: `Nenhum orçamento${i.etapa ? ` ${i.etapa}` : ""}${de} criado em ${rotulo}.`, periodo: rotulo, href };
  const taxa = r.aprovacao.quantidade === null ? {} : { aprovacao: `${pct(r.aprovacao.quantidade)} dos que tiveram resposta` };
  const orcs = r.orcamentos.map((o) => ({ rotulo: `${o.codigo} · ${o.cliente}`, detalhe: [t(o.nome, 80), diaBR(o.criadoEm), o.vendedor].filter(Boolean).join(" · "), valor: o.valor, href: `/orcamentos/${o.id}` }));
  if (escolhida) return { periodo: rotulo, ...taxa, ...lista(`Orçamentos${de}: ${escolhida.rotulo}, ${rotulo}`, href, escolhida.quantidade, orcs, MAX, escolhida.valor, ["orçamento", "orçamentos"]) };
  return {
    periodo: rotulo, ...taxa,
    ...lista(`Orçamentos${de} por situação, ${rotulo}`, href, r.total.quantidade, r.etapas.map((e) => ({
      rotulo: e.rotulo, detalhe: vezes(e.quantidade, "orçamento", "orçamentos"), valor: e.valor, href: hrefDa(e.etapa),
    })), MAX, r.total.valor, ["orçamento", "orçamentos"]),
    restantes: 0,
  };
}

/* ───────── o que falta faturar ───────── */

async function aFaturar(ctx: ContextoIA) {
  const quem = quemDe(ctx);
  const [fila, ids] = await Promise.all([contarAFaturar(ctx.empresaId, quem), idsAFaturar(ctx.empresaId, quem)]);
  if (!fila.osAFaturar) return { encontrado: false, mensagem: "Nenhuma OS a faturar.", href: URL_OS_A_FATURAR };
  const primeiras = ids.slice(0, MAX);
  const oss = new Map((await prisma.ordemServico.findMany({
    where: { empresaId: ctx.empresaId, id: { in: primeiras } }, select: { id: true, numero: true, dataConclusao: true, cliente: { select: { nome: true, nomeFantasia: true } } },
  })).map((o) => [o.id, o]));
  const itens = primeiras.flatMap((id) => {
    const o = oss.get(id);
    return o ? [{ rotulo: `${o.numero} · ${o.cliente.nomeFantasia || o.cliente.nome}`, detalhe: o.dataConclusao ? `concluída em ${diaBR(o.dataConclusao)}` : undefined, href: urlDaOsAFaturar(id) }] : [];
  });
  return lista(ROTULO_OS_A_FATURAR, URL_OS_A_FATURAR, fila.osAFaturar, itens, MAX, fila.osAFaturarTotal, ["OS", "OS"]);
}

/* ───────── notas fiscais ───────── */

const SIT_NOTA = ["emitidas", "falha", "transmissao", "canceladas", "aberto"] as const;
const entradaNotas = z.object({ situacao: z.enum(SIT_NOTA).optional(), ...camposPeriodo }).strict();
const ROTULO_NOTA: Record<(typeof SIT_NOTA)[number], string> = { emitidas: "Emitidas", falha: "Com falha", transmissao: "Em transmissão", canceladas: "Canceladas", aberto: "A emitir" };

async function notasFiscais(i: z.infer<typeof entradaNotas>, ctx: ContextoIA) {
  const agora = agoraDe(ctx), p = periodoDaTela(i, agora);
  // Só lê: o aviso de falha no sino continua para quem abre a tela
  const r = await carregarCentral(ctx.empresaId, { ...p, ...(i.situacao && { situacao: i.situacao }) }, agora, { marcarVistos: false });
  const url = (situacao?: string) => `/financeiro/notas-fiscais?${new URLSearchParams({ ...p, ...(situacao && { situacao }) })}`.replace(/\?$/, "");
  const rotulo = r.filtros.periodo.rotulo;
  if (!i.situacao) {
    const itens = SIT_NOTA.filter((s) => r.resumo[s].q > 0).map((s) => ({ rotulo: ROTULO_NOTA[s], detalhe: vezes(r.resumo[s].q, "nota", "notas"), valor: r.resumo[s].v, href: url(s) }));
    if (!itens.length) return { encontrado: false, mensagem: `Nenhuma nota fiscal em ${rotulo}.`, periodo: rotulo, href: url() };
    return { periodo: rotulo, ...lista(`Notas fiscais, ${rotulo}`, url(), r.resumo.total.q, itens, MAX, r.resumo.total.v, ["nota", "notas"]), restantes: 0 };
  }
  const c = r.resumo[i.situacao];
  if (!c.q) return { encontrado: false, mensagem: `Nenhuma nota na situação ${ROTULO_NOTA[i.situacao]} em ${rotulo}.`, periodo: rotulo, href: url(i.situacao) };
  return { periodo: rotulo, ...lista(`Notas: ${ROTULO_NOTA[i.situacao]}, ${rotulo}`, url(i.situacao), c.q, r.notas.map((n) => ({
    rotulo: [n.numero ? `Nota ${n.numero}` : null, t(n.tomadorNome, 80)].filter(Boolean).join(" · ") || "Nota", detalhe: [n.statusLabel, i.situacao === "falha" ? t(n.motivo, 160) : null].filter(Boolean).join(" · "),
    valor: Number(n.valorServicos), href: url(i.situacao),
  })), MAX, c.v, ["nota", "notas"]) };
}

/* ───────── comissões do mês ───────── */

const entradaComissoes = z.object({ mes: MES.optional() }).strict();

async function comissoesMes(i: z.infer<typeof entradaComissoes>, ctx: ContextoIA) {
  if (ehTecnico(ctx)) return { erro: "O perfil não vê as comissões da equipe." };
  const href = "/desempenho/fechamento";
  if (!(await empresaUsaComissao(ctx.empresaId))) return { encontrado: false, mensagem: "A empresa não tem regra de comissão." };
  const mes = i.mes ?? mesAtual(agoraDe(ctx));
  const r = await relatorioDeComissoes(ctx.empresaId, mes);
  const rotulo = rotuloMes(mes), criterio = r.vista === "RECEBIMENTO" ? "pela data de recebimento" : "pela data de emissão";
  if (!r.pessoas.length) return { encontrado: false, mensagem: `Nenhuma comissão em ${rotulo}, ${criterio}.`, periodo: rotulo, href };
  return { periodo: rotulo, criterio, ...lista(`Comissões, ${rotulo}`, href, r.pessoas.length, r.pessoas.map((x) => ({
    rotulo: x.nome, detalhe: vezes(x.vendas.length, ...VENDAS), valor: x.valor, href,
  })), 15, r.total, ["pessoa", "pessoas"]) };
}

/* ───────── o desempenho da equipe ───────── */

async function desempenhoEquipe(i: z.infer<typeof entradaComissoes>, ctx: ContextoIA) {
  const href = "/desempenho";
  if (!(await desempenhoAtivo(ctx.empresaId))) return { encontrado: false, mensagem: "Nenhuma regra de desempenho ativa na empresa." };
  const mes = i.mes ?? mesAtual(agoraDe(ctx)), rotulo = rotuloMes(mes);
  // O escore da tela, sem a varredura que cria itens a revisar: a consulta não grava, e item sem revisão não muda o escore
  const { painel } = await painelDoPeriodo(ctx.empresaId, mes, podeCtx(ctx, "desempenho", "gerenciar"));
  const listas = painel.grupos.filter((g) => g.linhas.length).slice(0, 4).map((g) => lista(`${t(g.perfil.nome, 60)}, ${rotulo}`, href, g.linhas.length, g.linhas.map((l) => ({
    rotulo: l.nome, detalhe: [l.posicao === null ? null : `${l.posicao}º lugar`, l.escore === null ? "sem atividade medida" : `escore ${l.escore.toLocaleString("pt-BR")}`, l.faixa].filter(Boolean).join(" · "),
    ...(l.bonus === null ? {} : { valor: l.bonus }), href,
  })), MAX, undefined, ["pessoa", "pessoas"]));
  if (!listas.length) return { encontrado: false, mensagem: `Nenhuma pessoa medida em ${rotulo}.`, periodo: rotulo, href };
  return { periodo: rotulo, listas };
}

/* ───────── o registro ───────── */

export const FERRAMENTAS_NUMEROS: Ferramenta[] = [
  {
    nome: "saldo_bancos", descricao: "Saldo de hoje de cada conta financeira (banco e caixa) e o total. 'Quanto tem no banco', 'saldo em caixa'.",
    entrada: z.object({}).strict(), schema: objeto({}), exige: [["financeiro", "visualizar"]], mostraValores: true,
    executar: (_i, ctx) => saldoBancos(ctx),
  },
  {
    nome: "baixas_periodo",
    descricao: "O que de fato entrou (recebido) ou saiu (pago) no período, pela data da baixa. `quem`: cliente ou fornecedor. Sem período: o mês. "
      + "O que ainda vai entrar ou sair é contas_receber e contas_pagar.",
    entrada: entradaBaixas, schema: objeto({ lado: { type: "string", enum: ["recebido", "pago"] }, quem: { type: "string" }, ...schemaPeriodo }, ["lado"]),
    exige: [], exigeUma: [["financeiro", "contasReceber"], ["financeiro", "visualizar"]], mostraValores: true,
    executar: baixasPeriodo,
  },
  {
    nome: "gastos_categoria", descricao: "Gastos por categoria no período (combustível, folha, material) e o total. `categoria`: só uma. Sem período: o mês.",
    entrada: entradaGastos, schema: objeto({ categoria: { type: "string" }, ...schemaPeriodo }), exige: [["financeiro", "fluxoCaixa"]], mostraValores: true,
    executar: gastosCategoria,
  },
  {
    nome: "resultado_mes",
    descricao: "Lucro ou prejuízo da empresa no mês ou no ano: a DRE (base competencia, padrão) ou a Visão de caixa (base caixa). Sem mes nem ano: o mês atual. Diga o critério na resposta.",
    entrada: entradaResultado, schema: objeto({ mes: { type: "string", description: "AAAA-MM" }, ano: { type: "string", description: "AAAA" }, base: { type: "string", enum: ["competencia", "caixa"] } }),
    exige: [["financeiro", "fluxoCaixa"]], mostraValores: true,
    executar: resultadoMes,
  },
  {
    nome: "margem", descricao: "Receita, custo, lucro e margem por OS, obra ou contrato. `busca`: número da OS ou do contrato, ou nome do cliente. `ordem`: maior_lucro ou menor_margem. Sem período: o ano.",
    entrada: entradaMargem,
    schema: objeto({ visao: { type: "string", enum: ["os", "obra", "contrato"] }, busca: { type: "string" }, ordem: { type: "string", enum: ["maior_lucro", "menor_margem"] }, ...schemaPeriodo }, ["visao"]),
    exige: [["financeiro", "fluxoCaixa"]], mostraValores: true,
    executar: margem,
  },
  {
    nome: "resultado_obra", descricao: "Uma obra, pelo número, título ou cliente: valor, custo previsto e realizado, lucro, margem, faturado e recebido. 'Quanto deu de lucro a obra X'.",
    entrada: entradaObra, schema: objeto({ obra: { type: "string" } }, ["obra"]), exige: [["projetos", "visualizar"]], mostraValores: true,
    executar: resultadoObra,
  },
  {
    nome: "vendas", descricao: "Vendas do período: por cliente (os que mais compram), por vendedor, serviços prestados ou produtos vendidos; sem_comprar: clientes há mais de 90 dias sem compra. Sem período: o ano.",
    entrada: entradaVendas, schema: objeto({ visao: { type: "string", enum: [...VISOES_VENDA] }, ...schemaPeriodo }, ["visao"]), exige: [["financeiro", "contasReceber"]], mostraValores: true,
    executar: vendas,
  },
  {
    nome: "situacao_orcamentos", descricao: "Orçamentos criados no período por situação, com quantidade, valor e taxa de aprovação. `etapa`: só uma, com a lista. `vendedor`: o nome, ou \"eu\" (\"meus orçamentos\"). Sem período: o ano.",
    entrada: entradaOrcamentos, schema: objeto({ etapa: { type: "string", enum: [...NOMES_ETAPA] }, vendedor: { type: "string" }, ...schemaPeriodo }), exige: [["orcamentos", "visualizar"]], mostraValores: true,
    executar: situacaoOrcamentos,
  },
  {
    nome: "a_faturar", descricao: "OS concluídas ainda sem fatura: quantas, o valor somado e quais.",
    entrada: z.object({}).strict(), schema: objeto({}), exige: [["ordens", "visualizar"], ["financeiro", "medicoes"]], mostraValores: true,
    executar: (_i, ctx) => aFaturar(ctx),
  },
  {
    nome: "notas_fiscais", descricao: "Notas fiscais de serviço no período por situação (emitidas, com falha, em transmissão, canceladas, a emitir), com valor. Sem período: o mês.",
    entrada: entradaNotas, schema: objeto({ situacao: { type: "string", enum: [...SIT_NOTA] }, ...schemaPeriodo }), exige: [["financeiro", "fiscal"]], mostraValores: true,
    executar: notasFiscais,
  },
  {
    nome: "comissoes_mes", descricao: "Comissões da equipe no mês (AAAA-MM; padrão o atual), por pessoa, com o total.",
    entrada: entradaComissoes, schema: objeto({ mes: { type: "string", description: "AAAA-MM" } }), exige: [["desempenho", "gerenciar"]], mostraValores: true,
    executar: comissoesMes,
  },
  {
    nome: "desempenho_equipe", descricao: "Posição e escore de cada colaborador no Desempenho do mês (AAAA-MM; padrão o atual). 'Quem rendeu mais'.",
    entrada: entradaComissoes, schema: objeto({ mes: { type: "string", description: "AAAA-MM" } }), exige: [["desempenho", "visualizar"]],
    executar: desempenhoEquipe,
  },
];
