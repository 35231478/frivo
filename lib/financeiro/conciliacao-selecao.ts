/**
 * Conciliação, a barra de seleção e o rascunho de cada linha do banco (regras puras, sem banco), como no Conta Azul:
 *  - o grau da sugestão: "Encontramos" (mesmo valor e mesma data) ou "Quase lá" (mesmo valor, até 5 dias de diferença, ou
 *    a mesma data com o nome de outra pessoa na linha do banco);
 *  - o menu Selecionar lançamentos (Todos, Encontramos, Quase lá, Com alguma sugestão, Sem lançamento sugerido);
 *  - o rascunho: o que a pessoa preencheu no Novo lançamento ou na Nova transferência de uma linha, antes de conciliar;
 *  - Editar em lote: aplica os campos preenchidos nas linhas selecionadas de cada lado (recebimento, pagamento).
 */
import { diasDoPar, nomeConfere, tipoDaLinha, type CandidatoFrivo, type LinhaBanco, type SugestaoLancamento } from "@/lib/financeiro/conciliacao";

export type GrauSugestao = "ENCONTRAMOS" | "QUASE_LA";
export const ROTULO_GRAU: Record<GrauSugestao, string> = { ENCONTRAMOS: "Encontramos", QUASE_LA: "Quase lá" };
/** O que o selo quer dizer (na dica do selo) */
export const EXPLICA_GRAU: Record<GrauSugestao, string> = { ENCONTRAMOS: "Mesmo valor e mesma data.", QUASE_LA: "Mesmo valor, com a data ou o nome diferente." };

export const grauDoPar = (linha: Pick<LinhaBanco, "dia" | "descricao" | "valor">, par: Pick<CandidatoFrivo, "dia" | "compra" | "ciclo" | "origem" | "descricao" | "nome" | "razaoSocial">): GrauSugestao =>
  (diasDoPar(linha, par) === 0 && (par.origem === "TRANSFERENCIA" || nomeConfere(linha)(par) !== "OUTRO") ? "ENCONTRAMOS" : "QUASE_LA");

/* ───────── Selecionar lançamentos ───────── */

export type SelecaoPendentes = "TODOS" | "ENCONTRAMOS" | "QUASE_LA" | "COM_SUGESTAO" | "SEM_LANCAMENTO";
export const ROTULO_SELECAO: Record<SelecaoPendentes, string> = {
  TODOS: "Todos os lançamentos", ENCONTRAMOS: "Encontramos", QUASE_LA: "Quase lá", COM_SUGESTAO: "Com alguma sugestão", SEM_LANCAMENTO: "Sem lançamento sugerido",
};

/** A linha para o menu: o grau do par que vale na tela (null = sem par) e se o Novo lançamento veio com sugestão */
export interface ItemSelecao { id: string; grau: GrauSugestao | null; sugestao: boolean; /** Devolvido ou devolução: nunca vem marcado como sugestão (lib/financeiro/conciliacao-devolucao) */ devolvida?: boolean }

export function idsDaSelecao(itens: ItemSelecao[], s: SelecaoPendentes): string[] {
  const serve = (i: ItemSelecao) => (s === "TODOS" ? true
    : s === "SEM_LANCAMENTO" ? !i.grau
    : i.devolvida ? false
    : s === "COM_SUGESTAO" ? !!i.grau || i.sugestao
    : i.grau === s);
  return itens.filter(serve).map((i) => i.id);
}

/** "0 registros selecionados", "2 pagamentos selecionados", "1 recebimento selecionado", "3 lançamentos selecionados" */
export function textoSelecionados(linhas: Pick<LinhaBanco, "valor">[]): string {
  const n = linhas.length;
  if (!n) return "0 registros selecionados";
  const entradas = linhas.filter((l) => tipoDaLinha(l) === "ENTRADA").length;
  const nome = entradas === n ? "recebimento" : entradas === 0 ? "pagamento" : "lançamento";
  return n === 1 ? `1 ${nome} selecionado` : `${n} ${nome}s selecionados`;
}

/* ───────── O rascunho de cada linha ───────── */

export interface RascunhoLinha {
  aba: "novo" | "transferencia";
  descricao: string;
  categoriaId: string;
  /** Cliente (entrada) ou fornecedor (saída) */
  contraparteId: string;
  centroCustoId: string;
  /** Nova transferência: a outra conta */
  outraContaId: string;
}

/** A descrição do banco vem em maiúsculas; o lançamento novo começa com ela em caixa de frase */
export const descricaoSugerida = (s: string) => (s === s.toUpperCase() ? s.charAt(0) + s.slice(1).toLowerCase() : s);

export const rascunhoInicial = (linha: Pick<LinhaBanco, "descricao">, s: SugestaoLancamento | null | undefined): RascunhoLinha => ({
  aba: "novo", descricao: s?.descricao || descricaoSugerida(linha.descricao), categoriaId: s?.categoriaId ?? "",
  contraparteId: s?.contraparteId ?? "", centroCustoId: s?.centroCustoId ?? "", outraContaId: "",
});

const MES_ABREVIADO = /^(JAN|FEV|MAR|ABR|MAI|JUN|JUL|AGO|SET|OUT|NOV|DEZ)[A-Z]*$/i;

/**
 * O pedaço da descrição do banco que se repete todo mês: o trecho seguido mais comprido sem número, data nem mês
 * ("TARIFA PACOTE SERVICOS 02/2027" vira "TARIFA PACOTE SERVICOS"). A regra procura o texto inteiro, então ele não pula
 * palavra. Sem nenhum trecho assim, a descrição como veio.
 */
export function textoQueSeRepete(descricao: string): string {
  const trechos: string[][] = [[]];
  for (const p of descricao.replace(/,/g, " , ").split(/\s+/).filter(Boolean)) {
    if (p === "," || /\d/.test(p) || MES_ABREVIADO.test(p) || !/[A-Za-zÀ-ú]/.test(p)) trechos.push([]);
    else trechos.at(-1)!.push(p);
  }
  const textos = trechos.map((t) => t.join(" "));
  return textos.reduce((m, t) => (t.length > m.length ? t : m), "") || descricao.replace(/,/g, " ").trim();
}

/** A regra que nasce da linha: a descrição do banco que se repete e o que a pessoa já preencheu no Novo lançamento */
export function regraDaLinha(linha: Pick<LinhaBanco, "valor" | "descricao">, r: RascunhoLinha) {
  const texto = textoQueSeRepete(linha.descricao);
  return {
    nome: descricaoSugerida(texto).slice(0, 80), tipo: tipoDaLinha(linha) === "ENTRADA" ? "RECEITA" as const : "DESPESA" as const,
    condicoes: [{ campo: "DESCRICAO" as const, operador: "CONTEM" as const, valor: texto }],
    // A descrição que veio do banco leva o mês dela: a regra usa a de cada linha nova
    descricao: r.descricao === descricaoSugerida(linha.descricao) ? "" : r.descricao,
    categoriaId: r.categoriaId, contraparteId: r.contraparteId, centroCustoId: r.centroCustoId, conciliar: true, ativo: true,
  };
}

/** O que falta para conciliar o rascunho (campo → mensagem); vazio = pronto. O cliente e o fornecedor são opcionais */
export function faltaNoRascunho(r: RascunhoLinha): Record<string, string> {
  const c: Record<string, string> = {};
  if (r.aba === "transferencia") {
    if (!r.outraContaId) c.outraContaId = "Escolha a outra conta da transferência.";
    return c;
  }
  if (!r.descricao.trim()) c.descricao = "Informe a descrição.";
  if (!r.categoriaId) c.categoriaId = "Escolha a categoria.";
  return c;
}
export const rascunhoPronto = (r: RascunhoLinha) => !Object.keys(faltaNoRascunho(r)).length;

/* ───────── Editar em lote ───────── */

/** Os campos da gaveta "Editar N selecionados": vazio = não muda. Categoria e pessoa são de cada lado */
export interface EdicaoEmLote {
  descricao: string;
  centroCustoId: string;
  entrada: { categoriaId: string; contraparteId: string };
  saida: { categoriaId: string; contraparteId: string };
}
export const EDICAO_VAZIA: EdicaoEmLote = { descricao: "", centroCustoId: "", entrada: { categoriaId: "", contraparteId: "" }, saida: { categoriaId: "", contraparteId: "" } };

/** O rascunho da linha com os campos preenchidos da edição (os vazios ficam como estavam) */
export function aplicarEdicao(r: RascunhoLinha, linha: Pick<LinhaBanco, "valor">, e: EdicaoEmLote): RascunhoLinha {
  const lado = tipoDaLinha(linha) === "ENTRADA" ? e.entrada : e.saida;
  return {
    ...r, aba: "novo",
    descricao: e.descricao.trim() || r.descricao,
    categoriaId: lado.categoriaId || r.categoriaId,
    contraparteId: lado.contraparteId || r.contraparteId,
    centroCustoId: e.centroCustoId || r.centroCustoId,
  };
}
export const edicaoTemAlgo = (e: EdicaoEmLote) =>
  !!(e.descricao.trim() || e.centroCustoId || e.entrada.categoriaId || e.entrada.contraparteId || e.saida.categoriaId || e.saida.contraparteId);
