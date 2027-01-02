/**
 * Frivo IA: a pessoa pediu para cadastrar cliente, local ou equipamento? Vale o verbo ("cadastra", "salva aí", "bota no
 * sistema"), o "cliente novo" e a anotação sem verbo, do jeito que chega do campo: "padaria, câmara fria Carrier na
 * produção". Consulta, mudança e outro pedido com as mesmas palavras não passam. Arquivo puro.
 */
import { normalizarFala } from "@/lib/ia/entender";
import { equipamentoNaFala, palavraCerta } from "@/lib/ia/equipamento-dito";

/** O pedido direto, sem olhar o resto da frase */
const DIRETO = /\b(cadastr(?!os?\b)\w*|inclu[ia]\w*|adicion\w*|cri[ae]r?|registr[ae]r?|poe|coloc(?!ad)\w*)\b|(?<!\bde )\bnovo cliente\b|\babr(e|ir) (um )?cadastro\b/;
const VERBOS = ["cadastra", "cadastrar", "cadastro", "registra", "registrar", "inclui", "incluir", "adiciona", "acrescenta", "acrescentar", "joga", "anota", "anotar", "guarda", "guardar", "salva", "salvar", "salvo", "lanca", "lancar", "bota", "sistema", "criado"];
const LOCAL = /\b(filia(l|is)|lojas?|unidades?|loca(l|is)|endereco)\b/;
const ENDERECO = /\b(rua|r|av|rod|avenida|praca|pc|travessa|rodovia|alameda|cep)\b/;

const OUTRO_PEDIDO = new RegExp([
  // pergunta
  String.raw`^(quais|quant\w*|qual|quem (?!cuida|.* foi )|onde|como|quando|cade|por ?que|o que|precisa|posso|tem (algu\w*|quant\w*)|tem .* no estoque$|.* qual )`,
  // outro verbo no começo
  String.raw`^(me |ja )?(mud|troc|corrig|apag|exclu|tir[ae]|remarc|marc|agend|emit|mand|envi|imprim|compr[ae]\b|junt|ger[ae]|mostr|list|pass[ae](?! (para|para o|no|o) sistema)|abr[aei]|da entrada|limp[aeo]|reserv[ae]|desmont|devolv|preciso de \d|fala a)`,
  // outro assunto
  String.raw`\b(a os|os \d+|chamado|visita (tecnica|amanha|hoje|d[eoa]s?|para|as|na)|uma visita|no historico|orcamento|proposta|boleto|nota|relatorio|garantia|fornecedor|tecnico|usuario|pag(ou|amento)|custa|preventiva|corretiva|limp(eza|ar|ou|o)|ping\w+|vaz\w+|erro|queim\w+|defeito|barulho|gelando|cheiro|problema|parou|errad[oa]|reclam\w+|quer saber|do estoque|para instalar|a peca)\b`,
].join("|"));

export const PEDE_CADASTRO = {
  test(fala: string): boolean {
    const t = normalizarFala(fala);
    if (DIRETO.test(t)) return true;
    if (OUTRO_PEDIDO.test(t)) return false;
    const palavras = t.split(" "), e = equipamentoNaFala(t), endereco = ENDERECO.test(t), local = LOCAL.test(t);
    const verbo = /\b(add|cad)\b/.test(t) || palavras.some((p) => palavraCerta(p, VERBOS));
    const cliente = palavras.some((p) => p === "cli" || palavraCerta(p, ["cliente", "clientes"]));
    return (verbo && (cliente || e.tipo || local || endereco)) || (cliente && e.tipo) || (e.tipo && (e.marca || e.capacidade || endereco || /\bnov[oa]s?\b/.test(t)));
  },
};
