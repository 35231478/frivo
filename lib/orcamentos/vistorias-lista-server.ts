/**
 * O filtro "Vistorias sem orçamento" da lista de Orçamentos — servidor: as OS com a pendência aberta, as mesmas do
 * filtro "Orçamento a fazer" da lista de OS (o prazo mais antigo primeiro). COM-1: no escopo das OS da pessoa.
 */
import { ignorarAcento } from "@/lib/busca-sem-acento";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { logosDaLista, type QuemVeOLogo } from "@/lib/clientes/logo-da-lista-server";
import { comEscopo } from "@/lib/escopo/proprios";
import { janela, paginaValida } from "@/lib/listagem";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { WHERE_OS_ORCAMENTO_A_FAZER, estadoDaPendencia, textoDoPrazo } from "@/lib/orcamentos/pendencia";

export const FILTRO_VISTORIAS = "sem-orcamento";

const whereDe = (empresaId: string, escopo: Prisma.OrdemServicoWhereInput) =>
  comEscopo({ empresaId, ...WHERE_OS_ORCAMENTO_A_FAZER } as Prisma.OrdemServicoWhereInput, escopo);

/** O número do filtro, à vista na faixa da lista (de qualquer período: é trabalho por fazer) */
export const contarVistoriasSemOrcamento = (empresaId: string, escopo: Prisma.OrdemServicoWhereInput = {}) =>
  prisma.ordemServico.count({ where: whereDe(empresaId, escopo) });

export interface VistoriaSemOrcamento {
  id: string; numero: string; concluidaEm: Date | null; cliente: string; clienteLogo: string | null; local: string; prazo: string; vencida: boolean;
}

export async function vistoriasSemOrcamento(empresaId: string, escopo: Prisma.OrdemServicoWhereInput, o: { busca?: string; pagina: number; porPagina: number }, agora = new Date(), quem?: QuemVeOLogo) {
  const contem = { contains: o.busca?.trim() ?? "", mode: "insensitive" as const };
  const where = await ignorarAcento<Prisma.OrdemServicoWhereInput>("OrdemServico", empresaId, {
    AND: [whereDe(empresaId, escopo), contem.contains ? { OR: [{ numero: contem }, { cliente: { OR: [{ nome: contem }, { nomeFantasia: contem }] } }, { unidade: { nome: contem } }] } : {}],
  });
  const total = await prisma.ordemServico.count({ where });
  const pagina = paginaValida(o.pagina, o.porPagina, total);
  const linhas = total ? await prisma.ordemServico.findMany({
    where, orderBy: [{ pendenciaOrcamento: { prazoEm: "asc" } }, { id: "asc" }], ...janela(pagina, o.porPagina),
    select: {
      id: true, numero: true, dataConclusao: true, cliente: { select: { id: true, nome: true, nomeFantasia: true } }, unidade: { select: { nome: true } },
      pendenciaOrcamento: { select: { situacao: true, prazoEm: true } },
    },
  }) : [];
  const logos = await logosDaLista(empresaId, linhas.map((l) => l.cliente.id), quem);
  return {
    total, pagina,
    linhas: linhas.map((l): VistoriaSemOrcamento => ({
      id: l.id, numero: l.numero, concluidaEm: l.dataConclusao, cliente: nomeExibido(l.cliente), clienteLogo: logos.get(l.cliente.id) ?? null, local: l.unidade?.nome ?? "",
      prazo: l.pendenciaOrcamento ? textoDoPrazo(l.pendenciaOrcamento.prazoEm) : "", vencida: !!l.pendenciaOrcamento && estadoDaPendencia(l.pendenciaOrcamento, agora) === "VENCIDA",
    })),
  };
}
