/**
 * Buscar lançamento da conciliação (regras puras, sem banco), como no Conta Azul: a lista traz os lançamentos de todas
 * as contas, com Vencimento e Pago/Recebido separados, a conta, a situação e a ordenação por coluna.
 *
 * O que foi lançado em outra conta também concilia: a conta em aberto ganha a baixa na conta do banco, e a baixa já feita
 * muda para a conta do banco (a tela avisa antes, e o servidor pede o poder de lançar daquele lado).
 */
import { distanciaDias, ehAberto, tipoDaLinha, type CandidatoFrivo, type LinhaBanco } from "@/lib/financeiro/conciliacao";

const cent = (v: unknown) => Math.round(Number(v ?? 0) * 100);
/** Quantos a lista mostra de uma vez */
export const TETO_BUSCA = 300;

export type SituacaoBusca = "" | "ABERTO" | "BAIXADO" | "TRANSFERENCIA";
export const rotulosSituacaoBusca = (entrada: boolean): { v: SituacaoBusca; l: string }[] => [
  { v: "", l: "Todos" }, { v: "ABERTO", l: entrada ? "A receber" : "A pagar" }, { v: "BAIXADO", l: entrada ? "Recebidos" : "Pagos" }, { v: "TRANSFERENCIA", l: "Transferências" },
];

export interface FiltroBusca { de?: string; ate?: string; q?: string; conta?: string; situacao?: SituacaoBusca }

const sem = (x: string) => x.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Os candidatos que servem à linha e ao filtro: o mesmo valor primeiro, depois a data mais perto da data do banco */
export function servirNaBusca(linha: LinhaBanco, todos: CandidatoFrivo[], f: Pick<FiltroBusca, "q" | "situacao">): CandidatoFrivo[] {
  const tipo = tipoDaLinha(linha), banco = Math.abs(cent(linha.valor)), t = sem((f.q ?? "").trim());
  const noTipo = (c: CandidatoFrivo) => !f.situacao || (f.situacao === "TRANSFERENCIA" ? c.origem === "TRANSFERENCIA" : f.situacao === "ABERTO" ? ehAberto(c) : !ehAberto(c) && c.origem !== "TRANSFERENCIA");
  const igual = (c: CandidatoFrivo) => (cent(c.valor) === banco ? 0 : 1);
  return todos
    .filter((c) => c.tipo === tipo && noTipo(c))
    // O lançamento de folha oculto só aparece no valor da linha do banco: a lista não mostra o valor de cada pessoa
    .filter((c) => !c.folha || cent(c.valor) === banco)
    .filter((c) => !t || sem(`${c.descricao} ${c.nome} ${c.numero}`).includes(t))
    .sort((a, b) => igual(a) - igual(b) || distanciaDias(linha.dia, a.dia) - distanciaDias(linha.dia, b.dia) || a.descricao.localeCompare(b.descricao, "pt-BR"));
}

/* ───────── Fora do período ───────── */

/** Até onde a busca procura a conta em aberto do mesmo valor fora do período: um ano de atraso, 90 dias de antecipação */
export const DIAS_ATRASADA = 366;
export const DIAS_ANTECIPADA = 90;
/** Quantas a janela mostra */
export const TETO_FORA = 20;

/**
 * As contas EM ABERTO com o valor da linha do banco que o período escolhido não mostra: a mensalidade vencida há meses e
 * paga agora. Sem isto, a busca abre vazia (3 dias antes e depois) e a pessoa lança de novo o que já existe.
 */
export function foraDoPeriodo(linha: LinhaBanco, todos: CandidatoFrivo[], jaVistos: CandidatoFrivo[]): CandidatoFrivo[] {
  const vistos = new Set(jaVistos.map((c) => c.chave)), banco = Math.abs(cent(linha.valor));
  return servirNaBusca(linha, todos, { situacao: "ABERTO" }).filter((c) => cent(c.valor) === banco && !vistos.has(c.chave)).slice(0, TETO_FORA);
}
/**
 * A pesquisa por nome que não acha nada no período (o adiantamento pago dias antes de vencer a nota): as contas EM
 * ABERTO com aquele texto e vencimento fora dele, de qualquer valor. Sem isto, a pessoa lança de novo o que já existe.
 */
export function foraPelaPesquisa(linha: LinhaBanco, todos: CandidatoFrivo[], q: string): CandidatoFrivo[] {
  return servirNaBusca(linha, todos, { q, situacao: "ABERTO" }).slice(0, TETO_FORA);
}
export const avisoForaDoPeriodo = (n: number, pesquisa = false) =>
  `${n === 1 ? "1 conta" : `${n} contas`} em aberto com ${pesquisa ? "esta pesquisa" : "o mesmo valor"}, fora do período.`;

/* ───────── A ordem da lista (o clique no título da coluna) ───────── */

export type ColunaBusca = "vencimento" | "baixadoEm" | "descricao" | "conta" | "valor";
export interface OrdemBusca { coluna: ColunaBusca; desc: boolean }

/** Sem ordem escolhida, a do servidor (mesmo valor e data mais perto primeiro). O vazio fica sempre no fim */
export function ordenarBusca(lista: CandidatoFrivo[], o: OrdemBusca | null): CandidatoFrivo[] {
  if (!o) return lista;
  const texto = (c: CandidatoFrivo) => (o.coluna === "conta" ? c.contaNome ?? "" : o.coluna === "descricao" ? c.descricao : c[o.coluna as "vencimento" | "baixadoEm"] ?? "");
  return [...lista].sort((a, b) => {
    if (o.coluna === "valor") return (o.desc ? -1 : 1) * (cent(a.valor) - cent(b.valor));
    const x = texto(a), y = texto(b);
    if (!x || !y) return x === y ? 0 : x ? -1 : 1;
    return (o.desc ? -1 : 1) * x.localeCompare(y, "pt-BR");
  });
}
/** O clique no título: crescente, decrescente, a ordem de sempre */
export const proximaOrdem = (o: OrdemBusca | null, coluna: ColunaBusca): OrdemBusca | null => (o?.coluna !== coluna ? { coluna, desc: false } : o.desc ? null : { coluna, desc: true });

/* ───────── O que veio de outra conta ───────── */

/** Lançado em outra conta (a "(Em branco)" não é outra: quem concilia escolhe a conta) */
export const deOutraConta = (c: Pick<CandidatoFrivo, "origem" | "contaBancariaId">, contaId: string) =>
  c.origem !== "TRANSFERENCIA" && (ehAberto(c) ? !!c.contaBancariaId && c.contaBancariaId !== contaId : c.contaBancariaId !== contaId);

export const MSG_TRAZER = {
  semReceber: "Este recebimento está em outra conta. Trazê-lo para esta conta pede a permissão Financeiro › Contas a receber.",
  semPagar: "Este pagamento está em outra conta. Trazê-lo para esta conta pede a permissão de lançar contas a pagar (Financeiro › Fluxo de caixa).",
} as const;

/** O aviso antes de conciliar (vale também para a baixa sem conta): "1 lançamento passa para a conta Itaú ao conciliar." */
export const avisoOutraConta = (n: number, conta: string) =>
  (n === 1 ? `1 lançamento passa para a conta ${conta} ao conciliar.` : `${n} lançamentos passam para a conta ${conta} ao conciliar.`);
