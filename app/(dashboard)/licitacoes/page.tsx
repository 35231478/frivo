import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { pode } from "@/lib/permissoes";
import { LicitacoesTela } from "@/components/licitacoes/licitacoes-tela";

export const metadata: Metadata = { title: "Licitações" };
export const dynamic = "force-dynamic";

/**
 * Licitações (fase 1): o quadro dos editais por etapa e as encerradas com o resultado. O módulo nasce desligado.
 * Licitações › Visualizar para ver; Criar/Editar/Excluir para mexer.
 */
export default async function LicitacoesPage() {
  const u = (await exigirModuloNaPagina("licitacoes"))!.user!;
  if (!pode(u.permissoes, "licitacao", "visualizar", u.role)) redirect("/sem-permissao");
  return (
    <div className="space-y-5" data-pagina-licitacoes>
      <LicitacoesTela
        podeCriar={pode(u.permissoes, "licitacao", "criar", u.role)}
        podeEditar={pode(u.permissoes, "licitacao", "editar", u.role)}
        podeExcluir={pode(u.permissoes, "licitacao", "excluir", u.role)} />
    </div>
  );
}
