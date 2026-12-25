/**
 * O relatório DRE Gerencial e a Visão de caixa como a tela e o Exportar mostram: os movimentos do ano (os mesmos da DRE,
 * lib/financeiro/dre-server), com os filtros e a periodicidade de lib/financeiro/dre-filtros. Sempre só da empresa.
 */
import { prisma } from "@/lib/prisma";
import { anoBR } from "@/lib/fuso";
import { um, type ParamsUrl } from "@/lib/listagem";
import { gruposDaEstrutura, montarDreColunas, type BaseDre, type LinhaEstruturaDre, type ValoresDre, rotuloDaLinhaDre } from "@/lib/financeiro/dre";
import { lerAnoDre, movimentosDaDre, movimentosDoAno } from "@/lib/financeiro/dre-server";
import {
  colunaDoDia, colunasDoAno, filtrarMovimentosDre, filtrosDreDaUrl, mesDreDaUrl, movimentosDaCelula, opcoesDaDre, ordensDreDaUrl, periodicidadeDaUrl, porDaUrl,
  type ColunaPeriodo, type OpcoesFiltroDre, type ParamsDre,
} from "@/lib/financeiro/dre-filtros";
import { diasDoMes, hrefRelacaoContas, mesMais, rotuloMes } from "@/lib/financeiro/relacao-contas";
import type { MovimentoComOrigem } from "@/lib/financeiro/centros-lancamentos";
import { categoriasDaEmpresa } from "@/lib/financeiro/fluxo-caixa-server";
import { dividirPelosRateios } from "@/lib/financeiro/dre-centros-server";
import { contasPorVencimento } from "@/lib/financeiro/origem-contas-server";
import { estruturaDaDre } from "@/lib/financeiro/dre-config-server";
import { folhaOculta } from "@/lib/financeiro/sigilo-folha-server";
import { juntarFolhaDosCentros } from "@/lib/financeiro/sigilo-folha";
import { montarLancamentosDoValor, type LancamentosDoValor } from "@/lib/relatorios/lancamentos-valor";
import { filtrosDaDreEmTexto } from "@/lib/financeiro/dre-exportar";
import type { Db } from "@/lib/financeiro/movimentos-server";
import { comCodigoNoNome } from "@/lib/financeiro/centros-custo";
import { centrosDaEmpresa } from "@/lib/financeiro/centros-custo-server";

export interface OpcoesDre {
  /** Quem pede não tem a permissão Folha: a folha entra somada, sem o nome do colaborador */
  semFolha?: boolean;
}

export interface RelatorioDre {
  base: BaseDre;
  /** Na DRE do ano, o total de cada linha no ano anterior, com os mesmos filtros (a análise horizontal do Total) */
  anoAnterior?: Record<string, number>;
  params: ParamsDre;
  colunas: ColunaPeriodo[];
  linhas: LinhaEstruturaDre[];
  receitaBruta: ValoresDre;
  quantidade: number;
  opcoes: OpcoesFiltroDre;
  /** Na DRE de um mês, o valor de cada linha no mês anterior (a análise horizontal); sem lançamento lá, a linha não está */
  anterior?: Record<string, number>;
}

const doAnoInteiro = (ano: number) => ({ de: `${ano}-01-01`, ate: `${ano}-12-31` });
/** Os movimentos dos dias, pela data que vale, com a folha somada para quem não a vê */
async function movimentosDosDias(empresaId: string, por: ParamsDre["por"], dias: { de: string; ate: string }, folha: ReadonlySet<string>, agora: Date, db: Db): Promise<MovimentoComOrigem[]> {
  const movimentos = por === "vencimento"
    ? (await dividirPelosRateios(empresaId, await contasPorVencimento(empresaId, dias, db), db)).movimentos
    : await movimentosDaDre(empresaId, por === "baixa" ? "caixa" : "competencia", dias, agora, db);
  return juntarFolhaPorColuna(movimentos as MovimentoComOrigem[], folha, dias);
}

async function fonte(empresaId: string, base: BaseDre, sp: ParamsUrl, o: OpcoesDre, agora: Date, db: Db) {
  const mes = mesDreDaUrl(base, um(sp.mes));
  const params: ParamsDre = {
    ano: mes ? Number(mes.slice(0, 4)) : lerAnoDre(um(sp.ano), anoBR(agora)), mes, periodicidade: mes ? "mensal" : periodicidadeDaUrl(um(sp.periodicidade)),
    por: porDaUrl(base, um(sp.filtro)), ...filtrosDreDaUrl(sp), ...ordensDreDaUrl(sp),
  };
  if (mes) params.meses = null;
  const oculta = folhaOculta(empresaId, o.semFolha, db);
  const [movimentos, estrutura, centros] = await Promise.all([
    oculta.then((folha) => movimentosDosDias(empresaId, params.por, mes ? diasDoMes(mes) : doAnoInteiro(params.ano), folha, agora, db)),
    categoriasDaEmpresa(empresaId, db).then((plano) => estruturaDaDre(empresaId, base, plano, db)),
    centrosDaEmpresa(empresaId, db).then(comCodigoNoNome),
  ]);
  const { itens, categorias, doPlano } = estrutura;
  // Como no Conta Azul, o grupo sem valor aparece zerado. Com a escolha de categorias ou de grupos, só o que foi escolhido
  const vazios = base === "competencia" && !params.categorias
    ? gruposDaEstrutura(doPlano, itens).filter((g) => !params.grupos || params.grupos.includes(g.grupo.id)) : [];
  return { params, centros, itens, categorias, vazios, folha: await oculta, movimentos, filtrados: filtrarMovimentosDre(movimentos, params, categorias, itens) };
}

/**
 * O total de cada linha no ano anterior. O ano que ainda corre compara com os mesmos meses (até o último mês com
 * lançamento, em toda periodicidade: pelo fim da coluna, a Anual comparava dois meses com doze): janeiro contra janeiro, não contra o ano inteiro. O ano encerrado compara com o ano inteiro.
 */
function totaisDoAnoAnterior(f: Awaited<ReturnType<typeof fonte>>, ateMes: string): Record<string, number> {
  const { linhas } = montarDreColunas({
    colunas: 1, movimentos: f.filtrados.filter((m) => m.dia.slice(5, 7) <= ateMes), categorias: f.categorias, itens: f.itens, coluna: () => 0,
  });
  return Object.fromEntries(linhas.flatMap((l) => (l.tipo === "resultado" ? [l] : [l.secao, ...l.secao.grupos.flatMap((g) => [g, ...g.categorias])])).map((l) => [l.id, l.valores[0]]));
}

/** A folha somada dentro de cada coluna: somada no ano inteiro, cairia toda no último mês */
function juntarFolhaPorColuna(movimentos: MovimentoComOrigem[], folha: ReadonlySet<string>, dias: { de: string; ate: string }): MovimentoComOrigem[] {
  if (!folha.size) return movimentos;
  const porMes = new Map<string, MovimentoComOrigem[]>();
  for (const m of movimentos) { const k = m.dia.slice(0, 7); if (!porMes.has(k)) porMes.set(k, []); porMes.get(k)!.push(m); }
  return [...porMes.values()].flatMap((ms) => juntarFolhaDosCentros(ms, folha)).filter((m) => m.dia >= dias.de && m.dia <= dias.ate);
}

export async function relatorioDreDaEmpresa(empresaId: string, base: BaseDre, sp: ParamsUrl, o: OpcoesDre = {}, agora: Date = new Date(), db: Db = prisma): Promise<RelatorioDre> {
  const [f, la] = await Promise.all([
    fonte(empresaId, base, sp, o, agora, db),
    mesDreDaUrl(base, um(sp.mes)) ? null : fonte(empresaId, base, { ...sp, ano: String(lerAnoDre(um(sp.ano), anoBR(agora)) - 1) }, o, agora, db),
  ]);
  const { ano, mes, periodicidade } = f.params;
  const todas = colunasDoAno(ano, periodicidade);
  // O mês pedido ou, no ano, só os períodos com movimento; o total no fim
  const comMovimento = new Set(f.filtrados.flatMap((m) => colunaDoDia(m.dia, ano, periodicidade) ?? []));
  const indices = todas.map((_, i) => i).filter((i) => (mes ? todas[i].de.startsWith(mes) : comMovimento.has(i)));
  if (f.params.ordemMes === "za") indices.reverse();
  const ultimoMes = f.filtrados.reduce((ate, m) => (colunaDoDia(m.dia, ano, periodicidade) != null && m.dia.slice(5, 7) > ate ? m.dia.slice(5, 7) : ate), "00");
  const posicao = new Map(indices.map((i, k) => [i, k]));
  const montar = (movimentos: MovimentoComOrigem[]) => montarDreColunas({
    colunas: indices.length, movimentos, categorias: f.categorias, itens: f.itens, vazios: f.vazios,
    coluna: (m) => posicao.get(colunaDoDia(m.dia, ano, periodicidade) ?? -1) ?? null,
  });
  const dre = montar(f.filtrados);
  const { linhas, categorias } = f.params;
  if (linhas || categorias) {
    // A análise vertical continua sobre a receita bruta do período, mesmo com ela fora da tabela
    dre.receitaBruta = montar(filtrarMovimentosDre(f.movimentos, { ...f.params, linhas: null, categorias: null }, f.categorias, f.itens)).receitaBruta;
  }
  if (linhas) dre.linhas = dre.linhas.filter((l) => l.tipo === "resultado" || linhas.includes(l.secao.secao));
  if (f.params.ordemLinha === "za") dre.linhas.reverse();
  if (f.params.ordemCategoria === "valor") {
    for (const l of dre.linhas) if (l.tipo === "secao") for (const g of l.secao.grupos) g.categorias.sort((a, b) => Math.abs(b.valores.at(-1)!) - Math.abs(a.valores.at(-1)!));
  }
  return {
    base, params: f.params, colunas: indices.map((i) => todas[i]), ...dre, ...(mes && { anterior: await valoresDoMesAnterior(empresaId, mes, f, agora, db) }),
    opcoes: opcoesDaDre(f.movimentos, f.categorias, f.centros, f.itens, f.params),
    ...(la && { anoAnterior: totaisDoAnoAnterior(la, ano < anoBR(agora) ? "12" : ultimoMes) }),
  };
}

/** O valor de cada linha no mês anterior, com os mesmos filtros */
async function valoresDoMesAnterior(empresaId: string, mes: string, f: Awaited<ReturnType<typeof fonte>>, agora: Date, db: Db): Promise<Record<string, number>> {
  const movimentos = await movimentosDosDias(empresaId, f.params.por, diasDoMes(mesMais(mes, -1)), f.folha, agora, db);
  const { linhas } = montarDreColunas({
    colunas: 1, movimentos: filtrarMovimentosDre(movimentos, f.params, f.categorias, f.itens), categorias: f.categorias, itens: f.itens, coluna: () => 0,
  });
  return Object.fromEntries(linhas.flatMap((l) => (l.tipo === "resultado" ? [l] : [l.secao, ...l.secao.grupos.flatMap((g) => [g, ...g.categorias])])).map((l) => [l.id, l.valores[0]]));
}

/** Os lançamentos que formam a célula: `linha` (o id da linha) e o período, pelo primeiro dia dele ("total" = o ano) */
export async function lancamentosDaCelulaDre(
  empresaId: string, base: BaseDre, sp: ParamsUrl, celula: { linha: string; periodo: string }, o: OpcoesDre = {}, agora: Date = new Date(), db: Db = prisma,
): Promise<LancamentosDoValor | null> {
  const f = await fonte(empresaId, base, sp, o, agora, db);
  const { ano, mes, periodicidade } = f.params;
  const colunas = colunasDoAno(ano, periodicidade);
  const coluna = celula.periodo === "total" ? null : colunas.findIndex((c) => c.de === celula.periodo);
  if (coluna === -1) return null;
  const dre = montarDreColunas({ colunas: 1, movimentos: f.filtrados, categorias: f.categorias, itens: f.itens, vazios: f.vazios, coluna: () => 0 });
  const titulo = rotuloDaLinhaDre(dre.linhas, celula.linha);
  if (!titulo) return null;
  const movimentos = movimentosDaCelula(f.filtrados, f.categorias, { linha: celula.linha, coluna, ano, periodicidade, itens: f.itens });
  const { linhas, total } = montarLancamentosDoValor(movimentos, { categorias: f.categorias, centros: f.centros });
  const dias = coluna !== null ? colunas[coluna] : mes ? diasDoMes(mes) : doAnoInteiro(ano);
  return {
    titulo, periodo: coluna !== null ? colunas[coluna].rotulo : mes ? rotuloMes(mes) : `Total ${ano}`, total, linhas,
    filtros: filtrosDaDreEmTexto(base, f.params, opcoesDaDre(f.movimentos, f.categorias, f.centros, f.itens, f.params)).slice(1),
    links: linksDaCelula(base, f.params, dias),
  };
}

/** Por baixa, o Extrato do período; nas outras datas, a Relação de contas do mês */
function linksDaCelula(base: BaseDre, p: ParamsDre, dias: { de: string; ate: string }): LancamentosDoValor["links"] {
  if (p.por === "baixa") return [{ rotulo: "Extrato do período", href: `/financeiro/extrato?${new URLSearchParams({ de: dias.de, ate: dias.ate })}` }];
  if (dias.de.slice(0, 7) !== dias.ate.slice(0, 7)) return base === "competencia" && p.por === "competencia"
    ? [{ rotulo: "Visão de competência do período", href: `/financeiro/competencia?${new URLSearchParams({ de: dias.de, ate: dias.ate })}` }] : [];
  return [{ rotulo: "Relação de contas do mês", href: hrefRelacaoContas({ mes: dias.de.slice(0, 7), filtro: p.por, centros: p.centros }) }];
}
