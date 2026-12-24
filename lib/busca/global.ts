/**
 * Busca do topo (auditoria 05/12, D1): o campo "Pesquisar..." do cabeçalho acha clientes, OS, equipamentos e
 * orçamentos numa rota só (/api/busca). Regra pura, sem banco: a tela e o servidor decidem pelos mesmos grupos.
 *
 * Cada grupo é a sugestão da LISTA dele (lib/listas/sugestoes): o mesmo `where`, o mesmo escopo "Ver só os
 * próprios" e o mesmo link da ficha. O grupo só aparece para quem pode visualizar o módulo E com o módulo ligado
 * para a empresa (a regra do sino e do menu: `pode` + `permissaoDeModuloDesligado`).
 */
import { MODULOS, pode, type Permissoes } from "@/lib/permissoes";
import { permissaoDeModuloDesligado, type ModulosDesligados } from "@/lib/modulos/catalogo";
import type { Sugestao } from "@/lib/listagem";

/** Os grupos, na ordem em que aparecem. O id é a lista de sugestões e o módulo do RBAC (os nomes coincidem). */
export const GRUPOS_BUSCA = ["clientes", "ordens", "equipamentos", "orcamentos"] as const;
export type GrupoBusca = (typeof GRUPOS_BUSCA)[number];

/** Poucos por grupo: a busca do topo leva à ficha; a lista completa fica na tela de cada módulo */
export const LIMITE_POR_GRUPO = 4;

/** O título do grupo é o nome do módulo nos Perfis de acesso (um rótulo só) */
export const tituloDoGrupo = (g: GrupoBusca) => MODULOS.find((m) => m.id === g)?.label ?? g;

export interface QuemBusca { permissoes: Permissoes | null | undefined; role?: string | null }

/** Os grupos que a pessoa pode ver: permissão de visualizar o módulo e o módulo ligado para a empresa */
export function gruposDaBusca(quem: QuemBusca, desligados: ModulosDesligados | null | undefined): GrupoBusca[] {
  return GRUPOS_BUSCA.filter((g) =>
    pode(quem.permissoes, g, "visualizar", quem.role ?? undefined) && !permissaoDeModuloDesligado(desligados, g, "visualizar"));
}

/**
 * Os grupos além das listas (prova de 22/12, a "busca de funcionalidades e registros" do Conta Azul): as telas
 * (lib/busca/telas) antes de tudo, e as contas a receber, as contas a pagar e os fornecedores depois dos registros.
 */
export type GrupoExtra = "telas" | "receber" | "pagar" | "fornecedores";
export const TITULO_EXTRA: Record<GrupoExtra, string> = { telas: "Telas", receber: "Contas a receber", pagar: "Contas a pagar", fornecedores: "Fornecedores" };

/** A lista do módulo já com o que foi pesquisado: o caminho quando há mais resultados do que cabe no painel */
const LISTA_DO_GRUPO: Record<GrupoBusca, [string, string]> = {
  clientes: ["/clientes", "busca"], ordens: ["/ordens", "busca"], equipamentos: ["/equipamentos", "q"], orcamentos: ["/orcamentos", "busca"],
};
export const verTudoNoGrupo = (g: GrupoBusca, termo: string) => `${LISTA_DO_GRUPO[g][0]}?${new URLSearchParams({ [LISTA_DO_GRUPO[g][1]]: termo })}`;

/** Um grupo da resposta: só os que acharam algo, cada item com rótulo, detalhe curto e link da ficha. `verTudo`: há mais */
export interface GrupoResultado { id: GrupoBusca | GrupoExtra; titulo: string; itens: (Sugestao & { href: string })[]; verTudo?: string }
export interface RespostaBusca { grupos: GrupoResultado[] }
