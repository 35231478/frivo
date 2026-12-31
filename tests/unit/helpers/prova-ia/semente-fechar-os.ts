/**
 * A prova de "Fechar a OS falando": a empresa fictícia com clientes, produtos, banco, nota em teste e e-mail, e as OS
 * que cada prova cria. "Agora" é terça-feira, 15/12/2026, 10:00 em Brasília. A e2 é a outra empresa: tudo SIGILOSO.
 */
import { AGORA, dia, hora } from "./semente";

export { AGORA };

export async function semearFecharOs(prisma: any, o: { chaveEmail: string }) {
  for (const e of ["e1", "e2"]) {
    await prisma.empresa.create({ data: { id: e, nome: e === "e1" ? "Gelo Bom Climatização" : "Frio Norte SIGILOSO", cnpj: e === "e1" ? "12345678000190" : "98765432000110", email: `${e}@empresa.exemplo` } });
    await prisma.usuario.create({ data: { id: `u-${e}`, empresaId: e, nome: "Gestão", email: `gestao-${e}@empresa.exemplo`, senha: "x", role: "ADMIN" } });
    await prisma.empresaModulo.create({ data: { empresaId: e, modulo: "frivoIa", ativo: true } });
  }
  await prisma.configuracao.create({ data: { empresaId: "e1", faturarEsperaConferencia: false } });
  await prisma.tecnico.createMany({ data: [
    { id: "t-rafael", empresaId: "e1", nome: "Rafael Lima", cpf: "1", telefone: "1", email: "rafael@gelobom.exemplo" },
    { id: "t-ana", empresaId: "e1", nome: "Ana Costa", cpf: "2", telefone: "2", email: "ana@gelobom.exemplo" },
  ] });
  // A corretiva não pede nada para concluir; a preventiva pede equipamento, foto de antes e de depois
  await prisma.tipoOs.create({ data: { id: "to-cor", empresaId: "e1", nome: "Corretiva", exigeEquipamento: false, fotosAntesMinimo: 0, fotosDepoisMinimo: 0 } });
  await prisma.tipoOs.create({ data: { id: "to-pre", empresaId: "e1", nome: "Preventiva" } });

  const endereco = { cep: "75250-000", endereco: "Av. Goiás", numero: "100", bairro: "Centro", cidade: "Senador Canedo", estado: "GO" };
  const cliente = (id: string, nome: string, nomeFantasia: string | null, cpfCnpj: string, extra: Record<string, unknown> = {}) =>
    prisma.cliente.create({ data: { id, empresaId: "e1", nome, nomeFantasia, cpfCnpj, ...extra, unidades: { create: [{ id: `un-${id}`, empresaId: "e1", nome: "Sede" }] } } });
  await cliente("c-hsc", "Hospital Santa Clara Ltda", "Santa Clara", "11222333000181", { ...endereco, emailReceberBoletos: true, emailsFaturamento: ["financeiro@santaclara.exemplo"] });
  await cliente("c-pao", "Padaria Pão Quente", null, "22333444000181");
  await cliente("c-esc", "Escola Horizonte", null, "55666777000181", { ...endereco, emailsFaturamento: ["nf@horizonte.exemplo"] });
  await cliente("c-bp1", "Mercado Bom Preço", null, "66777888000181");
  await cliente("c-bp2", "Mercado Bom Preço Filial", null, "77888999000181");
  await prisma.cliente.create({ data: { id: "x-hsc", empresaId: "e2", nome: "Santa Clara SIGILOSO", cpfCnpj: "99999999000191", unidades: { create: [{ id: "x-un", empresaId: "e2", nome: "SIGILOSO" }] } } });
  await prisma.contatoCliente.createMany({ data: [
    { id: "k-jorge", empresaId: "e1", clienteId: "c-hsc", nome: "Jorge Lima", email: "manutencao@santaclara.exemplo" },
    { id: "k-paula", empresaId: "e1", clienteId: "c-hsc", nome: "Paula Reis", email: "diretoria@santaclara.exemplo" },
    { id: "k-rita", empresaId: "e1", clienteId: "c-esc", nome: "Rita Alves", whatsapp: "(11) 94444-3333" },
  ] });
  await prisma.comunicacaoPreferencia.createMany({ data: [
    { empresaId: "e1", clienteId: "c-hsc", contatoId: "k-jorge", tipo: "ORDENS", canal: "EMAIL" },
    { empresaId: "e1", clienteId: "c-hsc", contatoId: "k-paula", tipo: "ORDENS", canal: "EMAIL" },
    { empresaId: "e1", clienteId: "c-esc", contatoId: "k-rita", tipo: "ORDENS", canal: "WHATSAPP" },
  ] });

  await prisma.produto.createMany({ data: [
    { id: "p-tubo", empresaId: "e1", codigo: 1, nome: "Tubo de cobre 1/4", unidade: "m", saldo: 50, valorPadrao: 32.5 },
    { id: "p-gas", empresaId: "e1", codigo: 2, nome: "Fluido refrigerante R-410A", unidade: "kg", saldo: 11.3, valorPadrao: 180 },
    { id: "p-cap35", empresaId: "e1", codigo: 3, nome: "Capacitor 35 µF 440 V", unidade: "un", saldo: 4, valorPadrao: 45 },
    { id: "p-cap45", empresaId: "e1", codigo: 4, nome: "Capacitor 45 µF 440 V", unidade: "un", saldo: 9, valorPadrao: 48 },
    { id: "p-fita", empresaId: "e1", codigo: 5, nome: "Fita isolante", unidade: "un", saldo: 0, controlaEstoque: false, valorPadrao: 8 },
    { id: "p-x", empresaId: "e2", codigo: 1, nome: "Tubo de cobre SIGILOSO", unidade: "m", saldo: 999, valorPadrao: 77777 },
  ] });

  await prisma.contaBancaria.createMany({ data: [
    { id: "b1", empresaId: "e1", nome: "Banco Inter", tipo: "CORRENTE", padrao: true }, { id: "b2", empresaId: "e1", nome: "Itaú", tipo: "CORRENTE" },
    { id: "b-velha", empresaId: "e1", nome: "Conta encerrada", tipo: "CORRENTE", ativo: false }, { id: "b-x", empresaId: "e2", nome: "Conta SIGILOSO", tipo: "CORRENTE" },
  ] });
  await prisma.categoriaFinanceira.createMany({ data: [
    { id: "k-serv", empresaId: "e1", nome: "Prestação de serviços", tipo: "RECEITA" }, { id: "k-pmoc", empresaId: "e1", nome: "Contratos de manutenção", tipo: "RECEITA" },
    { id: "k-aluguel", empresaId: "e1", nome: "Aluguel", tipo: "DESPESA" }, { id: "k-x", empresaId: "e2", nome: "Receita SIGILOSO", tipo: "RECEITA" },
  ] });
  await prisma.categoriaPadrao.create({ data: { empresaId: "e1", operacao: "MEDICAO", categoriaId: "k-serv" } });
  await prisma.empresaFiscal.create({ data: {
    empresaId: "e1", regimeTributario: "SIMPLES_NACIONAL", ambiente: "HOMOLOGACAO", status: "ATIVO", emitenteCnpj: "12345678000190", emitenteAmbiente: "HOMOLOGACAO",
    codigoMunicipio: "5220454", municipioNome: "Senador Canedo", municipioUf: "GO", certificadoValidoAte: dia("2027-06-30"),
  } });
  await prisma.servico.create({ data: { id: "s-man", empresaId: "e1", nome: "Manutenção corretiva", codigoLc116: "14.01", codigoMunicipal: "140101", aliquotaISS: 5 } });
  await prisma.emailConfig.create({ data: { empresaId: "e1", ativo: true, apiKey: o.chaveEmail, remetente: "contato@gelobom.exemplo" } });
}

export interface NovaOs {
  id: string; cliente?: string; descricao?: string; tipo?: string; tecnico?: string;
  /** O dia e a hora de cada visita (sem dizer, uma, hoje às 08:00) */
  visitas?: string[];
  valor?: number;
  /** O material que o orçamento já pôs na OS: produto → quantidade prevista */
  materiais?: Record<string, number>;
  dados?: Record<string, unknown>;
}
/** Uma OS em andamento, com um serviço a cobrar */
export async function novaOs(prisma: any, o: NovaOs) {
  const cliente = o.cliente ?? "c-hsc";
  await prisma.ordemServico.create({ data: {
    id: o.id, empresaId: "e1", numero: o.id.toUpperCase(), clienteId: cliente, unidadeId: `un-${cliente}`, criadoPorId: "u-e1", descricao: o.descricao ?? "Split sem gelar", status: "EM_ANDAMENTO", tipoOsId: o.tipo ?? "to-cor", ...o.dados,
    atividades: { create: (o.visitas ?? ["2026-12-15T08:00"]).map((v, i) => ({ id: `${o.id}-v${i + 1}`, empresaId: "e1", titulo: o.descricao ?? "Split sem gelar", tipoOsId: o.tipo ?? "to-cor", tecnicoId: o.tecnico ?? "t-rafael", dataAgendada: hora(v), status: "AGENDADA" })) },
  } });
  const valor = o.valor ?? 350;
  if (valor) await prisma.osItemOrcamento.create({ data: { id: `${o.id}-s`, ordemServicoId: o.id, tipo: "SERVICO", servicoId: "s-man", descricao: "Manutenção corretiva", quantidade: 1, valorUnitario: valor, valorTotal: valor } });
  for (const [k, [produtoId, quantidade]] of Object.entries(o.materiais ?? {}).entries()) {
    const p = await prisma.produto.findUniqueOrThrow({ where: { id: produtoId } });
    const osItemId = `${o.id}-p${k}`;
    await prisma.osItemOrcamento.create({ data: { id: osItemId, ordemServicoId: o.id, tipo: "PRODUTO", produtoId, descricao: p.nome, quantidade, valorUnitario: p.valorPadrao, valorTotal: Number(p.valorPadrao) * quantidade, ordem: k + 1 } });
    await prisma.osMaterial.create({ data: { id: `${o.id}-m${k}`, ordemServicoId: o.id, osItemId, produtoId, descricao: p.nome, unidade: p.unidade, comportamento: "VENDA_A_PARTE", quantidade, valorVendaUnit: p.valorPadrao } });
  }
}
