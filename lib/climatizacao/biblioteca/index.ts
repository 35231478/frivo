/**
 * Biblioteca de climatização: serviços e produtos prontos para a empresa que está começando.
 * É só código: a empresa marca o que usa e recebe serviços e produtos DELA, livres para editar. Mudar a biblioteca nunca
 * muda o que já foi importado; `origem_biblioteca` só registra de onde veio. Nada é criado sem a pessoa importar.
 */
import { chaveNome } from "@/lib/empresa/padroes";
import { PRODUTOS } from "./produtos";
import { SERVICOS } from "./servicos";
import type { ProdutoBib, ServicoBib } from "./tipos";

export { FAMILIAS, PRODUTOS } from "./produtos";
export { CATEGORIAS_SERVICO, EQUIPAMENTOS_SERVICO, SERVICOS } from "./servicos";
export type { CategoriaBib, EquipamentoBib, FamiliaBib, MaterialBib, ProdutoBib, ServicoBib } from "./tipos";

export const VERSAO = 1;
/** O que fica gravado no cadastro importado: "corretiva-dreno@1" */
export const origemDoItem = (id: string) => `${id}@${VERSAO}`;
const itemDaOrigem = (origem: string | null | undefined) => (origem ? origem.replace(/@\d+$/, "") : null);

const SERVICO = new Map(SERVICOS.map((s) => [s.id, s]));
const PRODUTO = new Map(PRODUTOS.map((p) => [p.id, p]));
export const servicoDaBiblioteca = (id: string): ServicoBib | null => SERVICO.get(id) ?? null;
export const produtoDaBiblioteca = (id: string): ProdutoBib | null => PRODUTO.get(id) ?? null;

/** Os produtos que os serviços marcados usam, sem repetir, na ordem da biblioteca */
export function produtosDosServicos(ids: Iterable<string>): string[] {
  const usa = new Set([...ids].flatMap((id) => SERVICO.get(id)?.materiais.map((m) => m.produto) ?? []));
  return PRODUTOS.filter((p) => usa.has(p.id)).map((p) => p.id);
}

/** O que a empresa já tem: "ativo" ou "inativo" (nenhum dos dois é importado de novo nem alterado) */
export interface NoCadastro { id: string; situacao: "ativo" | "inativo" }
interface Existente { id: string; nome: string; ativo: boolean; origemBiblioteca?: string | null }

/**
 * Casa a biblioteca com o cadastro: pela origem gravada ou pelo nome (sem olhar acento e maiúsculas). Com mais de um,
 * vale o ativo. Renomear o serviço importado não faz ele voltar: a origem continua nele.
 */
export function jaNoCadastro(biblioteca: readonly { id: string; nome: string }[], existentes: readonly Existente[]): Map<string, NoCadastro> {
  const porOrigem = new Map<string, Existente[]>(), porNome = new Map<string, Existente[]>();
  const por = (m: Map<string, Existente[]>, k: string | null, e: Existente) => { if (k) m.set(k, [...(m.get(k) ?? []), e]); };
  for (const e of existentes) { por(porOrigem, itemDaOrigem(e.origemBiblioteca), e); por(porNome, chaveNome(e.nome), e); }
  const mapa = new Map<string, NoCadastro>();
  for (const b of biblioteca) {
    const achados = [...(porOrigem.get(b.id) ?? []), ...(porNome.get(chaveNome(b.nome)) ?? [])];
    const e = achados.find((x) => x.ativo) ?? achados[0];
    if (e) mapa.set(b.id, { id: e.id, situacao: e.ativo ? "ativo" : "inativo" });
  }
  return mapa;
}

const n1 = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
/** 0.75 → "45 min"; 1.5 → "1 h 30 min"; 3 → "3 h" */
export function textoTempo(horas: number): string {
  const min = Math.round(horas * 60), h = Math.floor(min / 60), m = min % 60;
  return [h ? `${h} h` : "", m || !h ? `${m} min` : ""].filter(Boolean).join(" ");
}
export const textoPessoas = (n: number) => `${n} ${n === 1 ? "pessoa" : "pessoas"}`;
export const textoQtdMaterial = (n: number) => n1(n);

/** Quantos itens um pedido aceita (a biblioteca inteira cabe) */
export const MAX_ITENS_IMPORTACAO = 500;
