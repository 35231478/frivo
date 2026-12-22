import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { pode } from "@/lib/permissoes";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { carregarCentral } from "@/lib/nfse/central-server";
import { emSomenteLeitura } from "@/lib/acesso/somente-leitura";
import { NotasCentralView } from "@/components/fiscal/notas-central";
import { situacaoEmissaoDaEmpresa } from "@/lib/nfse/situacao-emissao-server";

export const metadata: Metadata = { title: "Notas fiscais" };

/**
 * Financeiro › Fiscal › Notas fiscais: a central das NFS-e emitidas (filtro, busca e paginação no
 * servidor, pela URL). Gate: Financeiro › Fiscal — aqui e em cada API das ações.
 */
export default async function NotasFiscaisPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const session = await exigirModuloNaPagina("fiscal");
  const u = session.user;
  if (!pode(u.permissoes, "financeiro", "fiscal", u.role)) redirect("/sem-permissao");
  const [dados, emissao] = await Promise.all([
    carregarCentral(u.empresaId, sp, new Date(), { marcarVistos: !emSomenteLeitura(u) }),
    situacaoEmissaoDaEmpresa(u.empresaId),
  ]);
  return <NotasCentralView dados={dados} emissao={emissao} />;
}
