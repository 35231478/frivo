/**
 * ANÁLISE DE PAGAMENTOS E RECEBIMENTOS (Relatórios, item 4; Edione, 21/12): as baixas do período pela data em que o
 * dinheiro entrou ou saiu, com a conta bancária, o valor da parcela que a baixa quitou, os juros, a multa, o desconto,
 * a tarifa e o que entrou ou saiu de fato. O total do líquido é o Realizado do fluxo de caixa (a mesma regra:
 * lib/financeiro/movimentos-server › fontesDoRealizado).
 *
 * Regras PURAS (sem Prisma). A busca fica em baixas-server.ts; a tela, em components/financeiro/baixas-view.tsx.
 */
import { compararTexto } from "@/lib/ordem-texto";
import type { ColunaTabela, LinhaTabela, RelatorioTabela } from "@/lib/relatorios/tabela";
import type { LinhaRateio } from "@/lib/financeiro/rateio";
import type { Base } from "@/lib/relatorios/fontes";
import { ROTULO_BASE } from "@/lib/relatorios/modelos";
import { LABELS_FORMA_PAGAMENTO } from "@/lib/utils";

export const TITULO_BAIXAS = "Análise de pagamentos e recebimentos";
export const SUB_BAIXAS = "As baixas do período pela data em que o dinheiro entrou ou saiu: conta, juros, multa, desconto e tarifa.";
export const TITULO_LADO_BAIXAS = { receber: "Análise de recebimentos", pagar: "Análise de pagamentos" } as const;
export const URL_BAIXAS = "/financeiro/relatorios/baixas";
export const API_BAIXAS = "/api/financeiro/relatorios/baixas";

export const LADOS_BAIXAS = ["receber", "pagar"] as const;
export type LadoBaixas = (typeof LADOS_BAIXAS)[number];
export const ROTULO_LADO_BAIXAS: Record<LadoBaixas, string> = { receber: "Recebimentos", pagar: "Pagamentos" };
export const ladoBaixasDaUrl = (v: string | null | undefined, permitidos: readonly LadoBaixas[]): LadoBaixas =>
  permitidos.includes(v as LadoBaixas) ? (v as LadoBaixas) : permitidos.includes("receber") ? "receber" : "pagar";

/** O filtro de conta: o id, "sem" (as baixas sem conta) ou nenhum (todas) */
export const SEM_CONTA = "sem";
export const ROTULO_SEM_CONTA = "Sem conta informada";

export interface BaixaAnalise {
  id: string;
  /** "AAAA-MM-DD" da baixa (o dia de Brasília) */
  dia: string;
  contaBancariaId: string | null;
  contaNome: string;
  /** Cliente ou fornecedor */
  nome: string;
  descricao: string;
  forma: string | null;
  /** Quanto a baixa quitou da parcela */
  principal: number;
  juros: number;
  multa: number;
  desconto: number;
  tarifa: number;
  /** O dinheiro que entrou (recebimento) ou saiu (pagamento) */
  liquido: number;
  href: string;
  /** A conta a receber ou a pagar de onde a baixa veio, e o que as pílulas olham (lib/financeiro/pilulas-parcelas) */
  contaId?: string;
  origem?: string | null;
  categorias?: string[];
  centros?: string[];
  rateio?: LinhaRateio[];
  /** Quanto da conta já tinha sido baixado antes desta baixa, em reais (rateio.ts › pedacoDoRateio) */
  antes?: number;
  conta?: string | null;
  pessoa?: string | null;
  nomePessoa?: string | null;
  /** Os nomes das categorias e dos centros, como a coluna mostra */
  categoria?: string;
  centro?: string;
  /** Quantas baixas a linha "Folha de pagamento" junta */
  agrupadas?: number;
}

export interface ValoresBaixas { quantidade: number; principal: number; juros: number; multa: number; desconto: number; tarifa: number; liquido: number }
export interface ContaBaixas { id: string; nome: string; valores: ValoresBaixas }

const cent = (v: unknown) => Math.round(Number(v ?? 0) * 100);
const reais = (c: number) => c / 100;

/** O recebimento: o valor quita a parcela; juros e multa vêm a mais, o desconto e a tarifa a menos */
export function baixaDeRecebimento(r: { valor: unknown; jurosMulta?: unknown; multa?: unknown; desconto?: unknown; tarifa?: unknown }) {
  const jm = cent(r.jurosMulta), multa = cent(r.multa), principal = cent(r.valor), desconto = cent(r.desconto), tarifa = cent(r.tarifa);
  return {
    principal: reais(principal), juros: reais(jm - multa), multa: reais(multa), desconto: reais(desconto), tarifa: reais(tarifa),
    liquido: reais(principal + jm - desconto - tarifa),
  };
}

/** O pagamento: o valor é o dinheiro que saiu (saldo + juros + multa − desconto); a parcela quitada é o resto */
export function baixaDePagamento(p: { valor: unknown; jurosMulta?: unknown; multa?: unknown; desconto?: unknown }) {
  const jm = cent(p.jurosMulta), multa = cent(p.multa), valor = cent(p.valor), desconto = cent(p.desconto);
  return {
    principal: reais(valor - jm + desconto), juros: reais(jm - multa), multa: reais(multa), desconto: reais(desconto), tarifa: 0,
    liquido: reais(valor),
  };
}

/** O principal de uma baixa (ou da parte dela) pelo dinheiro e pelos encargos */
export const principalDaBaixa = (b: { liquido: number; juros: number; multa: number; desconto: number; tarifa: number }): number =>
  reais(cent(b.liquido) - cent(b.juros) - cent(b.multa) + cent(b.desconto) + cent(b.tarifa));

const CHAVES = ["principal", "juros", "multa", "desconto", "tarifa", "liquido"] as const;
export function somarBaixas(baixas: readonly BaixaAnalise[]): ValoresBaixas {
  const t = { principal: 0, juros: 0, multa: 0, desconto: 0, tarifa: 0, liquido: 0 };
  for (const b of baixas) for (const k of CHAVES) t[k] += cent(b[k]);
  return { quantidade: baixas.reduce((n, b) => n + (b.agrupadas ?? 1), 0), ...(Object.fromEntries(CHAVES.map((k) => [k, reais(t[k])])) as Omit<ValoresBaixas, "quantidade">) };
}

export interface AnaliseBaixas {
  lado: LadoBaixas;
  /** O filtro de conta aplicado (id, "sem" ou null) */
  conta: string | null;
  linhas: BaixaAnalise[];
  total: ValoresBaixas;
  /** O total de cada conta (pelo nome; "Sem conta informada" no fim) */
  porConta: ContaBaixas[];
}

/** As baixas do lado, filtradas pela conta, pela data e pelo nome; o total e o total de cada conta */
export function montarBaixas(p: { baixas: readonly BaixaAnalise[]; lado: LadoBaixas; conta?: string | null }): AnaliseBaixas {
  const conta = p.conta || null;
  const linhas = p.baixas
    .filter((b) => !conta || (conta === SEM_CONTA ? !b.contaBancariaId : b.contaBancariaId === conta))
    .slice()
    .sort((a, b) => a.dia.localeCompare(b.dia) || compararTexto(a.nome, b.nome) || a.id.localeCompare(b.id));
  const grupos = new Map<string, BaixaAnalise[]>();
  for (const b of linhas) {
    const k = b.contaBancariaId ?? SEM_CONTA;
    grupos.set(k, [...(grupos.get(k) ?? []), b]);
  }
  const porConta = [...grupos].map(([id, bs]) => ({ id, nome: id === SEM_CONTA ? ROTULO_SEM_CONTA : bs[0].contaNome, valores: somarBaixas(bs) }))
    .sort((a, b) => (a.id === SEM_CONTA ? 1 : b.id === SEM_CONTA ? -1 : compararTexto(a.nome, b.nome)));
  return { lado: p.lado, conta, linhas, total: somarBaixas(linhas), porConta };
}

/** A ⓘ da tabela: como cada valor é calculado */
export const AJUDA_BAIXAS: Record<LadoBaixas, string> = {
  receber: "Valor da parcela: o que a baixa quitou. Juros e multa vieram a mais; o desconto e a tarifa do banco, a menos. Recebido = parcela + juros + multa − desconto − tarifa: o que entrou na conta (o Realizado do fluxo de caixa).",
  pagar: "Valor da parcela: o que o pagamento quitou. Juros e multa foram pagos a mais; o desconto, a menos. Pago = parcela + juros + multa − desconto: o que saiu da conta (o Realizado do fluxo de caixa).",
};

export const rotuloForma = (f: string | null | undefined) => (f ? LABELS_FORMA_PAGAMENTO[f] ?? f : "");

/** As colunas de valor do lado (o pagar não tem tarifa) */
export interface ColunaBaixas { chave: keyof Omit<ValoresBaixas, "quantidade">; titulo: string }
export function colunasBaixas(lado: LadoBaixas): ColunaBaixas[] {
  return [
    { chave: "principal", titulo: "Valor da parcela" },
    { chave: "juros", titulo: "Juros" },
    { chave: "multa", titulo: "Multa" },
    { chave: "desconto", titulo: "Desconto" },
    ...(lado === "receber" ? [{ chave: "tarifa" as const, titulo: "Tarifa" }] : []),
    { chave: "liquido", titulo: lado === "receber" ? "Recebido" : "Pago" },
  ];
}
export const nomeDaPessoa = (lado: LadoBaixas) => (lado === "receber" ? "Cliente" : "Fornecedor");

export interface ParamsBaixas { lado?: LadoBaixas | null; conta?: string | null; mes?: string | null; de?: string | null; ate?: string | null; periodo?: string | null; ref?: string | null; base?: Base | null; filtros?: Record<string, string | null> }
/** O endereço da tela, ou do Exportar com o formato */
export function hrefBaixas(p: ParamsBaixas = {}, formato?: string): string {
  const q = new URLSearchParams();
  if (formato) q.set("formato", formato);
  for (const k of ["lado", "conta", "mes", "de", "ate", "periodo", "ref"] as const) { const v = p[k]; if (v) q.set(k, v); }
  if (p.base && p.base !== "baixa") q.set("base", p.base);
  for (const [k, v] of Object.entries(p.filtros ?? {})) if (v) q.set(k, v);
  const s = q.toString();
  return `${formato ? API_BAIXAS : URL_BAIXAS}${s ? `?${s}` : ""}`;
}

export const dataBaixa = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}/${dia.slice(0, 4)}`;

/** O nome do arquivo: "recebimentos-2026-12", "pagamentos-2026-01-01-a-2026-03-31" */
export function arquivoBaixas(lado: LadoBaixas, dias: { de: string | null; ate: string | null } | null | undefined, mes?: string | null): string {
  const base = ROTULO_LADO_BAIXAS[lado].toLowerCase();
  if (mes) return `${base}-${mes}`;
  if (dias?.de && dias?.ate) return `${base}-${dias.de}-a-${dias.ate}`;
  return base;
}

/**
 * O relatório em tabela (lib/relatorios/tabela): o total de cada conta e as baixas, uma por linha. Para caber na folha
 * deitada do PDF, juros e multa vão numa coluna e a forma vai junto da conta.
 */
export function tabelaBaixas(a: AnaliseBaixas, o: { rotuloPeriodo: string; arquivo: string; nomeConta?: string | null; base?: Base; filtros?: string[] }): RelatorioTabela {
  const receber = a.lado === "receber";
  const titulos = ["Valor da parcela", "Juros e multa", "Desconto", ...(receber ? ["Tarifa"] : []), receber ? "Recebido" : "Pago"];
  const soma = (x: number, y: number) => Math.round((x + y) * 100) / 100;
  const valores = (v: Omit<ValoresBaixas, "quantidade">) => [v.principal, soma(v.juros, v.multa), v.desconto, ...(receber ? [v.tarifa] : []), v.liquido];
  const valor = (titulo: string): ColunaTabela => ({ titulo, tipo: "valor" });
  const porConta: LinhaTabela[] = [
    ...a.porConta.map((c) => ({ celulas: [c.nome, c.valores.quantidade, ...valores(c.valores)] })),
    { celulas: ["Total", a.total.quantidade, ...valores(a.total)], estilo: "total" as const },
  ];
  const contaEForma = (b: BaixaAnalise) => [b.contaNome, rotuloForma(b.forma)].filter(Boolean).join(", ");
  const baixas: LinhaTabela[] = [
    ...a.linhas.map((b) => ({ celulas: [dataBaixa(b.dia), b.nome, b.descricao, b.categoria ?? "", b.centro ?? "", contaEForma(b), ...valores(b)] })),
    { celulas: ["Total", `${a.total.quantidade} ${a.total.quantidade === 1 ? "baixa" : "baixas"}`, "", "", "", "", ...valores(a.total)], estilo: "total" as const },
  ];
  const vazio = `Nenhum ${receber ? "recebimento" : "pagamento"} neste período.`;
  return {
    titulo: TITULO_LADO_BAIXAS[a.lado],
    filtros: [`Período: ${o.rotuloPeriodo}`, `Período por: ${ROTULO_BASE[o.base ?? "baixa"]}`, ...(o.nomeConta ? [`Conta: ${o.nomeConta}`] : []), ...(o.filtros ?? [])],
    arquivo: o.arquivo,
    secoes: [
      {
        titulo: "Por conta",
        colunas: [{ titulo: "Conta", largura: 30 }, { titulo: "Baixas", tipo: "numero" }, ...titulos.map(valor)],
        linhas: a.linhas.length ? porConta : [],
        vazio,
      },
      {
        titulo: ROTULO_LADO_BAIXAS[a.lado],
        colunas: [
          { titulo: "Data da baixa", largura: 12 }, { titulo: nomeDaPessoa(a.lado), largura: 17 }, { titulo: "Descrição", largura: 16 },
          { titulo: "Categoria", largura: 14 }, { titulo: "Centro de custo", largura: 13 }, { titulo: "Conta e forma", largura: 14 }, ...titulos.map(valor),
        ],
        linhas: a.linhas.length ? baixas : [],
        vazio,
        larguraPrimeiraPdf: 58,
      },
    ],
  };
}
