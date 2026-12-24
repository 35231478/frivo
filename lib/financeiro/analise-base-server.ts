/**
 * Os valores das análises por categoria e por centro de custo no servidor (regras em analise-base.ts), só da empresa. A
 * Análise por categorias, o Gráfico por categoria, a Análise por centros de custo e os Lançamentos por categoria e centro
 * leem daqui: a mesma data ("Filtrar período por") e as mesmas pílulas dão o mesmo número nos quatro.
 */
import { prisma } from "@/lib/prisma";
import { hojeBR } from "@/lib/periodo";
import { um, type ParamsUrl } from "@/lib/listagem";
import type { Db } from "@/lib/financeiro/movimentos-server";
import { CONTA_EM_BRANCO } from "@/lib/financeiro/extrato";
import { temRateio } from "@/lib/financeiro/rateio";
import { movimentosCompetencia, movimentosDoCaixa } from "@/lib/financeiro/dre-centros-server";
import { categoriasDeRetencao } from "@/lib/financeiro/relatorio-retencoes";
import { categoriasDePerda } from "@/lib/financeiro/perdas-dre";
import { classificacaoDasContas, nomesDasPilulas, parcelasDaRelacao, parcelasPorData } from "@/lib/financeiro/relacao-contas-server";
import { partesDaParcela, situacaoDaParte, type RegistroBase } from "@/lib/financeiro/analise-base";
import { filtrarPelasPilulas, PILULAS_PARCELAS, type Classificado, type PilulaParcela } from "@/lib/financeiro/pilulas-parcelas";
import { folhaOculta } from "@/lib/financeiro/sigilo-folha-server";
import { ROTULO_FOLHA } from "@/lib/financeiro/sigilo-folha";
import type { ParcelaRelacao } from "@/lib/financeiro/relacao-contas";
import type { Base } from "@/lib/relatorios/fontes";
import { baseDaUrl } from "@/lib/relatorios/modelos";
import { marcadosDaUrl, SEM, type FiltroMontado } from "@/lib/relatorios/montador";
import type { MovimentoComOrigem } from "@/lib/financeiro/centros-lancamentos";

export interface AnaliseDaBase {
  base: Base;
  registros: RegistroBase[];
  filtros: FiltroMontado[];
  /** Quantas contas entraram divididas pelo rateio */
  comRateio: number;
}

/** O endereço antigo (Previsto ou Realizado, a lista de contas) continua valendo: vira a data e a pílula Conta */
export function baseDaAnalise(sp: ParamsUrl, padrao: Base): Base {
  return baseDaUrl(um(sp.base), um(sp.lado) === "previsto" ? "vencimento" : padrao);
}
export function marcadosDaAnalise(sp: ParamsUrl): Record<string, string[]> {
  const m = marcadosDaUrl(Object.fromEntries(Object.entries(sp).map(([k, v]) => [k, um(v)])));
  const contas = um(sp.contas)?.split(",").filter(Boolean).map((c) => (c === CONTA_EM_BRANCO ? SEM : c));
  if (contas?.length && !m.conta) m.conta = contas;
  return m;
}

/**
 * As pílulas de um relatório de contas a receber já lidas (Inadimplentes e Retenções na fonte): as opções e, para cada
 * conta que passa, a parte marcada de um valor em reais (a conta sem rateio, o valor inteiro).
 */
export async function pilulasDasContas(empresaId: string, ids: readonly string[], marcados: Record<string, string[]>, quais: readonly PilulaParcela[] = PILULAS_PARCELAS) {
  const [contas, nomes] = await Promise.all([classificacaoDasContas(empresaId, "receber", ids), nomesDasPilulas(empresaId)]);
  type R = Classificado & { id: string; parte: (v: number, antes?: number) => number };
  const todas: R[] = [...contas].map(([id, c]) => ({ id, origem: c.origem, categorias: c.categorias, centros: c.centros, rateio: c.rateio, conta: c.conta, pessoa: c.pessoa, nomePessoa: c.nome, parte: (v) => v }));
  const { registros, filtros } = filtrarPelasPilulas(todas, marcados, nomes, (r, parte) => ({ ...r, parte }), { quais });
  return { filtros, partes: new Map(registros.map((r) => [r.id, r.parte])) };
}

/** A parte de uma parcela como registro; `comValor`: a parte soma nas receitas e despesas (a base Vencimento) */
function daParcela(p: ParcelaRelacao, hoje: string, comValor: boolean): RegistroBase[] {
  const valorConta = (p.aberto + p.baixado + p.perda) / 100;
  return partesDaParcela(p).map((x) => ({
    m: {
      tipo: p.lado === "pagar" ? "SAIDA" : "ENTRADA", dia: p.data, valor: comValor ? (x.aberto + x.baixado + x.perda) / 100 : 0,
      categoriaId: x.categoria, categoria: x.categoria ? null : p.categoriaTexto ?? null, centroCustoId: x.centro,
      origem: { lista: p.lado, contaId: p.id, numero: "", descricao: p.descricao, nome: p.nome === "—" ? "" : p.nome, href: p.href, valorConta },
    },
    situacao: situacaoDaParte(p, x, hoje),
    origem: p.origem, conta: p.conta, pessoa: p.pessoa, nomePessoa: p.nome, categorias: x.categoria ? [x.categoria] : [], centros: x.centro ? [x.centro] : [],
  }));
}

/** Os movimentos da DRE ou da Visão de caixa, com a origem, a conta e a pessoa de cada um */
async function dosMovimentos(empresaId: string, movimentos: readonly MovimentoComOrigem[], folha: ReadonlySet<string>): Promise<RegistroBase[]> {
  const ids = (lista: "receber" | "pagar") => [...new Set(movimentos.flatMap((m) => (m.origem?.lista === lista && m.origem.contaId ? [m.origem.contaId] : [])))];
  const [receber, pagar] = await Promise.all([classificacaoDasContas(empresaId, "receber", ids("receber")), classificacaoDasContas(empresaId, "pagar", ids("pagar"))]);
  return movimentos.map((m) => {
    const o = m.origem, c = o ? (o.lista === "receber" ? receber : pagar).get(o.contaId) : undefined;
    // Sem a permissão da folha, a pílula não mostra o colaborador
    const quem: Classificado = o?.lista === "pagar" && folha.has(o.contaId) ? { pessoa: "folha", nomePessoa: ROTULO_FOLHA } : { origem: c?.origem, pessoa: c?.pessoa, nomePessoa: c?.nome };
    return { m, ...quem, conta: o?.conta !== undefined ? o.conta : c?.conta, categorias: m.categoriaId ? [m.categoriaId] : [], centros: m.centroCustoId ? [m.centroCustoId] : [] };
  });
}

/** Os registros do período pela data escolhida, já com as pílulas. `comSituacao`: também o em aberto, o vencido e o baixado */
export async function analiseDaBase(
  empresaId: string, p: { base: Base; dias: { de: string; ate: string }; marcados: Record<string, string[]>; semFolha?: boolean; comSituacao?: boolean }, agora: Date = new Date(), db: Db = prisma,
): Promise<AnaliseDaBase> {
  const { base, dias, semFolha } = p, hoje = hojeBR(agora), lados = ["receber", "pagar"] as const;
  const [parcelas, movimentos, nomes, folha] = await Promise.all([
    base !== "vencimento" && !p.comSituacao ? [] : base === "baixa"
      ? parcelasDaRelacao(empresaId, { mes: hoje.slice(0, 7), dias, filtro: "baixa", lados: [...lados] }, agora, semFolha)
      : parcelasPorData(empresaId, { dias, filtro: base, lados: [...lados], semFolha }),
    base === "competencia" ? movimentosCompetencia(empresaId, dias, agora, db) : base === "baixa" ? movimentosDoCaixa(empresaId, dias, agora, db) : null,
    nomesDasPilulas(empresaId),
    folhaOculta(empresaId, semFolha, db),
  ]);
  const categorias = new Map([...nomes.categorias, ...[...categoriasDeRetencao(), ...categoriasDePerda()].filter((c) => !c.grupo).map((c) => [c.id, c.nome] as const)]);
  const todos = [
    ...(movimentos ? await dosMovimentos(empresaId, movimentos.movimentos as MovimentoComOrigem[], folha) : []),
    ...parcelas.flatMap((x) => daParcela(x, hoje, !movimentos)),
  ];
  const { registros, filtros } = filtrarPelasPilulas(todos, p.marcados, { ...nomes, categorias }, (r) => r, { quais: PILULAS_PARCELAS });
  return { base, registros, filtros, comRateio: movimentos?.comRateio ?? parcelas.filter((x) => temRateio(x.rateio)).length };
}
