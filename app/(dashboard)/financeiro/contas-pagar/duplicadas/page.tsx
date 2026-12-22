import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { pode } from "@/lib/permissoes";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { telaDuplicadas } from "@/lib/financeiro/despesas-duplicadas-server";
import { DespesasDuplicadas } from "@/components/financeiro/despesas-duplicadas";
import { semFolhaPara } from "@/lib/financeiro/sigilo-folha-server";

export const metadata: Metadata = { title: "Despesas possivelmente duplicadas" };

/**
 * Cobrança C5: a conferência das despesas possivelmente duplicadas (o destino do aviso no sino e no painel). A mesma
 * permissão de Contas a pagar; "Não são duplicadas" pede Fluxo de caixa. Só a empresa de quem chama.
 */
export default async function DespesasDuplicadasPage() {
  const session = await exigirModuloNaPagina("financeiro");
  const u = session.user;
  if (!pode(u.permissoes, "financeiro", "visualizar", u.role)) redirect("/sem-permissao");
  return <DespesasDuplicadas grupos={await telaDuplicadas(u.empresaId, semFolhaPara(u))} />;
}
