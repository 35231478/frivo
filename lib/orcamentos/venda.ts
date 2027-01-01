/**
 * NOVA VENDA (23/12, comparada com o Conta Azul): as regras puras da venda registrada no formulário do orçamento. A tela
 * e o servidor usam as mesmas. A venda é um orçamento com `dataVenda`: o resto (itens, aprovação, OS, fatura) é igual.
 */
import { dividirEmParcelas, FORMAS_DA_PARCELA, MAX_PARCELAS, motivoPlanoInvalido, reajustarValores, somaParcelas, vencimentoPadrao, type ParcelaPlano } from "@/lib/financeiro/parcelas";
import { vencimentoAvulso } from "@/lib/faturamento/fatura";
import { chaveDiaBR, chaveHojeBR } from "@/lib/fuso";
import { entradaDoPlano, entradaNaCobranca, entradaNoTotal, planoNoDia, type EntradaDoPlano } from "@/lib/orcamentos/entrada";

export const MAX_OBSERVACAO_PAGAMENTO = 1000;
export const MAX_OBSERVACAO_NOTA = 500;

/** Até quantos caracteres se digita em cada campo (os do Field). O texto antigo mais longo continua valendo */
export const LIMITES_CAMPOS = { numero: 50, nome: 150, descricao: 5000 } as const;
/** O contador só aparece perto do limite (80%): em todo campo, encheria a tela */
export const contador = (texto: string | null | undefined, limite: number): string | undefined => {
  const n = (texto ?? "").length;
  return n >= limite * 0.8 ? `${n}/${limite}` : undefined;
};

export type ModoVenda = "ORCAMENTO" | "AVULSA" | "RECORRENTE";
/** Situação da negociação: aprovada gera a OS e a cobrança (ou o contrato, na recorrente) ao salvar; em andamento só grava */
export type SituacaoVenda = "APROVADA" | "EM_ANDAMENTO";

/** A situação com que o formulário abre: a venda nova já aprovada; o orçamento (e tudo que já existe) em andamento */
export const situacaoPadrao = (modo: ModoVenda, podeAprovar: boolean, retomar: boolean): SituacaoVenda =>
  (modo !== "ORCAMENTO" && podeAprovar && !retomar ? "APROVADA" : "EM_ANDAMENTO");

/** O título da tela muda com o tipo, como no Conta Azul */
export function tituloDoFormulario(mode: "novo" | "editar", modo: ModoVenda, codigo?: string | null): string {
  if (mode === "editar") return `Editar ${modo === "AVULSA" ? "venda " : ""}${codigo ?? (modo === "AVULSA" ? "" : "orçamento")}`.trim();
  return modo === "AVULSA" ? "Nova venda" : modo === "RECORRENTE" ? "Nova venda recorrente" : "Novo orçamento";
}

const DIA = /^\d{4}-\d{2}-\d{2}$/;

/**
 * O 1º vencimento que a tela sugere: o próximo dia de faturamento do cliente a partir da data da venda (a regra de sempre
 * da fatura); sem o dia no cadastro, ou com o 1 (o de fábrica), a regra do Conta Azul (à vista = a
 * data da venda; parcelada = 30 dias depois). Os 30 dias do dia 1 à vista são só da fatura avulsa (vencimentoAvulso).
 */
export function vencimentoSugerido(dataVenda: string, parcelas: number, diaFaturamento?: number | null): string {
  if (!DIA.test(dataVenda)) return "";
  if ((diaFaturamento ?? 1) <= 1) return vencimentoPadrao(dataVenda, parcelas > 1 ? parcelas : "AVISTA");
  const [ano, mes, dia] = dataVenda.split("-").map(Number);
  return vencimentoAvulso(diaFaturamento, { ano, mes0: mes - 1, dia }).toISOString().slice(0, 10);
}

/** As parcelas mensais iguais a partir do 1º vencimento (à vista = uma) */
export const planoDaVenda = (total: number, parcelas: number, primeiroVencimento: string): ParcelaPlano[] =>
  (DIA.test(primeiroVencimento) ? dividirEmParcelas(Math.max(0, total), parcelas, primeiroVencimento) : []);

/** O mesmo plano para outro total (itens mudaram, retenções na fatura): cada parcela na proporção, sobra na 1ª. Com entrada, as regras dela */
export function planoNoTotal(plano: ParcelaPlano[], total: number): ParcelaPlano[] {
  if (!plano.length || Math.round(somaParcelas(plano) * 100) === Math.round(total * 100)) return plano;
  if (entradaDoPlano(plano)) return entradaNoTotal(plano, total);
  const valores = reajustarValores(plano.map((p) => p.valor), total);
  return plano.map((p, i) => ({ ...p, valor: valores[i] }));
}

/**
 * O valor digitado numa parcela (a entrada, por exemplo): as anteriores ficam, e o que falta se divide igual entre as
 * seguintes. Na última, ou quando passa do total, nada se redistribui: a soma errada aparece para quem digitou.
 */
export function planoComValor(plano: ParcelaPlano[], i: number, valor: number, total: number): ParcelaPlano[] {
  const novo = plano.map((p, k) => (k === i ? { ...p, valor } : p));
  const seguintes = plano.length - i - 1;
  const resto = Math.round(total * 100) - novo.slice(0, i + 1).reduce((s, p) => s + Math.round(p.valor * 100), 0);
  if (!seguintes || !Number.isFinite(resto) || resto < seguintes) return novo;
  const base = Math.floor(resto / seguintes), sobra = resto - base * seguintes;
  return novo.map((p, k) => (k <= i ? p : { ...p, valor: (base + (k === i + 1 ? sobra : 0)) / 100 }));
}

/** O motivo de o plano não valer (o mesmo da Nova receita); à vista só pede o vencimento */
export function motivoPlanoDaVenda(total: number, plano: ParcelaPlano[]): string | null {
  if (!plano.length || !DIA.test(plano[0].vencimento)) return "Informe o vencimento.";
  // Venda sem valor ainda (em andamento, itens a preencher): não há o que dividir
  if (plano.length === 1 || !(total > 0)) return null;
  return motivoPlanoInvalido(total, plano);
}

const entradaValida = (e?: EntradaDoPlano | null) =>
  !!e && (e.tipo === "VALOR" || (e.tipo === "PERCENTUAL" && Number(e.valor) < 100)) && Number(e.valor) > 0 && Number.isFinite(Number(e.valor));

/** O plano gravado no orçamento (JSON): só o que tem o formato certo; senão, null (vale a regra de sempre) */
export function lerPlano(json: unknown): ParcelaPlano[] | null {
  if (!Array.isArray(json) || !json.length || json.length > MAX_PARCELAS) return null;
  const plano = (json as ParcelaPlano[]).map((p, i): ParcelaPlano => ({
    vencimento: String(p?.vencimento ?? ""), valor: Number(p?.valor), ...(p?.forma && FORMAS_DA_PARCELA.includes(p.forma) && { forma: p.forma }),
    ...(i === 0 && json.length > 1 && entradaValida(p?.entrada) && { entrada: { tipo: p.entrada!.tipo, valor: Number(p.entrada!.valor) } }),
  }));
  return plano.every((p) => DIA.test(p.vencimento) && Number.isFinite(p.valor) && p.valor >= 0) ? plano : null;
}

/**
 * O plano com entrada como a cobrança sairia em `dia` (hoje, ou o dia da aprovação no que já foi aprovado): é o que o
 * link, a impressão e a fatura usam. Sem entrada, null: o orçamento segue como sempre. Na venda, as datas são as dela.
 */
export function planoComEntradaDoOrcamento(o: { dataVenda?: unknown; parcelasPlano?: unknown }, total: number, dia: string): ParcelaPlano[] | null {
  const lido = lerPlano(o.parcelasPlano);
  if (!lido || !entradaDoPlano(lido)) return null;
  const plano = planoNoTotal(lido, total);
  return o.dataVenda ? plano : planoNoDia(plano, dia);
}

/** O plano com entrada que o cliente lê: como sairia hoje ou, já respondido, como saiu no dia da resposta */
export const planoQueOClienteLe = (o: { dataVenda?: unknown; parcelasPlano?: unknown; totalGeral: unknown; assinadoEm?: Date | string | null }) =>
  planoComEntradaDoOrcamento(o, Number(o.totalGeral ?? 0), o.assinadoEm ? chaveDiaBR(o.assinadoEm) : chaveHojeBR());

/** O plano no valor final da conta a receber (já sem as retenções) */
export const planoNaConta = (plano: ParcelaPlano[], valor: number): ParcelaPlano[] =>
  (entradaDoPlano(plano) ? entradaNaCobranca(plano, valor) : planoNoTotal(plano, valor));

/** As parcelas do seletor "Condição de pagamento": com entrada, só as do saldo */
export const parcelasDoFormulario = (o: { parcelas: number | null; parcelasPlano?: unknown }): number | null => {
  const plano = lerPlano(o.parcelasPlano);
  return entradaDoPlano(plano) ? plano!.length - 1 : o.parcelas;
};
