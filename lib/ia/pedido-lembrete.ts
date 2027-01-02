/**
 * Frivo IA: a fala pede para cobrar quem está atrasado? "Cobra a padaria no zap", "lembrete p/ hosp + padaria" e "avisa o
 * santa clara que venceu" pedem. Puro, sem banco: lê só as palavras da pessoa (já normalizadas), com os erros comuns.
 *  - pede com a ordem de cobrar, com a mensagem que leva a cobrança, ou só com o assunto ("cobrança", "lembrete");
 *  - consulta, configuração, cobrança que a empresa recebeu, quem ainda vai pagar e outra ação ficam de fora.
 */
const COBRAR = /\b(?:cobr+(?:a|ar|e|em|ando|a[nr])|co(?:rb|v?r?b|vr)r?ar?|cob[aero]*r+a?r?|cobrnado|cob|ser cobrad[ao]s?)\b(?<!\b(?:de|do|tubos?|em) cobre)/;
const LEMBRETE = /\b(?:c[obarn]{3,7}[csz]+a?s?|cobr|lem[bre]{2,5}t\w*|lembr|inadi[mn]pl?\w*)\b/;
/** O assunto é conta que passou do prazo */
const ATRASO = /\b(?:atra[sz]\w*|ve[mn]c(?:eu|eram|id\w*|dia)|deve\w*|divida|nao pag\w+|regulariz\w*|penden\w*|em aberto|pass(?:ou|ado) do prazo|prazo foi|nao caiu|parad[ao] desde|nao deposit\w+)\b/;
const MANDAR = /\b(?:m[an]{1,5}d\w*|envi\w*|encaminh\w*|dispar\w*|avis\w*|lemb(?:ra|rar|re|ar)|cham[ae]r?|fal[ae]r?|diz para|pede|pedir|solicit\w*|d[ae]r? (?:1|um|uma) (?:toque|cutucad\w*)|cutuc\w*|apert[ae]r?|encost[ae]r?|acion\w*|n[ot]+ific\w*|d[ae] 1 aperto|corre atras|passa a regua)\b|\bpeca os? pagam/;
const PAGAMENTO = /\b(?:pagam\w+|pagar|pgto|acert\w+)\b|\bpede os? \d/;
const CANAL = /\b(?:zap\w*|zpa|what?s\w*|wpp|wats\w*|e-?mai?l\w*|emial|e-?m[ia]{2}l|e-?mali)\b/;

const OUTRA = new RegExp([
  // consulta
  String.raw`^(?:e |mas |ai )?(?:quant[oa]s?|qua(?:l|is)|como|cade|onde|quando|por ?que|tem (?!como cobrar|gente|.*\bcobra\b)|posso|se (?!der )|me mostra|exporta|quero 1 relatorio|o que)\b`,
  String.raw`^(?:quem (?:ta|esta|foi|nao|e|deve)|mostra|lista)\b(?!.*\b(?:leva|manda|cobra|dispara|envia|notific\w*)\b)|^quem da equipe\b`,
  String.raw`\b(?:ja (?:respondeu|foi|cobrou)|foi enviada|deu erro|a parte|a diferenca|o texto|texto d[ao]|sai quando|ja sair?am|pode ser por|o cliente pode|vale a pena|acho chato|resumo|meu e-?mail)\b`,
  // não é para cobrar agora, ou quem cobra é a pessoa
  String.raw`\bnao (?:precisa |e para )?(?:cobr|mand|envi)\w*|^vou\b|\b(?:me lembra|para mim:? ligar|vai cobrar|me cobr\w+|(?:ta|esta) cobrando (?!da)|automatic\w*|agendar|canal|regua|engano|reclam\w+)\b`,
  String.raw`\b(?<!\bque ser )cobr(?:ou|ei|amos|aram|ad[ao]s?)\b(?!.*\bcobra\b)|\b(?:recebi|chegou) (?:\w+ |e-?mail de ){0,2}cobranca`,
  // outra ação
  String.raw`^(?:\w+ )?(?:cadastr\w*|cancel\w*|desliga|ativa|muda|corrig\w*|ajust\w*|emit\w*|renegoc\w*|prorrog\w*|protest\w*|bloque\w*|anex\w*|perdo\w*|coloca|troca|refaz|tira|lanc\w*|da baixa|da 1 desconto|gera|abre)\b`,
  String.raw`\bcobr\w+ o fornecedor|\b(?:orcamento|nota fiscal|recibo|relatorio|natal|comprovante)\b|\b(?:tecnico|equipe|visita) vai\b`,
].join("|"));

/** "menos a padaria", "só tira o santa clara": a lista de todos tem de sair sem alguém */
export const tiraAlguem = (t: string) => /\b(?:menos|exceto|excecao|tirando|poupando|so tira|nao (?:manda|cobra)\w*)\b(?! (?:de )?\d)/.test(t);

/** `dita`: a fala normalizada */
export function falaLembrete(dita: string): boolean {
  // "cobra todo mundo, só não manda para a padaria": o pedido é o que vem antes
  const t = dita.replace(/\b(?:mas|so) (?:.* )?nao (?:manda|cobra)\w*\b.*$/, (fim) => (/\b(?:cobra|dispara) /.test(fim.replace(/\bnao cobra/, "")) ? fim.replace(/\bnao (?:manda|cobra)\w*/, "") : ""));
  if (OUTRA.test(t)) return false;
  if (COBRAR.test(t) || LEMBRETE.test(t)) return true;
  if (/\?\s*$/.test(dita) && !MANDAR.test(t)) return false;
  return MANDAR.test(t) && (ATRASO.test(t) || PAGAMENTO.test(t)) || (CANAL.test(t) && ATRASO.test(t));
}
