/**
 * O relatório DRE Gerencial e a Visão de caixa como a tela e o Exportar mostram: os movimentos do ano (os mesmos da DRE,
 * lib/financeiro/dre-server), com os filtros e a periodicidade de lib/financeiro/dre-filtros. Sempre só da empresa.
 */
import { prisma } from "@/lib/prisma";
import { anoBR } from "@/lib/fuso";
import { um, type ParamsUrl } from "@/lib/listagem";
import { montarDreColunas, type BaseDre, type CategoriaDre, type LinhaEstruturaDre, type ValoresDre } from "@/lib/financeiro/dre";
import { lerAnoDre, movimentosDoAno } from "@/lib/financeiro/dre-server";
import {
  colunaDoDia, colunasDoAno, filtrarMovimentosDre, filtrosDreDaUrl, movimentosDaCelula, opcoesDaDre, periodicidadeDaUrl, porDaUrl,
  type ColunaPeriodo, type ParamsDre, type PilulaDre,
} from "@/lib/financeiro/dre-filtros";
import { hrefRelacaoContas, type OpcaoChip } from "@/lib/financeiro/relacao-contas";
import type { MovimentoComOrigem } from "@/lib/financeiro/centros-lancamentos";
import { categoriasDaEmpresa } from "@/lib/financeiro/fluxo-caixa-server";
import { dividirPelosRateios } from "@/lib/financeiro/dre-centros-server";
import { contasPorVencimento } from "@/lib/financeiro/origem-contas-server";
import { categoriasDeRetencao } from "@/lib/financeiro/relatorio-retencoes";
import { categoriasDePerda } from "@/lib/financeiro/perdas-dre";
import { categoriasDeEncargo } from "@/lib/financeiro/encargos-baixa";
import { gruposDreDaEmpresa } from "@/lib/financeiro/grupos-dre-server";
import { categoriasDosGruposDre, type GrupoDreProprio } from "@/lib/financeiro/grupos-dre";
import { folhaOculta } from "@/lib/financeiro/sigilo-folha-server";
import { juntarFolhaDosCentros } from "@/lib/financeiro/sigilo-folha";
import { montarLancamentosDoValor, type LancamentosDoValor } from "@/lib/relatorios/lancamentos-valor";
import { filtrosDaDreEmTexto } from "@/lib/financeiro/dre-exportar";
import type { CategoriaFinanceiraOpcao } from "@/lib/financeiro/categoria";
import type { Db } from "@/lib/financeiro/movimentos-server";

export interface OpcoesDre {
  /** Quem pede não tem a permissão Folha: a folha entra somada, sem o nome do colaborador */
  semFolha?: boolean;
}

export interface RelatorioDre {
  base: BaseDre;
  params: ParamsDre;
  colunas: ColunaPeriodo[];
  linhas: LinhaEstruturaDre[];
  receitaBruta: ValoresDre;
  quantidade: number;
  opcoes: Record<PilulaDre, OpcaoChip[]>;
  /** O plano da empresa e os grupos próprios (Linhas da DRE e Grupos da DRE) */
  categorias: CategoriaFinanceiraOpcao[];
  gruposDre: GrupoDreProprio[];
}

async function fonte(empresaId: string, base: BaseDre, sp: ParamsUrl, o: OpcoesDre, agora: Date, db: Db) {
  const params: ParamsDre = {
    ano: lerAnoDre(um(sp.ano), anoBR(agora)), periodicidade: periodicidadeDaUrl(um(sp.periodicidade)), por: porDaUrl(base, um(sp.filtro)), ...filtrosDreDaUrl(sp),
  };
  const { ano, por } = params;
  const [doAno, plano, centros, gruposDre, folha] = await Promise.all([
    por === "vencimento"
      ? contasPorVencimento(empresaId, { de: `${ano}-01-01`, ate: `${ano}-12-31` }, db).then(async (itens) => (await dividirPelosRateios(empresaId, itens, db)).movimentos)
      : movimentosDoAno(empresaId, por === "baixa" ? "caixa" : "competencia", ano, agora, db),
    categoriasDaEmpresa(empresaId, db),
    db.centroCusto.findMany({ where: { empresaId }, select: { id: true, nome: true }, orderBy: { nome: "asc" } }),
    gruposDreDaEmpresa(empresaId, db),
    folhaOculta(empresaId, o.semFolha, db),
  ]);
  const movimentos = juntarFolhaPorColuna(doAno as MovimentoComOrigem[], folha, params);
  // As retenções na fonte, as perdas e os encargos entram em grupos próprios
  const categorias: (CategoriaDre & { id: string; nome: string })[] = [...plano, ...categoriasDosGruposDre(gruposDre), ...categoriasDeRetencao(), ...categoriasDePerda(), ...categoriasDeEncargo()];
  return { params, plano, centros, gruposDre, categorias, movimentos, filtrados: filtrarMovimentosDre(movimentos, params, categorias) };
}

/** A folha somada dentro de cada coluna: somada no ano inteiro, cairia toda no último mês */
function juntarFolhaPorColuna(movimentos: MovimentoComOrigem[], folha: ReadonlySet<string>, p: ParamsDre): MovimentoComOrigem[] {
  if (!folha.size) return movimentos;
  const porMes = new Map<string, MovimentoComOrigem[]>();
  for (const m of movimentos) { const k = m.dia.slice(0, 7); if (!porMes.has(k)) porMes.set(k, []); porMes.get(k)!.push(m); }
  return [...porMes.values()].flatMap((ms) => juntarFolhaDosCentros(ms, folha)).filter((m) => m.dia.startsWith(`${p.ano}-`));
}

export async function relatorioDreDaEmpresa(empresaId: string, base: BaseDre, sp: ParamsUrl, o: OpcoesDre = {}, agora: Date = new Date(), db: Db = prisma): Promise<RelatorioDre> {
  const f = await fonte(empresaId, base, sp, o, agora, db);
  const { ano, periodicidade } = f.params;
  const todas = colunasDoAno(ano, periodicidade);
  // Só os períodos com movimento, e o total no fim
  const comMovimento = new Set(f.filtrados.flatMap((m) => colunaDoDia(m.dia, ano, periodicidade) ?? []));
  const indices = todas.map((_, i) => i).filter((i) => comMovimento.has(i));
  const posicao = new Map(indices.map((i, k) => [i, k]));
  const dre = montarDreColunas({
    colunas: indices.length, movimentos: f.filtrados, categorias: f.categorias,
    coluna: (m) => posicao.get(colunaDoDia(m.dia, ano, periodicidade) ?? -1) ?? null,
  });
  return {
    base, params: f.params, colunas: indices.map((i) => todas[i]), ...dre,
    opcoes: opcoesDaDre(f.movimentos, f.categorias, f.centros), categorias: f.plano, gruposDre: f.gruposDre,
  };
}

/** Os lançamentos que formam a célula: `linha` (o id da linha) e o período, pelo primeiro dia dele ("total" = o ano) */
export async function lancamentosDaCelulaDre(
  empresaId: string, base: BaseDre, sp: ParamsUrl, celula: { linha: string; periodo: string }, o: OpcoesDre = {}, agora: Date = new Date(), db: Db = prisma,
): Promise<LancamentosDoValor | null> {
  const f = await fonte(empresaId, base, sp, o, agora, db);
  const { ano, periodicidade } = f.params;
  const colunas = colunasDoAno(ano, periodicidade);
  const coluna = celula.periodo === "total" ? null : colunas.findIndex((c) => c.de === celula.periodo);
  if (coluna === -1) return null;
  const dre = montarDreColunas({ colunas: 1, movimentos: f.filtrados, categorias: f.categorias, coluna: () => 0 });
  const titulo = rotuloDaLinha(dre.linhas, celula.linha);
  if (!titulo) return null;
  const movimentos = movimentosDaCelula(f.filtrados, f.categorias, { linha: celula.linha, coluna, ano, periodicidade });
  const { linhas, total } = montarLancamentosDoValor(movimentos, { categorias: f.categorias, centros: f.centros });
  const dias = coluna === null ? { de: `${ano}-01-01`, ate: `${ano}-12-31` } : colunas[coluna];
  return {
    titulo, periodo: coluna === null ? `Total ${ano}` : colunas[coluna].rotulo, total, linhas,
    filtros: filtrosDaDreEmTexto(base, f.params, opcoesDaDre(f.movimentos, f.categorias, f.centros)).slice(1),
    links: linksDaCelula(base, f.params, dias),
  };
}

function rotuloDaLinha(linhas: LinhaEstruturaDre[], id: string): string | null {
  for (const l of linhas) {
    if (l.tipo === "resultado") { if (l.id === id) return l.rotulo; continue; }
    if (l.secao.id === id) return l.secao.rotulo;
    for (const g of l.secao.grupos) {
      if (g.id === id) return g.rotulo;
      const c = g.categorias.find((x) => x.id === id);
      if (c) return `${g.rotulo} › ${c.rotulo}`;
    }
  }
  return null;
}

/** Por baixa, o Extrato do período; nas outras datas, a Relação de contas do mês */
function linksDaCelula(base: BaseDre, p: ParamsDre, dias: { de: string; ate: string }): LancamentosDoValor["links"] {
  if (p.por === "baixa") return [{ rotulo: "Extrato do período", href: `/financeiro/extrato?${new URLSearchParams({ de: dias.de, ate: dias.ate })}` }];
  if (dias.de.slice(0, 7) !== dias.ate.slice(0, 7)) return base === "competencia" && p.por === "competencia"
    ? [{ rotulo: "Visão de competência do período", href: `/financeiro/competencia?${new URLSearchParams({ de: dias.de, ate: dias.ate })}` }] : [];
  return [{ rotulo: "Relação de contas do mês", href: hrefRelacaoContas({ mes: dias.de.slice(0, 7), filtro: p.por, centros: p.centros }) }];
}
