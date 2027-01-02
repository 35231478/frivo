/**
 * Frivo IA: as palavras com que a pessoa pede para ENVIAR O ORÇAMENTO ao cliente (lib/ia/falhas › PEDIDO): "manda",
 * "solta", "dispara", "reenvia", "o cliente quer o orçamento", ou só "o da padaria", com os erros de digitação comuns. O que
 * decide é o que fica de fora: criar, alterar, aprovar e recusar orçamento, consulta, cobrança de resposta, envio de outro
 * documento e envio a quem não é o cliente. Recebe o texto de `normalizarFala`.
 */
/** "orçamwnto", "orlamento", "propotsa", "orsamento", "orc-503" */
const ORCAMENTO = String.raw`\b(?:o[rt]?[clsr]\w*m\w*t\w*|orca?m?|orcs|prop\w*t\w*|rascunhos?|rasc|prec?os?|valor(?:es)?)\b`;

const ORDEM = new RegExp(String.raw`\b(?:manda|envia|dispara|solta|reenvia) (?:logo )?(?:(?:pro|para o|ao) cliente|para el[ea]s?|(?:o|a) (?:orc|prop)\w*|voce)|[?,.] (?:se \w+,? |ou |entao |pode )*(?:manda|envia)\w*\b`);

const FORA = [
  // A frase começa pelo verbo de outra tarefa
  String.raw`^\W*(?:e |me |ai |ja |so |agora )*(?:cri[ae]\w*|mont[ae]\w*|orca (?:1|um|uma|\d+)\b|orcar|abr[ae]\w*(?! a (?:porteira|gaveta))|nov[ao]\b|comec\w*|ger[ae]\w*|calcul\w*|elabor\w*|mud[ae]\w*|alter[ae]\w*|corrig\w*|tir[ae]r? (?!do forno)|acrescent\w*|adicion\w*|inclu\w*|arredond\w*|anex\w*|cadastr\w*|aprov\w*|aceit\w*|recus\w*|cancel\w*|exclu\w*|apag\w*|volt[ae]\w*|desfa\w*|arquiv\w*|duplic\w*|copi\w*|clon\w*|baix\w*|imprim\w*|salv[ae]\w*|mostr\w*|ver\b|veja|fatur\w*|agend\w*|marc\w*|transform\w*|vir[ae]\w*(?! e )|esquec\w*|orden\w*|convert\w*|cobr[ae]r?\b|pergunt\w*|lig[ae]\w*|lembr[ae]r? (?!d)|registr\w*|confer\w*|confir\w*|guard\w*|ped[ei]\w*|solicit\w*|compar\w*|list\w*|pag[ae]r?)\b`,
  String.raw`^\W*(?:quero |vou |preciso |precisa |da para )?(?:fa[cz]\w*|ter|montar|criar) (?:de )?(?:1|um|uma|outr[ao]|nov[ao]|o orc\w*|a prop\w*)\b(?! envio)`, String.raw`^\W*(?:troc[ae]r?|poe|coloc\w*|bot[ae]r?|da) (?:a |o )?(?:(?:1|uma?) (?!gas|repeteco|jeito)|desc\w*|forma|frete|prazo|valid\w*|observ\w*|\d+ ?%|item|mao de obra|um toque)`,
  String.raw`\b(?:preciso|precisa) de (?:1|um|uma)\b|\bquero (?:imprimir|ver|fazer|mudar|alterar|saber)\b|\b(?:mudar|alterar) o\b|\bda(?:r)? \d+ ?%|\bdesconto\b|\bfollow\b|\bem pdf\b|\bo pdf\b|\bme pass\w* o link\b|\bo link do orc\w*`,
  // O que o cliente já respondeu, e a mudança no orçamento
  String.raw`\b(?:aprovou|aprovaram|aprovad[ao]s?|deu ok|fechou|recusou|recusad[ao]s?|recusaram|aceit[ao] pel[ao]|aceitou|nao quis\w*|marca (?:la|como|que)|acharam car\w*|achou car\w*|inclui|cancelad[ao]s?)\b`,
].map((x) => new RegExp(x));
/** Saem também, a não ser que a frase traga a ordem: "o que falta? se nada, envia" */
const FORA_SEM_ORDEM = [
  String.raw`^\W*(?:e |mas |sera que )?(?:quant\w*|qua(?:l|is|ndo)|quem|para qual|onde|cade|por ?que|que dia|tem (?!como|jeito|1|um|o|uma|a)\w+|chegou|historico|status|resum\w*|detalh\w*|situacao|andamento|dados|o que|a que)\b`, String.raw`\b(?:ja (?:foi|foram) enviad\w*|abriu|abriram|visualiz\w*|viu|viram|voltou|enviei|mandei|foi lido|esta (?:vencid|aprovad|enviad)\w*|vence(?:u|m)?\b|vencendo)`,
  String.raw`\b(?:cobr[ae]r? (?:um|uma|o|a|do|resposta|retorno|se)|retorno|respost\w*|respond\w*|decidi\w*|perguntando|lembrete|cutuca (?!no)|me lembr\w*)\b`,
].map((x) => new RegExp(x));
const FORA_SEMPRE = [
  // Outro documento
  String.raw`\b(?:bolet\w*|notas?|nfs?e?|relator\w*|laudos?|contratos?|recibos?|comprovant\w*|fatura\w*|cobrancas?|pix|portal|garantia|pmoc|certificad\w*|fotos?|lista|escopo|catalogo|extrato|planilha|ordem de servico|os assinada|a os|link de pagamento|convite|apresentacao|cronograma|enderec\w*|feliz|visitas?|mensagem|recado|aviso|(?:1|um) e-?mail (?!.*${ORCAMENTO})|modelo|rodape|assinatura|logo nova|manual|senha)\b`,
  // A quem não é o cliente, e a conferência da equipe
  String.raw`\b(?:fornecedor\w*|contador\w*|contabilidade|distribuidor\w*|equipe|grupo|tecnicos?|vendedor\w*|comprador interno|colega|revis\w*|conferir|dar (?:1|uma) olhada|discutir|opin\w*|avali\w*)\b|\bme (?:mand|envi|encaminh|pass)\w*|\b(?:mand|envi|encaminh|pass)\w* para mim\b`,
  // Dizer que não, adiar, supor
  String.raw`\bnao (?:e para |precisa |quero |pode |deixa |deixe |vamos |vou )?(?:mand|envi|solt|dispar|encaminh|reenvi)\w*|\b(?:ainda nao (?:mand[ae]\b|envi[ae]\b|e\b)|comigo|eu mesmo|caso eu|passei|recebi|spam|nao era para|segur[aeo]\w*|espera (?:para|antes|eu|o)|antes de (?:mand|envi)\w*|depois (?:eu|a gente) (?:mand|envi|vej)\w*|amanha eu|se (?:eu|a gente) (?:mand|envi)\w*|imagin\w*|como funciona|odeio|detesto|sempre que|toda vez|valeu|obrigad\w*|eu ia|hein|k{3,}|licit\w*|sera que vale|vale a pena|absurdo|mandaram|depois de enviad\w*|no sistema|por aqui|a tela|da tela|essa tela|trav[ao]u?)\b|^\W*como (?:eu|que|se|faco)\b`,
].map((x) => new RegExp(x));

const PEDE = [
  // "mnda", "envai", "emvia", "encia", "evniar", "eniva", "reenv", "renvia", "reevia", "dispara", "despacha"
  String.raw`\b(?:ma+n+a?d\w*|man[dn]\w*|mn?a?da?\b|mada\w*|mamd\w*|mandr|e+n+v+\w*|e[nm]?vi[ae]r?|emv\w*|ree?mvi\w*|sapec\w*|cola (?:de novo|outra)|enci[ae]r?|eni[av]\w*|evni\w*|env|ree?n?v\w*|dispar\w*|despach\w*|despej\w*|encam\w*|solt[ae]r?|entreg\w*|chut[ae]r?|tac[ae]r?|jog[ae]r?|toc[ae]r?|larg[ae]r?|liber[ae]r?|empurr\w*|crav\w*|repet\w*|pass[ae]r?|desengavet\w*|desov\w*|remet\w*|post[ae]r?)\b`,
  String.raw`\b(?:ping[ae]r?|arremess\w*)\b|\bganhar o mundo\b|\breceber (?:o |a )?${ORCAMENTO}|\bvai (?:pro|para o) cliente\b|\bped(?:iu|iram)\b.{0,60}\b(?:de novo|outra vez|segunda via)\b`, String.raw`\b(?:bot\w*|poe|ponha|coloc\w*|faz\w*|deix\w*|faca)\b.{0,60}\b(?:para voar|na rua|na caixa|no e-?mail|no correio|no colo|chegar|na mao|a caminho|no ar)\b`, String.raw`\bpode (?:ir|seguir|sair|receber)\b|\bpara o cliente\b.{0,20}\bhoje\b|\bcheg(?:ar|ue) (?:no|na|nel)|\b(?:sai|saia|vai|va) hoje\b`,
  // O cliente quer: "pediu o orçamento", "querendo a proposta"
  String.raw`\b(?:quer\w*|ped(?:iu|iram|indo)|esper\w*|cobrando|precis\w*|teria como|falt\w*|gostaria)\b.{0,60}${ORCAMENTO}`, String.raw`(?:^|\s)m/ |\b(?:de |d ?|di)novo\b.{0,40}${ORCAMENTO}|^\W*e-?mail (?:pro|para o)\b.{0,40}${ORCAMENTO}`,
].map((x) => new RegExp(x));
/** Sem verbo: "o da cortina", "503, cliente", "orçamento da filial", "filial do Bom Preço, orçamento" */
const SO_O_ORCAMENTO = new RegExp(String.raw`^\W*(?:o|a|os|aquele|esse)(?: orc\w*| prop\w*)? d[aeo]s?\b|^\W*(?:o |a )?(?:orc\w*[- ]?)?\d{3}\b|^\W*(?:pro|para o) cliente\b|^\W*(?:o |a |esse |aquele )?${ORCAMENTO}(?! d[aeo] (?:orc|prop))|${ORCAMENTO}(?: (?:whats\w*|zap|e-?mail))?\W*$`);
const CONVERSA = /\?|\b(?:esta|estao|ficou|ficaram|foi|foram|era|e (?:bom|caro|alto|baixo|melhor)|tem|tinha|acho|parece|demor\w*|perd\w*|ganh\w*|deu|veio|vem|cheg\w*|sumi\w*|nao)\b/;

export const PEDE_ENVIO_DO_ORCAMENTO = { test: (t: string) => ![...FORA, ...FORA_SEMPRE].some((x) => x.test(t)) && (ORDEM.test(t) || !FORA_SEM_ORDEM.some((x) => x.test(t))) && (PEDE.some((x) => x.test(t)) || (SO_O_ORCAMENTO.test(t) && !CONVERSA.test(t) && t.split(" ").length <= 10)) };
