/**
 * App do técnico — as ABAS da OS (Equipamentos · Materiais · Fotos · Extras), a busca de equipamentos e o
 * "Usei o previsto" dos materiais. Regras puras: a tela (components/tecnico/abas-os.tsx) só desenha.
 */
import { chaveDoMaterial, type MaterialPrevisto } from "@/lib/tecnico/o-que-levar";
import type { MaterialTela } from "@/lib/tecnico/materiais";

export type AbaOs = "equipamentos" | "materiais" | "fotos" | "extras";
export const ABAS_OS: readonly { id: AbaOs; rotulo: string }[] = [
  { id: "equipamentos", rotulo: "Equipamentos" },
  { id: "materiais", rotulo: "Materiais" },
  { id: "fotos", rotulo: "Fotos" },
  { id: "extras", rotulo: "Extras" },
];
export const ehAbaOs = (v: unknown): v is AbaOs => ABAS_OS.some((a) => a.id === v);

/** T2 (13): as abas que o tipo de OS mostra — sem a aba Materiais quando o tipo a desliga (vistoria). */
export function abasDaOs(perfil: { abaMateriais: boolean }): readonly { id: AbaOs; rotulo: string }[] {
  return perfil.abaMateriais ? ABAS_OS : ABAS_OS.filter((a) => a.id !== "materiais");
}
/** A aba lembrada que o tipo de OS não mostra volta para Equipamentos. */
export const abaValida = (aba: AbaOs, abas: readonly { id: AbaOs }[]): AbaOs => (abas.some((a) => a.id === aba) ? aba : "equipamentos");

/** O contador de cada aba: equipamentos "completos de total"; as outras, quantos itens há. */
export function contadoresDaOs(c: { completos: number; equipamentos: number; materiais: number; fotos: number; extras: number }): Record<AbaOs, string> {
  return {
    equipamentos: c.equipamentos ? `${c.completos} de ${c.equipamentos}` : "0",
    materiais: String(c.materiais),
    fotos: String(c.fotos),
    extras: String(c.extras),
  };
}

/** A partir de quantos equipamentos a busca aparece (OS de contrato com dezenas de máquinas) */
export const MIN_BUSCA_EQUIPAMENTOS = 6;

const normalizar = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase("pt-BR").replace(/\s+/g, " ").trim();

/** O equipamento bate com a busca? Nome, TAG, local, tipo, fabricante e série; sem acento e sem caixa; cada palavra precisa aparecer. */
export function equipamentoBateBusca(e: { titulo: string; tag?: string | null; local?: string | null; tipo?: { nome: string } | null; fabricante?: string | null; numeroSerie?: string | null }, busca: string): boolean {
  const palavras = normalizar(busca).split(" ").filter(Boolean);
  if (!palavras.length) return true;
  const alvo = normalizar([e.titulo, e.tag, e.local, e.tipo?.nome, e.fabricante, e.numeroSerie].filter(Boolean).join(" "));
  return palavras.every((p) => alvo.includes(p));
}

/** O produto do catálogo de um material previsto (a chave é "p:<produto>|<unidade>"); null = linha livre */
export function produtoDoPrevisto(m: MaterialPrevisto): string | null {
  const x = /^p:([^|]+)\|/.exec(m.chave);
  return x ? x[1] : null;
}

/**
 * "Usei o previsto": os materiais previstos da OS que ainda não foram lançados (pelo mesmo produto/descrição e unidade).
 * O que já tem lançamento fica de fora inteiro — a quantidade lançada é decisão do técnico, o app não completa.
 */
export function previstosALancar(previstos: readonly MaterialPrevisto[] | null | undefined, lancados: readonly MaterialTela[] | null | undefined): MaterialPrevisto[] {
  const ja = new Set((lancados ?? []).map((m) => chaveDoMaterial(m.produtoId, m.descricao, m.unidade)));
  return (previstos ?? []).filter((m) => m.quantidade > 0 && !ja.has(m.chave));
}
