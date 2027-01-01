/**
 * Frivo IA: a fala pede a compra de peça ou material? "Pede o compressor da 301", "compra o que falta da padaria",
 * "5 kg R410A, polar" e "tubo + motor 302" pedem. Puro, sem banco: lê só as palavras da pessoa (já normalizadas).
 *  - pede com a ordem de comprar ou de pedir, com o que falta, ou só com a peça e a quantidade, como numa lista;
 *  - consulta, compra já feita, movimento de estoque, recado a alguém e outra ação ficam de fora.
 */
const COMPRAR = /\b(?:co?[mnpr]{2,3}r?[ae]r?|c[omp]{3}r[ae]r?|aompra|e[nm]com\w*|solicit\w*|provid\w*|rep(?:or|oe|onha)|faz(?:er)? a compra|deixa comprado|manda (?:buscar|vir)|consegue|fecha com|pdido|pedidi?o)\b/;
const PEDIR = /\b(?:p[ea]de|pe?dri?|pdae|ped[ei]r?|ped)\b|\b(?:que|para a? \S+( \S+)?|, |\? )peca\b|^peca\b/;
const PRECISAR = /\b(?:pr[es]{1,2}[cs]?i[sc][ao]\w*|vou precisar|quero|qeuro|preciso|me ve|falt\w*|flat?a|fata|acab(?:ou|ando)|continua sem|sem aquele)\b/;
const PECA = /\b(?:pecas?|pcs?|materia\w*|faltantes?|comp(?:re\w+)?|conpre\w+|cap(?:a\w*|c\w*)?|tubos?|tb|cano|mot(?:or\w*|ro)?|moto|moror|placas?|plcas?|palcas?|gas|fluid\w*|r-?\d{2,3}[a-z]?|filtros?|correia|rolamento|sens\w*|valvulas?|contat\w*|controles?|isolamento|cabos?|fita\w*|dreno|bom?ba|solda|nitrogenio|abracad\w*|parafus\w*|furadeira|alicate|macar\w*|mangueira|kit|trans?f\w*|trasnf\w*|estoque|bactericida)\b/;
const QUANTIA = /(?:^|[\s+:,])\d+(?:[.,]\d+)? ?(?:un|unid\w*|m|mt\w*|metros?|kg|kilos?|quilos?|litros?|rolos?|pecas?|cilindros?|[a-z]{3,})\b/;

const OUTRA = new RegExp([
  // consulta
  String.raw`^(?:e |mas |ai )?(?:quant[oa]s?|qua(?:l|is)|como(?! a gente ficou)|cade|onde|quando|por ?que|quem|sera|vale a pena|posso|se eu|tem (?!que (?:pedir|comprar|repor|encomendar)|1 servico)|se (?!der|possivel)|quero ver|pedi |me mostra|mostra|lista|exporta|imprime|compara|queria saber|faz 1 lista|faz o inventario|ja compraram|o preco|a compra d\w+ .{0,30} foi)\b`,
  // já comprou, já chegou, ou ainda não é para comprar
  String.raw`\b(?:comprei|compramos|comprou|ja (?:comprei|chegou|comprou)(?!.*\b(?:so o|so a)\b)|recebi|recebemos|paguei|paga|chegou|entrou|atrasou|veio|nao (?:compra|pede)|deixa o pedido|para depois|to pensando|acho que vamos|vamos ter que)\b(?!.*\b(?:compra|pede) (?:mais|outr))`,
  // recado a alguém
  String.raw`\bpede (?:para (?!mim|entregar|gente|a gente|ontem|hoje|amanha|a? ?(?:os|uti|padaria|sta|escola|preventiva)\b)|desculpa|a assinatura)|\bpede para \S+(?: \S+)? (?:confirm|pass|lig|assin|vir|trazer|mand|esper)\w*|\bpede (?:pro|para [oa]) (?!hospital|escola|padaria|estoque|ontem|hoje|amanha)|\b(?:avisa|fala para|me lembra|cobra|pergunt\w*)\b`,
  // outra ação
  String.raw`^(?:\w+ )?(?:cancel\w*|cadastr\w*|ajust\w*|atualiz\w*|muda|troca|transfer\w*|reserva|baixa|da (?:entrada|baixa)|lanca|anexa|aprova|desfaz|devolve|vende|instala|marca|fecha a os|tira|adiciona|coloca|abre 1 os|faz 1 orcamento)\b`,
  String.raw`\b(?:orcamento (?:da|do|de troca)|previsto da|garantia|inventario|despesa|cotac(?:ao|oes)|aprovacao|como (?:recebid|entregue)\w*|fornecedor do pedido|quem pediu|a mais, devolve|preciso devolver|com defeito|no lugar d)\b`,
].join("|"));

/** "Só o motor, o tubo eu já comprei": a parte já comprada sai, e o resto é o pedido */
const JA_COMPRADO = /,? (?:o|a|os|as) \S+ (?:eu |a gente )?ja (?:comprei|compramos|chegou|chegaram)\b/;

/** `fala`: já normalizada */
export function falaCompra(fala: string): boolean {
  const t = fala.replace(JA_COMPRADO, "");
  const ordem = COMPRAR.test(t) || PEDIR.test(t);
  // "O que a 302 precisa e não tem, pede": a ordem no fim vale mais do que o começo de pergunta
  if (OUTRA.test(t)) return false;
  if (ordem) return true;
  if (/\bus(?:ou|ei|amos|aram)\b/.test(t)) return false;
  if (/\?\s*$/.test(fala)) return false;
  // "Falt. OS 302, casa do cobre", "preciso do que está em falta", "compressor p/ o hospital"
  if (/\bfalt\w*\.? (?:d[ao] )?(?:os )?\d{3}\b|\bos ?-?\d{3} falt|^falt\.|\bpreciso do que (?:ta |esta )?(?:em )?falt/.test(t) || /^(?:\d+ )?(?:compressor|motor|capacitor|placa|tubo)\w* (?:p\/|para) /.test(t) || (PECA.test(t) && /\bentrega direta\b/.test(t))) return true;
  return PECA.test(t) && (PRECISAR.test(t) || QUANTIA.test(t) || /\bos ?-?\d|\b\d{3}\b/.test(t)) || (/^\d/.test(t) && QUANTIA.test(` ${t}`));
}
