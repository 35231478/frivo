/**
 * P-14 (aprovada pelo Edione em 08/12): a COR DO TIPO DE OS não usa verde, vermelho nem âmbar. No app do técnico essas
 * cores são do estado (Normal/Em andamento, Parado/atrasado, Atenção/prazo); a barra do tipo na mesma cor confundia
 * (na demo, Preventiva saía verde e Corretiva vermelha).
 *
 *  - PALETA_TIPO_OS: as cores permitidas, com nome (o que o seletor do cadastro oferece e o que os tipos de fábrica
 *    usam). A cor é cadastro de cada empresa; a paleta só tira as cores de estado.
 *  - familiaProibida: verde, verde-água, vermelho ou âmbar (pelo matiz); cinza e tons sem cor nunca são proibidos.
 *  - corPermitidaTipoOs: a cor que a tela mostra. Permitida, fica como está; proibida, vira a cor do DE_PARA da família.
 *    O app usa esta função enquanto o UPDATE dos tipos já cadastrados não roda, e o UPDATE
 *    (prisma/sql/2027-05-06_tipo_os_cor_paleta_aplicar.sql) aplica a mesma regra: o que o técnico vê hoje é o que
 *    fica gravado depois.
 *
 * Regra pura, sem banco: o SQL repete as mesmas faixas (tests/unit/sql-tipo-os-cor-paleta.test.ts confere os dois).
 */
import { corDado } from "@/lib/ui/tokens";

export interface CorDaPaleta { nome: string; cor: string }

/** As cores permitidas para o tipo de OS, na ordem do seletor. Todas com contraste de 3:1 ou mais sobre o branco. */
export const PALETA_TIPO_OS: readonly CorDaPaleta[] = [
  { nome: "Azul", cor: corDado.azulForte },
  { nome: "Petróleo", cor: corDado.azul },
  { nome: "Marinho", cor: corDado.marinho },
  { nome: "Roxo", cor: corDado.roxo },
  { nome: "Fúcsia", cor: corDado.fucsia },
  { nome: "Rosa", cor: corDado.rosa },
  { nome: "Cinza", cor: corDado.cinza },
];

export type FamiliaProibida = "vermelho" | "ambar" | "verde" | "verde-agua";

/**
 * Faixas de matiz (graus, HSL). Abaixo de CROMA_NEUTRO o tom é cinza (sem cor) e passa sempre.
 *  - vermelho: de 345 a 360 e de 0 a 15 (o rosa, até 345, fica de fora);
 *  - âmbar: de 15 a 70 (laranja, âmbar, amarelo);
 *  - verde: de 70 a 165;
 *  - verde-água: de 165 a 180 (o "teal"; o ciano e o petróleo, a partir de 180, ficam de fora).
 */
export const FAIXAS_PROIBIDAS: readonly { familia: FamiliaProibida; de: number; ate: number }[] = [
  { familia: "vermelho", de: 345, ate: 360 },
  { familia: "vermelho", de: 0, ate: 15 },
  { familia: "ambar", de: 15, ate: 70 },
  { familia: "verde", de: 70, ate: 165 },
  { familia: "verde-agua", de: 165, ate: 180 },
];
/** Croma (maior canal menos o menor, de 0 a 255) abaixo do qual a cor é cinza */
export const CROMA_NEUTRO = 39;

/**
 * O de-para de cada família proibida: a cor permitida que entra no lugar. Os tipos de fábrica antigos caem no mesmo
 * lugar que os novos (Preventiva verde → Petróleo, Corretiva vermelha → Rosa, Orçamento/Vistoria âmbar → Fúcsia,
 * PMOC verde-água → Marinho).
 */
export const DE_PARA_FAMILIA: Record<FamiliaProibida, string> = {
  vermelho: corDado.rosa,
  ambar: corDado.fucsia,
  verde: corDado.azul,
  "verde-agua": corDado.marinho,
};

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})([0-9a-f]{2})?$/i;

/** O texto do cadastro é uma cor que a tela pinta? (#RGB, #RRGGBB, com ou sem o alfa) */
export const ehCorHex = (cor: string | null | undefined): cor is string => !!cor && HEX.test(cor.trim());

/** Os três canais (0 a 255); null se não for hexadecimal */
export function canais(cor: string | null | undefined): [number, number, number] | null {
  if (!ehCorHex(cor)) return null;
  const m = HEX.exec(cor.trim())!;
  const h = m[1].length === 3 ? m[1].split("").map((c) => c + c).join("") : m[1];
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
}

/**
 * O matiz em graus (0 a 360) e o croma (0 a 255). A conta é (60 × diferença) / croma + 0, 120 ou 240, igual no SQL:
 * quando o matiz cai exatamente numa divisa de faixa, a divisão dá inteiro exato nos dois lados.
 */
export function matizECroma([r, g, b]: [number, number, number]): { matiz: number; croma: number } {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), croma = max - min;
  if (croma === 0) return { matiz: 0, croma };
  let matiz = max === r ? (60 * (g - b)) / croma : max === g ? (60 * (b - r)) / croma + 120 : (60 * (r - g)) / croma + 240;
  if (matiz < 0) matiz += 360;
  return { matiz, croma };
}

/** A família proibida da cor (verde, verde-água, vermelho, âmbar), ou null se a cor é permitida, cinza ou inválida */
export function familiaProibida(cor: string | null | undefined): FamiliaProibida | null {
  const c = canais(cor);
  if (!c) return null;
  const { matiz, croma } = matizECroma(c);
  if (croma < CROMA_NEUTRO) return null;
  return FAIXAS_PROIBIDAS.find((f) => matiz >= f.de && matiz < f.ate)?.familia ?? null;
}

/**
 * A cor do tipo como a tela mostra: inválida → null (sem barra); permitida → a do cadastro (sem espaços); proibida →
 * a do de-para da família. Para o tipo antigo enquanto o UPDATE não roda e para qualquer cor gravada por outro caminho.
 */
export function corPermitidaTipoOs(cor: string | null | undefined): string | null {
  if (!ehCorHex(cor)) return null;
  const familia = familiaProibida(cor);
  return familia ? DE_PARA_FAMILIA[familia] : cor.trim();
}
