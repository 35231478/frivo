import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { TelaNota } from "@/components/fiscal/visualizar-nota";
import { emSomenteLeitura } from "@/lib/acesso/somente-leitura";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { detalheNota } from "@/lib/nfse/central-server";
import { pode } from "@/lib/permissoes";

export const metadata: Metadata = { title: "Nota fiscal de serviço" };

/**
 * Notas fiscais de serviço › a nota em tela própria. A mesma guarda da lista (Financeiro › Fiscal) e só da empresa da
 * sessão: id de outra empresa = não encontrada. Abrir tira o resultado da nota do sino, menos no somente leitura.
 */
export default async function NotaFiscalPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { user: u } = await exigirModuloNaPagina("fiscal");
  if (!pode(u.permissoes, "financeiro", "fiscal", u.role)) redirect("/sem-permissao");
  const nota = await detalheNota(u.empresaId, id, new Date(), { marcarVistos: !emSomenteLeitura(u) });
  if (!nota) notFound();
  return <TelaNota nota={nota} />;
}
