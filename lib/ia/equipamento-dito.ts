/**
 * Frivo IA: o tipo, a marca e a capacidade do equipamento como se fala e como se digita com pressa ("k7", "slpit",
 * "12 mil btus", "midae"). Arquivo puro.
 */
import { TipoEquipamento } from "@prisma/client";
import { distancia, normalizarFala } from "@/lib/ia/entender";
import { formatarCapacidade } from "@/lib/equipamento-descricao";

export const UFS = new Set("AC AL AM AP BA CE DF ES GO MA MG MS MT PA PB PE PI PR RJ RN RO RR RS SC SE SP TO".split(" "));

const letras = (s: string) => [...s].sort().join("");
/** A mesma palavra com um erro de digitação: uma letra a mais, a menos ou trocada, ou as mesmas letras fora de ordem */
export const quase = (dita: string, certa: string) => dita === certa
  || (certa.length >= 4 && dita[0] === certa[0] && (distancia(dita, certa, 1) <= 1 || (dita.length === certa.length && letras(dita) === letras(certa))));
/** "csstes" e "evprdra": a palavra longa digitada sem as vogais, ou com parte delas */
const semVogais = (s: string) => s.replace(/[aeiou]/g, "");
const abreviada = (dita: string, certa: string) => certa.length >= 7 && dita.length >= 4 && dita.length < certa.length && semVogais(dita) === semVogais(certa);
/** A palavra certa para a que foi digitada, se for uma delas */
export const palavraCerta = (dita: string, certas: readonly string[]) => certas.find((c) => c === dita) ?? certas.find((c) => quase(dita, c) || abreviada(dita, c));

const PALAVRAS = ["split", "splits", "cassete", "cassetes", "piso", "pisos", "teto", "janela", "camara", "camaras", "fria", "frias", "condensadora", "condensadoras", "evaporadora", "evaporadoras", "chiller", "chillers", "freezer", "geladeira", "portatil", "portateis", "parede", "fancoil", "fancoils"];

/** Da palavra mais específica para a mais geral: "split piso teto" é piso-teto, "split cassete" é cassete */
const TIPOS: readonly [RegExp, TipoEquipamento][] = [
  [/\b(pisos?|p) ?(e )?-? ?teto\b|\bteto ?-? ?piso\b/, "PISO_TETO"],
  [/\b(k ?-?7|cassetes?|cas+et+es?)\b/, "CASSETE"],
  [/\b(vrf|vrv)\b/, "VRF"],
  [/\bfan ?-?co[iy]l\w*|\bfancolet\w*/, "FANCOIL"],
  [/\bself\b/, "SELF_CONTAINED"],
  [/\bchil+ers?\b/, "CHILLER"],
  [/\btorres? de resfriamento\b/, "TORRE_RESFRIAMENTO"],
  [/\bcamaras? climatizad\w*/, "CAMARA_CLIMATIZADA"],
  [/\bcam(ara)?s? ?(fria|frias|frigorific\w*|de (congelad|resfriad)\w*)\b/, "CAMARA_FRIA"],
  [/\b(freezers?|congelador\w*)\b/, "CONGELADOR_COMERCIAL"],
  [/\b(geladeir\w*|refrigerador\w*|balc(ao|oes) refrigerad\w*|expositor\w*|cervejeir\w*)\b/, "REFRIGERADOR_COMERCIAL"],
  [/\bjanel\w*/, "AR_CONDICIONADO_JANELA"],
  [/\bportat\w*/, "AR_CONDICIONADO_PORTATIL"],
  [/\b(ar|ares|condicionados?) centra(l|is)\b|\bcentral de ar\b/, "AR_CONDICIONADO_CENTRAL"],
  [/\b(splits?|hi ?-?wall|high ?-?wall|de parede)\b/, "AR_CONDICIONADO_SPLIT"],
  [/^conds?$|\bcondensadoras?\b/, "CONDENSADORA"],
  [/\bevap(s|oradoras?)?\b/, "EVAPORADORA"],
];

const corrigida = (fala: string) => normalizarFala(fala).split(" ").map((p) => palavraCerta(p, PALAVRAS) ?? p).join(" ");

/** O tipo dito, ou null: "ar-condicionado" ou "ar embutido" não diz qual, e quem prepara pergunta */
export function tipoDito(dito: string): TipoEquipamento | null {
  if (Object.hasOwn(TipoEquipamento, dito)) return dito as TipoEquipamento;
  const fala = corrigida(dito);
  return TIPOS.find(([re]) => re.test(fala))?.[1] ?? null;
}

/** As marcas que se encontram em campo, para a sigla e o erro de digitação ("lg", "midae"). Outra marca entra como foi dita */
const MARCAS = ["Elgin", "LG", "Samsung", "Midea", "Daikin", "Gree", "Carrier", "Springer", "Fujitsu", "Hitachi", "Trane", "York", "Consul", "Electrolux", "Philco", "TCL", "Hisense", "Agratto", "Komeco", "Britânia", "Panasonic", "Toshiba", "Rheem", "Comfee", "Metalfrio", "Gelopar", "Fricon", "Trox", "Mipal", "Bitzer", "Heatcraft"];

/** A marca com a grafia do cadastro da empresa ou a de fábrica; null: não é nenhuma conhecida */
export function marcaDita(dita: string, daEmpresa: readonly string[]): string | null {
  const fala = normalizarFala(dita), todas = [...daEmpresa.filter((m) => m.trim()), ...MARCAS];
  return todas.find((m) => normalizarFala(m) === fala) ?? todas.find((m) => quase(fala, normalizarFala(m))) ?? null;
}

/** A frase fala de um equipamento (com ou sem erro de digitação), de uma marca, de uma capacidade? */
export function equipamentoNaFala(fala: string): { tipo: boolean; marca: boolean; capacidade: boolean } {
  const t = corrigida(fala);
  return {
    tipo: TIPOS.some(([re]) => re.test(t)) || /\b(ar|ares|arzinho|aparelhos?|maquinas?)\b/.test(t),
    marca: t.split(" ").some((p) => marcaDita(p, []) !== null),
    capacidade: /\b\d+ ?(k|mil|trs?|btus?|hp|kw)\b|\b\d{4,5}\b/.test(t),
  };
}

/** Os tamanhos de ar que o mercado chama pelo milhar ("um 12", "de 9") */
const MILHARES = new Set([7, 9, 10, 12, 18, 21, 22, 24, 27, 30, 32, 34, 36, 41, 42, 46, 48, 52, 55, 56, 57, 58, 60]);
const ARES = new Set<TipoEquipamento>(["AR_CONDICIONADO_SPLIT", "AR_CONDICIONADO_JANELA", "AR_CONDICIONADO_PORTATIL", "PISO_TETO", "CASSETE"]);

/** "12 mil btus", "12k", "12.000" → "12.000 BTU/h"; "5 tr", "5 toneladas" → "5 TR"; outro texto fica como veio */
export function capacidadeDita(dito: string | undefined, tipo: TipoEquipamento): string | null {
  if (!dito) return null;
  const m = /^(?:de )?(\d+(?:[.,]\d+)*) ?(mil|k)? ?(b\w{1,3}(?:\/h)?|trs?|toneladas?)?$/i.exec(dito.trim());
  if (!m) return formatarCapacidade(dito);
  const [, n, mil, un] = m;
  if (/^t/i.test(un ?? "")) return formatarCapacidade(`${n} TR`);
  const numero = Number(n.replace(/[.,](?=\d{3}\b)/g, "").replace(",", "."));
  return formatarCapacidade(String(mil || (!un && ARES.has(tipo) && MILHARES.has(numero)) ? Math.round(numero * 1000) : Math.round(numero)));
}
