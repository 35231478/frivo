import { notFound, redirect } from "next/navigation";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { hojeBR } from "@/lib/periodo";
import { agendaveisDe, listarAgendamentos, moduloLigadoDe, personalizadosAgendaveis } from "@/lib/relatorios/agendador-server";
import { proximaRotina, type DadosAgendamento, type RelatorioAgendavel } from "@/lib/relatorios/agendador";

/** O que o formulário do agendamento abre: os relatórios que a pessoa pode agendar e os dados (novo, clone ou edição) */
export async function dadosDoFormulario(o: { editar?: string; copiar?: string }): Promise<{ inicial: DadosAgendamento; agendaveis: RelatorioAgendavel[]; desde: string }> {
  const u = (await exigirModuloNaPagina("financeiro")).user;
  const ligado = await moduloLigadoDe(u.empresaId);
  const catalogo = agendaveisDe(u, ligado);
  if (!catalogo.length || u.somenteLeitura) redirect("/sem-permissao");
  const agora = new Date(), desde = proximaRotina(agora, hojeBR(agora)), id = o.editar ?? o.copiar;
  const [personalizados, lista] = await Promise.all([
    personalizadosAgendaveis(u.empresaId, u, ligado), id ? listarAgendamentos(u.empresaId, u, ligado, agora) : [],
  ]);
  const agendaveis = [...catalogo, ...personalizados];
  const a = lista.find((x) => x.id === id);
  if (id && !a) notFound();
  if (a && !a.podeEditar) redirect("/sem-permissao");
  // Os campos que a recorrência de agora não usa entram com um padrão, para quem trocar a unidade
  const padrao: DadosAgendamento = {
    nome: "", itens: [], formato: "PDF", frequencia: "MENSAL", intervalo: 1, diaSemana: 1, diasSemana: [1], diaMes: 1, modoMes: "DIA", semanaMes: 1, mesAno: 1,
    inicio: desde, mensagem: "", destinatarios: [],
  };
  if (!a) return { inicial: padrao, agendaveis, desde };
  return {
    agendaveis, desde,
    inicial: {
      nome: o.copiar ? `Cópia de ${a.nome}`.slice(0, 80) : a.nome, itens: a.itens, formato: a.formato, frequencia: a.frequencia, intervalo: a.intervalo,
      diaSemana: a.diaSemana ?? 1, diasSemana: a.diasSemana.length ? a.diasSemana : [a.diaSemana ?? 1], diaMes: a.diaMes ?? 1, modoMes: a.modoMes ?? "DIA",
      semanaMes: a.semanaMes ?? 1, mesAno: a.mesAno ?? 1, inicio: o.copiar ? desde : a.inicio, mensagem: a.mensagem ?? "", destinatarios: a.destinatarios,
    },
  };
}
