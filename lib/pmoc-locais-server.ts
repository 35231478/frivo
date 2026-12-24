import { prisma } from "@/lib/prisma";
import { emailConfigAtiva } from "@/lib/email";
import { dataISO, hojeISO, locaisComEquipamento } from "@/lib/pmoc";
import { execucoesDosPlanos } from "@/lib/pmoc-cumprimento-server";
import { cumpridoPorLocal, type LocaisDoPlano } from "@/lib/pmoc-locais";

/** Os locais que o plano cobre, com o responsável e o cumprido de cada um. Sempre pela empresa da sessão (null = não é dela) */
export async function lerLocaisDoPlano(pmocId: string, empresaId: string, agora: Date = new Date()): Promise<LocaisDoPlano | null> {
  const p = await prisma.pmoc.findFirst({
    where: { id: pmocId, empresaId },
    select: {
      clienteId: true, unidadeId: true, dataInicio: true, dataExpiracao: true, unidade: { select: { nome: true } },
      equipamentos: { select: { equipamento: { select: { id: true, ativo: true, unidadeId: true, unidade: { select: { nome: true, clienteId: true } } } } } },
    },
  });
  if (!p) return null;
  const locais = locaisComEquipamento(p);
  const [execucoes, unidades, contatos, email] = await Promise.all([
    execucoesDosPlanos(prisma, [pmocId], {}, agora),
    prisma.unidade.findMany({ where: { id: { in: locais.map((l) => l.id) }, empresaId, clienteId: p.clienteId }, select: { id: true, contatoResponsavel: { select: { id: true, nome: true, whatsapp: true, telefone: true, email: true, ativo: true } } } }),
    prisma.contatoCliente.findMany({ where: { clienteId: p.clienteId, empresaId, ativo: true }, select: { id: true, nome: true }, orderBy: { nome: "asc" } }),
    emailConfigAtiva(empresaId),
  ]);
  const limpo = (v: string | null | undefined) => (v ?? "").trim() || null;
  const responsavel = new Map(unidades.map((u) => {
    const c = u.contatoResponsavel;
    return [u.id, c?.ativo ? { id: c.id, nome: c.nome, whatsapp: limpo(c.whatsapp) ?? limpo(c.telefone), email: limpo(c.email) } : null] as const;
  }));
  return {
    locais: cumpridoPorLocal(locais, p.equipamentos.map((e) => e.equipamento), execucoes.get(pmocId) ?? [], { dataInicio: dataISO(p.dataInicio)!, dataExpiracao: dataISO(p.dataExpiracao)! }, hojeISO(agora))
      .map((l) => ({ ...l, responsavel: responsavel.get(l.id) ?? null })),
    contatos, emailDaEmpresa: !!email,
  };
}
