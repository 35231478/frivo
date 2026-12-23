import type { Metadata } from "next";
import { TelaCheia } from "@/components/ui/tela-cheia";
import { AgendamentoForm } from "@/components/financeiro/agendamento-form";
import { dadosDoFormulario } from "../formulario-server";

export const metadata: Metadata = { title: "Editar agendamento" };

/** Relatórios › Agendador › Editar agendamento: de outra empresa, 404; sem ver todos os relatórios dele, sem permissão */
export default async function EditarAgendamentoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const d = await dadosDoFormulario({ editar: id });
  return (
    <TelaCheia titulo="Editar agendamento" lista="/financeiro/agendador">
      <AgendamentoForm id={id} inicial={d.inicial} agendaveis={d.agendaveis} desde={d.desde} />
    </TelaCheia>
  );
}
