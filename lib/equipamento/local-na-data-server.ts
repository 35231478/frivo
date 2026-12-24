import { prisma } from "@/lib/prisma";
import { localDoTexto, localEm, type MudancaDeLocal } from "@/lib/equipamento/mudanca";

export type LocalNaData = (equipamentoId: string, data: Date | null | undefined, os?: { clienteId: string; unidade: string | null }) => { texto: string | null; mudou: boolean };

/**
 * Onde o equipamento estava em cada data, pelo Histórico do cadastro (de e para do Local). Sem o registro da mudança
 * (cadastro antigo) e com a OS de outro cliente, vale o local da própria OS: o cliente antigo nunca vê o endereço do novo.
 */
export async function locaisNaData(empresaId: string, ids: readonly string[]): Promise<LocalNaData> {
  const unicos = [...new Set(ids)];
  const [equips, linhas] = unicos.length ? await Promise.all([
    prisma.equipamento.findMany({ where: { empresaId, id: { in: unicos } }, select: { id: true, unidade: { select: { nome: true, clienteId: true } } } }),
    // Sem a tabela no banco (SQL não rodado), segue pelo local da OS
    prisma.equipamentoAlteracao.findMany({ where: { empresaId, equipamentoId: { in: unicos }, acao: "ATUALIZADO" }, orderBy: { criadoEm: "asc" }, select: { equipamentoId: true, criadoEm: true, alteracoes: true } }).catch(() => []),
  ]) : [[], []];
  const atual = new Map(equips.map((e) => [e.id, e.unidade]));
  const mudancas = new Map<string, MudancaDeLocal[]>();
  for (const l of linhas) {
    const local = (Array.isArray(l.alteracoes) ? l.alteracoes as unknown as { campo?: string; de?: string | null }[] : []).find((x) => x?.campo === "local");
    if (local) mudancas.set(l.equipamentoId, [...(mudancas.get(l.equipamentoId) ?? []), { em: l.criadoEm, de: local.de ?? null }]);
  }
  return (id, data, os) => {
    const agora = atual.get(id);
    const antes = data ? localEm(mudancas.get(id) ?? [], data) : null;
    if (antes) return { texto: localDoTexto(antes), mudou: true };
    if (os && agora && agora.clienteId !== os.clienteId) return { texto: os.unidade, mudou: true };
    return { texto: agora?.nome ?? null, mudou: false };
  };
}

interface AtividadeComEquipamentos { concluidaEm?: Date | null; equipamentos: { feitoEm?: Date | null; equipamento: { id: string; unidade?: { nome: string } | null } }[] }

/** O relatório da OS mostra o equipamento no local em que ele foi atendido, e não no de hoje */
export async function comLocalDaEpoca<T extends AtividadeComEquipamentos>(empresaId: string, atividades: T[], os: { clienteId: string; unidade?: { nome: string } | null; dataConclusao?: Date | null }): Promise<T[]> {
  const ids = atividades.flatMap((a) => a.equipamentos.map((v) => v.equipamento.id));
  if (!ids.length) return atividades;
  const onde = await locaisNaData(empresaId, ids);
  for (const a of atividades) for (const v of a.equipamentos) {
    const r = onde(v.equipamento.id, v.feitoEm ?? a.concluidaEm ?? os.dataConclusao, { clienteId: os.clienteId, unidade: os.unidade?.nome ?? null });
    if (r.mudou) v.equipamento = { ...v.equipamento, unidade: r.texto ? { nome: r.texto } : null };
  }
  return atividades;
}
