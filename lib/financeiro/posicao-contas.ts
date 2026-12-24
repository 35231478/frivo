/**
 * Posição de contas por cliente/fornecedor (Relatórios › Análise financeira; Frente E, item 6): quanto cada cliente
 * deve e já pagou, ou quanto a empresa deve e já pagou a cada fornecedor, nas contas com vencimento no período.
 *
 * As parcelas são as mesmas da Relação de contas a receber/pagar (relacao-contas-server, parcelasDaPosicao): fora a
 * conta cancelada, a excluída e o lançamento parcelado do receber. O em aberto se divide pelo vencimento e por hoje
 * (valoresDaParcela da Relação): vencido antes de hoje, a vencer de hoje em diante (e a conta sem vencimento).
 * Regras puras; o servidor em posicao-contas-server.ts.
 */
import { compararTexto } from "@/lib/ordem-texto";
import { valoresDaParcela, type Lado, type ParcelaRelacao } from "@/lib/financeiro/relacao-contas";
import type { Base } from "@/lib/relatorios/fontes";
import { ROTULO_BASE } from "@/lib/relatorios/modelos";
import type { RelatorioTabela } from "@/lib/relatorios/tabela";

export const TITULO_POSICAO = "Posição de contas por cliente/fornecedor";
export const SUB_POSICAO = "Quanto cada cliente ou fornecedor tem em aberto, vencido e a vencer, e o que já foi baixado.";
export const URL_POSICAO = "/financeiro/relatorios/posicao-contas";
export const API_POSICAO = "/api/financeiro/relatorios/posicao-contas";
export const AJUDA_POSICAO =
  "As contas com vencimento no período (todo o período: todas). Vencido: o em aberto das parcelas que venceram antes de hoje. A vencer: as de hoje em diante e as sem vencimento. Baixado: o que entrou ou saiu, com juros e multa, menos desconto e tarifa. Contas canceladas não entram.";

export const LADOS_POSICAO = ["receber", "pagar"] as const satisfies readonly Lado[];
export type LadoPosicao = (typeof LADOS_POSICAO)[number];
export const ROTULO_LADO_POSICAO: Record<LadoPosicao, string> = { receber: "Clientes", pagar: "Fornecedores" };
const PESSOA: Record<LadoPosicao, string> = { receber: "Cliente", pagar: "Fornecedor" };
const SEM_PESSOA: Record<LadoPosicao, string> = { receber: "Sem cliente", pagar: "Sem fornecedor" };
const BAIXADO: Record<LadoPosicao, string> = { receber: "Recebido", pagar: "Pago" };
export const rotuloPessoa = (l: LadoPosicao) => PESSOA[l];
export const rotuloBaixado = (l: LadoPosicao) => BAIXADO[l];

/** O recebido líquido (o que entrou na conta) ou bruto (antes da tarifa do banco). O pagar não tem tarifa */
export const VALORES_POSICAO = ["liquido", "bruto"] as const;
export type ValorPosicao = (typeof VALORES_POSICAO)[number];
export const ROTULO_VALOR_POSICAO: Record<ValorPosicao, string> = { liquido: "Valor líquido", bruto: "Valor bruto" };
export const AJUDA_VALOR_POSICAO = "O líquido é o que entrou na conta. O bruto soma a tarifa que o banco descontou.";
export const valorPosicaoDaUrl = (v: string | null | undefined): ValorPosicao => (v === "bruto" ? "bruto" : "liquido");

/** O lado da URL dentro dos que a pessoa vê (o primeiro deles quando falta ou não pode) */
export function ladoPosicaoDaUrl(v: string | null | undefined, permitidos: readonly LadoPosicao[]): LadoPosicao {
  return permitidos.includes(v as LadoPosicao) ? (v as LadoPosicao) : permitidos[0];
}

export interface ValoresPosicao {
  /** As parcelas no período */
  contas: number;
  /** As parcelas com saldo em aberto */
  emAbertoQtd: number;
  vencido: number;
  aVencer: number;
  emAberto: number;
  baixado: number;
  /** Só no receber: o saldo dado como perdido */
  perda: number;
}

export interface LinhaPosicao extends ValoresPosicao {
  chave: string;
  nome: string;
  /** Os dias de atraso da parcela vencida mais antiga em aberto (null = nada vencido) */
  maiorAtraso: number | null;
  /** O próximo vencimento em aberto, de hoje em diante (AAAA-MM-DD) */
  proximo: string | null;
}

export interface PosicaoContas {
  lado: LadoPosicao;
  linhas: LinhaPosicao[];
  total: ValoresPosicao;
}

const zerado = (): ValoresPosicao => ({ contas: 0, emAbertoQtd: 0, vencido: 0, aVencer: 0, emAberto: 0, baixado: 0, perda: 0 });
const reais = (c: number) => Math.round(c) / 100;
const semAcento = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const DIA = 86_400_000;
const diasEntre = (de: string, ate: string) => Math.round((Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / DIA);

/**
 * Agrupa as parcelas de um lado por cliente ou fornecedor (centavos inteiros na soma; reais na saída). Quem mais tem em
 * aberto primeiro, depois o nome; "Sem cliente"/"Sem fornecedor" no fim. `busca` filtra pelo nome, sem acento.
 */
export function montarPosicao(o: { parcelas: readonly Pick<ParcelaRelacao, "lado" | "nome" | "pessoa" | "vencimento" | "aberto" | "baixado" | "perda" | "tarifa">[]; lado: LadoPosicao; hoje: string; busca?: string | null; valor?: ValorPosicao }): PosicaoContas {
  const grupos = new Map<string, { nome: string; v: ValoresPosicao; maisAntigo: string | null; proximo: string | null }>();
  const busca = semAcento(o.busca?.trim() ?? "");
  for (const p of o.parcelas) {
    if (p.lado !== o.lado) continue;
    const semPessoa = !p.pessoa;
    const nome = semPessoa ? SEM_PESSOA[o.lado] : p.nome;
    if (busca && !semAcento(nome).includes(busca)) continue;
    const chave = p.pessoa ?? "";
    const g = grupos.get(chave) ?? { nome, v: zerado(), maisAntigo: null, proximo: null };
    // O sinal da Relação (pagar negativo) não interessa aqui: cada lado é um relatório
    const val = valoresDaParcela(p, o.hoje);
    const vencido = Math.abs(val.vencido), aVencer = Math.abs(val.aVencer) + Math.abs(val.vencendoHoje);
    g.v.contas += 1;
    if (p.aberto > 0) g.v.emAbertoQtd += 1;
    g.v.vencido += vencido;
    g.v.aVencer += aVencer;
    g.v.emAberto += Math.abs(val.emAberto);
    g.v.baixado += Math.abs(val.baixado) + (o.valor === "bruto" ? p.tarifa ?? 0 : 0);
    g.v.perda += Math.abs(val.perda);
    if (vencido && p.vencimento && (!g.maisAntigo || p.vencimento < g.maisAntigo)) g.maisAntigo = p.vencimento;
    // O próximo vencimento é de hoje em diante (a previsão de contrato vencida fica a vencer, mas não é "próximo")
    if (aVencer && p.vencimento && p.vencimento >= o.hoje && (!g.proximo || p.vencimento < g.proximo)) g.proximo = p.vencimento;
    grupos.set(chave, g);
  }
  const total = zerado();
  const linhas: LinhaPosicao[] = [...grupos.entries()].map(([chave, g]) => {
    for (const k of Object.keys(total) as (keyof ValoresPosicao)[]) total[k] += g.v[k];
    return {
      chave, nome: g.nome,
      contas: g.v.contas, emAbertoQtd: g.v.emAbertoQtd,
      vencido: reais(g.v.vencido), aVencer: reais(g.v.aVencer), emAberto: reais(g.v.emAberto), baixado: reais(g.v.baixado), perda: reais(g.v.perda),
      maiorAtraso: g.maisAntigo ? diasEntre(g.maisAntigo, o.hoje) : null,
      proximo: g.proximo,
    };
  });
  linhas.sort((a, b) => Number(!a.chave) - Number(!b.chave) || b.emAberto - a.emAberto || compararTexto(a.nome, b.nome));
  return {
    lado: o.lado, linhas,
    total: { ...total, vencido: reais(total.vencido), aVencer: reais(total.aVencer), emAberto: reais(total.emAberto), baixado: reais(total.baixado), perda: reais(total.perda) },
  };
}

export interface ParamsPosicao { lado?: string | null; busca?: string | null; mes?: string | null; de?: string | null; ate?: string | null; periodo?: string | null; ref?: string | null; base?: Base | null; valor?: ValorPosicao | null; filtros?: Record<string, string | null> }

/** A tela ou, com `formato`, o Exportar (só o que difere do padrão vai na URL) */
export function hrefPosicao(p: ParamsPosicao = {}, formato?: string): string {
  const q = new URLSearchParams();
  if (formato) q.set("formato", formato);
  for (const k of ["lado", "busca", "mes", "de", "ate", "periodo", "ref"] as const) { const v = p[k]; if (v) q.set(k, v); }
  if (p.base && p.base !== "vencimento") q.set("base", p.base);
  if (p.valor === "bruto") q.set("valor", "bruto");
  for (const [k, v] of Object.entries(p.filtros ?? {})) if (v) q.set(k, v);
  const s = q.toString();
  return `${formato ? API_POSICAO : URL_POSICAO}${s ? `?${s}` : ""}`;
}

/** "posicao-clientes", "posicao-fornecedores-2026", "posicao-clientes-2026-03-01-a-2026-04-30" */
export function arquivoPosicao(lado: LadoPosicao, dias: { de: string | null; ate: string | null } | null | undefined, mes?: string | null): string {
  const base = `posicao-${ROTULO_LADO_POSICAO[lado].toLowerCase()}`;
  if (mes) return `${base}-${mes}`;
  if (dias?.de && dias?.ate) {
    if (dias.de.endsWith("-01-01") && dias.ate === `${dias.de.slice(0, 4)}-12-31`) return `${base}-${dias.de.slice(0, 4)}`;
    return `${base}-${dias.de}-a-${dias.ate}`;
  }
  return base;
}

export const dataCurta = (dia: string | null) => (dia ? `${dia.slice(8, 10)}/${dia.slice(5, 7)}/${dia.slice(0, 4)}` : null);

/** O Exportar: uma linha por cliente ou fornecedor e o total (no receber, a coluna da perda) */
export function tabelaPosicao(p: PosicaoContas, o: { rotuloPeriodo: string; busca?: string | null; arquivo: string; base?: Base; valor?: ValorPosicao; filtros?: string[] }): RelatorioTabela {
  const receber = p.lado === "receber";
  const linha = (nome: string, v: ValoresPosicao, extra?: { maiorAtraso: number | null; proximo: string | null }) => [
    nome, v.contas, v.vencido, v.aVencer, v.emAberto, v.baixado, ...(receber ? [v.perda] : []),
    extra ? extra.maiorAtraso : null, extra ? dataCurta(extra.proximo) : null,
  ];
  return {
    titulo: `${TITULO_POSICAO}: ${ROTULO_LADO_POSICAO[p.lado].toLowerCase()}`,
    filtros: [`${ROTULO_BASE[o.base ?? "vencimento"]}: ${o.rotuloPeriodo}`, ...(o.busca?.trim() ? [`${PESSOA[p.lado]}: ${o.busca.trim()}`] : []), ...(o.valor === "bruto" ? ["Recebido: valor bruto"] : []), ...(o.filtros ?? [])],
    secoes: [{
      titulo: ROTULO_LADO_POSICAO[p.lado],
      larguraPrimeiraPdf: 150,
      colunas: [
        { titulo: PESSOA[p.lado], largura: 32 },
        { titulo: "Contas", tipo: "numero" },
        { titulo: "Vencido", tipo: "valor" },
        { titulo: "A vencer", tipo: "valor" },
        { titulo: "Em aberto", tipo: "valor" },
        { titulo: BAIXADO[p.lado], tipo: "valor" },
        ...(receber ? [{ titulo: "Perda", tipo: "valor" as const }] : []),
        { titulo: "Maior atraso (dias)", tipo: "numero" },
        { titulo: "Próximo vencimento", largura: 14 },
      ],
      linhas: [
        ...p.linhas.map((l) => ({ celulas: linha(l.nome, l, l) })),
        ...(p.linhas.length ? [{ celulas: linha("Total", p.total), estilo: "total" as const }] : []),
      ],
      vazio: receber ? "Nenhuma conta a receber no período." : "Nenhuma conta a pagar no período.",
    }],
    arquivo: o.arquivo,
  };
}
