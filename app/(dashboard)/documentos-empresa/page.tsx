import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { pode } from "@/lib/permissoes";
import { DocumentosEmpresaTela } from "@/components/documentos-empresa/documentos-tela";

export const metadata: Metadata = { title: "Documentos da empresa" };
export const dynamic = "force-dynamic";

/**
 * Documentos da empresa (Licitações, fase 1): certidões, contrato social, balanços e alvarás com validade e o aviso
 * antes de vencer. O módulo nasce desligado. Documentos da empresa › Visualizar para ver; Criar/Editar/Excluir para mexer.
 */
export default async function DocumentosEmpresaPage() {
  const u = (await exigirModuloNaPagina("documentosEmpresa"))!.user!;
  if (!pode(u.permissoes, "documentosEmpresa", "visualizar", u.role)) redirect("/sem-permissao");
  return (
    <div data-pagina-documentos-empresa>
      <Suspense>
      <DocumentosEmpresaTela
        podeCriar={pode(u.permissoes, "documentosEmpresa", "criar", u.role)}
        podeEditar={pode(u.permissoes, "documentosEmpresa", "editar", u.role)}
        podeExcluir={pode(u.permissoes, "documentosEmpresa", "excluir", u.role)} />
      </Suspense>
    </div>
  );
}
