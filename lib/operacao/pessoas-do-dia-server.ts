/**
 * Quem de campo tem visita num dia e quem está livre: a conta única da pergunta "quem está livre?" da Frivo IA e do
 * Resumo da manhã. As visitas são as da Linha do tempo (lib/operacao/atividades-do-dia-server).
 *  - Quem vai como ajudante (a equipe da atividade) também tem visita.
 *  - Só colaborador de campo e ativo; férias, afastado e quem não trabalha no dia da semana não estão livres.
 *  - Com escala (12x36) ou sem jornada, o cadastro não diz se a pessoa trabalha no dia: conta como livre.
 */
import { prisma } from "@/lib/prisma";
import { SELECT_AUSENCIA, motivoDaAusencia } from "@/lib/operacao/ausencia";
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
      select: { id: true, nome: true, ...SELECT_AUSENCIA },
    }),
  ]);
  const visitas = atividades.filter((a) => a.situacao !== "CANCELADA");
  const r: PessoasDoDia = { visitas, livres: [], ocupados: [], fora: [] };
  for (const p of pessoas.sort(porNome)) {
    const { id, nome } = p;
    const dele = visitas.filter((a) => a.tecnicoIds.includes(id));
    if (dele.length) { r.ocupados.push({ id, nome, visitas: dele }); continue; }
    const motivo = motivoDaAusencia(p, dia);
    if (motivo) { r.fora.push({ id, nome, motivo }); continue; }
    r.livres.push({ id, nome });
  }
  return r;
}
