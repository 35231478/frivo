/**
 * Decisão D19 (auditoria 05/12, E12): o lugar das equipes é a gaveta "Equipes" da tela de Colaboradores
 * (`/colaboradores?equipes=1`). O endereço antigo da lista (`/equipes`) redireciona para lá e leva a busca:
 * na aba de grupos, ela vira a busca de equipe da gaveta; nas abas de campo e administrativa (listas de
 * pessoas), a busca de colaborador. `?inativas=1` abre a gaveta com as equipes inativas à mostra.
 * A ficha (`/equipes/[id]/editar`: foto, veículos e observações) continua onde está; `/equipes/novo` leva à gaveta (EQ-07).
 */
import { um } from "@/lib/listagem";

/** Os parâmetros que a gaveta lê ao abrir pelo endereço (e que fechar a gaveta tira do endereço). */
export const PARAMS_GAVETA = { abrir: "equipes", buscaEquipe: "buscaEquipe", buscaPessoa: "buscaPessoa", inativas: "inativas" } as const;

/** Para onde `/equipes` manda, com o que fizer sentido da busca antiga. */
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
