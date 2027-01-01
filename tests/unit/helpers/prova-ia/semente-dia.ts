/**
 * O dia a dia pela conversa (despesa, baixa, cobrança e compra): a empresa fictícia das frases de teste, por cima da de
 * "Fechar a OS". "Agora" é terça-feira, 15/12/2026, 10:00 em Brasília. A e2 é a outra empresa: tudo SIGILOSO.
 */
import { dia, hora } from "./semente";
import { semearFecharOs } from "./semente-fechar-os";

export async function semearDia(prisma: any, o: { chaveEmail: string }) {
  await semearFecharOs(prisma, o);
  const e1 = { empresaId: "e1" };
  await prisma.contaBancaria.create({ data: { id: "b3", ...e1, nome: "Caixa da loja", tipo: "CAIXA" } });
  await prisma.categoriaFinanceira.createMany({ data: [
    ["k-comb", "Combustível"], ["k-pecas", "Peças e materiais"], ["k-energia", "Energia elétrica"], ["k-alim", "Alimentação"], ["k-veic", "Manutenção de veículos"],
    ["k-ferr", "Ferramentas"], ["k-net", "Internet e telefone"], ["k-imp", "Impostos"],
  ].map(([id, nome]) => ({ id, ...e1, nome, tipo: "DESPESA" })) });
  await prisma.centroCusto.createMany({ data: [{ id: "cc-adm", ...e1, nome: "Administrativo" }, { id: "cc-obras", ...e1, nome: "Obras" }, { id: "cc-man", ...e1, nome: "Manutenção" }, { id: "cc-x", empresaId: "e2", nome: "Obras SIGILOSO" }] });
  await prisma.fornecedor.createMany({ data: [
    ["f-polar", "Refrigeração Polar Peças", "k-pecas"], ["f-posto", "Posto Avenida", "k-comb"], ["f-enel", "Enel Energia", "k-energia"], ["f-frig", "Frigelar", "k-pecas"],
    ["f-cobre", "Casa do Cobre", null], ["f-const", "Casa do Construtor", null], ["f-imob", "Imobiliária Central", "k-aluguel"], ["f-ofic", "Oficina do Toninho", "k-veic"],
  ].map(([id, nome, categoriaPadraoId]) => ({ id, ...e1, nome, categoriaPadraoId })) });
  await prisma.fornecedor.create({ data: { id: "f-x", empresaId: "e2", nome: "Posto Avenida SIGILOSO" } });

  const cp = (n: number, fornecedorId: string, fornecedor: string, descricao: string, valor: number, vence: string, pago = 0) => ({
    id: `cp${n}`, ...e1, numero: `CP-${n}`, fornecedorId, fornecedor, descricao, valorTotal: valor, valorPago: pago, saldoRestante: valor - pago, dataVencimento: dia(vence),
    status: pago ? "PAGO_PARCIAL" : vence < "2026-12-15" ? "VENCIDO" : "PENDENTE",
  });
  await prisma.contaPagar.createMany({ data: [
    cp(101, "f-polar", "Refrigeração Polar Peças", "Compressor rotativo", 1250, "2026-12-10"), cp(102, "f-enel", "Enel Energia", "Conta de luz de dezembro", 640, "2026-12-15"),
    cp(103, "f-imob", "Imobiliária Central", "Aluguel do galpão", 4500, "2026-12-20"), cp(104, "f-frig", "Frigelar", "Tubos de cobre", 2300, "2026-12-08", 1000),
    cp(105, "f-frig", "Frigelar", "Gás R-410A", 980, "2026-12-22"), cp(106, "f-posto", "Posto Avenida", "Combustível da quinzena", 387.5, "2026-12-18"),
    cp(107, "f-cobre", "Casa do Cobre", "Conexões", 500, "2026-12-12"),
    { id: "cpx", empresaId: "e2", numero: "CP-101", fornecedor: "Posto Avenida SIGILOSO", descricao: "SIGILOSO", valorTotal: 77777, saldoRestante: 77777, status: "VENCIDO", dataVencimento: dia("2026-12-03") },
  ] });
  await prisma.pagamentoContaPagar.create({ data: { id: "pg104", contaPagarId: "cp104", valor: 1000, dataPagamento: dia("2026-12-07"), formaPagamento: "PIX", contaBancariaId: "b1" } });

  for (const [id, nome, cpfCnpj, emailsFaturamento] of [["c-rest", "Restaurante Sabor da Terra", "88999000000111", ["caixa@sabor.exemplo"]], ["c-acad", "Academia Corpo em Forma", "99000111000122", []]] as [string, string, string, string[]][]) {
    await prisma.cliente.create({ data: { id, ...e1, nome, cpfCnpj, emailsFaturamento, unidades: { create: [{ id: `un-${id}`, ...e1, nome: "Sede" }] } } });
  }
  await prisma.cliente.update({ where: { id: "c-hsc" }, data: { whatsappFaturamento: "(62) 99111-0001" } });
  await prisma.cliente.update({ where: { id: "c-pao" }, data: { whatsappFaturamento: "(62) 99111-0002" } });
  await prisma.cliente.update({ where: { id: "c-bp1" }, data: { emailsFaturamento: ["financeiro@bompreco.exemplo"] } });
  await prisma.cliente.update({ where: { id: "c-bp2" }, data: { whatsappFaturamento: "(62) 99111-0006" } });
  const cr = (n: number, clienteId: string, descricao: string, valor: number, vence: string, recebido = 0) => ({
    id: `cr${n}`, ...e1, numero: `CR-${n}`, clienteId, descricao, valor, valorRecebido: recebido, dataVencimento: dia(vence), status: vence < "2026-12-15" ? "ATRASADO" : "A_RECEBER",
  });
  await prisma.contaReceber.createMany({ data: [
    cr(201, "c-hsc", "Mensalidade de novembro", 3200, "2026-11-10"), cr(202, "c-hsc", "Mensalidade de dezembro", 3200, "2026-12-28"), cr(203, "c-pao", "Limpeza de splits", 450, "2026-12-01"),
    cr(204, "c-esc", "Preventiva", 1200, "2026-12-15"), cr(205, "c-bp1", "Instalação", 2750, "2026-10-20"), cr(206, "c-bp2", "Corretiva", 890, "2026-12-05"),
    cr(207, "c-rest", "Câmara fria", 980, "2026-12-18", 400), cr(208, "c-acad", "Recarga de gás", 1500, "2026-12-02"),
    { id: "crx", empresaId: "e2", clienteId: "x-hsc", numero: "CR-201", descricao: "SIGILOSO", valor: 77777, status: "ATRASADO", dataVencimento: dia("2026-12-01") },
  ] });
  await prisma.contaReceberRecebimento.create({ data: { id: "rc207", ...e1, contaReceberId: "cr207", valor: 400, data: dia("2026-12-07"), formaPagamento: "PIX", contaBancariaId: "b1", origem: "MANUAL" } });

  // A peça que falta: o previsto da OS menos o saldo
  const { count } = await prisma.produto.deleteMany({ where: { ...e1, id: "p-tubo" } });
  if (!count) throw new Error("a semente de base mudou: p-tubo");
  await prisma.produto.createMany({ data: [
    ["p-comp12", 11, "Compressor rotativo 12.000", "un", 0], ["p-comp18", 12, "Compressor rotativo 18.000", "un", 0], ["p-tubo14", 13, "Tubo de cobre 1/4", "m", 3], ["p-tubo38", 14, "Tubo de cobre 3/8", "m", 20],
    ["p-motev", 15, "Motor ventilador do evaporador", "un", 0], ["p-motco", 16, "Motor ventilador da condensadora", "un", 0], ["p-placa", 17, "Placa eletrônica universal", "un", 0],
  ].map(([id, codigo, nome, unidade, saldo]) => ({ id, ...e1, codigo, nome, unidade, saldo, valorPadrao: 100 })) });
  const os = async (n: number, clienteId: string, descricao: string, material: [string, string, string, number][]) => {
    const id = `os${n}`;
    await prisma.ordemServico.create({ data: {
      id, ...e1, numero: `OS-${n}`, clienteId, unidadeId: `un-${clienteId}`, criadoPorId: "u-e1", descricao, status: "EM_ANDAMENTO", tipoOsId: "to-cor",
      atividades: { create: [{ id: `${id}-v`, ...e1, titulo: descricao, tipoOsId: "to-cor", tecnicoId: "t-rafael", dataAgendada: hora("2026-12-15T08:00"), status: "AGENDADA" }] },
    } });
    for (const [k, [produtoId, nome, unidade, quantidade]] of material.entries()) {
      const item = { ordemServicoId: id, produtoId, descricao: nome, quantidade };
      await prisma.osItemOrcamento.create({ data: { id: `${id}-i${k}`, ...item, tipo: "PRODUTO", valorUnitario: 100, valorTotal: 100 * quantidade, ordem: k } });
      await prisma.osMaterial.create({ data: { id: `${id}-m${k}`, ...item, osItemId: `${id}-i${k}`, unidade, comportamento: "VENDA_A_PARTE", valorVendaUnit: 100 } });
    }
  };
  await os(301, "c-hsc", "Split da UTI sem gelar", [["p-comp12", "Compressor rotativo 12.000", "un", 1], ["p-cap35", "Capacitor 35 µF 440 V", "un", 2]]);
  await os(302, "c-pao", "Câmara fria não segura temperatura", [["p-tubo14", "Tubo de cobre 1/4", "m", 8], ["p-motev", "Motor ventilador do evaporador", "un", 1]]);
  await os(303, "c-esc", "Preventiva da sala 5", [["p-cap45", "Capacitor 45 µF 440 V", "un", 3]]);
  await os(304, "c-esc", "Ar da secretaria pingando", []);
}
