/**
 * Frivo IA, "Orçamento pela conversa": a fala do vendedor no termo do cadastro. "Splits de 12 mil" é a capacidade
 * (12.000 BTU/h), não um preço de R$ 12.000,00. Puro, sem banco.
 */
import { distancia, semAcento } from "@/lib/ia/entender";
import { noTermoDaTela } from "@/lib/ia/termos-da-tela";

/** As capacidades de mercado, em mil BTU/h: só estas viram capacidade sem a palavra BTU */
const CAPACIDADES = new Set([7, 9, 12, 18, 22, 24, 30, 36, 42, 48, 54, 55, 57, 58, 60, 80]);
const EXTENSO: readonly [RegExp, string][] = [
  [/\bvinte e dois mil\b/g, "22 mil"], [/\bvinte e quatro mil\b/g, "24 mil"], [/\btrinta e seis mil\b/g, "36 mil"], [/\bquarenta e dois mil\b/g, "42 mil"], [/\bquarenta e oito mil\b/g, "48 mil"],
  [/\bcinquenta e quatro mil\b/g, "54 mil"], [/\bsete mil\b/g, "7 mil"], [/\bnove mil\b/g, "9 mil"], [/\bdoze mil\b/g, "12 mil"], [/\bdezoito mil\b/g, "18 mil"], [/\btrinta mil\b/g, "30 mil"], [/\bsessenta mil\b/g, "60 mil"], [/\boitenta mil\b/g, "80 mil"],
];
/** O que vem antes ou depois e faz do número um preço: "R$ 12 mil", "por 12 mil", "12 mil reais" */
const CAPACIDADE = /(r\$ ?|\b(?:por|valor|preco|custa|cobr\w+|a) (?:de )?)?(?<![\d.,])(\d{1,2})(?: ?(?:mil|k)\b|\.?000(?=btu|\b))( ?btus?(?: ?\/ ?h)?\b)?( ?(?:reais|real|conto)\b)?/g;

const plano = (s: string) => EXTENSO.reduce((x, [re, por]) => x.replace(re, por), semAcento(s.toLowerCase()));
/** "split de 12", "cassete 36": o número logo depois do aparelho, sem unidade, é a capacidade */
const SEM_MIL = /\b((?:splits?|cassetes?|ar(?:es)?(?:[- ]condicionados?)?|inverter|hi[- ]?wall|piso[- ]?teto)(?: de| d)?) (\d{1,2})(?![\d.,]*\d| ?(?:mil|k|m|metros?|un|unidades?|pecas?|x|btus?|reais|dias?|anos?|meses)\b)/g;
const trocar = (s: string, por: (mil: string) => string) =>
  plano(s).replace(SEM_MIL, (tudo, aparelho: string, mil: string) => (CAPACIDADES.has(Number(mil)) ? `${aparelho} ${mil} mil` : tudo)).replace(CAPACIDADE, (tudo, antes: string | undefined, mil: string, btu: string | undefined, reais: string | undefined) => (btu || (!antes && !reais && CAPACIDADES.has(Number(mil))) ? `${antes ?? ""}${por(mil)}` : tudo));

/** A fala sem a capacidade dos aparelhos: o que sobra pode ser preço */
export const semCapacidade = (fala: string) => trocar(fala, () => " ");

/** A fala sem o prazo, a garantia e a metragem: "90 dias" e "5 metros" não são preço */
export const semPrazoNemMedida = (fala: string) => fala.replace(/(?:\d+(?:[.,]\d+)?|[a-z]+) ?(?:dias?|mes|meses|anos?|horas?|metros)\b|\d+(?:[.,]\d+)? ?m\b/g, " ");

/** As abreviações do serviço: "inst. split 12k", "hig split hw" */
const ABREVIADAS: readonly [RegExp, string][] = [
  [/\bdesinst\b\.?/g, "desinstalacao"], [/\binst\b\.?/g, "instalacao"], [/\bhig\b\.?/g, "higienizacao"], [/\bmanut\b\.?/g, "manutencao"], [/\bprev\b\.?/g, "preventiva"], [/\bcorret\b\.?/g, "corretiva"],
  [/\bcond\b\.?/g, "condensadora"], [/\bevap\b\.?/g, "evaporadora"], [/\bhw\b/g, "hi wall"],
];
/** Quantidade por extenso dentro da descrição ("higienização de quatro splits"): não é do nome do serviço */
const QUANTIDADE = /\b(?:uma?|outr[oa]s?|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|doze|quinze|vinte)\b/g;

/** "instalação de splits de 12 mil" → "instalacao de split de 12000 btu": as palavras que o nome do cadastro usa */
export const comoNoCadastro = (dito: string) =>
  ABREVIADAS.reduce((s, [re, por]) => s.replace(re, por), trocar(noTermoDaTela(dito), (mil) => `${mil}000 btu `)).replace(QUANTIDADE, " ")
    .replace(/\b(?:hi|high|hig|rai) ?-?(?:wall|uol|ual)\b/g, "hi wall").replace(/\bpiso ?-?teto\b/g, "piso teto").replace(/\bk[7s]\b|\bcasset\b/g, "cassete")
    .replace(/\b(?:ar(?:es)?|aparelhos? de ar)[- ]condicionados?\b|\bsplits\b/g, "split")
    .replace(/\baparelhos? (?=split|cassete|piso)/g, "")
    .replace(/\binstalar\b/g, "instalacao").replace(/\bhigienizar\b/g, "higienizacao").replace(/\blimpar\b/g, "limpeza").replace(/\bdesinstalar\b/g, "desinstalacao")
    .replace(/\b(instalac|higienizac|desinstalac|manutenc)oes\b/g, "$1ao").replace(/\b(cassete|maquina|suporte|condensadora|evaporadora|limpeza|preventiva|corretiva)s\b/g, "$1")
    .replace(/\s+/g, " ").trim();

/** Outras palavras para o mesmo serviço. Só valem quando o cadastro não tem o que foi dito com as próprias palavras */
const SINONIMOS: readonly [RegExp, string][] = [
  [/\b(?:tirar|retirar|retirada|remover|remocao)\b/g, "desinstalacao"], [/\b(?:colocar|colocacao|montar|montagem|por|botar)\b/g, "instalacao"],
  [/\b(?:limpeza|lavar|lavagem|lavacao)\b/g, "higienizacao"], [/\b(?:recarga|recarregar|carregar)\b/g, "carga"], [/\bar\b/g, "split"],
];
export const comSinonimos = (noCadastro: string) => SINONIMOS.reduce((s, [re, por]) => s.replace(re, por), noCadastro);

/** A palavra com erro de digitação vira a do cadastro ("prevetiva" → "preventiva"), se só uma estiver perto. Número não muda */
export function semErro(dito: string, vocabulario: ReadonlySet<string>): string {
  return dito.replace(/[a-z]{5,}/g, (p) => {
    if (vocabulario.has(p)) return p;
    const max = p.length >= 9 ? 2 : 1;
    const perto = [...vocabulario].filter((v) => v.length >= 5 && (v[0] === p[0] || v.slice(1) === p)).map((v) => ({ v, d: trocadas(p, v) ? 1 : distancia(p, v, max) })).filter((x) => x.d <= max).sort((a, b) => a.d - b.d);
    return perto.length && perto[0].d < (perto[1]?.d ?? Infinity) ? perto[0].v : p;
  });
}
/** Duas letras vizinhas trocadas de lugar: "slpit" e "split" */
function trocadas(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  const i = [...a].findIndex((c, k) => c !== b[k]);
  return i >= 0 && a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2);
}
