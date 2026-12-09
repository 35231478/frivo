/**
 * Lista nacional de municípios (IBGE) — regras puras. A lista é dado de referência, global (tabela "municipios"); a
 * cidade de todo endereço (empresa, cliente, local) e de toda regra de ISS sai dela, e o código IBGE vai junto.
 *
 * Um jeito só de casar a cidade digitada (ou vinda do CEP) com a lista: UF + nome sem acento e em minúsculas
 * (`normalizarNome`, o mesmo das regras de ISS). O nome é único dentro da UF, então UF + nome dá um código só.
 */
import { normalizarNome } from "@/lib/nfse/municipio";
import { ufValida } from "@/lib/admissao/admissao";

export interface MunicipioIbge { codigoIbge: string; nome: string; uf: string }

/** "SP" (ou null): a UF que serve para buscar na lista */
export const ufDaBusca = (uf: string | null | undefined): string | null => {
  const u = (uf ?? "").trim().toUpperCase();
  return ufValida(u) ? u : null;
};

/** A chave de casamento: UF + nome normalizado (null se faltar algum) */
export function chaveCidade(cidade: string | null | undefined, uf: string | null | undefined): { uf: string; nomeBusca: string } | null {
  const u = ufDaBusca(uf);
  const n = normalizarNome(cidade ?? "");
  return u && n ? { uf: u, nomeBusca: n } : null;
}

/** "São José dos Campos/SP" */
export const rotuloCidade = (m: { nome: string; uf: string }) => `${m.nome}/${m.uf}`;

/** A cidade gravada não está na lista da UF (digitada antes da lista, ou com outra grafia) */
export function cidadeForaDaLista(cidade: string | null | undefined, lista: readonly { nome: string }[]): boolean {
  const n = normalizarNome(cidade ?? "");
  return !!n && lista.length > 0 && !lista.some((m) => normalizarNome(m.nome) === n);
}

/** O nome como está na lista (mesma cidade com outra caixa ou sem acento → a grafia oficial); fora da lista = o digitado */
export function nomeOficial(cidade: string | null | undefined, lista: readonly { nome: string }[]): string {
  const n = normalizarNome(cidade ?? "");
  return lista.find((m) => normalizarNome(m.nome) === n)?.nome ?? (cidade ?? "").trim();
}
