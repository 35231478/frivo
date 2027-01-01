/**
 * A Situação dos orçamentos no servidor (regras em situacao-orcamentos.ts): os orçamentos da empresa criados no
 * período (sem período na URL, o ano de hoje), com a etapa do ciclo de hoje. Quem tem "Ver só os próprios" vê só os
 * orçamentos em que é o vendedor (lib/escopo/proprios), também no Exportar.
 */
import { valorDaNegociacao } from "@/lib/orcamentos/valor-da-negociacao";
import { prisma } from "@/lib/prisma";
import { chaveDiaBR, chaveDiaCivil } from "@/lib/fuso";
import { periodoTela } from "@/lib/periodo";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { etapaCiclo } from "@/lib/orcamentos/ciclo";
import { comEscopo, filtroOrcamentos, type QuemVe } from "@/lib/escopo/proprios";
import { periodoDoAno } from "@/lib/financeiro/situacao-contratos-server";
import { etapaDaUrl, montarSituacaoOrcamentos } from "@/lib/financeiro/situacao-orcamentos";

const nomeCliente = (c: { nome: string; nomeFantasia: string | null }) => nomeExibido(c);

export async function situacaoOrcamentosDaEmpresa(empresaId: string, quem: QuemVe, sp: Record<string, string | undefined>, agora = new Date()) {
  const periodo = periodoDoAno(sp, agora);
  const criadoEm = { ...(periodo.gte && { gte: periodo.gte }), ...(periodo.lt && { lt: periodo.lt }) };
  const linhas = await prisma.orcamento.findMany({
    where: comEscopo({ empresaId, ...(Object.keys(criadoEm).length && { criadoEm }) }, filtroOrcamentos(quem)),
    select: {
      id: true, codigo: true, nome: true, tipo: true, valorMensal: true, status: true, validadeEm: true, visualizadoEm: true, criadoEm: true, totalGeral: true, recusaMotivo: true,
      cliente: { select: { nome: true, nomeFantasia: true } }, vendedor: { select: { nome: true } },
    },
  });
  const s = montarSituacaoOrcamentos({
    etapa: etapaDaUrl(sp.etapa),
    orcamentos: linhas.map((o) => ({
      id: o.id, codigo: o.codigo, nome: o.nome, cliente: nomeCliente(o.cliente), vendedor: o.vendedor?.nome ?? null,
      criadoEm: chaveDiaBR(o.criadoEm), validade: o.validadeEm ? chaveDiaCivil(o.validadeEm) : null,
      etapa: etapaCiclo(o, agora), valor: valorDaNegociacao(o), motivo: o.recusaMotivo,
    })),
  });
  return { ...s, periodo: periodoTela(periodo) };
}
