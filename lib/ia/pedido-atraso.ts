/**
 * Frivo IA: as palavras com que a pessoa pede para AVISAR O CLIENTE DO ATRASO (lib/ia/falhas › PEDIDO). Sem um verbo certo:
 * vale a frase que fala em dizer algo a alguém ("deixa eles cientes", "dá um toque", "manda e-mail", "fulano precisa
 * saber") e também em atraso, chegada ou hora; ou a que diz só o atraso de hoje ("a filial vai atrasar 1h30"). Os erros de
 * digitação comuns entram ("avias", "infroma", "atrazo", "xegar"). Quem pergunta ou pede uma lista não pede aviso.
 * Recebe o texto de `normalizarFala`: sem acento, minúsculo, com os números em algarismos.
 */
const PERGUNTA = String.raw`^\W*(?:(?:e |me )?(?:(?:para |pro )?quem(?! esta esperando)|alguem|te(?:m|ve) (?:alg\w+|quant\w*|visitas?|contas?)|qua(?:l|is|nto\w*|nta\w*|ndo)|onde|como|cade|por ?que|o que|que horas|mostr\w*|list\w*|resum\w*)|me (?:fal|di[zg]|inform|avis)\w*|(?:as |os )?(?:contas|clientes|faturas|boletos|visitas|cobrancas))\b|.*\b(?:foi|foram|ja) (?:enviad|avisad|mandad)[ao]s?\b.*\?`;
const DIZER_A_ALGUEM = String.raw`\b(?:a[vb][isz]{1,3}[a-z]*|i[nm]f[or]{2}m\w*|com?uni\w*|not[ie]?fi?c\w*|recad\w*|e-?m[aei]\w{0,3}l\w*|msg|mens\w*|zap|saib\w*|sab(?:er|endo|iam?)|ciente\w*|toque|alo|satisfac\w*|des[clu]{3}pa\w*|justific\w*|explic\w*|e[scr]{2,4}e\w*|dispar\w*|segur\w*|fal(?:a|ar|e|ando)|fla|di[zs]\w*|ped[ei]\w*|dig[ao]|m(?:an|na)d\w*|pass\w* (?:isso|essa)|re(?:s)?post\w*|formaliz\w*|(?:para|pro|pros|p/|ao|com|c/) (?:[oa] )?(?:eles?|elas?|cli\w*|pessoal|dono|sindico|responsave\w*|recepcao))(?![a-z])`;
const ATRASO = String.raw`atra[sz](?!ad[ao]s?\b)\w*|atars\w*|demor\w*`;
const HORA_OU_CHEGADA = String.raw`\b(?:${ATRASO}|(?:ch?|x)eg\w*|cheag\w*|receber|previs\w*|mais tarde|fim da (?:tarde|manha)|\d{1,2},5|esper\w*|horarios?|na hora|nova hora|daqui|comec\w*|so (?:as|la|depois)|\d{1,2} ?(?:h|hrs?|hs|min\w*|horas?|hroas?|e \d+)|\d{1,2}:\d\d|(?:as|para|pras|das) \d{1,2}|meia hora|meio.dia)(?![a-z])`;

export const PEDE_AVISO_DE_ATRASO = new RegExp([
  String.raw`(?!${PERGUNTA})(?=.*${DIZER_A_ALGUEM})(?=.*${HORA_OU_CHEGADA})`,
  // O atraso dito, sem dizer "avisa": "a filial do bom preço vai atrasar 1h30", "OS 402 atrasou 20 min"
  String.raw`(?!${PERGUNTA})(?=.*\b(?:${ATRASO})\b)(?=.*(?:\b(?:vai|vou|vamos|deve)\b|\d+ ?(?:h|m)))`,
].map((x) => `^${x}`).join("|"), "s");
