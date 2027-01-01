/**
 * Frivo IA, "Orçamento pela conversa": a fala do vendedor no termo do cadastro. "Splits de 12 mil" é a capacidade
 * (12.000 BTU/h), não um preço de R$ 12.000,00. Puro, sem banco.
 */
import { semAcento } from "@/lib/ia/entender";
import { noTermoDaTela } from "@/lib/ia/termos-da-tela";

/** As capacidades de mercado, em mil BTU/h: só estas viram capacidade sem a palavra BTU */
const CAPACIDADES = new Set([7, 9, 12, 18, 22, 24, 30, 36, 42, 48, 54, 55, 57, 58, 60, 80]);
const EXTENSO: readonly [RegExp, string][] = [
  [/\bvinte e dois mil\b/g, "22 mil"], [/\bvinte e quatro mil\b/g, "24 mil"], [/\btrinta e seis mil\b/g, "36 mil"], [/\bquarenta e dois mil\b/g, "42 mil"], [/\bquarenta e oito mil\b/g, "48 mil"],
  [/\bcinquenta e quatro mil\b/g, "54 mil"], [/\bsete mil\b/g, "7 mil"], [/\bnove mil\b/g, "9 mil"], [/\bdoze mil\b/g, "12 mil"], [/\bdezoito mil\b/g, "18 mil"], [/\btrinta mil\b/g, "30 mil"], [/\bsessenta mil\b/g, "60 mil"], [/\boitenta mil\b/g, "80 mil"],
];
/** O que vem antes ou depois e faz do número um preço: "R$ 12 mil", "por 12 mil", "12 mil reais" */
const CAPACIDADE = /(r\$ ?|\b(?:por|valor|preco|custa|cobr\w+|a) (?:de )?)?(?<![\d.,])(\d{1,2})(?: ?(?:mil|k)\b|\.?000\b)( ?btus?(?: ?\/ ?h)?\b)?( ?(?:reais|real|conto)\b)?/g;

const plano = (s: string) => EXTENSO.reduce((x, [re, por]) => x.replace(re, por), semAcento(s.toLowerCase()));
const trocar = (s: string, por: (mil: string) => string) =>
  plano(s).replace(CAPACIDADE, (tudo, antes: string | undefined, mil: string, btu: string | undefined, reais: string | undefined) => (btu || (!antes && !reais && CAPACIDADES.has(Number(mil))) ? `${antes ?? ""}${por(mil)}` : tudo));

/** A fala sem a capacidade dos aparelhos: o que sobra pode ser preço */
export const semCapacidade = (fala: string) => trocar(fala, () => " ");

/** "instalação de splits de 12 mil" → "instalacao de split de 12000 btu": as palavras que o nome do cadastro usa */
export const comoNoCadastro = (dito: string) =>
  trocar(noTermoDaTela(dito), (mil) => `${mil}000 btu `)
    .replace(/\b(?:hi|high|hig|rai) ?-?(?:wall|uol|ual)\b/g, "hi wall").replace(/\bpiso ?-?teto\b/g, "piso teto").replace(/\bk[7s]\b|\bcasset\b/g, "cassete")
    .replace(/\b(?:ar(?:es)?|aparelhos? de ar)[- ]condicionados?\b|\bsplits\b/g, "split")
    .replace(/\binstalar\b/g, "instalacao").replace(/\bhigienizar\b/g, "higienizacao").replace(/\blimpar\b/g, "limpeza").replace(/\bdesinstalar\b/g, "desinstalacao")
    .replace(/\b(instalac|higienizac|desinstalac|manutenc)oes\b/g, "$1ao").replace(/\b(cassete|maquina|suporte|condensadora|evaporadora|limpeza|preventiva|corretiva)s\b/g, "$1")
    .replace(/\s+/g, " ").trim();
