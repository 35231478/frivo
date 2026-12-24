/**
 * App do técnico — as ABAS da OS (Equipamentos · Materiais · Fotos · Extras), a busca de equipamentos e o
 * "Usei o previsto" dos materiais. Regras puras: a tela (components/tecnico/abas-os.tsx) só desenha.
 */
import { chaveDoMaterial, type MaterialPrevisto } from "@/lib/tecnico/o-que-levar";
import { semOJaBaixado, type MaterialDoEscritorio, type MaterialTela } from "@/lib/tecnico/materiais";

export type AbaOs = "equipamentos" | "materiais" | "fotos" | "extras";
export const ABAS_OS: readonly { id: AbaOs; rotulo: string }[] = [
  { id: "equipamentos", rotulo: "Equipamentos" },
  { id: "materiais", rotulo: "Materiais" },
  // QA-15: a aba conta só as fotos gerais da OS (as dos equipamentos ficam em cada um); o resumo da conclusão conta todas
  { id: "fotos", rotulo: "Fotos gerais" },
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
    // Direção A: o "N de M" fica na barra do cartão do topo da OS; a aba diz só quantos são, como as outras
    equipamentos: String(c.equipamentos),
    materiais: String(c.materiais),
    fotos: String(c.fotos),
    extras: String(c.extras),
  };
}

/** A partir de quantos equipamentos a busca aparece (OS de contrato com dezenas de máquinas) */
export const MIN_BUSCA_EQUIPAMENTOS = 6;

const normalizar = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase("pt-BR").replace(/\s+/g, " ").trim();

/**
 * O equipamento bate com a pesquisa? Sala, bloco, TAG, QR, nome, local, tipo, marca, fabricante e série; sem acento e
 * sem caixa. Item 17 (uma pesquisa só para toda lista de equipamento): cada palavra digitada precisa COMEÇAR uma
 * palavra do equipamento ("plit" não acha "Split"; "1522" acha "QR-1522"), e a de uma letra ou um número só precisa
 * ser a palavra inteira — "bloco a" acha o Bloco A, não a "Sala" do Bloco B; "sala 1" não acha a Sala 10.
 */
export function equipamentoBateBusca(e: {
  titulo: string; tag?: string | null; local?: string | null; tipo?: { nome: string } | null; fabricante?: string | null; numeroSerie?: string | null;
  /** Item 17: a sala e o bloco do cadastro (o `local` de retrato antigo já traz os dois) */ ambiente?: string | null; setor?: string | null; marca?: string | null;
  /** O local (OS com várias lojas: "loja 3 sala 1") */ unidade?: string | null;
}, busca: string, /** Item 17: o código do QR da etiqueta */ qr?: string | null): boolean {
  const palavras = normalizar(busca).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  if (!palavras.length) return true;
  const alvo = normalizar([e.titulo, e.tag, e.local, e.ambiente, e.setor, e.unidade, e.tipo?.nome, e.fabricante, e.marca, e.numeroSerie, qr].filter(Boolean).join(" "))
    .split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  return palavras.every((p) => alvo.some((w) => (p.length === 1 ? w === p : w.startsWith(p))));
}

/** O produto do catálogo de um material previsto (a chave é "p:<produto>|<unidade>"); null = linha livre */
export function produtoDoPrevisto(m: MaterialPrevisto): string | null {
  const x = /^p:([^|]+)\|/.exec(m.chave);
  return x ? x[1] : null;
}

/**
 * "Usei o previsto": os materiais previstos da OS que ainda não foram lançados (pelo mesmo produto/descrição e unidade).
 * O que o escritório já baixou nesta OS desce da quantidade.
 * O que já tem lançamento fica de fora inteiro — a quantidade lançada é decisão do técnico, o app não completa.
 */
export function previstosALancar(previstos: readonly MaterialPrevisto[] | null | undefined, lancados: readonly MaterialTela[] | null | undefined, doEscritorio?: readonly MaterialDoEscritorio[] | null): MaterialPrevisto[] {
  const ja = new Set((lancados ?? []).map((m) => chaveDoMaterial(m.produtoId, m.descricao, m.unidade)));
  return semOJaBaixado((previstos ?? []).filter((m) => m.quantidade > 0 && !ja.has(m.chave)).map((m) => ({ ...m, produtoId: produtoDoPrevisto(m) })), doEscritorio);
}
