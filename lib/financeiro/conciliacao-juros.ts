/**
 * O débito com juros que ninguém registrou (regra pura, sem banco): a conta de R$ 500,00 venceu, foi paga no banco com
 * atraso e o extrato traz R$ 512,40. O valor não bate com nada, então a linha ficava sem par. Aqui ela ganha uma
 * SUGESTÃO, à parte do par encontrado (que continua pedindo o valor igual): nada concilia por ela, nem sozinho nem em
 * lote. A pessoa abre o Revisar valores, com os juros já preenchidos, e confirma.
 *
 * Só sugere quando tudo isto vale: saída no banco; conta a pagar em aberto, já vencida no dia do débito; o fornecedor
 * escrito na linha do banco; e uma diferença do tamanho de multa e juros.
 */
import { distanciaDias, nomeConfere, tipoDaLinha, type CandidatoFrivo, type LinhaBanco, type PessoaDoBanco } from "@/lib/financeiro/conciliacao";

/** Até quantos dias de atraso a conta ainda é sugerida */
export const DIAS_COM_JUROS = 60;
/** O teto da diferença: multa de 10% mais 0,34% por dia de atraso (cerca de 10% ao mês). Acima disso não parece juros */
const MULTA = 0.1, JUROS_POR_DIA = 0.0034;

const cent = (v: number) => Math.round(v * 100);

export interface SugestaoComJuros { conta: CandidatoFrivo; juros: number }

/** Quanto de juros e multa explicaria este débito (centavos), ou null quando a conta não serve */
export function jurosDoDebito(linha: Pick<LinhaBanco, "dia" | "valor" | "descricao">, c: CandidatoFrivo, pessoas: readonly PessoaDoBanco[] = []): number | null {
  if (tipoDaLinha(linha) !== "SAIDA" || c.origem !== "PAGAR_ABERTA" || c.folha || c.dia >= linha.dia) return null;
  const atraso = distanciaDias(linha.dia, c.dia), falta = cent(c.valor), juros = Math.abs(cent(linha.valor)) - falta;
  if (atraso > DIAS_COM_JUROS || juros <= 0 || juros > falta * (MULTA + JUROS_POR_DIA * atraso)) return null;
  return nomeConfere(linha, pessoas)(c) === "CONFERE" ? juros : null;
}

/** A sugestão de cada linha sem par: a menor diferença e, no empate, o vencimento mais perto. Uma conta serve a uma linha só */
export function sugestoesComJuros(linhas: readonly LinhaBanco[], contas: readonly CandidatoFrivo[], pessoas: readonly PessoaDoBanco[] = []): Map<string, SugestaoComJuros> {
  const servem = linhas.flatMap((l) => contas.flatMap((conta) => { const j = jurosDoDebito(l, conta, pessoas); return j === null ? [] : [{ l, conta, j }]; }))
    .sort((a, b) => a.j - b.j || distanciaDias(a.l.dia, a.conta.dia) - distanciaDias(b.l.dia, b.conta.dia) || a.l.dia.localeCompare(b.l.dia) || a.l.id.localeCompare(b.l.id) || a.conta.chave.localeCompare(b.conta.chave));
  const r = new Map<string, SugestaoComJuros>(), usadas = new Set<string>();
  for (const { l, conta, j } of servem) {
    if (r.has(l.id) || usadas.has(conta.chave)) continue;
    r.set(l.id, { conta, juros: j / 100 }); usadas.add(conta.chave);
  }
  return r;
}

export const MSG_COM_JUROS = {
  titulo: "Parece esta conta, paga com juros",
  botao: "Revisar e conciliar",
  foraDoLote: "há conta que parece paga com juros; revise uma a uma",
} as const;
