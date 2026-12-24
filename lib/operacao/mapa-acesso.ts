import { pode, type Acao, type Permissoes } from "@/lib/permissoes";

/** Quem abre o Mapa: quem gerencia a equipe ou quem tem só a consulta ("Equipes › Ver o mapa"). */
export const PERMISSOES_MAPA: [string, Acao][] = [["equipes", "gerenciar"], ["equipes", "verMapa"]];
export const podeVerMapa = (permissoes: Permissoes | null | undefined, role?: string) => PERMISSOES_MAPA.some(([m, a]) => pode(permissoes, m, a, role));
