/**
 * A planilha enviada de novo (a mesma, a corrigida ou a exportada outro dia) contra o que já está no Frivo. Puro: a
 * prévia e a gravação de receitas e de despesas leem daqui.
 *  - a parcela paga em parte entra pelo saldo, e o saldo muda a cada pagamento no sistema anterior. O valor inteiro dela
 *    fica escrito no histórico da conta, e é por ele que a parcela é reconhecida depois;
 *  - a conta que mudou de vencimento no Frivo continua reconhecida pelo vencimento original;
 *  - a que já está lançada e foi paga no sistema anterior depois da primeira importação avisa: o Frivo não dá baixa sozinho;
 *  - a que só se parece com outra (descrição, valor ou situação diferente) entra, com aviso.
 */
import { formatarMoeda } from "@/lib/utils";

export interface ContaNoFrivo {
  id: string; numero: string;
  /** Cliente (receita) ou fornecedor (despesa) */
  pessoa: string | null;
  descricao: string;
  /** "AAAA-MM-DD" */
  vencimento: string;
  /** Em centavos */
  valor: number; aberto: number;
  situacao: "aberta" | "baixada" | "cancelada";
}
export interface ContasNoFrivo {
  porId: Map<string, ContaNoFrivo>;
  /** Pessoa, vencimento e valor; e pessoa, descrição e vencimento → as contas que combinam */
  parecidas: Map<string, string[]>;
  /** Chave da conta cancelada ou excluída pela pessoa (não pelo desfazer da importação) → o número dela */
  tiradas: Map<string, string>;
  /** As contas bancárias sem a data do saldo inicial: id → nome */
  semSaldoInicial: Map<string, string>;
}

const centavos = (v: number) => Math.round(v * 100);
const dataBR = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");
const moeda = (c: number) => formatarMoeda(c / 100);

/* ───────── A parcela paga em parte ───────── */

/** Também é como esses registros são achados no banco */
export const PAGA_EM_PARTE = "paga em parte no sistema anterior";
/** Vai no histórico da conta: diz de onde veio o valor e guarda o valor inteiro da parcela */
export const detalheDoSaldo = (saldo: number, parcela: number) => `saldo de ${moeda(centavos(saldo))} da parcela de ${moeda(centavos(parcela))}, ${PAGA_EM_PARTE}`;
/** O valor inteiro (reais) escrito por `detalheDoSaldo` */
export function parcelaDoDetalhe(detalhe: string | null | undefined): number | undefined {
  const m = detalhe?.includes(PAGA_EM_PARTE) ? /da parcela de R\$\s*([\d.]+,\d{2}), paga em parte/.exec(detalhe) : null;
  return m ? Number(m[1].replace(/[.,]/g, "")) / 100 : undefined;
}

/* ───────── As chaves: de cada conta do Frivo e de cada linha ───────── */

/** A conta como o banco a devolve, do lado que for. Valores em reais, datas em "AAAA-MM-DD" */
export interface ContaLida {
  id: string; numero: string; pessoa: string | null; descricao: string; codigoReferencia: string | null;
  vencimento: string; vencimentoOriginal: string | null; valor: number; aberto: number; situacao: ContaNoFrivo["situacao"];
  /** Paga em parte antes de vir para o Frivo: o valor inteiro da parcela */
  parcela?: number;
}
type ParaChave = Pick<ContaLida, "pessoa" | "descricao" | "codigoReferencia" | "vencimento" | "valor">;
/** A chave de um lado (chaveReceita ou chaveDespesa) */
export type Chave = (c: ParaChave) => string;

/** Tudo por que uma conta do Frivo é reconhecida: o vencimento de hoje e o original, o valor e o da parcela inteira */
export function chavesDaContaLida(c: ContaLida, chave: Chave): string[] {
  const ks: string[] = [];
  for (const vencimento of c.vencimentoOriginal && c.vencimentoOriginal !== c.vencimento ? [c.vencimento, c.vencimentoOriginal] : [c.vencimento]) {
    if (c.codigoReferencia?.trim()) ks.push(chave({ ...c, vencimento }));
    for (const valor of c.parcela ? [c.valor, c.parcela] : [c.valor]) ks.push(chave({ ...c, vencimento, valor, codigoReferencia: null }));
  }
  return ks;
}
/** Chave → conta. Duas contas com a mesma chave: vale a que tem hoje aquele vencimento e aquele valor */
export function indicePorChave(contas: ContaLida[], chave: Chave): Map<string, ContaLida> {
  const m = new Map<string, ContaLida>();
  for (const c of contas) { const k = chave({ ...c, codigoReferencia: null }); if (!m.has(k)) m.set(k, c); }
  for (const c of contas) for (const k of chavesDaContaLida(c, chave)) if (!m.has(k)) m.set(k, c);
  return m;
}
/**
 * Por que chaves procurar a linha, da mais certa para a menos. A linha com código só é a mesma conta pelo código: se a
 * do Frivo está sem código, ela entra com o aviso de parecida (pode ser a segunda de duas contas iguais no mesmo dia).
 */
export function chavesDaLinha(l: ParaChave & { parcela?: number }, chave: Chave): string[] {
  if (l.codigoReferencia?.trim()) return [chave(l)];
  return (l.parcela ? [l.valor, l.parcela] : [l.valor]).map((valor) => chave({ ...l, valor, codigoReferencia: null }));
}

/* ───────── A linha que já está no Frivo ───────── */

export interface LinhaLida { valor: number; baixa?: string | null; vencimento: string }
/** O que falta fazer à mão na conta que já existe e que, na planilha, foi paga depois. `valor`: o que falta na linha, em reais */
export function avisoDaJaLancada(c: ContaNoFrivo | undefined, l: LinhaLida, lado: "receber" | "pagar"): string | null {
  if (!c || c.situacao !== "aberta") return null;
  const registrar = lado === "receber" ? "o recebimento" : "o pagamento";
  if (l.baixa) return `Baixada na planilha em ${dataBR(l.baixa)} e em aberto no Frivo (${moeda(c.aberto)}). Registre ${registrar} na ${c.numero}.`;
  const falta = centavos(l.valor);
  return falta < c.aberto ? `Na planilha faltam ${moeda(falta)}; no Frivo, ${moeda(c.aberto)}. Registre ${registrar} da diferença na ${c.numero}.` : null;
}

export const chaveParecida = {
  valor: (pessoa: string | null | undefined, vencimento: string, cent: number) => `v|${pessoa || "-"}|${vencimento}|${cent}`,
  descricao: (pessoa: string | null | undefined, vencimento: string, descricao: string) => `d|${pessoa || "-"}|${vencimento}|${descricao}`,
};
export function contasParaComparar(lidas: ContaLida[], nomeComparavel: (s: string) => string): Pick<ContasNoFrivo, "porId" | "parecidas"> {
  const contas = lidas.map((c): ContaNoFrivo => ({ id: c.id, numero: c.numero, pessoa: c.pessoa, descricao: c.descricao, vencimento: c.vencimento, valor: centavos(c.valor), aberto: centavos(c.aberto), situacao: c.situacao }));
  const parecidas = new Map<string, string[]>();
  for (const c of contas) {
    if (c.situacao === "cancelada") continue;
    for (const k of [chaveParecida.valor(c.pessoa, c.vencimento, c.valor), chaveParecida.descricao(c.pessoa, c.vencimento, nomeComparavel(c.descricao))])
      parecidas.set(k, [...(parecidas.get(k) ?? []), c.id]);
  }
  return { porId: new Map(contas.map((c) => [c.id, c])), parecidas };
}

/** Uma linha que vai entrar, com o que é preciso para comparar */
export interface LinhaNova { linha: number; pessoa: string | null; descricao: string; vencimento: string; valor: number }
/**
 * Linha nova que se parece com uma conta do Frivo que nenhuma linha da planilha reconheceu: a descrição ou o valor foi
 * mudado no Frivo depois da importação, ou no sistema anterior. Avisa e deixa a pessoa decidir.
 */
export function avisosDeParecidas(linhas: LinhaNova[], reconhecidas: Set<string>, f: ContasNoFrivo | undefined, nomeComparavel: (s: string) => string): Map<number, string> {
  const avisos = new Map<number, string>();
  if (!f?.porId.size) return avisos;
  for (const l of linhas) {
    const achar = (k: string) => (f.parecidas.get(k) ?? []).map((id) => f.porId.get(id)!).find((c) => !reconhecidas.has(c.id));
    const valor = centavos(l.valor);
    const outroNome = achar(chaveParecida.valor(l.pessoa, l.vencimento, valor));
    const outroValor = achar(chaveParecida.descricao(l.pessoa, l.vencimento, nomeComparavel(l.descricao)));
    if (outroNome) avisos.set(l.linha, `Parecida com a ${outroNome.numero} (${outroNome.descricao}): mesma pessoa, vencimento e valor. Confira se é a mesma conta.`);
    else if (outroValor) avisos.set(l.linha, `Parecida com a ${outroValor.numero}, de ${moeda(outroValor.valor)}: mesma pessoa, descrição e vencimento. Confira se é a mesma conta.`);
  }
  return avisos;
}

/**
 * Duas linhas iguais e uma conta só no Frivo: a segunda pode ser outra conta (a tarifa lançada mais tarde no mesmo dia),
 * que ficaria de fora calada. `reconhecidas`: a linha e a conta que ela achou.
 */
export function avisosDeRepetidas(reconhecidas: { linha: number; id: string }[], f: ContasNoFrivo | undefined, nomeComparavel: (s: string) => string): Map<number, string> {
  const avisos = new Map<number, string>(), linhas = new Map<string, number>();
  for (const { linha, id } of reconhecidas) {
    const c = f?.porId.get(id);
    if (!c) continue;
    const n = (linhas.get(id) ?? 0) + 1;
    linhas.set(id, n);
    const iguais = (f!.parecidas.get(chaveParecida.valor(c.pessoa, c.vencimento, c.valor)) ?? []).filter((x) => nomeComparavel(f!.porId.get(x)!.descricao) === nomeComparavel(c.descricao)).length;
    if (n > Math.max(1, iguais)) avisos.set(linha, `Linha igual a outra, e no Frivo só há a ${c.numero}. Se são duas contas, escreva um código de referência nesta linha.`);
  }
  return avisos;
}

/* ───────── A linha igual a outra da mesma planilha ───────── */
export const msgLinhaIgual = (n: number) =>
  `Igual à linha ${n}. Se são duas contas, escreva um código de referência diferente em cada uma. Se é repetição, apague uma.`;

/* ───────── A baixa em conta sem saldo inicial ───────── */
export interface BaixaSemSaldo { conta: string; quantidade: number }
/** As contas bancárias sem saldo inicial que recebem baixas da planilha: nelas, a baixa antiga muda o saldo */
export function baixasSemSaldo(linhas: { status: string; dados?: Record<string, unknown> }[], sem: ReadonlyMap<string, string> | undefined): BaixaSemSaldo[] {
  const n = new Map<string, number>();
  for (const l of linhas) {
    const conta = l.dados?.contaBancariaId;
    if (l.status !== "criar" || typeof conta !== "string" || !sem?.has(conta) || !(l.dados?.dataRecebimento || l.dados?.dataPagamento)) continue;
    n.set(sem.get(conta)!, (n.get(sem.get(conta)!) ?? 0) + 1);
  }
  return [...n].map(([conta, quantidade]) => ({ conta, quantidade })).sort((a, b) => a.conta.localeCompare(b.conta, "pt-BR"));
}
export const avisoSemSaldo = (b: BaixaSemSaldo) =>
  `${b.conta} está sem saldo inicial: ${b.quantidade === 1 ? "1 baixa da planilha muda" : `${b.quantidade} baixas da planilha mudam`} o saldo dela. Informe o saldo e a data em Contas financeiras.`;
