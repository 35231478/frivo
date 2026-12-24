import type { Metadata } from "next";
import Link from "next/link";
import { requirePortalSession, podeVerChamados, locaisDoPortal } from "@/lib/portal-server";
import { SemAcesso } from "@/components/portal/sem-acesso";
import { MessageSquareWarning, Plus } from "lucide-react";
import { reclamacaoNoPortal } from "@/lib/ocorrencias/portal-server";
import { PortalTitulo } from "@/components/portal/portal-ui";
import { ChamadosPortal, type FiltroChamados } from "@/components/portal/chamados-portal";
import { osDoPortal, tiposDeVisitaProgramada } from "@/lib/portal/inicio-server";
import { osDaListaDeChamados } from "@/lib/portal/chamados-server";

export const metadata: Metadata = { title: "Portal · Chamados" };
export const dynamic = "force-dynamic";

const LIMITE = 200;
const texto = (v: string | string[] | undefined) => (typeof v === "string" ? v.slice(0, 100) : undefined);

/** Os chamados e as visitas do cliente (as 200 mais recentes), na tabela compartilhada; no celular, lista compacta */
export default async function PortalChamados({ searchParams }: { searchParams?: Promise<Record<string, string | string[] | undefined>> }) {
  const sessao = await requirePortalSession();
  if (!podeVerChamados(sessao)) return <SemAcesso />;
  const { user } = sessao;
  const sp = (await searchParams) ?? {};
  const inicial: FiltroChamados = { aba: texto(sp.aba), q: texto(sp.q), local: texto(sp.local) };
  const [{ ordens, encerradasCortadas }, tiposDeVisita, locais] = await Promise.all([
    // PC-03: quem só abre chamados acompanha os que abriu (escopoDasOs). Caçada PC-1: os em aberto vêm todos; os
    // encerrados, os 200 mais recentes (as abas e a busca filtram no navegador)
    osDaListaDeChamados(user, LIMITE),
    tiposDeVisitaProgramada(user.empresaId),
    // Acessos por local (#607): o filtro de local só com os locais que o contato vê
    locaisDoPortal(user),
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
      <ChamadosPortal podeAbrir={podeAbrir} chamados={ordens.map((o) => osDoPortal(o, tiposDeVisita, agora))} locais={locais} inicial={inicial} limite={encerradasCortadas ? LIMITE : undefined} />
    </div>
  );
}
