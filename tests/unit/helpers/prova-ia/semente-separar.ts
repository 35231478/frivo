/**
 * Separar o material pela conversa: as OS das frases, por cima da empresa de semente-dia.ts. Em estoque: nenhum compressor
 * nem motor, 3 m de tubo 1/4 (a OS prevê 8), e o resto cobre o previsto. Tudo fictício.
 */
import { hora } from "./semente";

export async function semearSeparar(prisma: any) {
  const e1 = { empresaId: "e1" };
  // O local principal nasce na primeira leitura do estoque (lib/estoque/locais-server): aqui ele já existe, como no uso
  await (await import("@/lib/estoque/locais-server")).garantirLocalPrincipal("e1");
  await prisma.produto.update({ where: { id: "p-placa" }, data: { saldo: 2 } });
  const os = async (n: number, clienteId: string, descricao: string, material: [string, string, string, number, number?][]) => {
    const id = `os${n}`;
    await prisma.ordemServico.create({ data: {
      id, ...e1, numero: `OS-${n}`, clienteId, unidadeId: `un-${clienteId}`, criadoPorId: "u-e1", descricao, status: "AGENDADA", tipoOsId: "to-cor",
      atividades: { create: [{ id: `${id}-v`, ...e1, titulo: descricao, tipoOsId: "to-cor", tecnicoId: "t-rafael", dataAgendada: hora("2026-12-17T08:00"), status: "AGENDADA" }] },
    } });
    for (const [k, [produtoId, nome, unidade, quantidade, separada]] of material.entries()) {
      const item = { ordemServicoId: id, produtoId, descricao: nome, quantidade };
      await prisma.osItemOrcamento.create({ data: { id: `${id}-i${k}`, ...item, tipo: "PRODUTO", valorUnitario: 100, valorTotal: 100 * quantidade, ordem: k } });
      await prisma.osMaterial.create({ data: {
        id: `${id}-m${k}`, ...item, osItemId: `${id}-i${k}`, unidade, comportamento: "VENDA_A_PARTE", valorVendaUnit: 100, ordem: k, ...(separada && { quantidadeSeparada: separada, estadoSeparacao: "SEPARADO", separadoPorId: "u-e1" }),
      } });
    }
  };
  await os(305, "c-bp1", "Instalação do split da loja", [["p-tubo38", "Tubo de cobre 3/8", "m", 6], ["p-placa", "Placa eletrônica universal", "un", 1], ["p-gas", "Fluido refrigerante R-410A", "kg", 2]]);
  await os(306, "c-rest", "Cassete do salão pingando", [["p-cap45", "Capacitor 45 µF 440 V", "un", 2, 2]]);
}
