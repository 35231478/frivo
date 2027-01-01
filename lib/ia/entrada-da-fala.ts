/**
 * Frivo IA, "Orçamento pela conversa": a entrada dita na frase ("30% de entrada e o resto em 3 vezes", "sinal de R$ 500 e
 * o saldo em 30 dias"). Regra pura, sobre as palavras da PESSOA, nunca as do modelo.
 *
 * Só preenche o cartão, que a pessoa confere. Entrada sem valor, com mais de um valor, ou saldo que não divide por mês
 * não é adivinhado: o aviso diz o que conferir. A conta é a do orçamento (lib/orcamentos/entrada).
 */
import { MAX_PARCELAS, somarDias, type EntradaDoPlano } from "@/lib/financeiro/parcelas";
import { normalizarFala } from "@/lib/ia/entender";
import { vencimentoDoSaldo } from "@/lib/orcamentos/entrada";

/** A entrada do cartão: o valor, a data dela, em quantas parcelas vai o saldo e quando vence a primeira */
export interface EntradaDoCartao extends EntradaDoPlano { vencimento: string; parcelas: number; primeiro: string }
export interface EntradaDita { entrada: EntradaDoCartao | null; avisos: string[] }

const AVISO = {
  semValor: "Entrada sem valor na frase. Informe no cartão.",
  varias: "A frase traz mais de um valor de entrada. Informe no cartão.",
  parcelas: "A frase traz mais de um parcelamento. Confira as parcelas do saldo.",
  limite: `O parcelamento vai até ${MAX_PARCELAS - 1} parcelas do saldo.`,
  intervalo: "As parcelas do saldo saem por mês. Outro intervalo se ajusta no orçamento.",
  entrega: "Saldo na entrega: confira o vencimento.",
};

const ENT = "(?:entrada|sinal)";
/** "1500d50" é 1.500,50: a vírgula não passa pela normalização */
const NUM = "(\\d+(?:d\\d{1,2})?)";
const PCT = `${NUM} pct`;
const NO_ATO = "(?:agora|hoje|no ato|na aprovacao|no aceite|no fechamento|na assinatura|adiantad[oa]s?|antecipad[oa]s?)";
/** "Entrada de 220 volts", "entrada de 3/4", "entrada em 2 vezes" e "entrada em 5 dias" não são valor */
const NAO_VALOR = "(?![\\dd]| ?(?:pct|x\\b|ve[sz]|par[cs]el|prestac|dias?\\b|v\\b|volts?|amper\\w*|a\\b|ma\\b|kva|btus?|mm|cm|m\\b|metros?|pol|/))";

const PERCENTUAIS = [
  new RegExp(`\\b${PCT}(?: do (?:valor|total))?(?: de| na| no| como| para| em)?(?: a| o)? ${ENT}\\b`, "g"),
  new RegExp(`\\b${ENT}(?: (?:de|com|em|no valor de))* ${PCT}`, "g"),
  new RegExp(`\\b${PCT}(?: do (?:valor|total))? ${NO_ATO}\\b`, "g"),
];
const VALORES = [
  new RegExp(`\\b${NUM}(?: reais)? (?:de|na|no|como) ${ENT}\\b(?! d[aeo] )`, "g"),
  new RegExp(`\\b${ENT}(?: (?:de|com|em|no valor de|r))* ${NUM}${NAO_VALOR}`, "g"),
  new RegExp(`\\b${NUM} reais ${NO_ATO}\\b`, "g"),
];
/** A entrada que é pagamento, sem valor: "com entrada", "entrada e mais duas". A de ar e a do prédio ficam de fora */
const SEM_VALOR = new RegExp(`\\b(?:com|e|mais|dar|da|uma?) (?:uma? )?${ENT}\\b(?! d[aeo]s? )|\\b${ENT} (?:e |mais )+(?:mais |o |a )*(?:\\d+|resto|restante|saldo)\\b`);
/** Onde começa o que se fala do saldo */
const SALDO = /\b(?:resto|restante|saldo|outra (?:metade|parte)|outr[oa]s?|diferenca|faltante)\b|\b(?:e|mais) (?:mais |em )*\d+ ?(?:x\b|ve[sz]|par[cs]el|prestac|boletos?|cheques?)|\be mais \d+\b|\be (?:os )?\d+(?:d\d+)? pct\b/;
const VEZES = /\b(\d{1,3}) ?(?:x(?! ?\d)|ve[sz](?:e[sz])?|par[cs]elas?|prestac\w+|pagamentos|boletos|cheques)\b/g;
const MES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

const numero = (s: string) => Number(s.replace("d", "."));
const dois = (n: number) => String(n).padStart(2, "0");

function preparar(texto: string): string {
  const t = texto.toLowerCase()
    .replace(/\br\$\s*/g, "r ")
    .replace(/(\d+(?:[.,]\d+)?)\s*mil\b/g, (_, n: string) => String(Math.round(Number(n.replace(",", ".")) * 1000)))
    .replace(/(\d)\.(\d{3})(?!\d)/g, "$1$2")
    .replace(/(\d)[.,](\d{1,2})(?![\d/])/g, "$1d$2")
    .replace(/%|\bpor ?cento\b/g, " pct ").replace(/\+/g, " mais ");
  return normalizarFala(t)
    .replace(/\bmeio a meio\b/g, "50 pct de entrada e o saldo")
    .replace(/\bmetade\b(?=(?: d[eo]| na| como)? (?:entrada|sinal)\b| (?:agora|hoje|no ato|na aprovacao|no aceite|no fechamento|na assinatura|adiantad|antecipad))/g, "50 pct")
    .replace(/\b(entrada|sinal)((?: de| da)?) metade\b/g, "$1 de 50 pct");
}

/** O dia dito: "dia 10", "10/02", "10 de fevereiro", "amanhã", "em 5 dias". Sem mês, o próximo dia 10 */
function diaDito(t: string, hoje: string, contarDe: string): string | undefined {
  const [ano, mes, dia] = hoje.split("-").map(Number);
  const data = (a: number, m: number, d: number) => {
    const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate();
    return m >= 1 && m <= 12 && d >= 1 && d <= ultimo ? `${a}-${dois(m)}-${dois(d)}` : undefined;
  };
  const futura = (d: number, m: number) => { const x = data(ano, m, d); return x && x < hoje ? data(ano + 1, m, d) : x; };
  const barra = t.match(/(?<![\d/])(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?(?![\d/])/);
  if (barra) return barra[3] ? data(Number(barra[3].padStart(4, "20")), Number(barra[2]), Number(barra[1])) : futura(Number(barra[1]), Number(barra[2]));
  const escrito = t.match(new RegExp(`\\b(\\d{1,2}) de (${MES.join("|")})[a-z]*\\b`));
  if (escrito) return futura(Number(escrito[1]), MES.indexOf(escrito[2]) + 1);
  const so = t.match(/\bdia (\d{1,2})\b/);
  if (so) { const d = Number(so[1]); return d >= dia ? data(ano, mes, d) : data(mes === 12 ? ano + 1 : ano, mes === 12 ? 1 : mes + 1, d); }
  if (/\bamanha\b/.test(t)) return somarDias(hoje, 1);
  const dias = t.match(/\b(?:em|para|com|daqui a|apos|depois de) (\d{1,3}) dias\b/);
  return dias && Number(dias[1]) <= 365 ? somarDias(contarDe, Number(dias[1])) : undefined;
}

/** O que se disse do saldo: parcelas e primeiro vencimento */
function saldoDito(t: string, hoje: string, entrada: string, avisos: string[]): { parcelas: number; primeiro: string } {
  const padrao = vencimentoDoSaldo(entrada);
  // "30/60/90", "30 60 90 dias": três ou mais, ou dois com "dias"
  const prazos = t.match(/(?<![\d/])\b(\d{1,3}(?:(?: ?\/ ?| e | )\d{1,3})+)\b(?![\d/])( dias)?/);
  const dias = prazos?.[1].match(/\d+/g)!.map(Number);
  if (prazos && dias && dias.every((d, i) => d >= 7 && d <= 365 && (!i || d > dias[i - 1])) && (dias.length > 2 || prazos[2] || dias.every((d) => d % 30 === 0))) {
    if (!dias.every((d, i) => d === 30 * (i + 1))) avisos.push(AVISO.intervalo);
    return { parcelas: dias.length, primeiro: somarDias(entrada, dias[0]) };
  }
  if (/\b(?:a cada|de) \d{1,2} (?:em \d{1,2} )?dias\b|\bquinzena|\bsemana(?:l|is)\b/.test(t) && !/\b(?:a cada|de) 30 (?:em 30 )?dias\b/.test(t)) avisos.push(AVISO.intervalo);
  const contagens = new Set([...t.matchAll(VEZES)].map((m) => Number(m[1])));
  if (!contagens.size) { const so = t.match(/\b(?:(?:resto|restante|saldo|dividid[oa]|parcelad[oa]) em|e mais) (\d{1,2})\b(?! dias|\/| de )/); if (so) contagens.add(Number(so[1])); }
  if (contagens.size > 1) avisos.push(AVISO.parcelas);
  const [n] = contagens;
  if (n > MAX_PARCELAS - 1) avisos.push(AVISO.limite);
  const primeiro = diaDito(t, hoje, entrada);
  if (!contagens.size && !primeiro && /\bn[ao] (?:entrega|conclusao|final|fim|termino)\b|\b(?:quando|ao|depois de) (?:terminar|concluir|entregar|finalizar)\b/.test(t)) avisos.push(AVISO.entrega);
  return { parcelas: contagens.size === 1 && n >= 1 && n < MAX_PARCELAS ? n : 1, primeiro: primeiro ?? padrao };
}

/** O que UMA fala diz. undefined: nada sobre entrada */
function daFala(texto: string, hoje: string): EntradaDita | undefined {
  const t = preparar(texto);
  if (new RegExp(`\\b(?:sem|tira a|nao (?:vai ter|tem|quer)) (?:nenhuma )?${ENT}\\b`).test(t)) return { entrada: null, avisos: [] };
  const achar = (regras: RegExp[], tipo: EntradaDoPlano["tipo"]) => regras.flatMap((r) => [...t.matchAll(r)].map((m) => ({ tipo, valor: numero(m[1]), de: m.index, ate: m.index + m[0].length })));
  const percentuais = achar(PERCENTUAIS, "PERCENTUAL").filter((x) => x.valor > 0 && x.valor < 100);
  const ditas = percentuais.length ? percentuais : achar(VALORES, "VALOR").filter((x) => x.valor >= 10);
  if (!ditas.length) return SEM_VALOR.test(t) ? { entrada: null, avisos: [AVISO.semValor] } : undefined;
  if (new Set(ditas.map((x) => x.valor)).size > 1) return { entrada: null, avisos: [AVISO.varias] };

  const avisos: string[] = [];
  const { tipo, valor } = ditas[0], de = Math.min(...ditas.map((x) => x.de)), ate = Math.max(...ditas.map((x) => x.ate));
  const depois = t.slice(ate), corte = depois.search(SALDO);
  const daEntrada = corte < 0 ? depois : depois.slice(0, corte);
  const vencimento = diaDito(daEntrada, hoje, hoje) ?? hoje;
  // "Em 3x com 30% de entrada": o parcelamento pode vir antes
  const antes = [...t.slice(0, de).matchAll(/\b(?:em|por|de) (\d{1,3} ?(?:x(?! ?\d)|vezes|parcelas))\b/g)].map((m) => m[1]).join(" e ");
  const saldo = saldoDito(corte < 0 ? `${antes} ${[...depois.matchAll(VEZES)].map((m) => m[0]).join(" ")}` : `${antes} ${depois.slice(corte)}`, hoje, vencimento, avisos);
  return { entrada: { tipo, valor, vencimento, ...saldo }, avisos };
}

/**
 * `falas`: o que a pessoa digitou, da mais nova para a mais antiga, até a frase que pediu o orçamento: a entrada de um
 * pedido anterior não passa para este. Dita de novo ("melhor 40%"), vale a mais nova.
 */
export function entradaDaFala(falas: readonly string[], hoje: string, pedeOrcamento: (fala: string) => boolean): EntradaDita {
  const fim = falas.findIndex(pedeOrcamento);
  for (const f of falas.slice(0, fim + 1)) { const x = daFala(f, hoje); if (x) return x; }
  return { entrada: null, avisos: [] };
}

/** A frase sem o valor da entrada: ele não serve de preço de item (lib/ia/falhas) */
export const semEntrada = (texto: string) => texto
  .replace(/(?:r\$ ?)?\d[\d.,]*(?: ?mil)? ?(?:%|por cento|reais)? ?(?:de|na|no|como) (?:entrada|sinal)\b/gi, " entrada ")
  .replace(/\b(entrada|sinal)(?: de| com| em)? (?:r\$ ?)?\d[\d.,]*(?: ?mil\b)?/gi, "$1 ");
