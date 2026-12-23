/**
 * O que a prova do grupo 3 (cadastro, orçamento e faturamento) precisa além das sementes base e de operação: orçamentos
 * em cada situação, os itens executados da OS-107 e as peças do estoque. Tudo fictício; a e2 é a outra empresa.
 */
import { dia, hora } from "./semente";

export async function semearComercial(prisma: any) {
  // A OS-107 (concluída em 11/12) fica fora da espera pela conferência: a prova dela é faturar
  await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { conferenciaDesde: dia("2026-12-12") } });
  const orc = (id: string, codigo: string, clienteId: string, unidadeId: string, nome: string, status: string, valor: number, extra = {}) => prisma.orcamento.create({ data: {
    id, codigo, nome, clienteId, unidadeId, status, empresaId: "e1", criadoPorId: "u-dono", vendedorId: "u-dono", totalServicos: valor, totalGeral: valor, tokenPublico: `tok-${id}`, criadoEm: hora("2026-12-05T09:00"),
    servicos: { create: [{ id: `sv-${id}`, descricao: nome, quantidade: 1, valorUnitario: valor, valorTotal: valor }] }, ...extra,
  } });
  await orc("or201", "ORC-201", "c6", "un6", "Troca da correia do self", "ENVIADO", 1850, { enviadoEm: hora("2026-12-08T10:00"), validadeEm: dia("2026-12-30") });
  await orc("or202", "ORC-202", "c5", "un5", "Troca do compressor da sala 5", "APROVADO", 1400, { enviadoEm: hora("2026-12-04T10:00"), assinadoEm: hora("2026-12-10T10:00"), assinadoPor: "Direção" });
  await orc("or203", "ORC-203", "c1", "un1", "Split novo para a UTI", "ENVIADO", 5200, { enviadoEm: hora("2026-12-07T10:00"), visualizadoEm: hora("2026-12-09T10:00"), validadeEm: dia("2026-12-31") });
  await orc("or204", "ORC-204", "c2", "un2", "Reforma da câmara fria", "ENVIADO", 7300, { enviadoEm: hora("2026-11-10T10:00"), validadeEm: dia("2026-12-01") });
  await orc("or205", "ORC-205", "c8", "un8", "Higienização do cassete", "RASCUNHO", 480);
  await orc("orx", "ORC-201", "cx", "unx", "SIGILOSO", "ENVIADO", 999999, { empresaId: "e2", criadoPorId: "u-e2", vendedorId: "u-e2", enviadoEm: hora("2026-12-08T10:00") });

  await prisma.osItemOrcamento.createMany({ data: [
    { id: "it1", ordemServicoId: "o107", descricao: "Instalação do cassete", quantidade: 1, valorUnitario: 1600, valorTotal: 1600, executado: true, executadoEm: hora("2026-12-11T16:00"), ordem: 1 },
    { id: "it2", ordemServicoId: "o107", descricao: "Dreno do cassete", quantidade: 1, valorUnitario: 250, valorTotal: 250, executado: true, executadoEm: hora("2026-12-11T16:30"), ordem: 2 },
    { id: "it3", ordemServicoId: "o107", descricao: "Pintura do forro", quantidade: 1, valorUnitario: 900, valorTotal: 900, executado: false, ordem: 3 },
  ] });
  await prisma.produto.createMany({ data: [
    { id: "pd1", empresaId: "e1", codigo: 11, nome: "Capacitor 35 µF 440 V", saldo: 4, estoqueMinimo: 5, unidade: "un" },
    { id: "pd2", empresaId: "e1", codigo: 12, nome: "Capacitor 45 µF 440 V", saldo: 9, estoqueMinimo: 2, unidade: "un" },
    { id: "pd3", empresaId: "e1", codigo: 13, nome: "Fluido refrigerante R-410A", saldo: 11.3, unidade: "kg" },
    { id: "pd4", empresaId: "e1", codigo: 14, nome: "Capacitor 35 µF antigo", saldo: 2, ativo: false },
    { id: "pdx", empresaId: "e2", codigo: 11, nome: "Capacitor 35 µF SIGILOSO", saldo: 999 },
  ] });
}
