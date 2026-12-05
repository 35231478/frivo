/**
 * T3 (17, leva de campo 05/12): a UNIDADE EXTERNA (condensadora) do equipamento — sempre OPCIONAL, nunca trava.
 * Módulo PURO (servidor, aparelho, escritório e testes), o mesmo nos três lugares:
 *  - split 1 para 1: os dados da externa ficam no MESMO cadastro da interna (marca, modelo, série, local);
 *  - multi-split / VRF: a condensadora é um equipamento próprio e cada evaporadora aponta para ela ("Ligada a");
 *    a ficha da condensadora lista as internas.
 */
import { z } from "zod";

export interface UnidadeExterna { marca: string | null; modelo: string | null; numeroSerie: string | null; local: string | null }

const texto = (max: number) => z.string().trim().max(max).optional();
/** O que o app e o escritório mandam (tudo opcional) */
export const unidadeExternaSchema = z.object({ marca: texto(80), modelo: texto(120), numeroSerie: texto(80), local: texto(120) }).strict();
export type UnidadeExternaEntrada = z.infer<typeof unidadeExternaSchema>;

const limpo = (v: string | null | undefined) => (v ?? "").replace(/\s+/g, " ").trim() || null;

/** Os dados da externa do cadastro (colunas `externa_*`); sem nada preenchido, null */
export function externaDoCadastro(e: { externaMarca?: string | null; externaModelo?: string | null; externaNumeroSerie?: string | null; externaLocal?: string | null }): UnidadeExterna | null {
  const x = { marca: limpo(e.externaMarca), modelo: limpo(e.externaModelo), numeroSerie: limpo(e.externaNumeroSerie), local: limpo(e.externaLocal) };
  return x.marca || x.modelo || x.numeroSerie || x.local ? x : null;
}

/** Para gravar: a entrada (app ou escritório) nas colunas `externa_*`; vazio vira null */
export function colunasDaExterna(x: UnidadeExternaEntrada | null | undefined) {
  return { externaMarca: limpo(x?.marca), externaModelo: limpo(x?.modelo), externaNumeroSerie: limpo(x?.numeroSerie), externaLocal: limpo(x?.local) };
}

/** "LG ABUW12, série 7A1234, telhado" — uma linha, para a ficha, o relatório e o PMOC */
export function textoExterna(x: UnidadeExterna | null | undefined): string | null {
  if (!x) return null;
  const partes = [[x.marca, x.modelo].filter(Boolean).join(" "), x.numeroSerie && `série ${x.numeroSerie}`, x.local].filter(Boolean);
  return partes.length ? partes.join(", ") : null;
}

const CHAVES_EXTERNA = new Set(["CONDENSADORA", "VRF"]);
/**
 * O equipamento É a unidade externa (condensadora, VRF)? Pelo tipo do sistema ou pelo nome do tipo da empresa.
 * Nesse caso ele não tem "unidade externa" própria: a etiqueta externa lida vai para os campos dele.
 */
export function ehUnidadeExterna(tipo: { chave?: string | null; nome?: string | null } | null | undefined): boolean {
  if (!tipo) return false;
  if (tipo.chave && CHAVES_EXTERNA.has(tipo.chave)) return true;
  return /condensadora|unidade externa|\bvr[fv]\b/i.test(tipo.nome ?? "");
}

export type LadoEtiqueta = "INTERNA" | "EXTERNA";
/**
 * Onde a etiqueta lida é gravada. A leitura diz de qual unidade ela é; o técnico fotografou num lugar (os campos
 * do equipamento ou a seção "Unidade externa"). Regra: etiqueta de EXTERNA num equipamento que não é externo vai
 * para a seção da externa; etiqueta de INTERNA vai para os campos do equipamento; sem saber, fica onde foi tirada.
 */
export function destinoDaEtiqueta(lado: LadoEtiqueta | null | undefined, ondeFoiTirada: "equipamento" | "externa", equipamentoEhExterno: boolean): "equipamento" | "externa" {
  if (equipamentoEhExterno) return "equipamento";
  if (lado === "EXTERNA") return "externa";
  if (lado === "INTERNA") return "equipamento";
  return ondeFoiTirada;
}

/** As internas ligadas a esta condensadora (a ficha dela lista) */
export function internasLigadas<T extends { id: string; ligadaAId?: string | null }>(id: string, lista: readonly T[]): T[] {
  return lista.filter((e) => e.id !== id && e.ligadaAId === id);
}

/**
 * As condensadoras que dá para escolher em "Ligada a": os equipamentos externos da mesma unidade (a já cadastrada
 * solta inclusive — é assim que ela é ligada sem duplicar), nunca o próprio equipamento.
 */
export function condensadorasParaLigar<T extends { id: string; tipo?: { nome?: string | null } | null; tipoChave?: string | null }>(lista: readonly T[], ignorarId?: string | null): T[] {
  return lista.filter((e) => e.id !== ignorarId && ehUnidadeExterna({ chave: e.tipoChave ?? null, nome: e.tipo?.nome ?? null }));
}
