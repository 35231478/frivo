/**
 * As cem perguntas (docs/frivo-ia/cem-perguntas.md): o que elas precisam além das outras sementes. Tudo fictício, com
 * números fáceis de conferir à mão; o que é da e2 (a outra empresa) leva SIGILOSO e 77777. As contas feitas à mão:
 *  - Obra OBR-001 (bloco B): valor 48.000,00; faturado 24.000,00; compras 9.800,00 + 3.150,50 = 12.950,50; lucro até
 *    agora 11.049,50. Custo previsto 30.000,00 + 6.500,00 = 36.500,00; lucro previsto 11.500,00.
 *  - Chiller do hospital: a última LIMPEZA é a de 22/09 (OS-115); a última visita é a de 12/11 (OS-116).
 *  - Amanhã (16/12), OS-105: 6 filtros (há 2 no estoque) e 1 correia (não há). Quinta (17/12), OS-106: 2 correias e 1 rolamento.
 *  - Saldos: Inter 12.000,00 + 800,00 recebidos - 1.380,00 pagos em dezembro = 11.420,00; Itaú 5.000,00; total 16.420,00.
 *  - Contratos: CT-001, receita 3.200,00 e custo 320,00 (margem 90%); CT-002, receita 1.200,00 e custo 300,00 (margem 75%).
 */
import { montarPermissoes, type Permissoes } from "@/lib/permissoes";
import type { ContextoIA } from "@/lib/ia/base";
import { AGORA, PESSOAS, dia, hora } from "./semente";

export type QuemPergunta = "dono" | "financeiro" | "atendimento" | "vendedor" | "tecnico";

/** Perfis personalizados, como a empresa monta na tela de Perfis: quem atende não vê dinheiro; quem vende vê a venda */
const ATENDIMENTO: Permissoes = montarPermissoes({
  painel: ["visualizar"], ordens: ["visualizar", "criar", "editar", "conferirMateriais"], clientes: ["visualizar", "criar", "editar"], equipamentos: ["visualizar"],
  calendario: ["visualizar"], contratos: ["visualizar"], pmoc: ["visualizar"], retornos: ["visualizar"], veiculos: ["visualizar"], estoque: ["visualizar", "separar"], compras: ["visualizar"],
});
const VENDEDOR: Permissoes = montarPermissoes({
  painel: ["visualizar"], clientes: ["visualizar", "criar", "editar"], orcamentos: ["visualizar", "criar", "editar"], contratos: ["visualizar"], retornos: ["visualizar"], estoque: ["visualizar"],
});

export const GENTE: Record<QuemPergunta, { usuarioId: string; role: string; permissoes: Permissoes; nome: string }> = {
  dono: PESSOAS.dono,
  financeiro: PESSOAS.financeiro,
  atendimento: { usuarioId: "u-atd", role: "OPERADOR", permissoes: ATENDIMENTO, nome: "Aline Nunes" },
  vendedor: { usuarioId: "u-ven", role: "OPERADOR", permissoes: VENDEDOR, nome: "Vera Lopes" },
  tecnico: PESSOAS.tecnico,
};

export const ctxDaPessoa = (q: QuemPergunta, empresaId = "e1"): ContextoIA => ({
  empresaId, usuarioId: GENTE[q].usuarioId, permissoes: GENTE[q].permissoes, role: GENTE[q].role, agora: AGORA, desligados: new Set<string>(),
});

export async function semearCem(prisma: any) {
  await prisma.usuario.createMany({ data: [
    { id: "u-atd", empresaId: "e1", nome: "Aline Nunes", email: "aline@gelobom.exemplo", senha: "x", role: "OPERADOR" },
    { id: "u-ven", empresaId: "e1", nome: "Vera Lopes", email: "vera@gelobom.exemplo", senha: "x", role: "OPERADOR" },
  ] });
  // Sem endereço na unidade: vale o do cliente, como no cartão do app
  await prisma.cliente.update({ where: { id: "c6" }, data: { endereco: "Rua das Palmeiras", numero: "120", bairro: "Centro", cidade: "Senador Canedo", estado: "GO" } });
  await prisma.contaBancaria.update({ where: { id: "b1" }, data: { saldoInicial: 12000, saldoInicialEm: dia("2026-11-30") } });
  await prisma.contaBancaria.update({ where: { id: "b2" }, data: { saldoInicial: 5000, saldoInicialEm: dia("2026-11-30") } });
  await prisma.contaBancaria.update({ where: { id: "bx" }, data: { saldoInicial: 77777, saldoInicialEm: dia("2026-11-30") } });

  // As linhas da DRE; a venda do restaurante foi em 05/12; e dois contratos com receita e custo no ano
  await prisma.categoriaFinanceira.update({ where: { id: "k-rec" }, data: { linhaDre: "RECEITA_BRUTA" } });
  await prisma.categoriaFinanceira.update({ where: { id: "k-pecas" }, data: { linhaDre: "CUSTOS" } });
  await prisma.contaReceber.update({ where: { id: "r6" }, data: { dataCompetencia: dia("2026-12-05") } });
  await prisma.contaReceber.update({ where: { id: "r1" }, data: { contratoId: "k1", categoriaId: "k-rec" } });
  await prisma.contaReceber.update({ where: { id: "r5" }, data: { contratoId: "k2" } });
  await prisma.ordemServico.update({ where: { id: "o101" }, data: { contratoId: "k1" } });
  await prisma.ordemServico.update({ where: { id: "o105" }, data: { contratoId: "k2" } });
  const despesa = (id: string, osId: string, valor: number, quando: string) => ({ id, empresaId: "e1", tecnicoId: "t2", usuarioId: "u-tec", ordemServicoId: osId, categoria: "MATERIAL", valor, data: dia(quando), pagamento: "EMPRESA", descricao: "Peça comprada no caminho", clientId: `cl-${id}`, status: "APROVADA" });
  await prisma.despesaCampo.createMany({ data: [despesa("dc21", "o101", 320, "2026-11-05"), despesa("dc22", "o105", 300, "2026-12-10")] });

  // A OS-107 conferida (pronta para faturar) e a OS-117 concluída com material a conferir
  await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { conferenciaDesde: dia("2026-12-01") } });
  await prisma.ordemServico.update({ where: { id: "o107" }, data: { materiaisConferidosEm: hora("2026-12-12T09:00") } });
  await prisma.ordemServico.create({ data: { id: "o117", empresaId: "e1", numero: "OS-117", clienteId: "c2", unidadeId: "un2", criadoPorId: "u-dono", descricao: "Troca do contator da câmara", status: "CONCLUIDA", dataConclusao: hora("2026-12-14T15:00") } });
  await prisma.atividadeOs.create({ data: { id: "a117", empresaId: "e1", ordemServicoId: "o117", tecnicoId: "t3", dataAgendada: hora("2026-12-14T13:00"), concluidaEm: hora("2026-12-14T15:00"), status: "CONCLUIDA", titulo: "Corretiva" } });
  await prisma.atividadeMaterial.create({ data: { id: "m17", empresaId: "e1", ordemServicoId: "o117", atividadeId: "a117", descricao: "Contator 25 A", unidade: "un", quantidade: 1, clientId: "m-17" } });

  // O Desempenho ligado, com três pessoas medidas
  await prisma.desempenhoConfig.create({ data: { empresaId: "e1" } });
  await prisma.desempenhoPerfil.create({ data: { id: "dp1", empresaId: "e1", nome: "Técnicos" } });
  await prisma.desempenhoRegra.create({ data: { empresaId: "e1", perfilId: "dp1", vigenteDesde: "2026-01", pesoPrazo: 100, pesoRelatorio: 0, pesoAvaliacao: 0, exigirFotoAntesDepois: false, metaMinima: 70, faixas: [{ nome: "Ouro", minimo: 90, valor: 300 }] } });
  await prisma.desempenhoParticipante.createMany({ data: [{ empresaId: "e1", tecnicoId: "t1", perfilId: "dp1" }, { empresaId: "e1", tecnicoId: "t2", perfilId: "dp1" }, { empresaId: "e1", tecnicoId: "t3", perfilId: "dp1" }] });

  // O almoxarifado que a tela de Estoque cria na primeira vez
  await prisma.localEstoque.create({ data: { empresaId: "e1", nome: "Almoxarifado", principal: true, padrao: true } });

  // Obras: duas do hospital com nome parecido (bloco B e bloco C) e uma do Bom Preço
  await prisma.projeto.createMany({ data: [
    { id: "ob1", empresaId: "e1", numero: "OBR-001", titulo: "Climatização do bloco B", clienteId: "c1", unidadeId: "un1", valorFechado: 48000, dataInicio: dia("2026-10-01"), situacao: "EM_EXECUCAO" },
    { id: "ob2", empresaId: "e1", numero: "OBR-002", titulo: "Climatização do bloco C", clienteId: "c1", unidadeId: "un1", valorFechado: 31000, dataInicio: dia("2026-12-01"), situacao: "EM_ORCAMENTO" },
    { id: "ob3", empresaId: "e1", numero: "OBR-003", titulo: "Troca dos dutos da loja", clienteId: "c6", unidadeId: "un6", valorFechado: 22500, dataInicio: dia("2026-11-15"), situacao: "EM_EXECUCAO" },
    { id: "obx", empresaId: "e2", numero: "OBR-001", titulo: "Climatização do bloco B SIGILOSO", clienteId: "cx", valorFechado: 77777, dataInicio: dia("2026-10-01"), situacao: "EM_EXECUCAO" },
  ] });
  await prisma.projetoCapitulo.createMany({ data: [
    { id: "cap1", empresaId: "e1", projetoId: "ob1", planilha: "CONTRATO", ordem: 1, nome: "Instalação" },
    { id: "cap2", empresaId: "e1", projetoId: "ob1", planilha: "CUSTO", ordem: 1, nome: "Material", grupo: "MATERIAL" },
    { id: "cap3", empresaId: "e1", projetoId: "ob1", planilha: "CUSTO", ordem: 2, nome: "Terceiros", grupo: "TERCEIROS" },
  ] });
  await prisma.projetoItem.createMany({ data: [
    { id: "pi1", empresaId: "e1", projetoId: "ob1", capituloId: "cap1", planilha: "CONTRATO", ordem: 1, descricao: "Climatização completa", quantidade: 1, valorUnitario: 48000 },
    { id: "pi2", empresaId: "e1", projetoId: "ob1", capituloId: "cap2", planilha: "CUSTO", ordem: 1, descricao: "Equipamentos e tubulação", quantidade: 1, valorUnitario: 30000 },
    { id: "pi3", empresaId: "e1", projetoId: "ob1", capituloId: "cap3", planilha: "CUSTO", ordem: 1, descricao: "Obra civil", quantidade: 1, valorUnitario: 6500 },
  ] });
  await prisma.contaReceber.createMany({ data: [
    { id: "r20", empresaId: "e1", clienteId: "c1", numero: "CR-r20", descricao: "Primeira parcela da obra do bloco B", valor: 24000, status: "RECEBIDO", valorRecebido: 24000, dataVencimento: dia("2026-11-20"), dataCompetencia: dia("2026-11-10"), dataRecebimento: dia("2026-11-20"), projetoId: "ob1", categoriaId: "k-rec" },
  ] });
  await prisma.contaReceberRecebimento.create({ data: { id: "rc20", empresaId: "e1", contaReceberId: "r20", valor: 24000, data: dia("2026-11-20"), formaPagamento: "PIX", contaBancariaId: "b1", origem: "MANUAL" } });
  const obra = (id: string, fornecedor: string, valor: number, venc: string) => ({
    id, empresaId: "e1", numero: `CP-${id}`, fornecedor, descricao: "Material da obra do bloco B", valorTotal: valor, valorPago: valor, saldoRestante: 0, status: "PAGO_TOTAL",
    dataVencimento: dia(venc), dataCompetencia: dia(venc), projetoId: "ob1", categoriaId: "k-pecas", contaBancariaId: "b1",
  });
  await prisma.contaPagar.createMany({ data: [obra("p20", "Refrigeração Polar Peças", 9800, "2026-11-12"), obra("p21", "Frigelar", 3150.5, "2026-11-25")] });
  await prisma.pagamentoContaPagar.createMany({ data: [
    { id: "pg20", contaPagarId: "p20", valor: 9800, dataPagamento: dia("2026-11-12"), formaPagamento: "PIX", contaBancariaId: "b1" },
    { id: "pg21", contaPagarId: "p21", valor: 3150.5, dataPagamento: dia("2026-11-25"), formaPagamento: "PIX", contaBancariaId: "b1" },
  ] });

  // O chiller do hospital: a limpeza e, depois dela, uma corretiva
  await prisma.equipamento.create({ data: { id: "eq7", empresaId: "e1", unidadeId: "un1", tipo: "CHILLER", marca: "Carrier", modelo: "30RB 60TR", nome: "Chiller da cobertura", numeroSerie: "CAR-60-778", setor: "Cobertura" } });
  const os = (id: string, numero: string, descricao: string, fim: string) => ({ id, empresaId: "e1", numero, clienteId: "c1", unidadeId: "un1", criadoPorId: "u-dono", descricao, status: "CONCLUIDA", dataConclusao: hora(`${fim}T16:00`), equipamentoId: "eq7" });
  await prisma.ordemServico.createMany({ data: [os("o115", "OS-115", "Limpeza do condensador do chiller", "2026-09-22"), os("o116", "OS-116", "Corretiva: chiller desarmando", "2026-11-12")] });
  const at = (id: string, osId: string, quando: string, titulo: string, resumo: string) => ({ id, empresaId: "e1", ordemServicoId: osId, tecnicoId: "t1", dataAgendada: hora(`${quando}T08:00`), concluidaEm: hora(`${quando}T16:00`), status: "CONCLUIDA", titulo, resumo });
  await prisma.atividadeOs.createMany({ data: [
    at("a115", "o115", "2026-09-22", "Limpeza do chiller", "Limpeza química do condensador e troca do filtro secador"),
    at("a116", "o116", "2026-11-12", "Corretiva", "Trocado o pressostato de alta"),
  ] });
  await prisma.atividadeEquipamento.createMany({ data: [{ atividadeId: "a115", equipamentoId: "eq7" }, { atividadeId: "a116", equipamentoId: "eq7" }] });

  // O material das visitas de quarta (OS-105) e de quinta (OS-106)
  await prisma.produto.createMany({ data: [
    { id: "pd5", empresaId: "e1", codigo: 15, nome: "Filtro G4 60x60", saldo: 2, estoqueMinimo: 10, unidade: "un" },
    { id: "pd6", empresaId: "e1", codigo: 16, nome: "Correia A-42", saldo: 0, estoqueMinimo: 3, unidade: "un" },
    { id: "pd7", empresaId: "e1", codigo: 17, nome: "Rolamento 6205", saldo: 8, estoqueMinimo: 2, unidade: "un" },
  ] });
  await prisma.osItemOrcamento.createMany({ data: [
    { id: "it20", ordemServicoId: "o105", descricao: "Troca de filtros", quantidade: 1, valorUnitario: 420, valorTotal: 420, ordem: 1 },
    { id: "it21", ordemServicoId: "o106", descricao: "Revisão do self", quantidade: 1, valorUnitario: 690, valorTotal: 690, ordem: 1 },
  ] });
  const mat = (id: string, osId: string, osItemId: string, produtoId: string, descricao: string, quantidade: number) =>
    ({ id, ordemServicoId: osId, osItemId, produtoId, descricao, unidade: "un", comportamento: "INCLUSO_NO_SERVICO", quantidade, quantidadePadrao: quantidade, valorVendaUnit: 0 });
  await prisma.osMaterial.createMany({ data: [
    mat("om1", "o105", "it20", "pd5", "Filtro G4 60x60", 6), mat("om2", "o105", "it20", "pd6", "Correia A-42", 1),
    mat("om3", "o106", "it21", "pd6", "Correia A-42", 2), mat("om4", "o106", "it21", "pd7", "Rolamento 6205", 1),
  ] });

  // As vendas da Vera: um aprovado e um enviado (os outros orçamentos são do Marcos)
  const orc = (id: string, codigo: string, clienteId: string, unidadeId: string, nome: string, status: string, valor: number, extra = {}) => prisma.orcamento.create({ data: {
    id, codigo, nome, clienteId, unidadeId, status, empresaId: "e1", criadoPorId: "u-ven", vendedorId: "u-ven", totalServicos: valor, totalGeral: valor, tokenPublico: `tok-${id}`, criadoEm: hora("2026-12-03T09:00"),
    servicos: { create: [{ id: `sv-${id}`, descricao: nome, quantidade: 1, valorUnitario: valor, valorTotal: valor }] }, ...extra,
  } });
  await orc("or206", "ORC-206", "c7", "un7", "Dois splits para o consultório", "APROVADO", 3400, { enviadoEm: hora("2026-12-03T10:00"), assinadoEm: hora("2026-12-09T10:00"), assinadoPor: "Dra. Helena" });
  await orc("or207", "ORC-207", "c8", "un8", "Plano de limpeza do salão", "ENVIADO", 2600, { enviadoEm: hora("2026-12-11T10:00"), validadeEm: dia("2026-12-28") });
  // A venda do ORC-206 virou conta: é a venda da vendedora no mês
  await prisma.medicao.create({ data: {
    id: "med6", empresaId: "e1", clienteId: "c7", numero: "MED-2026-0013", tipo: "ADICIONAL", status: "PC_RECEBIDO", valorTotal: 3400, valorLiquido: 3400, tokenPublico: "tok-med6", dataEnvio: hora("2026-12-09T10:00"), criadoEm: hora("2026-12-09T09:00"),
    itens: { create: [{ tipo: "SERVICO", orcamentoId: "or206", descricao: "Dois splits para o consultório", quantidade: 1, valorUnitario: 3400, valorTotal: 3400, ordem: 0 }] },
  } });
  await prisma.contaReceber.create({ data: { id: "r21", empresaId: "e1", clienteId: "c7", numero: "CR-r21", descricao: "Dois splits para o consultório", valor: 3400, status: "A_RECEBER", dataVencimento: dia("2027-01-09"), dataCompetencia: dia("2026-12-09"), orcamentoId: "or206", medicaoId: "med6", categoriaId: "k-rec" } });
  await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { comissaoQuando: "EMISSAO" } });
  await prisma.comissaoRegra.create({ data: { id: "cmr1", empresaId: "e1", quemTipo: "PESSOA", usuarioId: "u-ven", sobreTipo: "SERVICOS", base: "VENDA", valor: 5 } });
  await prisma.comissao.create({ data: {
    id: "cm1", empresaId: "e1", orcamentoId: "or206", usuarioId: "u-ven", beneficiarioNome: "Vera Lopes", itemTipo: "SERVICO", itemId: "sv-or206", descricao: "Dois splits para o consultório", quantidade: 1,
    regraId: "cmr1", regraDescricao: "5% da venda", base: "VENDA", baseValor: 3400, taxa: 5, valor: 170, quando: "EMISSAO",
    lancamentos: { create: [{ id: "cml1", empresaId: "e1", usuarioId: "u-ven", tipo: "LIBERACAO", valor: 170, data: dia("2026-12-09"), motivo: "Venda emitida" }] },
  } });

  // Compras, retornos, frota, serviços, contrato vencido e notas
  await prisma.pedidoCompraInterno.create({ data: {
    id: "pc1", empresaId: "e1", numero: "PC-031", solicitanteId: "u-dono", status: "COMPRADO", fornecedorId: "f4", prazoNecessario: dia("2026-12-18"), criadoEm: hora("2026-12-10T09:00"),
    itens: { create: [{ id: "pci1", produtoId: "pd6", descricao: "Correia A-42", quantidade: 10, valorEstimado: 32.5, valorReal: 32.5 }] },
  } });
  await prisma.pedidoCompraInterno.create({ data: {
    id: "pc2", empresaId: "e1", numero: "PC-032", solicitanteId: "u-dono", status: "SOLICITADO", criadoEm: hora("2026-12-14T09:00"),
    itens: { create: [{ id: "pci2", produtoId: "pd5", descricao: "Filtro G4 60x60", quantidade: 20, valorEstimado: 18 }] },
  } });
  await prisma.pedidoCompraInterno.create({ data: { id: "pcx", empresaId: "e2", numero: "PC-SIGILOSO", solicitanteId: "u-e2", status: "COMPRADO", itens: { create: [{ descricao: "SIGILOSO", quantidade: 1, valorReal: 77777 }] } } });
  await prisma.retornoProgramado.createMany({ data: [
    { id: "rt1", empresaId: "e1", clienteId: "c8", unidadeId: "un8", tipoOsId: "tp1", dataPrevista: dia("2027-01-05"), valorEstimado: 380, criadoPorNome: "Marcos Prado" },
    { id: "rt2", empresaId: "e1", clienteId: "c7", unidadeId: "un7", tipoOsId: "tp1", dataPrevista: dia("2027-02-20"), valorEstimado: 290, criadoPorNome: "Marcos Prado" },
    { id: "rtx", empresaId: "e2", clienteId: "cx", unidadeId: "unx", dataPrevista: dia("2027-01-05"), valorEstimado: 77777, criadoPorNome: "Beto" },
  ] });
  await prisma.veiculo.create({ data: { id: "v1", empresaId: "e1", placa: "ABC1D23", modelo: "Fiorino", quilometragemAtual: 81200, documentos: { create: [{ id: "vd1", tipo: "OUTRO", nome: "Licenciamento", dataVencimento: dia("2026-12-20") }] } } });
  await prisma.veiculo.create({ data: { id: "v2", empresaId: "e1", placa: "EFG4H56", modelo: "Saveiro", quilometragemAtual: 60500, proximaRevisaoKm: 60000 } });
  await prisma.veiculo.create({ data: { id: "vx", empresaId: "e2", placa: "SIG1L00", modelo: "SIGILOSO", proximaRevisaoData: dia("2026-12-01") } });
  await prisma.servico.createMany({ data: [
    { id: "s-limp", empresaId: "e1", codigo: "101", nome: "Limpeza de split até 12.000 BTU", valorPadrao: 180 },
    { id: "s-inst", empresaId: "e1", codigo: "102", nome: "Instalação de split 12.000 BTU", valorPadrao: 650 },
    { id: "s-limpx", empresaId: "e2", codigo: "101", nome: "Limpeza de split SIGILOSO", valorPadrao: 77777 },
  ] });
  await prisma.contrato.create({ data: { id: "k5", empresaId: "e1", clienteId: "c4", numero: "CT-005", tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", dataInicio: dia("2025-12-01"), dataFim: dia("2026-11-30"), valorMensal: 860 } });
  const nota = (id: string, clienteId: string, nome: string, valor: number, status: string, extra = {}) => ({
    id, empresaId: "e1", clienteId, origem: "AVULSA", ambiente: "HOMOLOGACAO", status, grupo: "14.01", valorServicos: valor, discriminacao: "Manutenção de ar-condicionado", tomadorCpfCnpj: "11222333000181", tomadorNome: nome, criadoEm: hora("2026-12-09T10:00"), ...extra,
  });
  await prisma.notaFiscal.createMany({ data: [
    nota("nf1", "c1", "Hospital Santa Clara", 3200, "CONCLUIDO", { numero: "1045", autorizadaEm: hora("2026-12-09T10:05") }),
    nota("nf2", "c8", "Restaurante Sabor da Terra", 980, "REJEITADO", { motivo: "Endereço do tomador incompleto" }),
    nota("nfx", "cx", "SIGILOSO", 77777, "CONCLUIDO", { empresaId: "e2", numero: "77777" }),
  ] });

  // O que o banco datou com o relógio de verdade volta para o dezembro da prova: o teste vale em qualquer mês
  await prisma.$executeRawUnsafe("UPDATE orcamentos SET data_orcamento = criado_em::date");
  await prisma.$executeRawUnsafe("UPDATE ordens_servico SET criado_em = COALESCE(data_conclusao - interval '1 day', timestamp '2026-12-08 12:00') WHERE criado_em > timestamp '2026-12-16'");
}
