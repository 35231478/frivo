/**
 * Frivo IA, "Fechar a OS falando": o parcelamento, o vencimento e a forma de pagamento ditos na frase ("em 3x no Pix",
 * "boleto para 30 dias", "entrada e mais duas"). Regra pura, sobre as palavras da PESSOA, nunca as do modelo.
 *
 * Só preenche o cartão, que a pessoa confere. O que não foi dito fica de fora (vale o padrão da empresa); dito de dois
 * jeitos, ou de um jeito que o cartão não representa (entrada com valor próprio, parcela a cada 15 dias), também fica
 * no padrão, com o aviso do que aconteceu.
 */
import { MAX_PARCELAS, somarDias, type FormaDaParcela } from "@/lib/financeiro/parcelas";
import { normalizarFala, semAcento } from "@/lib/ia/entender";

export interface CondicaoDita {
  /** 1 = à vista */
  parcelas?: number;
  /** O vencimento dito em dias, já em AAAA-MM-DD (com parcelas, o da primeira) */
  vencimento?: string;
  /** Entrada ou à vista: sem outra data dita, o primeiro vencimento é hoje */
  comecaHoje?: true;
  /** null: dita de mais de um jeito */
  forma?: FormaDaParcela | null;
  avisos: string[];
}

const FORMAS: [FormaDaParcela, RegExp][] = [
  ["PIX", /\b(?:pix|piks)\b/],
  ["BOLETO", /\b(?:bol|bol+et[oa]s?|boelto|boeto)\b/],
  ["CARTAO", /\bcart(?:ao|oes)\b(?! (?:de |do |da )?(?:ponto|visitas?|memoria|placa))|\bno (?:credito|debito)\b/],
  ["TRANSFERENCIA", /\btransferencia bancaria\b|\b(?:por|via|na|em|no|com) (?:transferencia|ted|doc|deposito)\b/],
  ["DINHEIRO", /\b(?:em|no|com) (?:dinheiro|especie)\b/],
  ["CHEQUE", /\bcheques?\b/],
];
const NEGADA = /\b(?:sem|nem|nao(?: \w+){0,2}?) (?:o |a |no |em )?(?:pix|boletos?|cartao|cheques?|dinheiro|transferencia)\b/g;

/** O que pode vir depois de "3x" ou "mais duas" quando é parcela. "2x filtro G4" é material */
const SEGUE = "(?=$| (?:nos?|na|em|ou|com|sem|para|p/|pix|bol\\w*|cart\\w+|cheques?|dinheiro|e|mais|igua\\w+|mensa\\w+|venc\\w*|comec\\w+|sendo|primeir\\w+|todo|dia|mand\\w+|emit\\w+|ja|por|de (?:r )?\\d+|a|entrada|(?:1|uma?)(?= (?:agora|hoje|no ato))|hoje|agora|fat\\w*|cobr\\w+|rel\\w*|nota|nf\\w*|;)(?: |$))";
const VEZES = "(?: ?x| ve[sz](?:e[sz])?| par[cs]elas?| prestac\\w+| pagamentos?| boletos?| cheques?)";
const ENTRADA = new RegExp(`\\b(?:entrada|sinal)(?: (?:e|mais|em|o|as?|os|resto|restante|saldo|outr[ao]s?|dividid[oa]|par[cs]elad[oa]|agora|hoje|no ato|a vista|no (?:pix|boleto|cartao|dinheiro)|em dinheiro))* (\\d{1,2}|uma?)(?:${VEZES}\\b)?${SEGUE}`, "g");
const UM_MAIS = new RegExp(`\\b1 mais (\\d{1,2})(${VEZES}\\b)?${SEGUE}`, "g");
const PARCELAS = [
  new RegExp(`(?<![\\dx] ?)(?<!\\b(?:usei|usamos|usou|troquei|trocamos|gastei|coloquei|botei|foram|foi) )\\b(\\d{1,2}) ?x${SEGUE}`, "g"),
  /\b(?:em|por|de|faz\w*|divid\w+|par[cs]el\w+) (?:ate )?(\d{1,2}) ve[sz](?:e[sz])?\b/g,
  new RegExp(`; (\\d{1,2}) ve[sz](?:e[sz])?${SEGUE}`, "g"),
  /\b(\d{1,2}) (?:par[cs]elas|prestac\w+|pagamentos)\b/g,
  /\b(?:em|emit\w*|mand\w*|ger\w*) (\d{1,2}) (?:boletos|cheques)\b/g,
  /\b(?:fat\w*|cobr\w+) em ([2-9]|\d\d)(?= (?:no (?:pix|boleto|cartao|cheque|dinheiro)|sem juros|com (?:a )?primeira|com entrada)\b)/g,
  new RegExp(`\\b(?:par[cs]el\\w+|divid\\w+)(?: tudo| o valor| a fatura| isso)? em (\\d{1,2})${SEGUE}`, "g"),
];

/* O número da OS colado ao parcelamento ("OS 1, 3x no pix", "OS 201 3x") não faz parte dele. "1,5 m" e "20x20x5" ficam */
const DEPOIS_DO_NUMERO = /(\d), +(?=\d{1,3}(?: ?x(?! ?\d)| ve[sz]| par[cs]el| prestac| ?\/ ?\d))/g;
const DEPOIS_DA_OS = /\b(os|ordem(?: de servico)?) (?:n\S* ?)?(\d+) +(?=\d{1,2} ?x(?! ?\d))/g;
/** A primeira é hoje: a entrada que é pagamento (não a de ar), "uma agora", "a partir de hoje", "hoje e em 30 dias" */
const PRIMEIRA_HOJE = new RegExp([
  "\\b(?:com|e|a) (?:1 |uma )?(?:entrada|sinal)\\b(?! d[aeo] | e (?:a|o) (?!rest|saldo|outr))",
  "\\b(?:entrada|sinal)(?= (?:hoje|agora|no ato|a vista)\\b| (?:e |mais )?(?:em |para |com )?;| (?:e |mais )?(?:em |para |com )?\\d+ dias)",
  "\\b(?:primeira|1|uma?) (?:agora|hoje|no ato|a vista|na hora|de entrada)\\b",
  "\\b(?:a partir de|comecando|iniciando) (?:de |a partir de )?(?:hoje|agora)\\b",
  "; (?:hoje|agora) e (?:a? ?outr[ao] )?(?:em |para |com |daqui a? ?)?\\d+ dias",
].join("|"));

/* "30 dias" só é prazo quando a palavra mais perto, antes dele, é de cobrança ("volto em 30 dias" não é) */
const COBRANCA = /\b(?:bol\w*|fat\w*|cobr\w+|venc\w*|pix|pag\w+|prazo|cartao|cheques?|par[cs]el\w+|divid\w+|entrada|sinal|metade|primeir\w+|receb\w+|dinheiro|medicao|notas?|nf\w*|vezes|\d{1,2} ?x|a vista)\b/g;
const OUTRO_ASSUNTO = /\b(?:garantia|visitas?|volt\w+|retorn\w+|preventiva|corretiva|manutenc\w+|tro[cq]\w+|limp\w+|faz|ha|tem|lev\w+|demor\w+|dur\w+|relatorio|laudo|agend\w+|proxim\w+|us\w+|gast\w+|fluido|gas|filtros?|capacitor\w*|tubo|parad\w+|funcion\w+)\b/g;
const ultima = (r: RegExp, s: string) => [...s.matchAll(r)].pop()?.index ?? -1;
function ehPrazo(antes: string, depois: string): boolean {
  if (/^ (?:atras|de garantia|de uso|parad\w+|sem )/.test(depois)) return false;
  if (/^ (?:de prazo|para (?:pagar|vencer|o vencimento)|de vencimento|no (?:boleto|pix|cartao)|na fatura)\b/.test(depois)) return true;
  const c = ultima(COBRANCA, antes);
  return c >= 0 && c > ultima(OUTRO_ASSUNTO, antes);
}

const ENTRADA_PROPRIA = "Entrada com valor próprio não cabe no cartão, que divide em partes iguais. Divida na tela da conta.";
const DIAS_FALADOS: Record<string, string> = { zero: "0", quinze: "15", trinta: "30", sessenta: "60", noventa: "90" };
const N = "(?:\\d{1,3}|zero|quinze|trinta|sessenta|noventa)";
/** "30/60/90", "30, 60 e 90 dias", "trinta sessenta noventa" */
const PRAZOS = new RegExp(`(?<![\\d/])\\b${N}(?:(?: ?[/,-] ?| e | )${N})+(?![\\d/])(?: ?(?:dias?|ddl?)\\b)?`, "g");

/** O que UMA fala diz, sem olhar as outras */
function daFala(texto: string, hoje: string): CondicaoDita & { avisoForma?: string } {
  const avisos: string[] = [];
  const contagens = new Set<number>();
  let vencimento: string | undefined, comecaHoje = false, semCartao = false;
  const naoCabe = (aviso: string) => { semCartao = true; avisos.push(aviso); };

  let bruto = semAcento(texto.toLowerCase()).replace(/\b50 ?(?:%|por cento)/g, "metade").replace(/\+/g, " mais ").replace(/\bsem (?:entrada|sinal)\b/g, " ");
  bruto = bruto.replace(DEPOIS_DO_NUMERO, "$1 ; ").replace(DEPOIS_DA_OS, "$1 $2 ; ").replace(/(\dx|[a-z]): /g, "$1 ");
  const temEntrada = /\b(?:entrada|sinal)\b/.test(bruto);
  bruto = bruto.replace(PRAZOS, (trecho, onde: number, tudo: string) => {
    const dias = trecho.match(new RegExp(N, "g"))!.map((x) => Number(DIAS_FALADOS[x] ?? x));
    const crescente = dias.every((d, i) => !i || d > dias[i - 1]);
    // "10/12" é data, "201 e 202" são OS e "capacitor 35 45" é medida
    const escrito = /\/|dias?$|ddl?$/.test(trecho) || dias.every((d) => d % 30 === 0);
    if (!crescente || dias[1] < 13 || (dias[0] > 0 && dias[0] < 7) || dias[0] > 60 || !escrito) return trecho;
    const antes = tudo.slice(0, onde), depois = tudo.slice(onde + trecho.length);
    // "Fecha a OS 1, 30/60/90", sem mais nada: só pode ser o prazo
    const soltoNaOs = /\b(?:os|a|ordem) (?:n\S* ?)?\d+ ; $/.test(antes) && /^\s*(?:$|[,.;])/.test(depois);
    if (!soltoNaOs && !ehPrazo(antes, depois)) return trecho;
    const daqui = dias[0] === 0 ? dias.slice(1) : dias;
    if (!daqui.every((d, i) => d === 30 * (i + 1))) { naoCabe(`Prazo de ${dias.join("/")} dias não cabe no cartão, que divide por mês. Divida na tela da conta.`); return " ; "; }
    if (dias[0] === 0 || temEntrada) { comecaHoje = true; contagens.add(daqui.length + 1); }
    else { vencimento = somarDias(hoje, 30); contagens.add(dias.length); }
    return " ; ";
  });

  let t = bruto.split(";").map((x) => normalizarFala(x)).join(" ; ").replace(/\s+/g, " ").trim();
  const inteira = t;
  const tirar = (r: RegExp, f: (m: string[], antes: string, depois: string) => boolean) => {
    t = t.replace(r, (...a) => {
      const i = a.findIndex((x) => typeof x === "number");
      const onde = a[i] as number, tudo = a[i + 1] as string;
      return f(a.slice(0, i) as string[], tudo.slice(0, onde), tudo.slice(onde + a[0].length)) ? " ; " : a[0];
    }).replace(/\s+/g, " ").trim();
  };

  // O intervalo entre as parcelas: o do cartão é o mês
  tirar(/\b(?:(?:a )?cada (\d{1,3}) dias|de (\d{1,3}) em \2 dias|(quinzena\w*|semana(?:l|is)))\b/g, (m, antes) => {
    if (ultima(COBRANCA, antes) < 0) return false;
    const dias = Number(m[1] ?? m[2] ?? 0);
    if (dias !== 30) naoCabe("O cartão divide por mês. Para outro intervalo, divida na tela da conta.");
    return true;
  });

  // Entrada com valor ou percentual próprio: o cartão divide em partes iguais
  const valorProprio = /\b(?:entrada|sinal)(?: (?:no|na|em|com|pix|boleto|cartao|dinheiro|valor))* de (?:r )?\d+(?!\d| ?x| ve[sz]| dias)|\b\d+(?: reais| por cento)? de (?:entrada|sinal)\b/.test(t) || /\d ?(?:%|por cento) (?:de )?(?:entrada|sinal)|\b(?:entrada|sinal) (?:de )?\d+(?:,\d+)? ?(?:%|por cento)/.test(bruto);
  if (valorProprio) naoCabe(ENTRADA_PROPRIA);
  if (!valorProprio) tirar(ENTRADA, (m) => { contagens.add((/^um/.test(m[1]) ? 1 : Number(m[1])) + 1); comecaHoje = true; return true; });
  tirar(UM_MAIS, (m, antes) => {
    if (!m[2] && ultima(COBRANCA, antes) < 0) return false;
    contagens.add(Number(m[1]) + 1); comecaHoje = true; return true;
  });
  for (const r of PARCELAS) tirar(r, (m) => { if (Number(m[1]) < 1) return false; contagens.add(Number(m[1])); return true; });
  // Meia entrada e o resto dividido: as partes não são iguais
  if (!valorProprio && contagens.size && /\b(?:entrada|sinal) (?:de )?metade\b|\bmetade (?:de )?(?:entrada|sinal)\b/.test(t) && ([...contagens].some((n) => n !== 2) || /\b(?:resto|restante|saldo)\b/.test(t))) naoCabe(ENTRADA_PROPRIA);
  if (contagens.size && PRIMEIRA_HOJE.test(t)) comecaHoje = true;

  // O prazo em dias
  const prazos = new Set<number>();
  tirar(/\b(\d{1,3}) ?(?:dias?|ddl?)\b/g, (m, antes, depois) => {
    const d = Number(m[1]);
    if (d < 1 || d > 365 || !ehPrazo(antes, depois)) return false;
    // Contar como dia corrido adiantaria o vencimento
    if (/^ uteis\b/.test(depois)) naoCabe("Prazo em dias úteis não é calculado. Confira o vencimento.");
    else prazos.add(d);
    return true;
  });
  const metade = (t.match(/\bmetade\b/g) ?? []).length >= 2 || /\bmeio a meio\b|\bmetade\b.*\b(?:resto|restante|outra parte)\b/.test(t);
  if (metade && !contagens.size) { contagens.add(2); if (/\b(?:agora|hoje|no ato|entrada|na hora|na entrega|na conclusao|ja)\b/.test(t)) comecaHoje = true; }
  // "entrada e 30 dias": hoje e daqui a um mês
  if (!contagens.size && temEntrada && !valorProprio && prazos.size === 1) { contagens.add(2); comecaHoje = true; }
  if (/\ba vista\b(?! d[aeo]s? )/.test(t)) { if (contagens.size) contagens.add(1); else { contagens.add(1); comecaHoje = true; } }

  if (prazos.size > 1) naoCabe("A frase traz mais de um prazo. Confira o vencimento.");
  else if (prazos.size) {
    const [d] = prazos;
    const dividido = comecaHoje && [...contagens].some((n) => n > 1);
    if (!dividido) { vencimento = somarDias(hoje, d); comecaHoje = false; }
    else if (d !== 30) naoCabe("O cartão divide por mês. Para outro intervalo, divida na tela da conta.");
  }
  const [parcelas] = contagens;
  if (contagens.size > 1) naoCabe("A frase traz mais de um parcelamento. Escolha um.");
  else if (parcelas > MAX_PARCELAS) naoCabe(`O parcelamento vai até ${MAX_PARCELAS}x.`);

  const pago = inteira.replace(NEGADA, " ");
  const formas = FORMAS.filter(([, r]) => r.test(pago)).map(([f]) => f);
  return {
    ...(!semCartao && parcelas && { parcelas }), ...(!semCartao && vencimento && { vencimento }), ...(!semCartao && comecaHoje && { comecaHoje: true as const }),
    ...(formas.length && { forma: formas.length === 1 ? formas[0] : null }), avisos: [...new Set(avisos)],
    ...(formas.length > 1 && { avisoForma: "A frase traz mais de uma forma de pagamento. Escolha uma." }),
  };
}

/**
 * `falas`: o que a pessoa digitou, da mais nova para a mais antiga. Vale até a frase que pediu o fechamento: a condição
 * de um pedido anterior não passa para esta OS. Dita de novo ("melhor em 5x"), vale a mais nova.
 */
export function condicaoDaFala(falas: readonly string[], hoje: string, pedeFechar: (fala: string) => boolean): CondicaoDita {
  const fim = falas.findIndex(pedeFechar);
  const lidas = falas.slice(0, fim + 1).map((x) => daFala(x, hoje));
  const doPrazo = lidas.find((x) => x.parcelas || x.vencimento || x.avisos.length);
  const daForma = lidas.find((x) => x.forma !== undefined);
  return {
    ...(doPrazo?.parcelas && { parcelas: doPrazo.parcelas }), ...(doPrazo?.vencimento && { vencimento: doPrazo.vencimento }), ...(doPrazo?.comecaHoje && { comecaHoje: true as const }),
    ...(daForma && { forma: daForma.forma }), avisos: [...(doPrazo?.avisos ?? []), ...(daForma?.avisoForma ? [daForma.avisoForma] : [])],
  };
}
