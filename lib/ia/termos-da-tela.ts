/**
 * Frivo IA: a fala comum do escritório e do campo, no termo da tela (docs/glossario.md). "Carga de gás", "faz o laudo" e
 * "aferição" entram na conversa; o cartão, a OS gravada e a resposta saem com o termo do sistema. Puro, sem banco.
 */
import { semAcento } from "@/lib/ia/entender";

/** O que a pessoa diz → o termo da tela. Fica de fora o que não é do serviço (gás encanado) e o laudo da qualidade do ar, que a tela chama assim */
const TERMOS: readonly [RegExp, string][] = [
  [/(?<!el[ée]trica e )(?<!\ba )\bg[áa]s(?:es)?(?: refrigerantes?)?\b(?! (?:de cozinha|encanado|natural|glp))/giu, "fluido refrigerante"],
  [/\blaudos(?: t[ée]cnicos)?\b/giu, "relatórios técnicos"],
  [/\blaudo t[ée]cnico\b/giu, "relatório técnico"],
  [/\blaudo\b(?! (?:da|de) (?:qualidade|an[áa]lise)| do ar\b)/giu, "relatório técnico"],
  [/\baferi[çc][ãa]o\b/giu, "medição"],
  [/\baferi[çc][õo]es\b/giu, "medições"],
  [/\baferir\b/giu, "medir"],
];

/** Só a primeira letra segue a da pessoa: "Gás baixo" vira "Fluido refrigerante baixo" */
const comCaixaDe = (dito: string, termo: string) => (/^\p{Lu}/u.test(dito) ? termo.charAt(0).toUpperCase() + termo.slice(1) : termo);

export const noTermoDaTela = (texto: string) => TERMOS.reduce((s, [re, termo]) => s.replace(re, (dito) => comCaixaDe(dito, termo)), texto);

/** As abreviações de nome de cliente, de local e de ambiente: "sta clara", "bl b", "sl 3" */
const ABREVIACOES: Record<string, string> = {
  sta: "santa", sto: "santo", hosp: "hospital", rest: "restaurante", pad: "padaria", cond: "condomínio", clin: "clínica", merc: "mercado", esc: "escola", bl: "bloco", sl: "sala", and: "andar",
};
export const semAbreviacao = (nome: string) => nome.replace(/\p{L}+\.?/gu, (p) => ABREVIACOES[p.replace(".", "").toLowerCase()] ?? p);

/** Palavras de um mesmo serviço: o que a pessoa diz e o nome que a empresa deu ao tipo de OS */
const MESMO_SERVICO: readonly RegExp[] = [
  /\b(laudos?|relatorios?|vistorias?|inspec\w+|parecer\w*)\b/,
  /\b(gas|gases|fluidos?|recargas?|carga de)\b/,
  /\b(medic\w+|medir|leituras?|aferi\w+)\b/,
  /\b(corretiv\w+|consert\w+|repar\w+|defeitos?)\b/,
  /\b(preventiv\w+)\b/,
  /\b(instala\w+)\b/,
  /\b(limpezas?|higieniza\w+|lavage(m|ns))\b/,
];
const plano = (s: string) => semAcento(s.toLowerCase());

/** Os nomes que falam do mesmo serviço que a pessoa disse ("laudo" acha "Vistoria técnica"; "gás", "Recarga de fluido refrigerante") */
export function doMesmoServico<T>(dito: string, itens: T[], nome: (x: T) => string): T[] {
  const grupos = MESMO_SERVICO.filter((g) => g.test(plano(dito)));
  return grupos.length ? itens.filter((x) => grupos.some((g) => g.test(plano(nome(x))))) : [];
}
