/**
 * PROJETOS / OBRAS (O-6, PR B) — a MEDIÇÃO ANTIGA (Financeiro › Medições, `Medicao`) que é de obra. Só LÊ: nada é
 * apagado, convertido nem alterado.
 *
 * Uma medição antiga é "de obra" quando algum item dela aponta para:
 *  - uma OS que está numa obra (`projeto_os.ordem_servico_id`), ou
 *  - o orçamento que originou uma obra (`projetos.orcamento_id`).
 * A medição de contrato recorrente (itens das OS do contrato, sem obra) não é de obra e continua onde está.
 *
 * Usos: a lista e o detalhe da medição antiga apontam para as medições da obra; a "Nova medição" antiga mostra a obra do
 * cliente que mede; a aba Financeiro da obra lista o que já foi faturado pela medição antiga (só leitura).
 */
import { prisma } from "@/lib/prisma";
import { faturaSemAprovacao } from "@/lib/faturamento/fatura-detalhe";
import { planoMede } from "@/lib/projetos/recebimento";

export interface ObraDaMedicao { id: string; numero: string; titulo: string; href: string }

/** O link da obra: a aba Medições quando o plano mede; senão, a aba Financeiro */
export const hrefMedicoesDaObra = (o: { id: string; planoRecebimento: string | null }) => `/projetos/${o.id}?aba=${planoMede(o.planoRecebimento) ? "medicoes" : "financeiro"}`;

const SELECT_OBRA = { id: true, numero: true, titulo: true, planoRecebimento: true } as const;
const daObra = (o: { id: string; numero: string; titulo: string; planoRecebimento: string | null }): ObraDaMedicao => ({ id: o.id, numero: o.numero, titulo: o.titulo, href: hrefMedicoesDaObra(o) });

/**
 * A obra de cada medição antiga (em lote; a medição que não é de obra fica fora do mapa). Mais de uma obra numa medição
 * (itens de obras diferentes): vale a primeira pelo número da obra.
 */
export async function obrasDasMedicoesAntigas(empresaId: string, medicaoIds: string[]): Promise<Map<string, ObraDaMedicao>> {
  const r = new Map<string, ObraDaMedicao>();
  if (!medicaoIds.length) return r;
  const itens = await prisma.medicaoItem.findMany({
    where: { medicaoId: { in: medicaoIds }, medicao: { empresaId }, OR: [{ ordemServicoId: { not: null } }, { orcamentoId: { not: null } }] },
    select: { medicaoId: true, ordemServicoId: true, orcamentoId: true },
  });
  if (!itens.length) return r;
  const osIds = [...new Set(itens.map((i) => i.ordemServicoId).filter((x): x is string => !!x))];
  const orcIds = [...new Set(itens.map((i) => i.orcamentoId).filter((x): x is string => !!x))];
  const [porOs, porOrc] = await Promise.all([
    osIds.length ? prisma.projetoOs.findMany({ where: { empresaId, ordemServicoId: { in: osIds } }, select: { ordemServicoId: true, projeto: { select: SELECT_OBRA } } }) : [],
    orcIds.length ? prisma.projeto.findMany({ where: { empresaId, orcamentoId: { in: orcIds } }, select: { ...SELECT_OBRA, orcamentoId: true } }) : [],
  ]);
  const obraDaOs = new Map(porOs.map((x) => [x.ordemServicoId!, x.projeto]));
  const obraDoOrc = new Map(porOrc.map((x) => [x.orcamentoId!, x]));
  const candidatas = new Map<string, { id: string; numero: string; titulo: string; planoRecebimento: string | null }[]>();
  for (const i of itens) {
    const o = (i.ordemServicoId && obraDaOs.get(i.ordemServicoId)) || (i.orcamentoId && obraDoOrc.get(i.orcamentoId)) || null;
    if (o) candidatas.set(i.medicaoId, [...(candidatas.get(i.medicaoId) ?? []), o]);
  }
  for (const [m, l] of candidatas) {
    const o = [...l].sort((a, b) => a.numero.localeCompare(b.numero, "pt-BR", { numeric: true }))[0];
    r.set(m, daObra(o));
  }
  return r;
}

/** As obras ativas do cliente cujo plano mede (para a "Nova medição" antiga apontar para a obra) */
export async function obrasQueMedemPorCliente(empresaId: string): Promise<Record<string, ObraDaMedicao[]>> {
  const obras = await prisma.projeto.findMany({
    where: { empresaId, ativo: true, planoRecebimento: { in: ["MEDICAO", "MISTO"] }, situacao: { in: ["APROVADO", "EM_EXECUCAO", "PAUSADO"] } },
    orderBy: { numero: "asc" }, select: { ...SELECT_OBRA, clienteId: true },
  });
  const r: Record<string, ObraDaMedicao[]> = {};
  for (const o of obras) (r[o.clienteId] ??= []).push(daObra(o));
  return r;
}

/**
 * As medições antigas de uma obra (só leitura, para a aba Financeiro): as que apontam uma OS da obra ou o orçamento que
 * a originou. Número, tipo, data, situação (com o que a tela de Faturas usa para dar o nome dela) e valor líquido.
 */
export async function medicoesAntigasDaObra(empresaId: string, projetoId: string) {
  const p = await prisma.projeto.findFirst({ where: { id: projetoId, empresaId }, select: { orcamentoId: true, ordens: { where: { ordemServicoId: { not: null } }, select: { ordemServicoId: true } } } });
  if (!p) return [];
  const osIds = p.ordens.map((o) => o.ordemServicoId!);
  const ou = [...(osIds.length ? [{ ordemServicoId: { in: osIds } }] : []), ...(p.orcamentoId ? [{ orcamentoId: p.orcamentoId }] : [])];
  if (!ou.length) return [];
  const ms = await prisma.medicao.findMany({
    where: { empresaId, itens: { some: { OR: ou } } }, orderBy: { criadoEm: "asc" },
    select: { id: true, numero: true, tipo: true, avulsa: true, status: true, valorLiquido: true, criadoEm: true, dataEnvio: true, dataAprovacao: true, assinadoPor: true, cliente: { select: { tipoFaturamento: true } } },
  });
  return ms.map((m) => ({
    id: m.id, numero: m.numero, tipo: m.tipo as string, avulsa: m.avulsa, status: m.status as string, valorLiquido: Number(m.valorLiquido), criadoEm: m.criadoEm.toISOString(),
    dataAprovacao: m.dataAprovacao?.toISOString() ?? null, semAprovacao: faturaSemAprovacao({ ...m, tipoFaturamento: m.cliente.tipoFaturamento }),
  }));
}
export type MedicaoAntigaDaObra = Awaited<ReturnType<typeof medicoesAntigasDaObra>>[number];
