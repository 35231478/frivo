/**
 * Frivo IA: as palavras com que a pessoa pede para ACEITAR A SOLICITAÇÃO do cliente (lib/ia/falhas › PEDIDO). Quase nunca
 * é só "aceita": vale "pega", "encaixa", "assume", "dá o ok", "manda a Ana", "404 com o Bruno", com os erros de digitação
 * comuns. O que decide é o que fica de fora: consulta, recusa, aceite já feito, OS nova, visita que já existe, recado ao
 * cliente e aceite de outra coisa (orçamento, fatura, pedido de compra). Recebe o texto de `normalizarFala`.
 */
const ACEITAR = String.raw`\bac(?:eit|ieta|eta\b|c\b|eiy)\w*|\baseit\w*|\bace\b|\bass[iu]m\w*|\b(?:ok|sim)\b`;
const CHAMADO = String.raw`(?:ch?a?h?a?mad\w*|ch?a[hm]a[mh]?d\w*|solicita\w*|cham\b)`;

const FORA = [
  // Outra tarefa com o chamado no nome
  String.raw`^\W*(?:anexa|escrev\w*|me lembra|lembr\w*|imprim\w*|coment\w*)\b|\b(?:comando de voz|cartao|ferias|folga|o ponto|atestado|etiqueta|aplicativo|o preco|a compra)\b`, String.raw`^\W*(?:po\w+|bota|coloca|faz|inclui) .{0,15}\b(?:um|1) ${CHAMADO}`,
  // Recusa, e o que já foi aceito
  String.raw`\b(?:recus|negar?\b|nega\b|cancel|descart|desist|desmarc|desfaz|desfac)\w*`, String.raw`\bnao (?:e para|vamos|pega\b|atend\w*|respond\w*|agend\w*|aceit\w*|marc\w*|confirm\w*|da para (?:peg|aceit|atend)\w*)|\bainda nao (?!sei|decid|defin|tenho)`,
  String.raw`\b(?:ja foi aceit|aceitei|aceitou|aceitaram|que ja (?:confirm|aceit)|para pendente|nos pendentes)`, String.raw`\bja (?:esta )?marcad`,
  // Aceite de outra coisa
  String.raw`\b(?:orcament|propost|fatur|boleto|fornecedor|distribuidora|pedido de compra|cotac|descont|cobranc|pagament|notas? (?:da|do|fisc)|recebeu o)`,
  // OS nova e visita que não veio de chamado
  String.raw`\b(?:abr(?:e|ir|a)|cria\w*|registr\w*|cadastr\w*|anota\w*|lanc\w*|ger(?:a|ar|e))\b.{0,30}\b(?:os|ordem|servico|${CHAMADO})`, String.raw`\b(?:nova os|os nova|cliente novo|sem ligacao)\b|\bqr code\b`,
  String.raw`\b(?:agenda|marca|bota|poe|preciso de|manda) (?:uma|1) (?:os|visita|manutenc|instal|limpeza|higien|prevent|corret|vistoria)`,
  // A visita que já existe muda de dia ou de gente
  String.raw`\b(?:remarc|adia|antecip|redistribu|troc(?:a|ar|o)\b)\w*|\boutro dia\b|^\W*(?:tira (?!ess[ea] chamad)|muda|inverte|substitui|empurra a|deixa a? ?\S+ parad[ao]|passa (?:a |as |todas)|coloca a \w+ junto)\b`,
].map((x) => new RegExp(x));

/** Saem também, a não ser que a frase diga "aceita" com todas as letras: "reclamaram de novo, aceita esse chamado" */
const FORA_SEM_ORDEM = [
  // Conversa, reclamação e hipótese
  String.raw`^\W*(?:ok\W*$|obrigad|valeu|opa\b|deixa para la|beleza, mais tarde)`, String.raw`\b(?:reclam\w*|nao apareceu|esqueceu|ninguem respond\w*|da em nada|(?:foi|foram) mal atendid\w*|depois eu vejo|mais tarde a gente|outra conversa|eu decido|travou|aguenta)\b`,
  String.raw`\b(?:se|caso) (?:(?:eu|a gente) (?:aceit|peg|assum)|[oa] \w+ (?:aceita|pega|assumi)sse)\w*.*\?|^\W*(?:imagin|valeria|quando|em media|sera que (?:compensa|vale))`, String.raw`\b(?:livre|a agenda d[aeo])\b[^,]{0,25}\??$`,
  // Consulta: a pergunta começa a frase. "tem como pegar" e "como faço para pegar" são pedido
  String.raw`^\W*(?:e |me |ai |oi )*(?:quais|quant\w+|quem(?! sabe)|qual|que horas|onde|cade|por ?que|o que|list\w*|mostr\w*|ver\b|ve se|conf[ei]re\b|algum\w*|abre os detalhes|faz quanto|tem (?:${CHAMADO}|foto|visita|alg)|como (?:o cliente|a pessoa|funciona))`,
  String.raw`^${CHAMADO} pend`, String.raw`\b(?:qual|quem) (?:e |esta |foi |o |a )?(?:endereco|telefone|escalad)|, e qual\b|quer saber|ja respondeu`, String.raw`^o que\b|\bo que .{0,40}\bescrev`,
  // Só recado: avisar, perguntar, ligar
  String.raw`^\W*(?:avis\w*|fala|pergunt\w*|ped[ei] (?:para|pro|a)\b|liga|comunic\w*|manda (?:mensagem|um oi|o link)|responde o fornecedor)\b(?!.*\baceit\w*)`, String.raw`\bestamos analisando\b`,
].map((x) => new RegExp(x));
const ORDEM = /(?<!quando )(?<!quando a gente )(?<!nao )(?<!caso eu )\b(?:aceita|aceite|assume|pode (?:aceitar|assumir)|pode fazer|faz (?:ai|para mim))\b/;

const PEDE = [
  ACEITAR,
  String.raw`\b(?:co[nmfi]{2,4}r?m\w*|conf\b|cfm\b|a[gj]e?n?d[ae]?\w*|agd\w*|ag\b|encaix\w*|ecaixa|mar(?:c|qu|ac)\w*|peg\w*|pg\b|pux\w*|abrac\w*|atend\w*|atnede|respo\w*|resp\b|top[ao]\b|toca\b|cola\b|crav\w*|solta\b|embarc\w*|segura\b|acode\b|liber\w*|amarr\w*|fech\w*|escal\w*|despach\w*|bora\b)`,
  String.raw`\b(?:man?d\w*|bot\w*|po(?:e|nh)\w*|por (?!ai\b|aqui\b)|col?[ok]\w*|dei?x\w*|vai|fica|passa\w*|corre|chega|joga|mete|atende|cuid\w*|resolv\w*)\b`,
  String.raw`\bd[ae] (?:o |um )?(?:ok|sim|aceite|jeito)\b|bate o martelo`,
  // Só o chamado e quem vai: "402 com o Rafael", "404 p/ amanhã c/ Bruno", "filial: Ana, quinta 13h"
  String.raw`\bc/|\bcom (?:o|a|os) \w+|\b\d{1,2} ?h\b|\b(?:sexta|segunda|terca|quarta|quinta|sabado|amanha|hoje)\b|${CHAMADO}\b.*(?:→|->|:)|\bno ${CHAMADO}`,
].map((x) => new RegExp(x));

/** "aceiat", "aceiatr": as letras de aceita fora de ordem */
const letras = (p: string) => [...p].sort().join("");
const TROCADAS = new Set(["aceita", "aceitar", "aceite"].map(letras));
const trocou = (t: string) => t.split(/\W+/).some((p) => p.length > 5 && p.startsWith("a") && TROCADAS.has(letras(p)));

export const PEDE_ACEITE = { test: (t: string) => !FORA.some((x) => x.test(t)) && (ORDEM.test(t) || !FORA_SEM_ORDEM.some((x) => x.test(t))) && (trocou(t) || PEDE.some((x) => x.test(t))) };
