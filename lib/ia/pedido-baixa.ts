/**
 * Frivo IA: a fala conta que uma conta foi paga ou recebida? "Rec. 2.700 c/ desc 50 pix inter" e "a padaria deu 200 hoje"
 * pedem a baixa tanto quanto "dá baixa na padaria". Puro, sem banco: lê só as palavras da pessoa (já normalizadas).
 *  - pede com a ordem ("dá baixa", "marca como paga") ou conta o que foi pago, recebido ou quitado;
 *  - ou diz um valor junto de como o dinheiro andou ("deu", "caiu", "transferi") ou do que é próprio da baixa (juros,
 *    multa, desconto, parcial);
 *  - consulta, promessa, hipótese, despesa nova e outra ação sobre a conta ficam de fora.
 */
const ORDEM = /\b(?<!\bnao )(?<!\b(?:quem|ja|como) )(?:d[ae]r? (?:a |uma )?b[ai]+xa|(?:pode|quero|preciso) (?:dar (?:a )?)?baix\w+|marca (?:\w+ ){0,4}como (?:pag|receb|quit)\w+|baixa)\b(?! (?:de|da) (?:ontem|hoje|semana))/;
/** Pago, recebido e quitado, com os erros de digitação comuns. O infinitivo e o "paga" do que costuma ser ficam de fora */
const FEITO = /\b(?:p[au]{0,2}g(?:u?ei|u?ie|amos|aram|ou+|os?|as|a|to|a?m\w*to)?|(?:re?ce?be?)(?!r\b|rem\b|iment|ivel|iveis)\w*|rec|q[iu]+t(?!ar\b)\w*|liquid(?!ar\b)\w*|terminei de pagar|acert(?:ei|ou|aram)|(?:consegui|pode) (?:pagar|quitar))\b/;
const ANDOU = /\b(?:ca(?:iu|iram)|entr(?:ou|aram)|dep[so]+it(?!ar\b)\w*|tra[ns]+feri\w*|de[iu]|mand(?:ei|ou)|pass(?:ei|ou)|trouxe|deix(?:ou|aram)|sai(?:u|ram)|tirei|encerr(?:ei|ou)|abat[ie]u?|perdoei|compensou|foram|antecip\w*)\b/;
const PROPRIO = /\bj[uros]{3,5}\b|\bmulta\b|\bde[sz]*[ocn]+t?[oc]?\b|\bdesc\b|\babatimento\b|\bparc(?:ial)?\b|\bpix+\b|\bted\b|\bcheque\b|\bdevendo\b|\b(?:no|em) dinheiro\b|\bna conta\b|\btransferencia\b|\ba menos\b|\b(?:itau|inter|caixa)\b/;

const OUTRA = new RegExp([
  // consulta
  String.raw`^(?:e |mas |ai |me (?:diz|fala) )?(?:quant[oa]s?|qua(?:l|is)|quem (?!pagou (?:hoje |ontem )?foi)|como|cade|onde|quando|sera|tem |porque|por que|mostra|lista|ve |confere|confirma|compara|extrato|imprime|total|o que|me (?:mostra|manda|fala|explica|lembra)|quero (?:ver|o|a)\b|preciso d)`,
  String.raw`\b(?:relatorio|conta vencida\?|falta quanto|quanto (?:paguei|entrou|falta)|nao achei|ultima vez)\b`,
  // outra ação, ou o que já está lançado
  String.raw`^(?:\w+ )?(?:cancel|apag|exclu|desfa|corrig|estorn|anex|renegoc|parcela|prorrog|emit|ger|agend|bloque|ativ|cadastr|cobra|aument|divid|faz|transfere|imprim|inverte|liga)\w*\b(?! (?:unica|do compressor|foi|d[aeo]))`,
  String.raw`^(?:muda|altera|troca|inclui|parabeniza|lanca a|nao foi|tira o|deixa a|coloca|manda|abre|preciso)\b`,
  String.raw`\b(?:lanc\w*|registra) (?:\w+ ){0,3}(?:despesa|conta|gasto)|\bcomo despesa\b|\blanca$|\bd[ao] equipe\b.*\blanca\b`,
  String.raw`\b(?:recebi|recebemos|chegou|entrou) (?:\w+ )?(?:orcamento|mercadoria|nota|material|pecas?|cliente|chamado|ligacao|mensagem|visita|proposta)\b|\b(?:mico|promessa)\b`,
  // ainda não foi pago
  String.raw`\bnao (?:da|de|dei|paguei|pagou|recebi|receberam|compensou|caiu)\b|\bse (?:eu|a|o|ele|eles|pode)\b|\b(?:vou|vai|vao|disse que|diz que|prometeu) (?:pag|deposit|receb|quit)\w*|\b(?:sempre|so) pag\w+ quando\b|\bsempre pag\w+|\b(?:jura|acha) que\b|\bpaga ou\b|\bsimulacao\b|\bno orcamento\b|\bte aviso\b`,
].join("|"));
/** A própria pessoa não sabe a conta, o valor ou a data: dinheiro não se prepara em cima de "acho que" */
export const baixaEmDuvida = (t: string) => /\bacho que\b|\bsei la\b|\bnao (?:sei|lembro)\b|\bou (?:foi|foram|era|eram)\b|\buns 1000\b|\b2 1 pouco\b/.test(t);

/** Os números que não são dinheiro: data, conta, nota e parcelas */
const NAO_E_VALOR = /\b\d{1,2}\/\d{1,4}(?:\/\d{2,4})?\b|\bdias? \d{1,2}\b|\bos-\d+\b|\b(?:nf|nota|cp|cr)[ -]?\d+\b|\b\d+ ?(?:x|vezes|parcelas|dias|meses|por cento)\b/g;
const temValor = (t: string) => /\b\d{2,}\b/.test(t.replace(NAO_E_VALOR, " "));

/** Conta o que já andou, com valor: um mês citado é do que falta ("o resto fica para janeiro"), não o período de uma consulta */
export const baixaDita = (t: string) => temValor(t) && falaBaixa(t);

/** `t`: a fala normalizada */
export function falaBaixa(t: string): boolean {
  if (/^(?:como|quem(?! pagou (?:hoje |ontem )?foi)|desfaz|corrige|ja dei)\b/.test(t)) return false;
  if (/\bnao (?:da|dar|de) (?:a )?baixa\b/.test(t)) return false;
  if (ORDEM.test(t)) return true;
  if (OUTRA.test(t)) return false;
  const valor = temValor(t);
  if (/\?\s*$/.test(t) && !baixaEmDuvida(t) && !(valor && /\b(?:paguei|recebi|quitei|transferi)\b/.test(t))) return false;
  return FEITO.test(t) || (/\b(?:ok|compensou)\b/.test(t) && PROPRIO.test(t)) || (valor && (ANDOU.test(t) || PROPRIO.test(t)));
}
