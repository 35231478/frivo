import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/ui/page-header";
import { ArquivosCompartilhados } from "@/components/compartilhar/arquivos-compartilhados";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { pode } from "@/lib/permissoes";

export const metadata: Metadata = { title: "Arquivo recebido" };

/** O que veio do Compartilhar do celular (lib/compartilhar): vai para Importações ou abre a Nova despesa preenchida */
export default async function CompartilharPage({ searchParams }: { searchParams: Promise<{ falhou?: string }> }) {
  const u = (await exigirModuloNaPagina("financeiro"))!.user!;
  if (!pode(u.permissoes, "financeiro", "fluxoCaixa", u.role)) redirect("/sem-permissao");
  return (
    <div className="space-y-4">
      <PageHeader title="Arquivo recebido" backHref="/financeiro" />
      <ArquivosCompartilhados falhou={(await searchParams).falhou === "1"} />
    </div>
  );
}
