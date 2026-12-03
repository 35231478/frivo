import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Stamp } from "lucide-react";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { ArtsTela } from "@/components/arts/arts-tela";

export const metadata: Metadata = { title: "ARTs" };
export const dynamic = "force-dynamic";

/**
 * ARTs (anotações de 01/12, parte D): o cadastro único das ARTs de todos os clientes — vencimento, itens da múltipla,
 * renovação pelo RT. Clientes › Visualizar para ver; Criar/Editar/Excluir para mexer.
 */
export default async function ArtsPage() {
  const u = (await exigirModuloNaPagina("clientes"))!.user!;
  if (!pode(u.permissoes, "clientes", "visualizar", u.role)) redirect("/sem-permissao");
  const [clientes, rts] = await Promise.all([
    prisma.cliente.findMany({ where: { empresaId: u.empresaId, ativo: true }, select: { id: true, nome: true }, orderBy: { nome: "asc" }, take: 2000 }),
    prisma.tecnico.findMany({
      where: { empresaId: u.empresaId, ativo: true, OR: [{ tipo: "RESPONSAVEL_TECNICO" }, { crea: { not: null } }] },
      select: { id: true, nome: true, crea: true }, orderBy: { nome: "asc" },
    }),
  ]);
  return (
    <div className="space-y-5 max-w-4xl" data-pagina-arts>
      <div className="flex items-center gap-3">
        <div className="p-2 bg-surface-alt rounded-lg"><Stamp className="w-5 h-5 text-ink-muted" /></div>
        <h1 className="page-title">ARTs</h1>
      </div>
      <Suspense>
        <ArtsTela clientes={clientes} rts={rts}
          podeCriar={pode(u.permissoes, "clientes", "criar", u.role)} podeEditar={pode(u.permissoes, "clientes", "editar", u.role)} podeExcluir={pode(u.permissoes, "clientes", "excluir", u.role)} />
      </Suspense>
    </div>
  );
}
