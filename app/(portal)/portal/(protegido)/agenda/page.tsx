import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { requirePortalSession, exigePermissao } from "@/lib/portal-server";
import { SemAcesso } from "@/components/portal/sem-acesso";
import { formatarData, formatarDataHora } from "@/lib/utils";
import { mostrarEspecialidades } from "@/lib/relatorio-os/dados";
import { textoTecnicosDaOs, type TecnicosAtividadeInfo } from "@/lib/atividade-equipe";
import { CalendarDays, CheckCircle2 } from "lucide-react";
import { PortalLinha, PortalSecao, PortalTitulo, PortalVazio } from "@/components/portal/portal-ui";

// Quem executa as atividades (não as canceladas), com as especialidades — a configuração decide se aparecem
const ATIVIDADES_TECNICOS = {
  where: { status: { not: "CANCELADA" as const } }, orderBy: { criadoEm: "asc" as const },
  select: {
    tecnico: { select: { nome: true, especialidades: true } },
    tecnicosEquipe: { select: { tecnico: { select: { nome: true, especialidades: true } } }, orderBy: { criadoEm: "asc" as const } },
  },
};

export const metadata: Metadata = { title: "Portal — Agenda" };
export const dynamic = "force-dynamic";

export default async function PortalAgenda() {
  const sessao = await requirePortalSession();
  if (!exigePermissao(sessao, "verOS")) return <SemAcesso />;
  const { user } = sessao;
  const agora = new Date();

  const [proximas, atrasadas, historico] = await Promise.all([
    prisma.ordemServico.findMany({
      where: { empresaId: user.empresaId, clienteId: user.clienteId, status: { in: ["AGENDADA", "AGUARDANDO_ATENDIMENTO"] }, previsaoConclusao: { gte: agora } },
      select: { id: true, numero: true, descricao: true, previsaoConclusao: true, unidade: { select: { nome: true } }, responsavel: { select: { nome: true } }, atividades: ATIVIDADES_TECNICOS },
      orderBy: { previsaoConclusao: "asc" }, take: 50,
    }),
    // UX-8 (Y16): visita agendada que ficou no passado não some do radar — vira "a reagendar"
    prisma.ordemServico.findMany({
      where: { empresaId: user.empresaId, clienteId: user.clienteId, status: { in: ["AGENDADA", "AGUARDANDO_ATENDIMENTO"] }, previsaoConclusao: { lt: agora } },
      select: { id: true, numero: true, descricao: true, previsaoConclusao: true, unidade: { select: { nome: true } }, responsavel: { select: { nome: true } }, atividades: ATIVIDADES_TECNICOS },
      orderBy: { previsaoConclusao: "asc" }, take: 50,
    }),
    prisma.ordemServico.findMany({
      where: { empresaId: user.empresaId, clienteId: user.clienteId, status: "CONCLUIDA" },
      select: { id: true, numero: true, descricao: true, dataConclusao: true, previsaoConclusao: true, unidade: { select: { nome: true } }, responsavel: { select: { nome: true } }, atividades: ATIVIDADES_TECNICOS },
      orderBy: { dataConclusao: "desc" }, take: 30,
    }),
  ]);
  // PJ4.2 (decisão 8): quem atende, com as especialidades conforme a mesma configuração dos documentos (desligada: só o nome)
  const mostrar = await mostrarEspecialidades(user.empresaId);
  const quemAtende = (o: { responsavel: { nome: string } | null; atividades: TecnicosAtividadeInfo[] }) =>
    textoTecnicosDaOs(o.atividades, mostrar) ?? o.responsavel?.nome ?? null;

  const linha = (o: { id: string; numero: string; descricao: string; unidade: { nome: string } | null } & Parameters<typeof quemAtende>[0], direita: React.ReactNode) => (
    <PortalLinha key={o.id} href={`/portal/chamados/${o.id}`} principal={o.descricao.split("\n")[0]}
      apoio={<>{o.numero}{o.unidade ? ` · ${o.unidade.nome}` : ""}{quemAtende(o) ? <> · <span data-agenda-tecnicos>{quemAtende(o)}</span></> : ""}</>}
      direita={direita} />
  );

  return (
    <div className="space-y-6">
      <PortalTitulo titulo="Agenda" descricao="Visitas previstas e realizadas." />

      {atrasadas.length > 0 && (
        <PortalSecao titulo="Visitas a reagendar" apoio={atrasadas.length} corpo="lista" data-reagendar>
          {atrasadas.map((o) => linha(o, <span className="text-xs font-semibold text-atencao-texto">era {formatarData(o.previsaoConclusao)} — a reagendar</span>))}
        </PortalSecao>
      )}

      <PortalSecao titulo="Próximas manutenções" apoio={proximas.length || undefined} corpo="lista" data-agenda-proximas>
        {proximas.length === 0 ? <PortalVazio compacto icone={CalendarDays} titulo="Nenhuma manutenção agendada" /> : proximas.map((o) => linha(o, <span className="font-medium text-ink tabular-nums">{formatarData(o.previsaoConclusao)}</span>))}
      </PortalSecao>

      <PortalSecao titulo="Visitas realizadas" corpo="lista" data-agenda-realizadas>
        {historico.length === 0 ? <PortalVazio compacto icone={CheckCircle2} titulo="Nenhuma visita registrada" /> : historico.map((o) => linha(o, <span className="text-xs text-ink-muted tabular-nums">{formatarDataHora(o.dataConclusao)}</span>))}
      </PortalSecao>
    </div>
  );
}
