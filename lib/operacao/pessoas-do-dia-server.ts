/**
 * Quem de campo tem visita num dia e quem está livre: a conta única da pergunta "quem está livre?" da Frivo IA e do
 * Resumo da manhã. As visitas são as da Linha do tempo (lib/operacao/atividades-do-dia-server).
 *  - Quem vai como ajudante (a equipe da atividade) também tem visita.
 *  - Só colaborador de campo e ativo; férias, afastado e quem não trabalha no dia da semana não estão livres.
 *  - Com escala (12x36) ou sem jornada, o cadastro não diz se a pessoa trabalha no dia: conta como livre.
 */
import { prisma } from "@/lib/prisma";
import { DIAS_SEMANA, faixasDoColaborador } from "@/lib/colaborador/jornada";
import { porNome } from "@/lib/ia/nomes-server";
import { atividadesDoDia, type AtividadeDoDia } from "@/lib/operacao/atividades-do-dia-server";

export interface PessoasDoDia {
  /** As visitas do dia, sem as canceladas */
  visitas: AtividadeDoDia[];
  livres: { id: string; nome: string }[];
  ocupados: { id: string; nome: string; visitas: AtividadeDoDia[] }[];
  fora: { id: string; nome: string; motivo: string }[];
}

export async function pessoasDoDia(
  empresaId: string, quem: Parameters<typeof atividadesDoDia>[1], dia: string, agora: Date = new Date(), op: { emCurso?: boolean } = {},
): Promise<PessoasDoDia> {
  const [atividades, pessoas] = await Promise.all([
    atividadesDoDia(empresaId, quem, dia, agora, op),
    prisma.tecnico.findMany({
      where: { empresaId, ativo: true, tipoEquipe: "CAMPO" },
      select: { id: true, nome: true, statusColaborador: true, jornadaFaixas: true, jornadaEntrada: true, jornadaSaida: true, jornadaDias: true, jornadaEscala: true },
    }),
  ]);
  const visitas = atividades.filter((a) => a.situacao !== "CANCELADA");
  const diaSemana = DIAS_SEMANA[(new Date(`${dia}T12:00:00Z`).getUTCDay() + 6) % 7];
  const r: PessoasDoDia = { visitas, livres: [], ocupados: [], fora: [] };
  for (const p of pessoas.sort(porNome)) {
    const { id, nome } = p;
    const dele = visitas.filter((a) => a.tecnicoIds.includes(id));
    if (dele.length) { r.ocupados.push({ id, nome, visitas: dele }); continue; }
    if (p.statusColaborador === "FERIAS" || p.statusColaborador === "AFASTADO") { r.fora.push({ id, nome, motivo: p.statusColaborador === "FERIAS" ? "férias" : "afastado" }); continue; }
    const faixas = p.jornadaEscala ? [] : faixasDoColaborador(p);
    if (faixas.length && !faixas.some((f) => (f.dias as readonly string[]).includes(diaSemana))) { r.fora.push({ id, nome, motivo: "não trabalha no dia" }); continue; }
    r.livres.push({ id, nome });
  }
  return r;
}
