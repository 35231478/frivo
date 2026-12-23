/**
 * Revisar valores da conciliação (regras puras, sem banco), como no Conta Azul: a tela mostra cada lançamento escolhido
 * com Juros, Multa, Desconto, Tarifa e Baixa parcial, para vários de uma vez, até a soma fechar com o valor do banco.
 *
 *  - Só a conta em aberto se revisa (ela ganha a baixa ao conciliar); o que já foi baixado entra pelo valor que tem.
 *  - Recebimento: o dinheiro é o que abate a conta + juros + multa − desconto − tarifa.
 *  - Pagamento: o dinheiro é o saldo + juros + multa − desconto. Sem tarifa (como no Informar pagamento), e encargos só
 *    com o saldo inteiro: são as regras de motivoValorPagamento, as mesmas do Contas a pagar.
 *  - Baixa parcial: quanto da conta esta baixa abate; o resto fica em aberto. Vazia = o que falta inteiro.
 *
 * A tela e o servidor usam as mesmas funções. Valores em reais nas entradas, centavos nas contas.
 */
import { corpoDoPagamento, motivoEncargosRecebimento, motivoValorPagamento } from "@/lib/financeiro/detalhe-lancamento";
import { ehAberto, type CandidatoFrivo, type LinhaBanco } from "@/lib/financeiro/conciliacao";
import { formatarMoeda } from "@/lib/utils";

const cent = (v: unknown) => Math.round(Number(v ?? 0) * 100);
const reais = (c: number) => c / 100;

/** O que a pessoa digitou para um lançamento (null = vazio) */
export interface CamposRevisao { juros: number | null; multa: number | null; desconto: number | null; tarifa: number | null; parcial: number | null }
export const REVISAO_VAZIA: CamposRevisao = { juros: null, multa: null, desconto: null, tarifa: null, parcial: null };
export interface RevisaoLancamento extends CamposRevisao { chave: string }

/** Os campos de cada lado, na ordem da tela */
export const camposDaRevisao = (entrada: boolean): (keyof CamposRevisao)[] =>
  (entrada ? ["juros", "multa", "desconto", "tarifa", "parcial"] : ["juros", "multa", "desconto", "parcial"]);
export const ROTULO_REVISAO: Record<keyof CamposRevisao, string> = { juros: "Juros", multa: "Multa", desconto: "Desconto", tarifa: "Tarifa", parcial: "Baixa parcial" };

/** O que vai para a baixa: `valor` é o parâmetro das funções de baixa de cada lado; `dinheiro`, o que passa no banco */
export interface BaixaRevisada { valor: number; jurosMulta: number; multa: number; desconto: number; tarifa: number; dinheiro: number; resta: number }

/** A baixa de uma conta em aberto com a revisão, ou o motivo de não servir. `falta`: o que está em aberto (reais) */
export function baixaRevisada(entrada: boolean, falta: number, r: CamposRevisao): BaixaRevisada | { erro: string } {
  const e = { juros: r.juros ?? 0, multa: r.multa ?? 0, desconto: r.desconto ?? 0, tarifa: r.tarifa ?? 0 };
  const abate = r.parcial ?? falta;
  if (!(cent(abate) > 0)) return { erro: "Informe a baixa parcial maior que zero." };
  if (cent(abate) > cent(falta)) return { erro: `A baixa parcial passa do que falta (${formatarMoeda(falta)}).` };
  if (entrada) {
    const motivo = motivoEncargosRecebimento(abate, e);
    if (motivo) return { erro: motivo };
    const dinheiro = cent(abate) + cent(e.juros) + cent(e.multa) - cent(e.desconto) - cent(e.tarifa);
    if (dinheiro <= 0) return { erro: "O recebimento precisa ficar acima de zero." };
    return { valor: abate, jurosMulta: reais(cent(e.juros) + cent(e.multa)), multa: e.multa, desconto: e.desconto, tarifa: e.tarifa, dinheiro: reais(dinheiro), resta: reais(cent(falta) - cent(abate)) };
  }
  if (cent(e.tarifa)) return { erro: "O pagamento não tem tarifa: lance a tarifa do banco como outra despesa." };
  const motivo = motivoValorPagamento(abate, e, falta);
  if (motivo) return { erro: motivo };
  const corpo = corpoDoPagamento(abate, e);
  return { valor: corpo.valor, jurosMulta: corpo.jurosMulta ?? 0, multa: corpo.multa, desconto: corpo.desconto, tarifa: 0, dinheiro: corpo.valor, resta: reais(cent(falta) - cent(abate)) };
}

export const revisaoMexida = (r: CamposRevisao | undefined) => !!r && (Object.values(r) as (number | null)[]).some((v) => cent(v) !== 0);

/**
 * A conta da janela com as revisões: quanto cada escolhido passa no banco, o total, a diferença e o primeiro motivo de
 * não fechar (null = pode conciliar).
 */
export function contaDaRevisao(linha: Pick<LinhaBanco, "valor">, escolhidos: Pick<CandidatoFrivo, "chave" | "origem" | "valor">[], revisoes: Record<string, CamposRevisao>) {
  const entrada = cent(linha.valor) > 0;
  const banco = Math.abs(cent(linha.valor));
  const erros: Record<string, string> = {};
  const dinheiro: Record<string, number> = {};
  let soma = 0;
  for (const c of escolhidos) {
    const r = revisoes[c.chave];
    if (!ehAberto(c) || !revisaoMexida(r)) { dinheiro[c.chave] = c.valor; soma += cent(c.valor); continue; }
    const b = baixaRevisada(entrada, c.valor, r!);
    if ("erro" in b) { erros[c.chave] = b.erro; dinheiro[c.chave] = c.valor; soma += cent(c.valor); continue; }
    dinheiro[c.chave] = b.dinheiro; soma += cent(b.dinheiro);
  }
  const comErro = Object.keys(erros).length > 0;
  return { banco: reais(banco), selecionado: reais(soma), diferenca: reais(banco - soma), dinheiro, erros, fecha: escolhidos.length > 0 && !comErro && soma === banco };
}

/**
 * Com uma conta em aberto só, o preenchimento mais provável da diferença: a mais vira juros; a menos, baixa parcial.
 * A pessoa troca à vontade (é só o começo da tela).
 */
export function revisaoInicial(linha: Pick<LinhaBanco, "valor">, escolhidos: Pick<CandidatoFrivo, "chave" | "origem" | "valor">[]): Record<string, CamposRevisao> {
  const abertas = escolhidos.filter(ehAberto);
  const inicial = Object.fromEntries(abertas.map((c) => [c.chave, { ...REVISAO_VAZIA }]));
  if (abertas.length !== 1) return inicial;
  const a = abertas[0];
  const dif = Math.abs(cent(linha.valor)) - escolhidos.reduce((s, c) => s + cent(c.valor), 0);
  if (dif > 0) inicial[a.chave] = { ...REVISAO_VAZIA, juros: reais(dif) };
  else if (dif < 0 && cent(a.valor) + dif > 0) inicial[a.chave] = { ...REVISAO_VAZIA, parcial: reais(cent(a.valor) + dif) };
  return inicial;
}
