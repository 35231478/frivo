/**
 * Revisar valores da conciliação (regras puras, sem banco), como no Conta Azul: a tela mostra cada lançamento escolhido
 * com Juros, Multa, Desconto, Tarifa e Baixa parcial, para vários de uma vez, até a soma fechar com o valor do banco.
 *
 *  - A conta em aberto se revisa inteira (ela ganha a baixa ao conciliar). O recebimento já lançado, sem tarifa, aceita só
 *    a Tarifa: é o boleto baixado pelo valor cheio que o banco credita líquido. O resto do que já foi baixado fica como está.
 *  - Recebimento: o dinheiro é o que abate a conta + juros + multa − desconto − tarifa.
 *  - Pagamento: o dinheiro é o saldo + juros + multa − desconto. Sem tarifa (como no Informar pagamento), e encargos só
 *    com o saldo inteiro: são as regras de motivoValorPagamento, as mesmas do Contas a pagar.
 *  - Baixa parcial: quanto da conta esta baixa abate; o resto fica em aberto. Vazia = o que falta inteiro.
 *
 * A tela e o servidor usam as mesmas funções. Valores em reais nas entradas, centavos nas contas.
 */
import { corpoDoPagamento, motivoEncargosRecebimento, motivoValorPagamento } from "@/lib/financeiro/detalhe-lancamento";
import { chaveDaDescricao, ehAberto, temBoletoEmitido, type CandidatoFrivo, type LinhaBanco } from "@/lib/financeiro/conciliacao";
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

/** O recebimento já lançado que ainda aceita a tarifa do banco (sem tarifa nenhuma) */
export const aceitaTarifa = (c: Pick<CandidatoFrivo, "origem" | "tarifa">) => c.origem === "RECEBIMENTO" && cent(c.tarifa) === 0;

/** O recebimento já lançado com a tarifa: o dinheiro que entrou, ou o motivo de não servir. `valor`: o que está lançado (reais) */
export function recebidoComTarifa(valor: number, r: CamposRevisao): { tarifa: number; dinheiro: number } | { erro: string } {
  if ([r.juros, r.multa, r.desconto, r.parcial].some((v) => cent(v) !== 0)) return { erro: MSG_DIFERENCA.soTarifa };
  if (cent(r.tarifa) < 0 || cent(r.tarifa) >= cent(valor)) return { erro: MSG_DIFERENCA.tarifaAlta };
  return { tarifa: reais(cent(r.tarifa)), dinheiro: reais(cent(valor) - cent(r.tarifa)) };
}

export const MSG_DIFERENCA = {
  soTarifa: "O que já foi recebido aceita só a tarifa do banco.",
  tarifaAlta: "A tarifa precisa ser menor que o valor recebido.",
  comTarifa: "Este recebimento já tem tarifa lançada: ele entra pelo valor que tem.",
  lancar: "Lançar a diferença como",
} as const;

export const revisaoMexida = (r: CamposRevisao | undefined) => !!r && (Object.values(r) as (number | null)[]).some((v) => cent(v) !== 0);

/**
 * A conta da janela com as revisões: quanto cada escolhido passa no banco, o total, a diferença e o primeiro motivo de
 * não fechar (null = pode conciliar).
 */
export function contaDaRevisao(linha: Pick<LinhaBanco, "valor">, escolhidos: Pick<CandidatoFrivo, "chave" | "origem" | "valor" | "tarifa">[], revisoes: Record<string, CamposRevisao>) {
  const entrada = cent(linha.valor) > 0;
  const banco = Math.abs(cent(linha.valor));
  const erros: Record<string, string> = {};
  const dinheiro: Record<string, number> = {};
  let soma = 0;
  for (const c of escolhidos) {
    const r = revisoes[c.chave];
    if (!(ehAberto(c) || aceitaTarifa(c)) || !revisaoMexida(r)) { dinheiro[c.chave] = c.valor; soma += cent(c.valor); continue; }
    const b = ehAberto(c) ? baixaRevisada(entrada, c.valor, r!) : recebidoComTarifa(c.valor, r!);
    if ("erro" in b) { erros[c.chave] = b.erro; dinheiro[c.chave] = c.valor; soma += cent(c.valor); continue; }
    dinheiro[c.chave] = b.dinheiro; soma += cent(b.dinheiro);
  }
  const comErro = Object.keys(erros).length > 0;
  return { banco: reais(banco), selecionado: reais(soma), diferenca: reais(banco - soma), dinheiro, erros, fecha: escolhidos.length > 0 && !comErro && soma === banco };
}

type Escolhido = Pick<CandidatoFrivo, "chave" | "origem" | "valor" | "tarifa" | "boletoEmitidoContaId">;

/** A diferença antes de revisar: o banco menos a soma dos escolhidos (centavos) */
const diferencaInicial = (linha: Pick<LinhaBanco, "valor">, escolhidos: Escolhido[]) =>
  Math.abs(cent(linha.valor)) - escolhidos.reduce((s, c) => s + cent(c.valor), 0);

/** A tarifa dividida por igual entre os recebimentos (o banco cobra a mesma de cada boleto); os centavos que sobram, nos primeiros */
function dividirTarifa(total: number, alvos: Escolhido[]): Record<string, CamposRevisao> | null {
  const base = Math.floor(total / alvos.length), sobra = total - base * alvos.length;
  const partes = alvos.map((_, i) => base + (i < sobra ? 1 : 0));
  if (alvos.some((c, i) => partes[i] >= cent(c.valor))) return null;
  return Object.fromEntries(alvos.map((c, i) => [c.chave, { ...REVISAO_VAZIA, tarifa: reais(partes[i]) }]));
}

/**
 * Lançar a diferença num toque: cada campo que fecha a conta sozinho, com a revisão já calculada. O banco a mais vira
 * juros ou multa; a menos, tarifa (só no recebimento), desconto ou baixa parcial. Juros, multa, desconto e parcial pedem
 * uma conta em aberto só; a tarifa se divide entre os recebimentos escolhidos. A conta com boleto não tem baixa parcial.
 */
export function formasDaDiferenca(linha: Pick<LinhaBanco, "valor">, escolhidos: Escolhido[]): { campo: keyof CamposRevisao; revisoes: Record<string, CamposRevisao> }[] {
  const dif = diferencaInicial(linha, escolhidos), entrada = cent(linha.valor) > 0;
  if (!dif || !escolhidos.length) return [];
  const abertas = escolhidos.filter(ehAberto);
  const unica = abertas.length === 1 ? abertas[0] : null;
  const na = (campo: keyof CamposRevisao, valor: number) => ({ campo, revisoes: { [unica!.chave]: { ...REVISAO_VAZIA, [campo]: reais(valor) } } });
  if (dif > 0) return unica ? [na("juros", dif), na("multa", dif)] : [];
  const alvos = entrada ? escolhidos.filter((c) => ehAberto(c) || aceitaTarifa(c)) : [];
  const tarifa = alvos.length ? dividirTarifa(-dif, alvos) : null;
  return [
    ...(tarifa ? [{ campo: "tarifa" as const, revisoes: tarifa }] : []),
    ...(unica && cent(unica.valor) + dif > 0 ? [na("desconto", -dif), ...(temBoletoEmitido(unica) ? [] : [na("parcial", cent(unica.valor) + dif)])] : []),
  ];
}

const PALAVRAS_DE_BOLETO = /\b(BOLETOS?|COBRANCAS?|TITULOS?|LIQUIDACAO)\b/;

/**
 * Como a tela abre, com a diferença já no campo mais provável (a pessoa troca à vontade): a mais vira juros. A menos, é
 * tarifa quando o banco fala de boleto, a conta tem boleto ou só há recebimento já lançado; desconto quando faltam só
 * centavos; e, no resto, baixa parcial.
 */
export function revisaoInicial(linha: Pick<LinhaBanco, "valor"> & { descricao?: string }, escolhidos: Escolhido[]): Record<string, CamposRevisao> {
  const vazias = Object.fromEntries(escolhidos.filter(ehAberto).map((c) => [c.chave, { ...REVISAO_VAZIA }]));
  const formas = formasDaDiferenca(linha, escolhidos);
  if (!formas.length) return vazias;
  const falta = -diferencaInicial(linha, escolhidos);
  const deBoleto = PALAVRAS_DE_BOLETO.test(chaveDaDescricao(linha.descricao ?? "")) || escolhidos.some(temBoletoEmitido) || !escolhidos.some(ehAberto);
  const campo = falta < 0 ? "juros" : deBoleto && formas.some((f) => f.campo === "tarifa") ? "tarifa" : falta < 100 ? "desconto" : "parcial";
  return { ...vazias, ...formas.find((f) => f.campo === campo)?.revisoes };
}

/** A forma que está valendo na tela (o botão apertado), ou null quando a pessoa dividiu de outro jeito */
export function formaEscolhida(formas: ReturnType<typeof formasDaDiferenca>, revisoes: Record<string, CamposRevisao>): keyof CamposRevisao | null {
  const campos = Object.keys(REVISAO_VAZIA) as (keyof CamposRevisao)[];
  const iguais = (a: Record<string, CamposRevisao>) => [...new Set([...Object.keys(a), ...Object.keys(revisoes)])]
    .every((k) => campos.every((c) => cent(a[k]?.[c]) === cent(revisoes[k]?.[c])));
  return formas.find((f) => iguais(f.revisoes))?.campo ?? null;
}
