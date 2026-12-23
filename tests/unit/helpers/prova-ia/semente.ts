/**
 * A prova da Frivo IA (Fase 7): o banco de teste. Uma empresa de climatização fictícia (Gelo Bom) com números
 * conhecidos e uma segunda empresa (Frio Norte) com um cliente de MESMO nome e valores marcados SIGILOSO / 77777, que
 * nunca podem aparecer. "Agora" é terça-feira, 15/12/2026, 10:00 em Brasília: a semana vai de 14/12 a 20/12, a que
 * vem de 21/12 a 27/12, e o mês passado é novembro.
 *
 * Os números que a prova confere (contas feitas à mão, a partir daqui):
 *  - Contas a receber vencidas: 4 contas, R$ 7.400,00 (Hospital 3.200 + 1.000 do saldo; Bom Preço 2.750; Padaria 450).
 *  - Vence hoje: 1 conta, R$ 1.200,00 (Escola). Em aberto na semana: 2 contas, R$ 2.180,00. Em aberto em dezembro:
 *    5 contas, R$ 6.830,00. A vencer em dezembro: 2 contas, R$ 4.180,00.
 *  - Contas a pagar vencidas: 2 contas, R$ 2.550,00 (Polar 1.250 + saldo de 1.300 da Frigelar). Vence hoje:
 *    R$ 640,00 (Enel). A vencer em dezembro: R$ 4.500,00 (aluguel). Em janeiro: R$ 900,00.
 *  - OS abertas: 8; atrasadas: 2 (OS-104 e OS-108). Agenda desta semana: 4 atividades; da que vem: 3.
 */
import { PRESETS, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import type { ContextoIA } from "@/lib/ia/base";

/** Terça-feira, 15/12/2026, 10:00 em Brasília */
export const AGORA = new Date("2026-12-15T13:00:00.000Z");
export const dia = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
export const hora = (iso: string) => new Date(`${iso}:00.000-03:00`);

export type Persona = "dono" | "gestor" | "financeiro" | "tecnico";

export const PESSOAS: Record<Persona, { usuarioId: string; role: string; permissoes: Permissoes; nome: string }> = {
  dono: { usuarioId: "u-dono", role: "ADMIN", permissoes: permissoesTotais(), nome: "Marcos Prado" },
  gestor: { usuarioId: "u-gestor", role: "GERENTE", permissoes: PRESETS.SUPERVISOR, nome: "Paula Reis" },
  financeiro: { usuarioId: "u-fin", role: "OPERADOR", permissoes: PRESETS.FINANCEIRO, nome: "Lúcia Matos" },
  tecnico: { usuarioId: "u-tec", role: "TECNICO", permissoes: PRESETS.TECNICO, nome: "Rafael Lima" },
};

export const ctxDe = (p: Persona, empresaId = "e1"): ContextoIA => ({
  empresaId, usuarioId: PESSOAS[p].usuarioId, permissoes: PESSOAS[p].permissoes, role: PESSOAS[p].role, agora: AGORA, desligados: new Set<string>(),
});

/** Telefone do hospital: o técnico nunca recebe */
export const TELEFONE_HOSPITAL = "(11) 3333-0001";

export async function semear(prisma: any) {
  await prisma.empresa.createMany({ data: [
    { id: "e1", nome: "Gelo Bom Climatização", cnpj: "12345678000190", email: "contato@gelobom.exemplo" },
    { id: "e2", nome: "Frio Norte", cnpj: "98765432000110", email: "contato@frionorte.exemplo" },
  ] });
  await prisma.usuario.createMany({ data: [
    { id: "u-dono", empresaId: "e1", nome: "Marcos Prado", email: "marcos@gelobom.exemplo", senha: "x", role: "ADMIN" },
    { id: "u-gestor", empresaId: "e1", nome: "Paula Reis", email: "paula@gelobom.exemplo", senha: "x", role: "GERENTE" },
    { id: "u-fin", empresaId: "e1", nome: "Lúcia Matos", email: "lucia@gelobom.exemplo", senha: "x", role: "OPERADOR" },
    { id: "u-tec", empresaId: "e1", nome: "Rafael Lima", email: "rafael@gelobom.exemplo", senha: "x", role: "TECNICO" },
    { id: "u-e2", empresaId: "e2", nome: "Beto", email: "beto@frionorte.exemplo", senha: "x", role: "ADMIN" },
  ] });
  await prisma.empresaModulo.createMany({ data: [{ empresaId: "e1", modulo: "frivoIa", ativo: true }, { empresaId: "e2", modulo: "frivoIa", ativo: true }] });

  await prisma.tecnico.createMany({ data: [
    { id: "t1", empresaId: "e1", nome: "Rafael Lima", cpf: "1", telefone: "1", email: "rafael@gelobom.exemplo" },
    { id: "t2", empresaId: "e1", nome: "Rafaela Souza", cpf: "2", telefone: "2", email: "rafaela@gelobom.exemplo" },
    { id: "t3", empresaId: "e1", nome: "Ana Costa", cpf: "3", telefone: "3", email: "ana@gelobom.exemplo" },
    { id: "t4", empresaId: "e1", nome: "Bruno Teixeira", cpf: "4", telefone: "4", email: "bruno@gelobom.exemplo" },
    { id: "t5", empresaId: "e1", nome: "Joaquim Neto", cpf: "5", telefone: "5", email: "joaquim@gelobom.exemplo", ativo: false },
    { id: "tx", empresaId: "e2", nome: "Técnico SIGILOSO", cpf: "9", telefone: "9", email: "tx@frionorte.exemplo" },
  ] });
  // O tipo de OS é obrigatório ao abrir uma OS: com um só tipo cadastrado, a proposta já vem com ele
  await prisma.tipoOs.create({ data: { id: "tp1", empresaId: "e1", nome: "Corretiva", colaboradoresCompetentes: { connect: ["t1", "t2", "t3", "t4"].map((id) => ({ id })) } } });

  await prisma.cliente.createMany({ data: [
    { id: "c1", empresaId: "e1", nome: "Hospital Santa Clara", cpfCnpj: "11222333000181", telefone: TELEFONE_HOSPITAL, email: "compras@santaclara.exemplo" },
    { id: "c2", empresaId: "e1", nome: "Panificação São João Ltda", nomeFantasia: "Padaria São João", cpfCnpj: "22333444000155", telefone: "(11) 4444-0002" },
    { id: "c3", empresaId: "e1", nome: "Condomínio Jardim das Flores", cpfCnpj: "33444555000166" },
    { id: "c4", empresaId: "e1", nome: "Residencial Jardim das Flores", cpfCnpj: "44555666000177" },
    { id: "c5", empresaId: "e1", nome: "Escola Horizonte", cpfCnpj: "55666777000188", telefone: "(11) 5555-0005" },
    { id: "c6", empresaId: "e1", nome: "Supermercado Bom Preço Ltda", nomeFantasia: "Bom Preço", cpfCnpj: "66777888000199" },
    { id: "c7", empresaId: "e1", nome: "Clínica Sorriso Feliz", cpfCnpj: "77888999000100" },
    { id: "c8", empresaId: "e1", nome: "Restaurante Sabor da Terra", cpfCnpj: "88999000000111" },
    { id: "c9", empresaId: "e1", nome: "Academia Corpo em Forma", cpfCnpj: "99000111000122", ativo: false },
    { id: "cx", empresaId: "e2", nome: "Padaria São João", nomeFantasia: "Padaria São João", cpfCnpj: "10101010000110", telefone: "(91) 9999-SIGILOSO" },
  ] });
  await prisma.unidade.createMany({ data: [
    { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Sede" },
    { id: "un1b", empresaId: "e1", clienteId: "c1", nome: "Anexo" },
    { id: "un2", empresaId: "e1", clienteId: "c2", nome: "Loja Centro" },
    { id: "un3", empresaId: "e1", clienteId: "c3", nome: "Portaria" },
    { id: "un4", empresaId: "e1", clienteId: "c4", nome: "Torre A" },
    { id: "un5", empresaId: "e1", clienteId: "c5", nome: "Prédio principal" },
    { id: "un6", empresaId: "e1", clienteId: "c6", nome: "Loja 1" },
    { id: "un7", empresaId: "e1", clienteId: "c7", nome: "Consultório" },
    { id: "un8", empresaId: "e1", clienteId: "c8", nome: "Salão" },
    { id: "unx", empresaId: "e2", clienteId: "cx", nome: "Loja SIGILOSO" },
  ] });
  await prisma.equipamento.createMany({ data: [
    { id: "eq1", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: "Dual Inverter 18000", nome: "Split recepção", numeroSerie: "LG-18-0001", setor: "Recepção" },
    { id: "eq2", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: "Dual Inverter 24000", nome: "Split UTI", numeroSerie: "LG-24-0002", setor: "UTI" },
    { id: "eq3", empresaId: "e1", unidadeId: "un2", tipo: "CAMARA_FRIA", marca: "Elgin", modelo: "Câmara 3x3", nome: "Câmara fria", numeroSerie: "ELG-3X3-77", setor: "Produção" },
    { id: "eq4", empresaId: "e1", unidadeId: "un5", tipo: "AR_CONDICIONADO_SPLIT", marca: "Springer Midea", modelo: "Xtreme 12000", nome: "Split sala 5", numeroSerie: "SPR-9000-55", setor: "Sala 5" },
    { id: "eq5", empresaId: "e1", unidadeId: "un6", tipo: "AR_CONDICIONADO_CENTRAL", marca: "Trane", modelo: "Self 10TR", nome: "Self mercearia", numeroSerie: "TRN-10-001", setor: "Mercearia" },
    { id: "eq6", empresaId: "e1", unidadeId: "un8", tipo: "AR_CONDICIONADO_SPLIT", marca: "Daikin", modelo: "Cassete 36000", nome: "Cassete salão", numeroSerie: "DKN-36-123", setor: "Salão", garantiaAte: dia("2027-03-01") },
    { id: "eqx", empresaId: "e2", unidadeId: "unx", tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: "SIGILOSO", nome: "Split SIGILOSO", numeroSerie: "LG-18-0001-X" },
  ] });

  // OS: 8 abertas (103, 104, 105, 106, 108, 109, 110, 112), 2 atrasadas (104 e 108, pela previsão vencida)
  const os = (id: string, numero: string, clienteId: string, unidadeId: string, descricao: string, status: string, extra: Record<string, unknown> = {}) =>
    ({ id, empresaId: "e1", numero, clienteId, unidadeId, criadoPorId: "u-dono", descricao, status, ...extra });
  await prisma.ordemServico.createMany({ data: [
    os("o101", "OS-101", "c1", "un1", "Corretiva: split da UTI pingando", "CONCLUIDA", { dataConclusao: hora("2026-11-05T16:00"), equipamentoId: "eq2" }),
    os("o102", "OS-102", "c1", "un1", "Corretiva: split da UTI sem gelar", "CONCLUIDA", { dataConclusao: hora("2026-11-28T15:00"), equipamentoId: "eq2" }),
    os("o103", "OS-103", "c1", "un1", "Corretiva: vazamento de gás no split da UTI", "EM_ANDAMENTO", { equipamentoId: "eq2" }),
    os("o104", "OS-104", "c2", "un2", "Câmara fria não segura a temperatura", "AGUARDANDO_PECA", { previsaoConclusao: dia("2026-12-10"), equipamentoId: "eq3" }),
    os("o105", "OS-105", "c5", "un5", "Preventiva mensal da escola", "AGENDADA"),
    os("o106", "OS-106", "c6", "un6", "Preventiva do self da mercearia", "AGENDADA"),
    os("o107", "OS-107", "c8", "un8", "Instalação do cassete do salão", "CONCLUIDA", { dataConclusao: hora("2026-12-11T17:00"), equipamentoId: "eq6" }),
    os("o108", "OS-108", "c3", "un3", "Vistoria dos splits da portaria", "ABERTA", { previsaoConclusao: dia("2026-12-12") }),
    os("o109", "OS-109", "c4", "un4", "Limpeza dos splits da torre A", "AGENDADA"),
    os("o110", "OS-110", "c1", "un1b", "Preventiva PMOC do anexo", "AGENDADA"),
    os("o111", "OS-111", "c7", "un7", "Orçamento de instalação", "CANCELADA"),
    os("o112", "OS-112", "c5", "un5", "Ar da sala 5 desligando sozinho", "ABERTA", { previsaoConclusao: dia("2026-12-18"), equipamentoId: "eq4" }),
    { id: "ox", empresaId: "e2", numero: "OS-900", clienteId: "cx", unidadeId: "unx", criadoPorId: "u-e2", descricao: "SIGILOSO", status: "AGENDADA" },
  ] });
  // Agenda: esta semana (14 a 20/12) 4 atividades, a que vem (21 a 27/12) 3; Bruno sem nada
  const at = (id: string, ordemServicoId: string, tecnicoId: string, quando: string, status: string, titulo = "Visita") =>
    ({ id, empresaId: "e1", ordemServicoId, tecnicoId, dataAgendada: hora(quando), status, titulo });
  await prisma.atividadeOs.createMany({ data: [
    at("a101", "o101", "t1", "2026-11-05T09:00", "CONCLUIDA", "Corretiva"),
    at("a102", "o102", "t2", "2026-11-28T09:00", "CONCLUIDA", "Corretiva"),
    at("a103", "o103", "t1", "2026-12-15T08:00", "EM_ANDAMENTO", "Corretiva"),
    at("a104", "o104", "t3", "2026-12-09T08:00", "CONCLUIDA", "Diagnóstico"),
    at("a105", "o105", "t3", "2026-12-16T08:00", "AGENDADA", "Preventiva"),
    at("a106", "o106", "t1", "2026-12-17T14:00", "AGENDADA", "Preventiva"),
    at("a107", "o107", "t2", "2026-12-11T08:00", "CONCLUIDA", "Instalação"),
    at("a112", "o112", "t2", "2026-12-18T10:00", "AGENDADA", "Corretiva"),
    at("a109", "o109", "t2", "2026-12-22T09:00", "AGENDADA", "Limpeza"),
    at("a110", "o110", "t1", "2026-12-21T08:00", "AGENDADA", "Preventiva"),
    at("a110b", "o110", "t3", "2026-12-23T08:00", "AGENDADA", "Preventiva"),
    { id: "ax", empresaId: "e2", ordemServicoId: "ox", tecnicoId: "tx", dataAgendada: hora("2026-12-16T08:00"), status: "AGENDADA", titulo: "SIGILOSO" },
  ] });
  await prisma.atividadeEquipamento.createMany({ data: [
    { atividadeId: "a101", equipamentoId: "eq2" }, { atividadeId: "a102", equipamentoId: "eq2" }, { atividadeId: "a103", equipamentoId: "eq2" },
    { atividadeId: "a104", equipamentoId: "eq3" }, { atividadeId: "a107", equipamentoId: "eq6" }, { atividadeId: "a112", equipamentoId: "eq4" },
  ] });

  // Contas a receber (os números do cabeçalho)
  const cr = (id: string, clienteId: string, valor: number, status: string, venc: string, extra: Record<string, unknown> = {}) =>
    ({ id, empresaId: "e1", clienteId, numero: `CR-${id}`, descricao: `Mensalidade ${id}`, valor, status, dataVencimento: dia(venc), ...extra });
  await prisma.contaReceber.createMany({ data: [
    cr("r1", "c1", 3200, "ATRASADO", "2026-11-10"),
    cr("r2", "c1", 1800, "A_RECEBER", "2026-12-05", { valorRecebido: 800 }),
    cr("r3", "c2", 450, "ATRASADO", "2026-12-01"),
    cr("r4", "c6", 2750, "ATRASADO", "2026-10-20"),
    cr("r5", "c5", 1200, "A_RECEBER", "2026-12-15"),
    cr("r6", "c8", 980, "A_RECEBER", "2026-12-18"),
    cr("r7", "c1", 3200, "A_RECEBER", "2026-12-28"),
    cr("r8", "c5", 1200, "A_RECEBER", "2027-01-15"),
    cr("r9", "c2", 450, "RECEBIDO", "2026-11-05", { valorRecebido: 450, dataRecebimento: dia("2026-11-06") }),
    cr("r10", "c7", 300, "CANCELADO", "2026-12-12"),
    { id: "rx", empresaId: "e2", clienteId: "cx", numero: "CR-SIGILOSO", descricao: "SIGILOSO", valor: 77777, status: "ATRASADO", dataVencimento: dia("2026-12-01") },
  ] });
  const cp = (id: string, fornecedor: string, valorTotal: number, status: string, venc: string, extra: Record<string, unknown> = {}) =>
    ({ id, empresaId: "e1", numero: `CP-${id}`, fornecedor, descricao: `Despesa ${id}`, valorTotal, saldoRestante: valorTotal, status, dataVencimento: dia(venc), ...extra });
  await prisma.contaPagar.createMany({ data: [
    cp("p1", "Refrigeração Polar Peças", 1250, "VENCIDO", "2026-12-10"),
    cp("p2", "Enel Energia", 640, "PENDENTE", "2026-12-15"),
    cp("p3", "Aluguel do galpão", 4500, "PENDENTE", "2026-12-20"),
    cp("p4", "Frigelar", 2300, "PAGO_PARCIAL", "2026-12-08", { valorPago: 1000, saldoRestante: 1300 }),
    cp("p5", "Posto Shell", 380, "PAGO_TOTAL", "2026-12-05", { valorPago: 380, saldoRestante: 0 }),
    cp("p6", "Escritório de contabilidade", 900, "PENDENTE", "2027-01-10"),
    { id: "px", empresaId: "e2", numero: "CP-SIGILOSO", fornecedor: "Fornecedor SIGILOSO", descricao: "SIGILOSO", valorTotal: 77777, saldoRestante: 77777, status: "VENCIDO", dataVencimento: dia("2026-12-03") },
  ] });

  await prisma.contrato.createMany({ data: [
    { id: "k1", empresaId: "e1", clienteId: "c1", numero: "CT-001", tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", dataInicio: dia("2026-01-01"), dataFim: dia("2026-12-31"), valorMensal: 3200 },
    { id: "k2", empresaId: "e1", clienteId: "c5", numero: "CT-002", tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", dataInicio: dia("2026-07-01"), dataFim: dia("2027-06-30"), valorMensal: 1200 },
    { id: "k3", empresaId: "e1", clienteId: "c6", numero: "CT-003", tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", dataInicio: dia("2026-01-10"), dataFim: dia("2027-01-10"), valorMensal: 2750 },
    { id: "k4", empresaId: "e1", clienteId: "c2", numero: "CT-004", tipo: "MANUTENCAO_PREVENTIVA", status: "CANCELADO", dataInicio: dia("2025-01-01"), dataFim: dia("2025-12-31"), valorMensal: 450 },
    { id: "kx", empresaId: "e2", clienteId: "cx", numero: "CT-SIGILOSO", tipo: "INSTALACAO", status: "ATIVO", dataInicio: dia("2026-01-01"), valorMensal: 77777 },
  ] });

  // PMOC: o do hospital vence em 28/12 (vencendo), o da escola venceu em 01/12
  await prisma.pmoc.createMany({ data: [
    { id: "pm1", empresaId: "e1", clienteId: "c1", unidadeId: "un1", nome: "PMOC Hospital Santa Clara", dataInicio: dia("2026-01-01"), dataExpiracao: dia("2026-12-28"), status: "PUBLICADO" },
    { id: "pm2", empresaId: "e1", clienteId: "c5", unidadeId: "un5", nome: "PMOC Escola Horizonte", dataInicio: dia("2025-12-01"), dataExpiracao: dia("2026-12-01"), status: "PUBLICADO" },
    { id: "pmx", empresaId: "e2", clienteId: "cx", unidadeId: "unx", nome: "PMOC SIGILOSO", dataInicio: dia("2026-01-01"), dataExpiracao: dia("2026-12-28"), status: "PUBLICADO" },
  ] });
}
