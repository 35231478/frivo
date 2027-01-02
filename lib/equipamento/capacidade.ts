/**
 * As unidades da capacidade do equipamento, um lugar só (formulários do escritório e do app, leitura da etiqueta,
 * importação e textos). A capacidade é texto livre no cadastro: "12.000 BTU/h", "5 TR", "10 HP", "28 kW".
 *
 * HP e kW ficam como a etiqueta do VRF traz: nunca são convertidos. As contas em BTU/h ou TR (ART, PMOC, material do
 * serviço, tipo sugerido) deixam esses equipamentos de fora e dizem quantos ficaram. Arquivo puro.
 */
export const UNIDADES_CAPACIDADE = ["BTU/h", "TR", "HP", "kW"] as const;
export type UnidadeCapacidade = (typeof UNIDADES_CAPACIDADE)[number];

const UNIDADE = "BTU\\/h|BTU|TR|HP|kW";
const SO_NUMERO = new RegExp(`^([\\d.,]+)\\s*(${UNIDADE})?$`, "i");
const COM_UNIDADE = new RegExp(`^(.*?)\\s*(${UNIDADE})$`, "i");

/** "btu" → "BTU/h"; "kw" → "kW"; sem unidade (cadastro antigo) ou desconhecida: BTU/h */
export function unidadeDaCapacidade(u: string | null | undefined): UnidadeCapacidade {
  const t = (u ?? "").trim().toLowerCase();
  return UNIDADES_CAPACIDADE.find((x) => x.toLowerCase() === t) ?? "BTU/h";
}

/** "12.000 BTU/h" → { "12.000", BTU/h }; "10 HP" → { "10", HP }; o que não dá para separar fica inteiro no valor */
export function separarCapacidade(cap: string | null | undefined): { valor: string; unidade: UnidadeCapacidade } {
  const t = (cap ?? "").trim();
  const m = SO_NUMERO.exec(t) ?? COM_UNIDADE.exec(t);
  return m ? { valor: m[1].trim(), unidade: unidadeDaCapacidade(m[2]) } : { valor: t, unidade: "BTU/h" };
}

/** O número e a unidade quando o texto inteiro é uma capacidade; senão, null */
export function lerNumeroEUnidade(cap: string): { numero: string; unidade: UnidadeCapacidade } | null {
  const m = SO_NUMERO.exec(cap.trim());
  return m ? { numero: m[1], unidade: unidadeDaCapacidade(m[2]) } : null;
}

/** O exemplo do campo, conforme a unidade escolhida */
export const EXEMPLO_CAPACIDADE: Record<UnidadeCapacidade, string> = { "BTU/h": "12.000", TR: "5", HP: "10", kW: "28" };
export const exemploCapacidade = (unidade: string) => `Ex.: ${EXEMPLO_CAPACIDADE[unidadeDaCapacidade(unidade)]}`;
