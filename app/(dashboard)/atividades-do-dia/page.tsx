import type { Metadata } from "next";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { soProprios } from "@/lib/escopo/proprios";
import { HorariosDaEquipe } from "@/components/dashboard/horarios-equipe";
import { carregarHorariosDaEquipe } from "@/lib/operacao/horarios-equipe-server";
import { redirect } from "next/navigation";
import { exigirSessao } from "@/lib/acesso/exigir-sessao";
import { pode } from "@/lib/permissoes";
import { temModulo } from "@/lib/modulos/servidor";
import { dadosOperacao } from "@/lib/dashboard/visao-geral-server";
import { lerDia } from "@/lib/operacao/atividades-do-dia-server";
import { hojeBR } from "@/lib/periodo";
import { SecaoOperacao } from "@/components/dashboard/operacao-dia";

export const metadata: Metadata = { title: "Atividades do dia" };

/** Operações › Atividades do dia (como no Field): a "Operação do dia" do Início em tela própria. OS › Visualizar. */
export default async function AtividadesDoDiaPage({ searchParams }: { searchParams: Promise<{ dia?: string; ver?: string }> }) {
  const [session, sp] = await Promise.all([exigirSessao(), searchParams]);
  const u = session.user;
  if (!pode(u.permissoes, "ordens", "visualizar", u.role)) redirect("/sem-permissao");
  const dia = lerDia(sp.dia) ?? hojeBR();
  const [d, agenda] = await Promise.all([dadosOperacao(u.empresaId, u, dia), temModulo(u.empresaId, "calendario")]);
  // 24/12: o encarregado vê no celular a hora em que cada um começou. Quem só vê as próprias OS não vê a equipe
  const veEquipe = pode(u.permissoes, "equipes", "visualizar", u.role) && !soProprios(u, "ordens");
  const naEquipe = veEquipe && sp.ver === "equipe";
  const equipe = naEquipe ? await carregarHorariosDaEquipe(u.empresaId, u, dia) : [];
  const comDia = (ver: string | null) => { const q = new URLSearchParams({ ...(dia !== hojeBR() && { dia }), ...(ver && { ver }) }).toString(); return `/atividades-do-dia${q ? `?${q}` : ""}`; };
  const aba = (ativa: boolean) => cn("flex-1 min-h-11 inline-flex items-center justify-center rounded-lg text-sm font-medium", ativa ? "bg-white text-acento shadow-card" : "text-ink-muted");
  return (
    <div className="space-y-4" data-pagina-atividades-do-dia>
      <h1 className="page-title">Atividades do dia</h1>
      {veEquipe && (
        <nav className="lg:hidden flex gap-1 rounded-xl bg-surface-alt p-1" aria-label="Ver o dia por" data-ver-dia-por>
          <Link href={comDia(null)} replace scroll={false} aria-current={naEquipe ? undefined : "page"} className={aba(!naEquipe)}>Atividades</Link>
          <Link href={comDia("equipe")} replace scroll={false} aria-current={naEquipe ? "page" : undefined} className={aba(naEquipe)} data-ver-equipe>Equipe</Link>
        </nav>
      )}
      {naEquipe && <div className="lg:hidden"><HorariosDaEquipe pessoas={equipe} /></div>}
      <div className={naEquipe ? "max-lg:hidden" : undefined}>
      <SecaoOperacao d={d} verCalendario={agenda && pode(u.permissoes, "calendario", "visualizar", u.role)} base="/atividades-do-dia" />
      </div>
    </div>
  );
}
