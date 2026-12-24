/**
 * A gaveta "Equipes" da tela de Colaboradores (`/colaboradores?equipes=1`) é onde se montam as equipes. A lista tem
 * página própria em `/equipes` (comparação com o Field, linha 107); só as abas antigas de pessoas daquele endereço
 * (campo e administrativa) seguem para Colaboradores, com a busca. `?inativas=1` abre a gaveta com as inativas à mostra.
 * A ficha (`/equipes/[id]/editar`: foto, veículos e observações) continua onde está; `/equipes/novo` leva à gaveta (EQ-07).
 */
import { um } from "@/lib/listagem";

/** Os parâmetros que a gaveta lê ao abrir pelo endereço (e que fechar a gaveta tira do endereço). */
export const PARAMS_GAVETA = { abrir: "equipes", buscaEquipe: "buscaEquipe", buscaPessoa: "buscaPessoa", inativas: "inativas" } as const;

/** O endereço da gaveta, com o que fizer sentido da busca. */
export function enderecoDaGaveta(sp: Record<string, string | string[] | undefined>): string {
  const q = um(sp.q).trim();
  const pessoas = sp.aba === "campo" || sp.aba === "administrativa";
  const p = new URLSearchParams({ [PARAMS_GAVETA.abrir]: "1" });
  if (q) p.set(pessoas ? PARAMS_GAVETA.buscaPessoa : PARAMS_GAVETA.buscaEquipe, q);
  if (!pessoas && um(sp.inativas) === "1") p.set(PARAMS_GAVETA.inativas, "1");
  return `/colaboradores?${p}`;
}

/** O que a gaveta abre já preenchido (lido do endereço de Colaboradores). */
export function inicioDaGaveta(sp: Pick<URLSearchParams, "get"> | null | undefined): { buscaEquipe: string; buscaPessoa: string; inativas: boolean } {
  return {
    buscaEquipe: sp?.get(PARAMS_GAVETA.buscaEquipe)?.trim() ?? "",
    buscaPessoa: sp?.get(PARAMS_GAVETA.buscaPessoa)?.trim() ?? "",
    inativas: sp?.get(PARAMS_GAVETA.inativas) === "1",
  };
}
