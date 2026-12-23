/** A prova das tarefas pelo chat, grupo 4: o extrato do banco, a nota, o boleto, o e-mail e o contador (além de semente-financeiro.ts) */
import { PRESETS } from "@/lib/permissoes";

const dia = (k: string) => new Date(`${k}T00:00:00.000Z`);

export async function semearBanco(prisma: any, o: { chaveEmail: string }) {
  await prisma.contaBancaria.create({ data: { id: "b3", empresaId: "e1", nome: "Caixa", tipo: "CAIXA" } });
  await prisma.contaBancaria.update({ where: { id: "b2" }, data: { saldoInicial: 5000, saldoInicialEm: dia("2026-11-30") } });
  await prisma.categoriaFinanceira.create({ data: { id: "k-tar", empresaId: "e1", nome: "Tarifas bancárias", tipo: "DESPESA" } });
  await prisma.contaPagar.create({ data: {
    id: "p8", empresaId: "e1", numero: "CP-p8", fornecedor: "Contador Almeida", descricao: "Honorários do mês", valorTotal: 900, saldoRestante: 900, status: "VENCIDO",
    dataVencimento: dia("2026-12-10"), dataCompetencia: dia("2026-12-01"), categoriaId: "k-pecas", contaBancariaId: "b1", formaPagamento: "PIX",
  } });

  // O extrato da conta Inter: três pendentes e uma já conciliada (o Posto Shell de 05/12)
  await prisma.extratoImportacao.createMany({ data: [
    { id: "xi", empresaId: "e1", contaBancariaId: "b1", arquivoNome: "inter.ofx", periodoInicio: dia("2026-12-01"), periodoFim: dia("2026-12-14"), itensNovos: 4, criadoEm: new Date("2026-12-14T12:00:00Z") },
    { id: "xix", empresaId: "e2", contaBancariaId: "bx", arquivoNome: "SIGILOSO.ofx", itensNovos: 1 },
  ] });
  const linha = (id: string, data: string, valor: number, descricao: string, extra: Record<string, unknown> = {}) =>
    ({ id, empresaId: "e1", contaBancariaId: "b1", importacaoId: "xi", data: dia(data), valor, descricao, idBanco: id, ...extra });
  await prisma.extratoItem.createMany({ data: [
    linha("x1250", "2026-12-11", -1250, "PIX ENVIADO POLAR PECAS"),
    linha("x35", "2026-12-10", -35, "TARIFA PACOTE DE SERVICOS"),
    linha("x1200", "2026-12-14", 1200, "PIX RECEBIDO ESCOLA HORIZONTE"),
    linha("x380", "2026-12-05", -380, "COMPRA POSTO SHELL", { situacao: "CONCILIADO" }),
    { ...linha("xx", "2026-12-11", -1250, "SIGILOSO"), empresaId: "e2", contaBancariaId: "bx", importacaoId: "xix" },
  ] });
  await prisma.conciliacao.create({ data: { empresaId: "e1", extratoItemId: "x380", pagamentoId: "pg5" } });

  // O hospital com o cadastro completo (boleto) e a escola com a fatura do mês (nota)
  await prisma.cliente.update({ where: { id: "c1" }, data: { cep: "01310-100", endereco: "Av. Paulista", numero: "500", bairro: "Bela Vista", cidade: "São Paulo", estado: "SP", emailReceberBoletos: true, emailsFaturamento: ["financeiro@santaclara.exemplo"] } });
  await prisma.cliente.update({ where: { id: "c5" }, data: { cpfCnpj: "55666777000181", cep: "75250-000", endereco: "Av. Goiás", numero: "100", bairro: "Centro", cidade: "Senador Canedo", estado: "GO", emailsFaturamento: ["nf@horizonte.exemplo"] } });
  await prisma.empresaFiscal.create({ data: {
    empresaId: "e1", regimeTributario: "SIMPLES_NACIONAL", ambiente: "HOMOLOGACAO", status: "ATIVO", emitenteCnpj: "12345678000190", emitenteAmbiente: "HOMOLOGACAO",
    codigoMunicipio: "5220454", municipioNome: "Senador Canedo", municipioUf: "GO", certificadoValidoAte: dia("2027-06-30"),
  } });
  await prisma.servico.create({ data: { id: "s-man", empresaId: "e1", nome: "Manutenção preventiva", codigoLc116: "14.01", codigoMunicipal: "140101", aliquotaISS: 5 } });
  await prisma.medicao.create({ data: {
    id: "med5", empresaId: "e1", clienteId: "c5", numero: "MED-2026-0012", tipo: "ADICIONAL", status: "PC_RECEBIDO", valorTotal: 1200, valorLiquido: 1200, tokenPublico: "tok-med5",
    itens: { create: [{ tipo: "SERVICO", servicoId: "s-man", descricao: "Manutenção preventiva de dezembro", quantidade: 1, valorUnitario: 1200, valorTotal: 1200, ordem: 0 }] },
  } });
  await prisma.contaReceber.update({ where: { id: "r5" }, data: { medicaoId: "med5", contaBancariaId: "b1" } });

  await prisma.emailConfig.create({ data: { empresaId: "e1", ativo: true, apiKey: o.chaveEmail, remetente: "cobranca@gelobom.exemplo" } });
  await prisma.perfilAcesso.create({ data: { id: "pf-cont", empresaId: "e1", nome: "Contador", tipo: "CONTADOR", cor: "#8B5CF6", permissoes: PRESETS.CONTADOR } });
  await prisma.usuario.create({ data: { id: "u-cont", empresaId: "e1", nome: "Renata Lima", email: "renata@contabil.exemplo", senha: "x", role: "OPERADOR", perfilAcessoId: "pf-cont" } });
}
