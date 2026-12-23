/**
 * OS IGUAL AO FIELD, PARTE 3: A ABA ANEXOS — regra pura (sem React).
 *
 * Como no Field: "Lista de anexos (n/20)", a busca, "Adicionar anexo", a faixa com o limite e os tamanhos e a grade de
 * cartões (a foto, o título — "Sem título" quando não tem — e a data). A assinatura do cliente é um cartão. O contador
 * não trava: passar de 20 continua permitido (decisão do Edione).
 */

import type { FotoGaleria, DocumentoGaleria, EquipamentoGaleria } from "@/lib/os/galeria";

export const ANEXOS_MAX = 20;

/** "Lista de anexos (7/20)". As fotos da execução entram na conta e podem passar de 20: aí, só o total */
export const tituloAnexos = (n: number) => `Lista de anexos (${n > ANEXOS_MAX ? n : `${n}/${ANEXOS_MAX}`})`;

export interface AceiteComAssinatura { assinatura?: string | null; nome?: string | null; confirmadoEm?: string | Date | null }

/** O que a aba conta: as fotos, os documentos e a assinatura do cliente (quando tem) */
export function totalDeAnexos(galeria: { fotos: unknown[]; documentos: unknown[] } | null | undefined, aceite: AceiteComAssinatura | null | undefined): number {
  return (galeria?.fotos.length ?? 0) + (galeria?.documentos.length ?? 0) + (aceite?.assinatura ? 1 : 0);
}

export type TipoCartaoAnexo = "foto" | "documento" | "assinatura";
export interface CartaoAnexo {
  chave: string;
  tipo: TipoCartaoAnexo;
  /** O título do cartão; vazio = "Sem título" */
  titulo: string;
  /** De que equipamento é a foto ("Sala 01 · Loja 03"); null = geral da OS, documento ou assinatura */
  equipamento?: string | null;
  /** A linha de baixo: a data e a hora */
  em: string | null;
  /** A imagem do cartão (foto e assinatura) */
  imagem: string | null;
  /** Abrir (o documento) ou baixar */
  src: string | null;
  /** Para a busca: o título, o nome do arquivo e de onde é */
  busca: string;
  foto?: FotoGaleria;
  documento?: DocumentoGaleria;
}

const data = (d: string | Date | null | undefined) => (d ? (typeof d === "string" ? d : d.toISOString()) : null);

/** Os cartões da grade, do mais novo para o mais antigo; a assinatura no fim, como o último passo do atendimento */
export function cartoesDeAnexos(galeria: { fotos: FotoGaleria[]; documentos: DocumentoGaleria[]; equipamentos?: EquipamentoGaleria[] }, aceite: AceiteComAssinatura | null | undefined): CartaoAnexo[] {
  const nomes = new Map((galeria.equipamentos ?? []).map((e) => [e.id, [e.titulo, e.unidade].filter(Boolean).join(" · ")]));
  const fotos: CartaoAnexo[] = galeria.fotos.map((f) => ({
    chave: f.chave, tipo: "foto", titulo: (f.legenda ?? "").trim(), em: f.enviadoEm, imagem: f.mini ?? f.src, src: f.src,
    equipamento: (f.equipamentoId && nomes.get(f.equipamentoId)) || null,
    busca: [f.legenda, f.atividade?.titulo, f.item, f.equipamentoId && nomes.get(f.equipamentoId)].filter(Boolean).join(" "), foto: f,
  }));
  const documentos: CartaoAnexo[] = galeria.documentos.map((d) => ({
    chave: `doc:${d.id}`, tipo: "documento", titulo: (d.legenda ?? "").trim() || d.nome, em: d.enviadoEm, imagem: null, src: d.src,
    busca: [d.legenda, d.nome].filter(Boolean).join(" "), documento: d,
  }));
  const todos = [...fotos, ...documentos].sort((a, b) => (b.em ?? "").localeCompare(a.em ?? ""));
  if (aceite?.assinatura) {
    todos.push({
      chave: "assinatura", tipo: "assinatura", titulo: aceite.nome ? `Assinatura de ${aceite.nome}` : "Assinatura do cliente",
      em: data(aceite.confirmadoEm), imagem: aceite.assinatura, src: null, busca: `assinatura ${aceite.nome ?? ""}`,
    });
  }
  return todos;
}

/** Os filtros da lista (decisão de 23/12: uma lista só). A assinatura do cliente conta como documento */
export type FiltroAnexos = "todos" | "fotos" | "documentos" | "relatorios";
const cabe = (c: Pick<CartaoAnexo, "tipo">, f: FiltroAnexos) => f === "todos" || (f === "fotos" ? c.tipo === "foto" : f === "documentos" ? c.tipo !== "foto" : false);
export const filtrarPorTipo = (cartoes: readonly CartaoAnexo[], f: FiltroAnexos): CartaoAnexo[] => cartoes.filter((c) => cabe(c, f));
export const contarAnexos = (cartoes: readonly CartaoAnexo[]) => ({
  todos: cartoes.length, fotos: filtrarPorTipo(cartoes, "fotos").length, documentos: filtrarPorTipo(cartoes, "documentos").length,
});

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function filtrarAnexos(cartoes: readonly CartaoAnexo[], busca: string): CartaoAnexo[] {
  // Cada palavra em qualquer lugar: "sala 01 loja 03" acha a foto da "Sala 01 · Loja 03"
  const palavras = semAcento(busca).split(/\s+/).filter(Boolean);
  if (!palavras.length) return [...cartoes];
  return cartoes.filter((c) => { const alvo = semAcento(`${c.titulo} ${c.busca}`); return palavras.every((p) => alvo.includes(p)); });
}
