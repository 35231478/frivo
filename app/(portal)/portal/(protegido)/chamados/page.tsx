import type { Metadata } from "next";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requirePortalSession, podeVerChamados } from "@/lib/portal-server";
import { SemAcesso } from "@/components/portal/sem-acesso";
import { MessageSquareWarning, Plus } from "lucide-react";
import { reclamacaoNoPortal } from "@/lib/ocorrencias/portal-server";
import { PortalTitulo } from "@/components/portal/portal-ui";
import { ChamadosPortal } from "@/components/portal/chamados-portal";
import { osDoPortal, SELECT_OS_PORTAL, tiposDeVisitaProgramada } from "@/lib/portal/inicio-server";

export const metadata: Metadata = { title: "Portal — Chamados" };
export const dynamic = "force-dynamic";

/** Os chamados e as visitas do cliente (as 200 mais recentes), na tabela compartilhada; no celular, lista compacta */
export default async function PortalChamados() {
  const sessao = await requirePortalSession();
  if (!podeVerChamados(sessao)) return <SemAcesso />;
  const { user } = sessao;
  const [ordens, tiposDeVisita] = await Promise.all([
    prisma.ordemServico.findMany({
      where: { empresaId: user.empresaId, clienteId: user.clienteId }, select: SELECT_OS_PORTAL, orderBy: { criadoEm: "desc" }, take: 200,
    }),
    tiposDeVisitaProgramada(user.empresaId),
  ]);
  const podeAbrir = !!user.permissoes?.abrirChamados;
  // A34: a reclamação pelo portal (Configurações › Ocorrências › Portal do cliente)
  const podeReclamar = podeAbrir && (await reclamacaoNoPortal(user.empresaId));
  const agora = new Date();

  return (
    <div className="space-y-6">
      <PortalTitulo
        titulo="Chamados"
        acoes={podeAbrir ? (
          <>
            {podeReclamar && <Link href="/portal/reclamacao" className="btn-secondary" data-registrar-reclamacao><MessageSquareWarning className="w-4 h-4" aria-hidden /> Registrar reclamação</Link>}
            <Link href="/portal/chamados/novo" className="btn-primary" data-abrir-chamado><Plus className="w-4 h-4" aria-hidden /> Abrir chamado</Link>
          </>
        ) : undefined}
      />
      <ChamadosPortal podeAbrir={podeAbrir} chamados={ordens.map((o) => osDoPortal(o, tiposDeVisita, agora))} />
    </div>
  );
}
