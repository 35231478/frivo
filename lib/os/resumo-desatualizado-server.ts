import { prisma } from "@/lib/prisma";
import { ondeNoResumo, textoDosNaoAtendidos, textoResumoCliente, type EntradaResumoCliente } from "@/lib/relatorio-os/resumo-cliente";
import { ordemDosEquipamentos } from "@/lib/relatorio-os/resumo-equipamentos";
import { ACAO_RESUMO_ATUALIZADO, chegouDepois, citaNaoAtendido, podeEstarDesatualizado, resumoAtualizado, type VinculoDaAtividade } from "@/lib/os/resumo-desatualizado";

/** O resumo desatualizado e o relatório do cliente, com o banco (a regra: lib/os/resumo-desatualizado) */
interface AtividadeConferida { id: string; ordemServicoId: string; titulo: string; status: string; resumo?: string | null; concluidaEm?: Date | null; equipamentos: VinculoDaAtividade[] }

/** A última conclusão ou atualização do resumo desta atividade, na hora do servidor */
async function valeDesde(a: AtividadeConferida): Promise<Date | null> {
  // sem-empresa: a atividade vem da OS já conferida (conferir, ou o relatório de quem pediu)
  const h = await prisma.osHistorico.findFirst({
    where: { ordemServicoId: a.ordemServicoId, OR: [
      { acao: "Status da atividade alterado", detalhes: { startsWith: `"${a.titulo}":`, endsWith: "→ CONCLUIDA" } },
      { acao: ACAO_RESUMO_ATUALIZADO, detalhes: { startsWith: `"${a.titulo}"` } },
    ] },
    orderBy: { criadoEm: "desc" }, select: { criadoEm: true },
  });
  return h?.criadoEm ?? null;
}

/**
 * O relatório como o cliente recebeu: o equipamento que chegou depois de um resumo que o dava como não atendido só entra
 * entre os atendidos quando o escritório atualiza. Muda só o que foi carregado, nunca o banco.
 */
export async function comoNoResumo<T extends AtividadeConferida>(atividades: T[]): Promise<T[]> {
  return Promise.all(atividades.map(async (a) => {
    if (!podeEstarDesatualizado(a)) return a;
    const desde = await valeDesde(a);
    if (!a.equipamentos.some((v) => chegouDepois(v, desde))) return a;
    return { ...a, equipamentos: a.equipamentos.map((v) => (chegouDepois(v, desde) ? { ...v, feito: false } : v)) };
  }));
}

export interface ResumoDesatualizado { atividadeId: string; titulo: string; equipamentos: string[] }
interface Conferido extends ResumoDesatualizado { gravado: string; novo: string; aindaNao: string | null }

async function conferir(osId: string, empresaId: string): Promise<Conferido[]> {
  const atividades = await prisma.atividadeOs.findMany({
    where: { ordemServicoId: osId, empresaId, status: "CONCLUIDA", arquivadaEm: null },
    orderBy: { criadoEm: "asc" },
    select: { id: true, ordemServicoId: true, titulo: true, status: true, resumo: true, concluidaEm: true, equipamentos: { select: { equipamentoId: true, feito: true, feitoEm: true } } },
  });
  const candidatas = atividades.filter(podeEstarDesatualizado);
  if (!candidatas.length) return [];
  // Importado aqui: o relatório usa este arquivo e não carrega a IA
  const { entradaDaConclusao } = await import("@/lib/ia/resumo-conclusao");
  const saida: Conferido[] = [];
  for (const a of candidatas) {
    const desde = await valeDesde(a);
    const ids = new Set(a.equipamentos.filter((v) => chegouDepois(v, desde)).map((v) => v.equipamentoId));
    const e = ids.size ? await entradaDaConclusao(a.id, empresaId) : null;
    if (!e) continue;
    const chegaram = e.atendidos.filter((b) => ids.has(b.id));
    const antiga: EntradaResumoCliente = {
      ...e, atendidos: e.atendidos.filter((b) => !ids.has(b.id)),
      naoAtendidos: [...(e.naoAtendidos ?? []), ...chegaram.map((b) => ({ ...b, motivo: b.observacoes[0] ?? null }))].sort(ordemDosEquipamentos),
    };
    const equipamentos = chegaram.map(ondeNoResumo);
    const gravado = a.resumo!, aindaNao = textoDosNaoAtendidos(e);
    saida.push({
      atividadeId: a.id, titulo: a.titulo, equipamentos, gravado, aindaNao,
      novo: resumoAtualizado({ gravado, baseAntiga: textoResumoCliente(antiga), baseNova: textoResumoCliente(e), chegaram: equipamentos, aindaNao }),
    });
  }
  return saida;
}

export async function resumosDesatualizados(osId: string, empresaId: string): Promise<ResumoDesatualizado[]> {
  return (await conferir(osId, empresaId)).map(({ atividadeId, titulo, equipamentos }) => ({ atividadeId, titulo, equipamentos }));
}

/** O toque do escritório. O texto de antes fica no histórico da OS. Devolve os textos novos */
export async function atualizarResumosDesatualizados(osId: string, empresaId: string, usuarioId: string): Promise<{ id: string; resumo: string }[]> {
  const lista = await conferir(osId, empresaId);
  for (const x of lista) {
    await prisma.$transaction([
      // sem-empresa: a lista vem de conferir(), que lê pela empresa
      prisma.atividadeOs.update({ where: { id: x.atividadeId }, data: { resumo: x.novo } }),
      prisma.osHistorico.create({ data: { ordemServicoId: osId, usuarioId, acao: ACAO_RESUMO_ATUALIZADO, detalhes: `"${x.titulo}" · Entrou: ${x.equipamentos.join("; ")} · Antes: ${x.gravado}` } }),
    ]);
  }
  if (!lista.length) return [];
  // O resumo da OS: o da IA sai (é refeito com o texto novo); o escrito à mão fica, só a frase do não atendido muda
  const os = await prisma.ordemServico.findFirst({ where: { id: osId, empresaId }, select: { resumo: true, resumoEditado: true } });
  if (os?.resumo && !os.resumoEditado) await prisma.ordemServico.update({ where: { id: osId }, data: { resumo: null, resumoEm: null, resumoBase: null } });
  else if (os?.resumo && citaNaoAtendido(os.resumo)) {
    const resumo = resumoAtualizado({ gravado: os.resumo, baseAntiga: "", baseNova: "", chegaram: lista.flatMap((x) => x.equipamentos), aindaNao: lista.map((x) => x.aindaNao).filter(Boolean).join("\n") || null });
    await prisma.ordemServico.update({ where: { id: osId }, data: { resumo, resumoEm: new Date(), resumoPorId: usuarioId } });
  }
  return lista.map((x) => ({ id: x.atividadeId, resumo: x.novo }));
}
