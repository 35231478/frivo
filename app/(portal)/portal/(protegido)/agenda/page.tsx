import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { requirePortalSession, exigePermissao, locaisDoPortal } from "@/lib/portal-server";
import { escopoDoLocal } from "@/lib/portal/escopo-local";
import { SemAcesso } from "@/components/portal/sem-acesso";
import { formatarData, formatarDataHora } from "@/lib/utils";
import { hojeDiaCivil } from "@/lib/fuso";
import { mostrarEspecialidades } from "@/lib/relatorio-os/dados";
import { textoTecnicosDaOs, type TecnicosAtividadeInfo } from "@/lib/atividade-equipe";
import { CalendarDays, CheckCircle2 } from "lucide-react";
import { PortalLinha, PortalSecao, PortalTitulo, PortalVazio } from "@/components/portal/portal-ui";
import { servicoParaOCliente } from "@/lib/portal/inicio";
import { FiltroLocalPortal } from "@/components/portal/filtro-local-portal";

const LIMITE_PROXIMAS = 50;
const LIMITE_HISTORICO = 30;

// Quem executa as atividades (não as canceladas), com as especialidades — a configuração decide se aparecem
const ATIVIDADES_TECNICOS = {
  where: { status: { not: "CANCELADA" as const } }, orderBy: { criadoEm: "asc" as const },
  select: {
    tipoOs: { select: { nome: true } },
    tecnico: { select: { nome: true, especialidades: true } },
    tecnicosEquipe: { select: { tecnico: { select: { nome: true, especialidades: true } } }, orderBy: { criadoEm: "asc" as const } },
  },
};

export const metadata: Metadata = { title: "Portal — Agenda" };
export const dynamic = "force-dynamic";

export default async function PortalAgenda(props: { searchParams?: Promise<Record<string, string | string[] | undefined>> }) {
  const sessao = await requirePortalSession();
  if (!exigePermissao(sessao, "verOS")) return <SemAcesso />;
  const { user } = sessao;
  // PC-19: o filtro de local (só um local do próprio cliente vale; outro valor na URL é ignorado)
  // Acessos por local (#607): o Usuário de local só tem os locais dele (no filtro e nas visitas)
  const locais = await locaisDoPortal(user, { soAtivos: true });
  const pedido = (await props?.searchParams)?.local;
  const local = typeof pedido === "string" && locais.some((l) => l.id === pedido) ? pedido : undefined;
  // A previsão é um dia civil: a visita de hoje é de hoje até o fim do dia (comparar com o instante atual a jogava
  // para "a reagendar" logo de manhã; lib/fuso)
  const hoje = hojeDiaCivil();

  const [proximas, atrasadas, historico] = await Promise.all([
    prisma.ordemServico.findMany({
      where: { empresaId: user.empresaId, clienteId: user.clienteId, unidadeId: local, ...escopoDoLocal(user), status: { in: ["AGENDADA", "AGUARDANDO_ATENDIMENTO"] }, previsaoConclusao: { gte: hoje } },
      select: { id: true, numero: true, chamadoNumero: true, tipoProblema: { select: { nome: true } }, descricao: true, previsaoConclusao: true, unidade: { select: { nome: true } }, responsavel: { select: { nome: true } }, atividades: ATIVIDADES_TECNICOS },
      orderBy: { previsaoConclusao: "asc" }, take: LIMITE_PROXIMAS,
    }),
    // UX-8 (Y16): visita agendada que ficou no passado não some do radar — vira "a reagendar"
    prisma.ordemServico.findMany({
      where: { empresaId: user.empresaId, clienteId: user.clienteId, unidadeId: local, ...escopoDoLocal(user), status: { in: ["AGENDADA", "AGUARDANDO_ATENDIMENTO"] }, previsaoConclusao: { lt: hoje } },
      select: { id: true, numero: true, chamadoNumero: true, tipoProblema: { select: { nome: true } }, descricao: true, previsaoConclusao: true, unidade: { select: { nome: true } }, responsavel: { select: { nome: true } }, atividades: ATIVIDADES_TECNICOS },
      orderBy: { previsaoConclusao: "asc" }, take: LIMITE_PROXIMAS,
    }),
    prisma.ordemServico.findMany({
      where: { empresaId: user.empresaId, clienteId: user.clienteId, unidadeId: local, ...escopoDoLocal(user), status: "CONCLUIDA" },
      select: { id: true, numero: true, chamadoNumero: true, tipoProblema: { select: { nome: true } }, descricao: true, dataConclusao: true, previsaoConclusao: true, unidade: { select: { nome: true } }, responsavel: { select: { nome: true } }, atividades: ATIVIDADES_TECNICOS },
      orderBy: { dataConclusao: "desc" }, take: LIMITE_HISTORICO,
    }),
  ]);
  // PJ4.2 (decisão 8): as especialidades seguem a MESMA configuração da empresa em todos os documentos.
  // PC-17: a linha leva os nomes separados por vírgula, sem travessão e sem o número colado ao local.
  const mostrar = await mostrarEspecialidades(user.empresaId);
  const quemAtende = (o: { responsavel: { nome: string } | null; atividades: TecnicosAtividadeInfo[] }) =>
    textoTecnicosDaOs(o.atividades, mostrar) ?? o.responsavel?.nome ?? null;

  // O mesmo título e o mesmo número da OS do Início, dos Chamados e do equipamento (lib/portal/inicio)
  const linha = (o: { id: string; numero: string; chamadoNumero: string | null; descricao: string; tipoProblema: { nome: string } | null; unidade: { nome: string } | null; atividades: ({ tipoOs: { nome: string } | null } & TecnicosAtividadeInfo)[] } & Parameters<typeof quemAtende>[0], direita: React.ReactNode) => (
    <PortalLinha key={o.id} href={`/portal/chamados/${o.id}`}
      principal={servicoParaOCliente({ tipos: o.atividades.map((a) => a.tipoOs?.nome), tipoProblema: o.tipoProblema?.nome, descricao: o.descricao }) ?? (o.chamadoNumero ?? o.numero)}
      apoio={
        <span className="flex gap-x-3 truncate">
          <span className="font-mono">{o.chamadoNumero ?? o.numero}</span>
          {o.unidade && !local && <span className="truncate">{o.unidade.nome}</span>}
          {quemAtende(o) && <span className="truncate" data-agenda-tecnicos>{quemAtende(o)}</span>}
        </span>
      }
      direita={direita} />
  );

  return (
    <div className="space-y-6">
      <PortalTitulo titulo="Agenda" acoes={<FiltroLocalPortal locais={locais} valor={local ?? ""} />} />

      {atrasadas.length > 0 && (
        <PortalSecao titulo="Visitas a reagendar" apoio={atrasadas.length} corpo="lista" data-reagendar>
          {/* PC-17: o título da seção já diz "a reagendar"; à direita, só o dia que estava previsto */}
          {atrasadas.map((o) => linha(o, <span className="text-xs font-semibold text-atencao-texto tabular-nums">Prevista {formatarData(o.previsaoConclusao)}</span>))}
          {atrasadas.length >= LIMITE_PROXIMAS && <p className="px-5 py-2.5 border-t border-surface-linha text-xs text-ink-muted" data-agenda-limite>Mostrando as {LIMITE_PROXIMAS} mais antigas.</p>}
        </PortalSecao>
      )}

      <PortalSecao titulo="Próximas visitas" apoio={proximas.length || undefined} corpo="lista" data-agenda-proximas>
        {proximas.length === 0 ? <PortalVazio compacto icone={CalendarDays} titulo="Nenhuma visita agendada" /> : proximas.map((o) => linha(o, <span className="font-medium text-ink tabular-nums">{formatarData(o.previsaoConclusao)}</span>))}
        {proximas.length >= LIMITE_PROXIMAS && <p className="px-5 py-2.5 border-t border-surface-linha text-xs text-ink-muted" data-agenda-limite>Mostrando as {LIMITE_PROXIMAS} próximas.</p>}
      </PortalSecao>

      <PortalSecao titulo="Visitas realizadas" corpo="lista" data-agenda-realizadas>
        {historico.length === 0 ? <PortalVazio compacto icone={CheckCircle2} titulo="Nenhuma visita registrada" /> : historico.map((o) => linha(o, <span className="text-xs text-ink-muted tabular-nums">{formatarDataHora(o.dataConclusao)}</span>))}
        {historico.length >= LIMITE_HISTORICO && <p className="px-5 py-2.5 border-t border-surface-linha text-xs text-ink-muted" data-agenda-limite>Mostrando as {LIMITE_HISTORICO} últimas. As anteriores estão em Chamados, aba Concluídos.</p>}
      </PortalSecao>
    </div>
  );
}
