import type { Metadata } from "next";
import { TelaCheia } from "@/components/ui/tela-cheia";
import { AgendamentoForm } from "@/components/financeiro/agendamento-form";
import { dadosDoFormulario } from "../formulario-server";

export const metadata: Metadata = { title: "Novo agendamento" };

/** Relatórios › Agendador › Novo agendamento; `?copiar=<id>`: Clonar, com os dados do outro já preenchidos */
export default async function NovoAgendamentoPage({ searchParams }: { searchParams: Promise<{ copiar?: string | string[] }> }) {
  const { copiar } = await searchParams;
  const d = await dadosDoFormulario(typeof copiar === "string" ? { copiar } : {});
  return (
    <TelaCheia titulo="Novo agendamento" lista="/financeiro/agendador">
      <AgendamentoForm id={null} inicial={d.inicial} agendaveis={d.agendaveis} desde={d.desde} />
    </TelaCheia>
  );
}
