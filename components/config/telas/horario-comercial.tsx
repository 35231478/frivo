import { auth } from "@/lib/auth";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { horarioDe } from "@/lib/atendimento/prazo";
import { jornadaDaEmpresa } from "@/lib/atendimento/prazo-server";
import { PageHeader } from "@/components/ui/page-header";
import { HorarioComercialClient } from "@/components/config/horario-comercial-client";
import { FilaAgendaClient } from "@/components/config/fila-agenda-client";
import { FOLGA_PADRAO_MIN } from "@/lib/calendario/fila-de-visitas";
import { horaPadraoAgenda } from "@/lib/calendario/hora-padrao";

/** Configurações › Operacionais › Horário comercial (rota protegida por Configurações › visualizar). */
export async function TelaHorarioComercial() {
  const session = await auth();
  const u = session!.user!;
  const [jornada, cfg] = await Promise.all([
    jornadaDaEmpresa(prisma, u.empresaId),
    prisma.configuracao.findUnique({ where: { empresaId: u.empresaId }, select: { agendaFolgaMin: true, agendaAlmocoInicio: true, agendaAlmocoFim: true, agendaHoraPadrao: true } }),
  ]);
  const inicial = horarioDe(jornada);
  const fila = { horaPadrao: horaPadraoAgenda(cfg?.agendaHoraPadrao), folgaMin: cfg?.agendaFolgaMin ?? FOLGA_PADRAO_MIN, almocoInicio: cfg ? cfg.agendaAlmocoInicio : "12:00", almocoFim: cfg ? cfg.agendaAlmocoFim : "13:00" };
  const podeEditar = pode(u.permissoes, "configuracoes", "gerenciar", u.role);
  return (
    <div>
      <PageHeader
        title="Horário comercial"
        dica="O expediente conta os prazos de atendimento, a sugestão de horário, as visitas do PMOC, os alarmes do WhatsApp e a urgência do portal. Feriado é dia sem expediente. Prazo já gravado não muda."
        backHref="/configuracoes/operacionais"
      />
      <HorarioComercialClient inicial={inicial} podeEditar={podeEditar} />
      <FilaAgendaClient inicial={fila} podeEditar={podeEditar} />
    </div>
  );
}
