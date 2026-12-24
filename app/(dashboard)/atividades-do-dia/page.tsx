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
import { carregarAtividadesDoDia } from "@/lib/atividades/dia-server";
import { lerDia } from "@/lib/operacao/atividades-do-dia-server";
import { hojeBR } from "@/lib/periodo";
import { AtividadesDoDiaClient } from "@/components/atividades/atividades-do-dia-client";

export const metadata: Metadata = { title: "Atividades do dia" };

type SP = Record<string, string | string[] | undefined>;

/**
 * Operações › Atividades do dia, como no Field: as visitas de um dia, uma embaixo da outra, com os filtros, a seleção e
 * a OS por cima da lista. OS › Visualizar, com o "Ver só os próprios".
 */
export default async function AtividadesDoDiaPage({ searchParams }: { searchParams: Promise<SP> }) {
  const [session, sp] = await Promise.all([exigirSessao(), searchParams]);
  const u = session.user;
  if (!pode(u.permissoes, "ordens", "visualizar", u.role)) redirect("/sem-permissao");
  const hoje = hojeBR();
  const dia = lerDia(typeof sp.dia === "string" ? sp.dia : null) ?? hoje;
  const [d, agenda] = await Promise.all([carregarAtividadesDoDia(u.empresaId, sp, dia, new Date(), u), temModulo(u.empresaId, "calendario")]);
  // 24/12: o encarregado vê no celular a hora em que cada um começou. Quem só vê as próprias OS não vê a equipe
  const veEquipe = pode(u.permissoes, "equipes", "visualizar", u.role) && !soProprios(u, "ordens");
  const naEquipe = veEquipe && sp.ver === "equipe";
  const equipe = naEquipe ? await carregarHorariosDaEquipe(u.empresaId, u, dia) : [];
  const comDia = (ver: string | null) => { const q = new URLSearchParams({ ...(dia !== hoje && { dia }), ...(ver && { ver }) }).toString(); return `/atividades-do-dia${q ? `?${q}` : ""}`; };
  const aba = (ativa: boolean) => cn("flex-1 min-h-11 inline-flex items-center justify-center rounded-lg text-sm font-medium", ativa ? "bg-white text-acento shadow-card" : "text-ink-muted");
  return (
    <div className="max-lg:space-y-3">
      {veEquipe && (
        <nav className="lg:hidden flex gap-1 rounded-xl bg-surface-alt p-1" aria-label="Ver o dia por" data-ver-dia-por>
          <Link href={comDia(null)} replace scroll={false} aria-current={naEquipe ? undefined : "page"} className={aba(!naEquipe)}>Atividades</Link>
          <Link href={comDia("equipe")} replace scroll={false} aria-current={naEquipe ? "page" : undefined} className={aba(naEquipe)} data-ver-equipe>Equipe</Link>
        </nav>
      )}
      {naEquipe && <div className="lg:hidden space-y-3"><h1 className="page-title">Atividades do dia</h1><HorariosDaEquipe pessoas={equipe} /></div>}
      <div className={naEquipe ? "max-lg:hidden" : undefined}>
        <AtividadesDoDiaClient {...d} dia={dia} hoje={hoje} verAgenda={agenda && pode(u.permissoes, "calendario", "visualizar", u.role)} />
      </div>
    </div>
  );
}
