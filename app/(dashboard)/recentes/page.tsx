import type { Metadata } from "next";
import { exigirSessao } from "@/lib/acesso/exigir-sessao";
import { listarRecentes } from "@/lib/recentes/servidor";
import { CartoesRecentes } from "@/components/recentes/cartoes-recentes";

export const metadata: Metadata = { title: "Acessados recentemente" };
export const dynamic = "force-dynamic";

/** "Ver todas" do Início: os últimos registros que a própria pessoa abriu e ainda pode ver */
export default async function RecentesPage() {
  const session = await exigirSessao();
  const itens = await listarRecentes(session.user);
  return (
    <div className="space-y-4" data-pagina-recentes>
      <h1 className="page-title">Acessados recentemente</h1>
      {itens.length === 0
        ? <p className="bg-white rounded-card border border-surface-border p-10 text-center text-sm text-ink-muted" data-recentes-vazio>Nenhum registro aberto.</p>
        : <CartoesRecentes itens={itens} />}
    </div>
  );
}
