/**
 * Frivo IA: a fala conta um gasto a lançar? Quem lança despesa raramente diz "lança": diz "gasolina 150 no posto, pago no
 * pix" ou "aluguel do andaime 560, boleto dia 19". Puro, sem banco: lê só as palavras da pessoa (já normalizadas).
 *  - pede com verbo ("lança", "registra", "pode pôr") ou conta o gasto feito ("paguei", "comprei", "gastei");
 *  - ou diz um valor em reais junto de quando vence, de como foi pago, das parcelas ou da moeda;
 *  - consulta, outra ação (trocar, excluir, dar baixa, cobrar), hipótese e pedido de não lançar ficam de fora.
 */
const DIA_SEMANA = "segunda|terca|quarta|quinta|sexta|sabado|domingo";
const MES = "janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro";

/** A ordem de lançar, que vale mesmo no meio de uma pergunta ("quanto foi, 240? vence dia 20, lança aí") */
const ORDEM = /\b(?<!\bnao )(?:lan[cs]+a|anota|registra|bota|poe|joga|(?:pode|podia|preciso|quero|queria|falta|so falta|(?:tem como|da para)(?: voce)?|(?:e|ajuda) (?:para|a)) (?:lan[cs]+ar?|anotar|registrar|botar|por|colocar))\b(?! (?:nada|(?:1 |uma )?receita|o ponto))/;
/** O gasto contado e os verbos de lançar, com os erros de digitação comuns */
const CONTA = /\b(?:pagu?ei|paguie|pagou|pagamos|gastei|gastou|gastamos|compr(?:ei|ie|ou|amos)|lan[cs]\w*|despe[sz]a\w*|registr\w*|cri[ae]r?|anot\w*|cadastr\w*|passei n[oa]|poe|coloc\w*|bot[ae]r?|repet\w*)\b/;

const OUTRA = new RegExp([
  // consulta
  String.raw`^(?:e |mas |ai |me (?:diz|fala) )?(?:quant[oa]s?(?! aos?\b)|qua(?:l|is)|quem|como|cade|onde|quando|sera|tem (?:algum|desconto|nota)|porque|por que|mostra|lista|ve|confere|compara|exporta|faz um relatorio|me (?:mostra|explica|lembra)|quero (?:ver|o (?:grafico|relatorio)))\b`,
  String.raw`\b(?:(?:as|das|quais|total de|ultim[ao]s?|por) despesas?|despesas? (?:lancada|repetida|fixa\b.{0,8}para)|projecao|despesas? .{1,20}\bcomo paga|despesas? (?:ja )?(?:esta|entra|aparece|sumiu)|relatorio|planilha)\b`,
  // outra ação, ou o que já está lançado
  String.raw`^(?:\w+ )?(?:cancel|apag|exclu|desfa|corrig|estorn|anex|aprov|bloque|renegoc|atualiz|duplic|emit)\w*\b`,
  String.raw`^(?:muda|altera|troca|divide|tira|transfere|passa|adia) (?:\d|[ao]s?\b|ess[ae]\b)`,
  String.raw`\b(?:da|dar|deu) baixa\b|\b(?:exclui|apaga|corrige)\b|\bd[ao] ultim[ao] despesa\b|\bessa nota na\b`,
  String.raw`\b(?:cri\w*|nova|cadastr\w*)\b.{0,12}\b(?:categoria|centro de custo)\b|\bcomo fornecedor\b|\bno orcamento\b|\borcamento de \d|\b(?:1|uma) receita\b|\bo ponto d[oa]\b|\babre uma os\b`,
  String.raw`\b(?:recebi|recebemos|preciso cobrar|emite)\b`,
  // ainda não é, ou não é para lançar
  String.raw`\bnao (?:precisa|lanc|registr|anot|esquec)\w*|\bse eu\b|\bpensando em\b|\bvou (?:comprar|negociar|ver)\b|\bdepois (?:eu )?te\b|\bano passado\b|\bnunca mais\b|\berrad[ao]\b|\bsumiu\b|\b(?:car[ao]|gastou) demais\b`,
].join("|"));

/** Os números que não são dinheiro: data, parcelas, medida, nota e documento */
const NAO_E_VALOR = new RegExp([
  String.raw`\b\d{1,2}/\d{1,4}(?:/\d{2,4})?\b`, String.raw`\bdias? \d{1,2}\b`, String.raw`\b\d{1,2} de (?:${MES})\b`, String.raw`\bos-\d+\b`, String.raw`\b(?:nf|nota|cp|cr)[ -]?\d+\b`,
  String.raw`\b\d+ ?(?:x|vezes?|ve[sz]es|parcelas?|mes(?:es)?|semanas?|dias|anos?|un|m|metros|kg|btus?|horas?|h|por cento)\b`,
].join("|"), "g");
const PISTA = new RegExp([
  String.raw`\bv[en]{1,2}[cs]\w*`, String.raw`\bpa?g[aouimt]\w*|\bpg\b|\bquitad\w*|\bace?r?t(?:o|ei|ado)\b|\bacrtei\b|\d,\d{2}\b|\bdebit\w*|\bde[sz]cont\w*|\bchegou\b|\b(?:passou|cobrou|custou|ficou|saiu|deu)\b`,
  String.raw`\bbol(?:eto|teo)?\b|\bpix+\b|\bc(?:art|rt)ao\b|\bcheque\b|\bchq\b|\bdin(?:heiro)?\b|\btra[ns]+f\w*`,
  String.raw`\br(?:eai|ia|eia)s\b|\brial\b|\brs?\b|\bcontos?\b|\bpilas?\b|\bcent(?:ro|o) de custo\b|\bcc\b|\bcat(?:egoria)?\b`,
  String.raw`\b\d+ ?(?:x|ve[sz]e?s|parcelas)\b|\bpor mes\b|\btoda semana\b|\bem duas\b`,
  String.raw`\bdia \d|\b\d{1,2}/\d{1,2}\b|\b\d{1,2} de (?:${MES})\b|\b(?:hoje|h?ontem?|amanha|semana que vem)\b|\b(?:na|para|no|e) (?:${DIA_SEMANA})\b`,
].join("|"));
/** A conta que chegou, sem o valor: o cartão pergunta quanto foi */
const CHEGOU = /\b(?:entrou|chegou|veio|mandou|mandaram)\b.{0,30}\b(?:conta|boleto|fatura|guia)\b/;

const temValor = (t: string) => /\b\d{2,}\b/.test(t.replace(NAO_E_VALOR, " "));

/** A pessoa contou um gasto sem dizer "lança": valor com vencimento, pagamento, parcelas ou moeda */
export const gastoDito = (t: string) => !OUTRA.test(t) && ((temValor(t) && PISTA.test(t)) || CHEGOU.test(t));

/** `t`: a fala normalizada; `crua`: como foi escrita, para ver se termina em pergunta */
export function falaDespesa(t: string, crua = ""): boolean {
  if (ORDEM.test(t) && !/\bno orcamento\b/.test(t)) return true;
  if (/\?\s*$/.test(crua) || OUTRA.test(t)) return false;
  return CONTA.test(t) || gastoDito(t);
}
