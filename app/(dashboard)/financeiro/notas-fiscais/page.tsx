import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { pode } from "@/lib/permissoes";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { carregarCentral } from "@/lib/nfse/central-server";
import { emSomenteLeitura } from "@/lib/acesso/somente-leitura";
import { carregarCentralNfe } from "@/lib/nfe/central-nfe-server";
import { NotasCentralView } from "@/components/fiscal/notas-central";
import { NfeCentralView } from "@/components/fiscal/nfe-central";
import { AbasNotas } from "@/components/fiscal/abas-notas";
import { situacaoEmissaoDaEmpresa } from "@/lib/nfse/situacao-emissao-server";

export const metadata: Metadata = { title: "Notas fiscais" };

/**
 * Financeiro › Fiscal › Notas fiscais: a central das notas emitidas, em duas abas (filtro, busca e paginação no
 * servidor, pela URL): NFS-e (serviço) e, com ?tipo=nfe, NF-e (produto, PR5). Gate: Financeiro › Fiscal — aqui e
 * em cada API das ações.
 */
export default async function NotasFiscaisPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const session = await exigirModuloNaPagina("fiscal");
  const u = session.user;
  if (!pode(u.permissoes, "financeiro", "fiscal", u.role)) redirect("/sem-permissao");
  if (sp.tipo === "nfe") {
    return (
      <div className="space-y-3">
        <AbasNotas atual="nfe" />
        <NfeCentralView dados={await carregarCentralNfe(u.empresaId, sp)} />
      </div>
    );
  }
  const [dados, emissao] = await Promise.all([
    carregarCentral(u.empresaId, sp, new Date(), { marcarVistos: !emSomenteLeitura(u) }),
    situacaoEmissaoDaEmpresa(u.empresaId),
  ]);
  return (
    <div className="space-y-3">
      <AbasNotas atual="nfse" />
      <NotasCentralView dados={dados} emissao={emissao} />
    </div>
  );
}
