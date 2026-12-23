import type { AbaDaTela } from "@/components/layout/abas-da-tela";
import { pode, podeVerNotasRecebidas, type Permissoes } from "@/lib/permissoes";

/**
 * Notas de compra e Notas recebidas são abas da mesma tela (como no Conta Azul, onde as recebidas ficam dentro de
 * Notas de compra). Cada aba segue a permissão e o módulo da tela dela; com uma só, a barra não aparece.
 */
export function abasNotasDeCompra(u: { permissoes?: Permissoes | null; role?: string }, tem: { estoque: boolean; fiscal: boolean }): AbaDaTela[] {
  return [
    ...(tem.estoque && podeVerNotasRecebidas(u.permissoes, u.role) ? [{ href: "/estoque/notas", label: "Notas de compra" }] : []),
    ...(tem.fiscal && pode(u.permissoes, "financeiro", "visualizar", u.role) ? [{ href: "/financeiro/notas-recebidas", label: "Notas recebidas" }] : []),
  ];
}
