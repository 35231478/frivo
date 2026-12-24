/**
 * Situação dos contratos (Relatórios › Vendas; Frente E, item 9): cada contrato com as cobranças de vencimento no
 * período e a situação delas: em aberto, pago ou vencido.
 *
 * As cobranças são as contas a receber do contrato: as que apontam para ele (a previsão mensal, C6) e as das faturas
 * dele (a medição do contrato); a parcela de uma fatura parcelada vale pelo lançamento. As mesmas parcelas e os mesmos
 * valores da Relação de contas a receber/pagar (fora a cancelada, a excluída e o lançamento parcelado).
 *  - A faturar: o saldo das previsões (status Previsto), que ainda não viraram fatura;
 *  - A vencer e vencido: o saldo das cobranças faturadas, pelo vencimento em relação a hoje;
 *  - Recebido: o que entrou (com juros e multa, menos desconto e tarifa).
 * A situação do contrato: Vencido se tem algo vencido; senão Em aberto se falta receber algo (a faturar ou a vencer);
 * senão Perda ou renegociado se o que não entrou foi dado como perda ou renegociado para outra conta (caçada FC3-6: antes
 * esse contrato aparecia como Pago, com Recebido 0,00); senão Pago. Regras puras; o servidor em situacao-contratos-server.ts.
 */
import type { ParcelaRelacao } from "@/lib/financeiro/relacao-contas";
import type { RelatorioTabela } from "@/lib/relatorios/tabela";
import { rotuloNumero } from "@/lib/financeiro/margem";

export const TITULO_SITUACAO_CONTRATOS = "Situação dos contratos";
export const SUB_SITUACAO_CONTRATOS = "As cobranças de cada contrato no período: a faturar, a vencer, vencido e recebido.";
export const URL_SITUACAO_CONTRATOS = "/financeiro/relatorios/situacao-contratos";
export const API_SITUACAO_CONTRATOS = "/api/financeiro/relatorios/situacao-contratos";
export const AJUDA_SITUACAO_CONTRATOS =
  "As contas a receber do contrato com vencimento no período: as previsões mensais e as faturas dele. A faturar: as previsões que ainda não viraram fatura. Vencido: o saldo das faturas vencidas antes de hoje. Recebido: o que entrou, com juros e multa, menos desconto e tarifa.";

export const SITUACOES_CONTRATO = ["vencido", "aberto", "perda", "pago"] as const;
export type SituacaoContrato = (typeof SITUACOES_CONTRATO)[number];
export const ROTULO_SITUACAO_CONTRATO: Record<SituacaoContrato, string> = { vencido: "Vencido", aberto: "Em aberto", perda: "Perda ou renegociado", pago: "Pago" };
export const situacaoContratoDaUrl = (v: string | null | undefined): SituacaoContrato | null =>
  (SITUACOES_CONTRATO as readonly string[]).includes(v ?? "") ? (v as SituacaoContrato) : null;

/** Os status do contrato como a tela do contrato mostra */
export const ROTULO_STATUS_CONTRATO: Record<string, string> = {
  ATIVO: "Ativo", SUSPENSO: "Suspenso", ENCERRADO: "Encerrado", CANCELADO: "Cancelado", VENCIDO: "Vencido",
  AGUARDANDO_ASSINATURA: "Aguardando assinatura", EM_RENOVACAO: "Em renovação",
};

export interface ValoresContrato {
  cobrancas: number; aFaturar: number; aVencer: number; vencido: number; recebido: number; perda: number;
  /** O saldo que saiu por renegociação (a conta nova não é do contrato) */
  renegociado: number;
}

export interface ContratoSituacao {
  id: string; numero: string; cliente: string; status: string; valorMensal: number | null;
  vendedor?: string | null;
  /** "Mensal", "Anual" (a periodicidade da cobrança) */
  recorrencia?: string;
  /** AAAA-MM-DD; sem o término, o contrato não tem prazo */
  inicio?: string | null;
  termino?: string | null;
  /** O dia da última baixa de uma cobrança do contrato, em qualquer período */
  ultimoPagamento?: string | null;
}

export const dataContrato = (dia: string | null | undefined) => (dia ? dia.split("-").reverse().join("/") : "");
/** "12 meses", "20 dias"; sem término, "Sem prazo" */
export function vigenciaDoContrato(inicio: string | null | undefined, termino: string | null | undefined): string {
  if (!inicio) return "";
  if (!termino) return "Sem prazo";
  // Do primeiro dia ao dia seguinte ao último: 01/01 a 31/12 são 12 meses
  const [a, m, d] = inicio.split("-").map(Number);
  const fim = new Date(Date.parse(`${termino}T00:00:00Z`) + DIA);
  // Início no dia 31 e término em mês curto: o mês fecha no último dia dele (31/08 a 27/02 são 6 meses)
  const ultimo = new Date(Date.UTC(fim.getUTCFullYear(), fim.getUTCMonth() + 1, 0)).getUTCDate();
  const meses = (fim.getUTCFullYear() - a) * 12 + fim.getUTCMonth() + 1 - m + (fim.getUTCDate() >= Math.min(d, ultimo) ? 0 : -1);
  if (meses >= 1) return `${meses} ${meses === 1 ? "mês" : "meses"}`;
  const dias = Math.max(1, diasEntre(inicio, termino) + 1);
  return `${dias} ${dias === 1 ? "dia" : "dias"}`;
}
/** O que falta entrar: a faturar, a vencer e vencido */
export const emAbertoDe = (v: ValoresContrato) => reais(Math.round((v.aFaturar + v.aVencer + v.vencido) * 100));
/** O valor das cobranças do período: o em aberto mais o recebido */
export const liquidoDe = (v: ValoresContrato) => reais(Math.round((v.aFaturar + v.aVencer + v.vencido + v.recebido) * 100));

export interface LinhaSituacaoContrato extends ContratoSituacao, ValoresContrato {
  situacao: SituacaoContrato;
  /** Os dias de atraso da cobrança vencida mais antiga (null = nada vencido) */
  maiorAtraso: number | null;
}

export interface SituacaoContratos {
  linhas: LinhaSituacaoContrato[];
  total: ValoresContrato;
  /** Quantos contratos em cada situação (antes do filtro) */
  porSituacao: Record<SituacaoContrato, { contratos: number; valor: number }>;
  situacao: SituacaoContrato | null;
}

/** A cobrança do contrato: a parcela da Relação, o contrato e se é uma previsão (status Previsto) */
export interface CobrancaContrato {
  parcela: Pick<ParcelaRelacao, "vencimento" | "aberto" | "baixado" | "perda">; contratoId: string; prevista: boolean;
  /** Centavos do saldo levado para a renegociação (conta Renegociada); 0 nas outras */
  renegociado?: number;
}

const zerado = (): ValoresContrato => ({ cobrancas: 0, aFaturar: 0, aVencer: 0, vencido: 0, recebido: 0, perda: 0, renegociado: 0 });
const reais = (c: number) => Math.round(c) / 100;
const DIA = 86_400_000;
const diasEntre = (de: string, ate: string) => Math.round((Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / DIA);

export function situacaoDe(v: ValoresContrato): SituacaoContrato {
  if (v.vencido > 0) return "vencido";
  if (v.aFaturar > 0 || v.aVencer > 0) return "aberto";
  if (v.perda > 0 || v.renegociado > 0) return "perda";
  return "pago";
}

/** O valor que define a situação: o vencido, o que falta receber ou o recebido */
const valorDaSituacao = (l: ValoresContrato, s: SituacaoContrato) =>
  (s === "vencido" ? l.vencido : s === "aberto" ? l.aFaturar + l.aVencer : s === "perda" ? l.perda + l.renegociado : l.recebido);

/**
 * Soma as cobranças de cada contrato (centavos inteiros; reais na saída). Contrato de outra empresa (o campo gravado
 * errado) não entra. Vencido primeiro, depois em aberto e pago; dentro de cada um, o maior valor da situação primeiro.
 */
export function montarSituacaoContratos(o: {
  cobrancas: readonly CobrancaContrato[]; contratos: readonly ContratoSituacao[]; hoje: string; situacao?: SituacaoContrato | null;
}): SituacaoContratos {
  const contratos = new Map(o.contratos.map((c) => [c.id, c]));
  const soma = new Map<string, { v: ValoresContrato; maisAntigo: string | null }>();
  for (const c of o.cobrancas) {
    if (!contratos.has(c.contratoId)) continue;
    const g = soma.get(c.contratoId) ?? { v: zerado(), maisAntigo: null };
    const p = c.parcela;
    const aberto = Math.max(0, p.aberto);
    g.v.cobrancas += 1;
    g.v.recebido += p.baixado;
    g.v.perda += p.perda;
    g.v.renegociado += c.renegociado ?? 0;
    if (c.prevista) g.v.aFaturar += aberto;
    else if (aberto && p.vencimento && p.vencimento < o.hoje) {
      g.v.vencido += aberto;
      if (!g.maisAntigo || p.vencimento < g.maisAntigo) g.maisAntigo = p.vencimento;
    } else g.v.aVencer += aberto;
    soma.set(c.contratoId, g);
  }
  const ordem: Record<SituacaoContrato, number> = { vencido: 0, aberto: 1, perda: 2, pago: 3 };
  const porSituacao = { vencido: { contratos: 0, valor: 0 }, aberto: { contratos: 0, valor: 0 }, perda: { contratos: 0, valor: 0 }, pago: { contratos: 0, valor: 0 } };
  const todas: LinhaSituacaoContrato[] = [...soma.entries()].map(([id, g]) => {
    const situacao = situacaoDe(g.v);
    porSituacao[situacao].contratos += 1;
    porSituacao[situacao].valor += valorDaSituacao(g.v, situacao);
    return {
      ...contratos.get(id)!, situacao,
      cobrancas: g.v.cobrancas, aFaturar: reais(g.v.aFaturar), aVencer: reais(g.v.aVencer), vencido: reais(g.v.vencido),
      recebido: reais(g.v.recebido), perda: reais(g.v.perda), renegociado: reais(g.v.renegociado),
      maiorAtraso: g.maisAntigo ? diasEntre(g.maisAntigo, o.hoje) : null,
    };
  });
  todas.sort((a, b) => ordem[a.situacao] - ordem[b.situacao] || valorDaSituacao(b, b.situacao) - valorDaSituacao(a, a.situacao)
    || a.numero.localeCompare(b.numero, "pt-BR", { numeric: true }));
  const linhas = o.situacao ? todas.filter((l) => l.situacao === o.situacao) : todas;
  const total = zerado();
  for (const l of linhas) {
    total.cobrancas += l.cobrancas;
    for (const k of ["aFaturar", "aVencer", "vencido", "recebido", "perda", "renegociado"] as const) total[k] += Math.round(l[k] * 100);
  }
  for (const k of ["aFaturar", "aVencer", "vencido", "recebido", "perda", "renegociado"] as const) total[k] = reais(total[k]);
  for (const s of SITUACOES_CONTRATO) porSituacao[s].valor = reais(porSituacao[s].valor);
  return { linhas, total, porSituacao, situacao: o.situacao ?? null };
}

export interface ParamsSituacaoContratos { situacao?: string | null; mes?: string | null; de?: string | null; ate?: string | null; periodo?: string | null; ref?: string | null }

export function hrefSituacaoContratos(p: ParamsSituacaoContratos = {}, formato?: string): string {
  const q = new URLSearchParams();
  if (formato) q.set("formato", formato);
  for (const k of ["situacao", "mes", "de", "ate", "periodo", "ref"] as const) { const v = p[k]; if (v) q.set(k, v); }
  const s = q.toString();
  return `${formato ? API_SITUACAO_CONTRATOS : URL_SITUACAO_CONTRATOS}${s ? `?${s}` : ""}`;
}

/** "situacao-contratos-2026", "situacao-contratos-2026-03", "situacao-contratos-2026-03-01-a-2026-04-30" */
export function arquivoSituacaoContratos(dias: { de: string | null; ate: string | null } | null | undefined, mes?: string | null): string {
  const base = "situacao-contratos";
  if (mes) return `${base}-${mes}`;
  if (dias?.de && dias?.ate) {
    if (dias.de.endsWith("-01-01") && dias.ate === `${dias.de.slice(0, 4)}-12-31`) return `${base}-${dias.de.slice(0, 4)}`;
    return `${base}-${dias.de}-a-${dias.ate}`;
  }
  return base;
}

/** "Contrato 12" (o número que já tem prefixo fica como está), como na Margem */
export const rotuloContrato = (numero: string) => rotuloNumero("Contrato", numero);

export function tabelaSituacaoContratos(s: SituacaoContratos, o: { rotuloPeriodo: string; arquivo: string }): RelatorioTabela {
  return {
    titulo: TITULO_SITUACAO_CONTRATOS,
    filtros: [`Vencimento: ${o.rotuloPeriodo}`, ...(s.situacao ? [`Cobranças: ${ROTULO_SITUACAO_CONTRATO[s.situacao]}`] : [])],
    secoes: [{
      titulo: "Contratos",
      larguraPrimeiraPdf: 90,
      colunas: [
        { titulo: "Número", largura: 14 },
        { titulo: "Cliente", largura: 30 },
        { titulo: "Vendedor", largura: 16 },
        { titulo: "Recorrência", largura: 11 },
        { titulo: "Vigência", largura: 11 },
        { titulo: "Início", largura: 10 },
        { titulo: "Término", largura: 10 },
        { titulo: "Contrato", largura: 12 },
        { titulo: "Cobranças", largura: 12 },
        { titulo: "Parcelas", tipo: "numero" },
        { titulo: "Último pagamento", largura: 11 },
        { titulo: "Valor líquido", tipo: "valor" },
        { titulo: "Em aberto", tipo: "valor" },
        { titulo: "A faturar", tipo: "valor" },
        { titulo: "A vencer", tipo: "valor" },
        { titulo: "Vencido", tipo: "valor" },
        { titulo: "Recebido", tipo: "valor" },
        { titulo: "Atraso (dias)", tipo: "numero" },
      ],
      linhas: [
        ...s.linhas.map((l) => ({
          celulas: [rotuloContrato(l.numero), l.cliente, l.vendedor ?? "", l.recorrencia ?? "", vigenciaDoContrato(l.inicio, l.termino), dataContrato(l.inicio), dataContrato(l.termino),
            ROTULO_STATUS_CONTRATO[l.status] ?? l.status, ROTULO_SITUACAO_CONTRATO[l.situacao], l.cobrancas, dataContrato(l.ultimoPagamento), liquidoDe(l), emAbertoDe(l), l.aFaturar, l.aVencer, l.vencido, l.recebido, l.maiorAtraso],
        })),
        ...(s.linhas.length ? [{ celulas: ["Total", `${s.linhas.length} ${s.linhas.length === 1 ? "contrato" : "contratos"}`, null, null, null, null, null, null, null, s.total.cobrancas, null, liquidoDe(s.total), emAbertoDe(s.total), s.total.aFaturar, s.total.aVencer, s.total.vencido, s.total.recebido, null], estilo: "total" as const }] : []),
      ],
      vazio: "Nenhum contrato com cobrança no período.",
    }],
    arquivo: o.arquivo,
  };
}
