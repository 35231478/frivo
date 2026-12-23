/**
 * O que a prova do grupo 2 (OS e agenda) precisa além da semente base: solicitações do cliente, material e despesa de
 * campo a conferir, gente de férias e de folga, uma visita em dupla e um cronograma do PMOC com OS a gerar.
 */
import { dia, hora } from "./semente";

export async function semearOperacao(prisma: any) {
  await prisma.configuracao.create({ data: { empresaId: "e1", conferenciaDesde: dia("2026-12-01") } });
  // O tp1 vem da semente comum (Corretiva, com todos); aqui ele é a preventiva, sem competência marcada
  await prisma.tipoOs.update({ where: { id: "tp1" }, data: { nome: "Preventiva PMOC", colaboradoresCompetentes: { set: [] } } });
  await prisma.tipoOs.create({ data: { id: "tp2", empresaId: "e1", nome: "Corretiva" } });
  // Corretiva: só o Rafael e o Bruno têm a competência
  await prisma.tipoOs.update({ where: { id: "tp2" }, data: { colaboradoresCompetentes: { connect: [{ id: "t1" }, { id: "t4" }] } } });
  await prisma.atividadeOs.update({ where: { id: "a103" }, data: { tipoOsId: "tp2" } });
  // Carla está de férias; Davi não trabalha na quarta (16/12)
  await prisma.tecnico.createMany({ data: [
    { id: "t6", empresaId: "e1", nome: "Carla Dias", cpf: "6", telefone: "6", email: "carla@gelobom.exemplo", statusColaborador: "FERIAS" },
    { id: "t7", empresaId: "e1", nome: "Davi Luz", cpf: "7", telefone: "7", email: "davi@gelobom.exemplo", jornadaEntrada: "08:00", jornadaSaida: "17:00", jornadaDias: ["SEG", "TER", "QUI", "SEX"] },
  ] });
  // OS-109 em dupla: Rafaela (responsável) e Ana
  await prisma.atividadeTecnico.create({ data: { atividadeId: "a109", tecnicoId: "t3" } });
  const pedido = (id: string, numero: string, clienteId: string, unidadeId: string, origem: string, descricao: string, criadoEm: string, extra = {}) =>
    ({ id, empresaId: "e1", numero, clienteId, unidadeId, criadoPorId: "u-dono", origem, status: "AGUARDANDO_ATENDIMENTO", descricao, criadoEm: hora(criadoEm), ...extra });
  await prisma.ordemServico.createMany({ data: [
    pedido("o113", "OS-113", "c7", "un7", "PORTAL_CLIENTE", "Ar da recepção com cheiro forte", "2026-12-15T08:20"),
    pedido("o114", "OS-114", "c8", "un8", "PORTAL_CLIENTE", "Cassete pingando no salão\n\n[Chamado via QR Code] Solicitante: Joana · Telefone: (11) 98888-0000", "2026-12-14T17:40"),
    { ...pedido("oxp", "OS-901", "cx", "unx", "PORTAL_CLIENTE", "SIGILOSO", "2026-12-14T10:00"), empresaId: "e2", criadoPorId: "u-e2" },
  ] });
  await prisma.atividadeMaterial.create({ data: { id: "m1", empresaId: "e1", ordemServicoId: "o107", atividadeId: "a107", descricao: "Tubo de cobre 3/8", unidade: "m", quantidade: 6, clientId: "m-1" } });
  await prisma.despesaCampo.create({ data: { id: "dc1", empresaId: "e1", tecnicoId: "t1", usuarioId: "u-tec", ordemServicoId: "o103", atividadeId: "a103", categoria: "ESTACIONAMENTO", valor: 25, data: dia("2026-12-15"), pagamento: "PROPRIO", clientId: "dc-1" } });
  await prisma.atividadeOs.update({ where: { id: "a102" }, data: { resumo: "Trocado o capacitor e refeita a solda" } });

  // Cronograma mensal no dia 18, até 28/02/2027: 18/12, 18/01 e 18/02
  await prisma.pmoc.create({ data: {
    id: "pm3", empresaId: "e1", clienteId: "c6", unidadeId: "un6", nome: "PMOC Bom Preço", dataInicio: dia("2026-12-01"), dataExpiracao: dia("2027-02-28"), status: "PUBLICADO", tecnicoPadraoId: "t4",
    equipamentos: { create: [{ equipamentoId: "eq5" }] },
    cronograma: { create: [{ id: "cr1", tipoOsId: "tp1", dataInicio: dia("2026-12-01"), intervaloMeses: 1, diaExecucao: 18 }] },
  } });
}
