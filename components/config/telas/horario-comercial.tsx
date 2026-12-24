import { auth } from "@/lib/auth";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { horarioDe } from "@/lib/atendimento/prazo";
import { jornadaDaEmpresa } from "@/lib/atendimento/prazo-server";
import { PageHeader } from "@/components/ui/page-header";
import { HorarioComercialClient } from "@/components/config/horario-comercial-client";
import { FilaAgendaClient } from "@/components/config/fila-agenda-client";
import { FOLGA_PADRAO_MIN } from "@/lib/calendario/fila-de-visitas";

/** Configurações › Operacionais › Horário comercial (rota protegida por Configurações › visualizar). */
export async function TelaHorarioComercial() {
  const session = await auth();
  const u = session!.user!;
  const [jornada, cfg] = await Promise.all([
    jornadaDaEmpresa(prisma, u.empresaId),
    prisma.configuracao.findUnique({ where: { empresaId: u.empresaId }, select: { agendaFolgaMin: true, agendaAlmocoInicio: true, agendaAlmocoFim: true } }),
  ]);
  const inicial = horarioDe(jornada);
  const fila = { folgaMin: cfg?.agendaFolgaMin ?? FOLGA_PADRAO_MIN, almocoInicio: cfg ? cfg.agendaAlmocoInicio : "12:00", almocoFim: cfg ? cfg.agendaAlmocoFim : "13:00" };
  const podeEditar = pode(u.permissoes, "configuracoes", "gerenciar", u.role);
  return (
    <div>
      <PageHeader
        title="Horário comercial"
        dica="Usado no prazo de atendimento dos contratos marcados como “contar só em horário comercial”: fora do expediente e nos feriados (Configurações › Feriados) o relógio do prazo para."
        backHref="/configuracoes/operacionais"
      />
      <HorarioComercialClient inicial={inicial} podeEditar={podeEditar} />
      <FilaAgendaClient inicial={fila} podeEditar={podeEditar} />
    </div>
  );
}
