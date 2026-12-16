import { pode, type Permissoes } from "@/lib/permissoes";
import type { AbaDaTela } from "@/components/layout/abas-da-tela";

/**
 * As abas de Contas a pagar (junção de 16/12): Despesas de campo virou aba da tela, com a rota e a permissão de antes.
 * Cada aba aparece com a MESMA regra que a página dela usa para deixar entrar (nas duas: o módulo Financeiro ligado,
 * que a página já conferiu, e Financeiro › Visualizar).
 */
export function abasContasPagar(permissoes: Permissoes | null | undefined, role?: string): AbaDaTela[] {
  const abas: (AbaDaTela & { ve: boolean })[] = [
    { href: "/financeiro/contas-pagar", label: "Contas a pagar", ve: pode(permissoes, "financeiro", "visualizar", role) },
    { href: "/financeiro/despesas-campo", label: "Despesas de campo", ve: pode(permissoes, "financeiro", "visualizar", role) },
  ];
  return abas.filter((a) => a.ve).map(({ href, label }) => ({ href, label }));
}
