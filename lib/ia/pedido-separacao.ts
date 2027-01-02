/**
 * Frivo IA: as palavras com que a pessoa pede para SEPARAR O MATERIAL da OS (lib/ia/falhas › PEDIDO): "separa", "reserva",
 * "deixa pronto", "tira da prateleira", "arruma a tralha", ou só a peça e a OS, com os erros de digitação comuns. O que
 * decide é o que fica de fora: consulta, compra, material já usado, entrada, transferência, contagem, desfazer, incluir na
 * OS e separar outra coisa (documento, dinheiro, conta). Recebe o texto de `normalizarFala`.
 */
/** "sepra", "sepaara", "separr", "resreva", "rezerva", "sep.", "resv" */
const SEPARAR = String.raw`\b(?:se+p+[aer]*r+[aer]*\w{0,4}|sep|res?[ersv]{2,}\w*|re[sz]e(?:r?v)\w*|rser\w*|resv|spara\w*|saper\w*)\b`;
const ORDEM = /(?<!\b(?:a|na|da|uma|de|pela) )\b(?:separa|separe|sepra|reserva|reserve|separar|reservar)\b/;

const FORA = [
  // Voltar atrás
  String.raw`\b(?:desfa[zc]\w*|liber[ae]\w*|cancel\w*|devolv\w*|solta|diminu\w*|estorn\w*|errado|volta (?:para|pro|ao)|tir[ae]r? (?:a reserva|d[ao] (?:reserva|separac)))`,
  // Comprar e pedir ao fornecedor
  String.raw`\b(?:compr(?!es|\b)\w*\b(?! depois)|(?<!\bque (?:\S+ ){0,4})ped[ei]|pedidos?|encomend\w*|cotac\w*|fornecedor\w*|repo[rn]\w*|solicit\w*)\b`,
  // O que já foi usado, e a entrada
  String.raw`\b(?:us(?:ou|ei|amos|aram|ad[ao]s?)|gast(?:ou|ei|amos|aram|o)|aplic(?:ou|amos|aram|ad[ao])|consumid\w*|quebrou|perda|d[ae]r? baixa|baixa no)\b`, String.raw`\b(?:cheg(?:ou|aram)|entrada|recebi\w*|receb[ae]\w*|import[ae]\w*)\b`,
  // Contar o estoque
  String.raw`\b(?:inventario|ajust[ae]r? o saldo|cont(?:agem|ei)|contar o|zer[ae]r?|balanco|corrig\w*)\b`,
  // Mudar o que a OS prevê, o cadastro e o orçamento
  String.raw`\b(?:inclu\w*|adicion\w*|acrescent\w*|aument\w*|tro(?:ca|que|car)|cadastr\w*|previst[ao]s? (?:d[aeo]|n[ao])|no previsto|na lista|precisa de (?:material|pecas?)|orcament\w*|orca|quanto fica|o preco|preco d[aeo]|custa)\b`,
  // Separar outra coisa
  String.raw`\b(?:documento|dinheiro|grana|contas|conta de|notas? (?:fisc|d)|boleto|relatorio|sala de reuniao|horario|decimo terceiro|por tecnico|atrasad|papel|recibo|lixo|uniforme|almoco|hotel|passage)`,
  String.raw`${SEPARAR} (?:(?:o|a|os|as|um|uma|1) )?(?:quem|nomes?|clientes?|tempo|hora|dia|carro|veiculo|receitas?|despesas?|fotos?|imagens|equipe|tecnico|agenda|arquivos?|planilha|servicos|em \d|mesa|vaga|sala|por (?:tecnico|cliente|mes|tipo|data|equipe))\b`,
  String.raw`^\W*(?:e )?o que (?:ainda )?falta\b`,
  // A frase começa pelo verbo de outra tarefa, ou fala do estoque mínimo
  String.raw`^\W*(?:agend|pag(?:a|ue|ar)\b|escrev|conclu|fech|diz|diga|fal[ae]|avis|cobr(?:a|ar|e) |emit|fatur|cri[ae]|abr[ae]|supon)\w*`, String.raw`\bestoque minimo\b`,
  // Dizer que não, adiar, e falar do assunto sem pedir
  String.raw`\bnao (?:precisa |e para |quero |pode )?(?:separ|reserv|mex|prend|guard|tir)\w*|\b(?:sem separar|ainda nao|ninguem (?:separ|reserv)\w*|era para outr\w*|no lugar d[aeo]|depois (?:eu|a gente) (?:vejo|ve|vemos)|como funciona|em duas os)\b`, String.raw`\b(?:se|caso) (?:(?:eu|a gente|nos) )?(?:separ|reserv)\w*(?!.*,.*\b(?:separa|reserva)\b)`,
].map((x) => new RegExp(x));

/** Saem também, a não ser que a frase traga a ordem com todas as letras: "sobrou tubo? separa 6 m para a 305" */
const FORA_SEM_ORDEM = [
  String.raw`^\W*(?:e |me |ai |oi |so |entao )*(?:quant\w*|qts?|qual|quais|quem|que dia|em que|onde|cade|por ?que|o que (?!tiver|precisa|for|da)|list\w*|mostr\w*|ver\b|ve se|conf[ei]r\w*|saldo|historico|tem (?!como|jeito)|lanc\w*|registr\w*|anot\w*|marc\w*|explic\w*)`,
  String.raw`\b(?:ja (?:foi|foram|separaram|esta\w*|tem)|separou|separaram|reservou|para quem|vai faltar|esta (?:completo|reservad[ao]|separad[ao])|foi separad\w*|foram separad\w*|abaixo do minimo|livres|lista|sera que \w+ (?:capac|tub|comp)\w*|(?:e )?se [oa] \w+ nao|daria|imprim\w*|lembra|pergunt\w*|sumiu|reclam\w*)\b`,
  String.raw`\b(?:van|carro|deposito|galpao|estoque central|transfer\w*|move|mover|local)\b`, String.raw`^\W*(?:imagin\w*|obrigad\w*|valeu|sempre|nunca|odeio|detesto)`,
].map((x) => new RegExp(x));

const PECA = String.raw`\b(?:materi?a\w*|mat[er]+i?a?l|matreial|materail|maetrial|matrial|mat|pecas?|pecs?|tub\w*|cobre|capac\w*|capas\w*|compress\w*|motor|pl[ac]+as?|gas|fluido|r-?\d+|filtro|tralha|kit|mercadoria|rancho|coisas)\b`;
const PEDE = [
  SEPARAR,
  // Deixar pronto, guardar, tirar da prateleira
  String.raw`\b(?:guard\w*|guad\w*|cat[ae]\w*|prend\w*|rasp[ae]r?|ench[ae]r?|segur\w*|tranc\w*|trav\w*|amarr\w*|carimb\w*|encost\w*|empacot\w*|apront\w*|arrum\w*|adiant\w*|garimp\w*|garant(?:ir?|e)\b|bloque\w*|abastec\w*|junt[ae]\w*|mont[ae]\w*|prepar\w*|limpa a prateleira|na agulha|no jeito|de lado|num canto|faz (?:o rancho|a mala|a sacola|o kit))\b`,
  String.raw`\b(?:tir\w*|tria|pux\w*|peg\w*|bx|saca\w*)\b.{0,40}\b(?:est\w*q\w*|prateleira|almoxarifado)`, String.raw`\b(?:est\w*q\w*|prateleira)\b.{0,40}\b(?:peg\w*|tir\w*|pux\w*)\b`,
  String.raw`\b(?:dex\w*|deix\w*|bot\w*|po(?:e|nh)\w*|coloc\w*|col?ca|mand\w*|quero|queria|preciso de|leva)\b.{0,60}(?:${PECA}|\bpront\w*)`,
].map((x) => new RegExp(x));
/** Sem verbo de pedir, só a peça e o destino: "tubo e placa, OS-305", "gás pro bom preço". Com outro verbo ou pergunta, é conversa */
const SO_A_PECA = new RegExp(`${PECA}|^\\W*(?:tudo|td) d[aeo]\\b|^\\W*(?:os? )?\\d/\\d d[aeo]\\b`);
const CONVERSA = /\?|\b(?:falt\w*|sumi\w*|lev(?:ou|aram|amos)|entend\w*|era|foi|fomos|foram|cheg\w*|acab\w*|quebr\w*|dur\w*|garantia|cust\w*|serve|e (?:bom|ruim|caro|melhor)|esta|estao|tem|tinha|veio|vem|vejo|acho|parece|so (?:vende|tem)|deu|dava|ficou|ficaram|sempre|nunca|nao|quer|cham[ao]m?|vi|diss\w*|diz|kk+|\w{2,}(?:ou|aram|eram|iram|[aei]ndo))\b/;

export const PEDE_SEPARACAO = { test: (t: string) => !FORA.some((x) => x.test(t)) && (ORDEM.test(t) || !FORA_SEM_ORDEM.some((x) => x.test(t))) && (PEDE.some((x) => x.test(t)) || (SO_A_PECA.test(t) && !CONVERSA.test(t.replace(/\b(?:o resto|os outros|as outras)\b.*$/, "")))) };
