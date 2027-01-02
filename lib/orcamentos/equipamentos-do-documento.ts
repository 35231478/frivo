/**
 * OS EQUIPAMENTOS NO DOCUMENTO do orçamento: os iguais (tipo, capacidade, fluido e tensão) viram um grupo, com uma letra, e
 * a linha do item mostra só a letra. Regra pura: nenhum valor depende dela. Equipamento excluído simplesmente não aparece.
 */
import { ambienteEquipamento, formatarCapacidade, rotuloTipoEquipamento } from "@/lib/equipamento-descricao";
import { equipamentosDasLinhas, listaDeNomes } from "@/lib/orcamentos/equipamentos-do-item";

/** Acima disto, a lista sai do quadro do cliente e vira uma tabela depois dos itens */
export const MAX_GRUPOS_NO_QUADRO = 6;
/** Com mais letras que isto, a linha diz "5 tipos" */
export const MAX_LETRAS_NA_LINHA = 3;

export interface EquipamentoDoDocumento {
  id: string; nome?: string | null; tipo: string; capacidade?: string | null; fluido?: string | null; tensao?: string | null;
  localizacao?: string | null; setor?: string | null; tipoEquipamento?: { nome: string } | null; unidade?: { nome: string } | null;
}
export interface GrupoDeEquipamentos { letra: string; nome: string; ids: string[]; onde: string }

/** A, B, … Z, AA, AB */
export const letraDoGrupo = (i: number): string => (i < 26 ? String.fromCharCode(65 + i) : letraDoGrupo(Math.floor(i / 26) - 1) + String.fromCharCode(65 + (i % 26)));

const limpo = (v: string | null | undefined) => (v ?? "").replace(/\s+/g, " ").trim();
/** "220" e "220v" viram "220 V"; o que vier escrito de outro jeito fica como está */
const tensao = (v: string | null | undefined) => limpo(v).replace(/^(\d{2,3}(?:\/\d{2,3})?)\s*v?$/i, "$1 V");

/** "Split hi-wall 12.000 BTU/h, R-32, 220 V" */
const nomeDoTipo = (e: EquipamentoDoDocumento) =>
  [[limpo(rotuloTipoEquipamento(e)), formatarCapacidade(e.capacidade)].filter(Boolean).join(" "), limpo(e.fluido), tensao(e.tensao)].filter(Boolean).join(", ");

export function agruparEquipamentos(equipamentos: readonly EquipamentoDoDocumento[]): GrupoDeEquipamentos[] {
  const grupos = new Map<string, { nome: string; ids: string[]; locais: Map<string, string[]> }>();
  // Com um local só, ele já está no quadro do cliente; com mais de um, cada ambiente diz de qual é
  const variosLocais = new Set(equipamentos.map((e) => limpo(e.unidade?.nome))).size > 1;
  for (const e of equipamentos) {
    const nome = nomeDoTipo(e), chave = nome.toLocaleLowerCase("pt-BR");
    if (!grupos.has(chave)) grupos.set(chave, { nome, ids: [], locais: new Map() });
    const g = grupos.get(chave)!;
    if (g.ids.includes(e.id)) continue;
    g.ids.push(e.id);
    const lugar = ambienteEquipamento(e).principal ?? limpo(e.nome);
    const local = variosLocais ? limpo(e.unidade?.nome) : "";
    g.locais.set(local, [...(g.locais.get(local) ?? []), ...(lugar ? [lugar] : [])]);
  }
  const onde = (locais: Map<string, string[]>) =>
    [...locais].map(([local, lugares]) => [local, listaDeNomes(lugares)].filter(Boolean).join(": ")).filter(Boolean).join("; ");
  return [...grupos.values()].map((g, i) => ({ letra: letraDoGrupo(i), nome: g.nome, ids: g.ids, onde: onde(g.locais) }));
}

/** Os equipamentos das linhas, na ordem em que aparecem nelas: é o que dá a letra A ao primeiro item */
export function gruposDasLinhas(linhas: readonly { equipamentoIds?: readonly string[] | null }[], equipamentos: readonly EquipamentoDoDocumento[]): GrupoDeEquipamentos[] {
  const porId = new Map(equipamentos.map((e) => [e.id, e]));
  return agruparEquipamentos(equipamentosDasLinhas(linhas).flatMap((id) => porId.get(id) ?? []));
}

/** As letras de uma linha: "A", "A, C" ou "5 tipos"; vazio sem equipamento */
export function letrasDaLinha(ids: readonly string[] | null | undefined, grupos: readonly GrupoDeEquipamentos[]): string {
  const letras = grupos.filter((g) => g.ids.some((id) => ids?.includes(id))).map((g) => g.letra);
  return letras.length > MAX_LETRAS_NA_LINHA ? `${letras.length} tipos` : letras.join(", ");
}

/** "Split hi-wall 12.000 BTU/h, R-32, 220 V (5), Consultório 1 a 5" */
export const textoDoGrupo = (g: GrupoDeEquipamentos): string => `${g.nome}${g.ids.length > 1 ? ` (${g.ids.length})` : ""}${g.onde ? `, ${g.onde}` : ""}`;
