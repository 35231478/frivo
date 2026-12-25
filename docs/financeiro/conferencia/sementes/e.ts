/**
 * Dados fictícios para a conferência de notas fiscais, clientes, fornecedores e produtos. As notas entram como registro
 * pronto (nada vai ao emissor): emitida, com falha e cancelada, de serviço e de produto, e faturas ainda sem nota.
 * O que é do robô tem número CNF-E…, SKU CNE-… ou um nome das listas abaixo; rodar de novo refaz só isso.
 */
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { garantirUnidades } from "@/lib/estoque/unidades-medida-server";
import { sincronizarProdutoDoKit } from "@/lib/produtos/kit-server";
import { exigirBancoLocal } from "@/scripts/vendas/banco-local";
import { EMPRESA, cnpjFicticio, cpfFicticio, telefone } from "@/scripts/vendas/demo-dados";

const agora = new Date();
const inicioDoMes = new Date(Date.UTC(agora.getUTCFullYear(), agora.getUTCMonth(), 1, 12));
/** `n` dias atrás, sem sair do mês corrente (a lista abre no mês) */
const noMes = (n: number) => new Date(Math.max(agora.getTime() - n * 86_400_000, Math.min(inicioDoMes.getTime() + 60_000 * (30 - n), agora.getTime())));
const digitos = (s: string) => s.replace(/\D/g, "");

const CLIENTES = ["Marlene Siqueira", "Andina Climatización S.A.", "Panificadora Trigo Novo Ltda", "Rota Livre Oficina Mecânica Ltda"];
const FORNECEDORES = ["Frio Norte Distribuidora", "Ferragens Boa Vista", "Metalúrgica Antiga"];
const MARCA = "Aeronorte", CENTRO = "Venda de peças", UNIDADE = "bob", KIT = "Kit controle e capacitor";
const meuNumero = { startsWith: "CNF-E" }, meuSku = { startsWith: "CNE-" };

async function apagarOQueEDaqui(empresaId: string) {
  await prisma.notaFiscalProduto.deleteMany({ where: { empresaId, serie: 7 } });
  await prisma.notaFiscal.deleteMany({ where: { empresaId, medicao: { numero: meuNumero } } });
  await prisma.contaReceber.deleteMany({ where: { empresaId, numero: meuNumero } });
  await prisma.medicao.deleteMany({ where: { empresaId, numero: meuNumero } });
  await prisma.notaRecebida.deleteMany({ where: { empresaId, chave: { startsWith: "9990" } } });
  await prisma.cliente.deleteMany({ where: { empresaId, nome: { in: CLIENTES } } });
  await prisma.fornecedor.deleteMany({ where: { empresaId, nome: { in: FORNECEDORES } } });
  await prisma.kitMaterial.deleteMany({ where: { empresaId, nome: KIT } });
  await prisma.movimentacaoEstoque.deleteMany({ where: { empresaId, produto: { sku: meuSku } } });
  await prisma.regraFiscalProduto.deleteMany({ where: { empresaId, nome: { startsWith: "Conferência" } } });
  await prisma.produto.updateMany({ where: { empresaId, sku: meuSku }, data: { produtoPaiId: null } });
  await prisma.produto.deleteMany({ where: { empresaId, sku: meuSku } });
}

async function main() {
  exigirBancoLocal();
  const { id: empresaId } = await prisma.empresa.findFirstOrThrow({ where: { cnpj: EMPRESA.cnpj }, select: { id: true } });
  await apagarOQueEDaqui(empresaId);
  const cliente = (nomeFantasia: string) => prisma.cliente.findFirstOrThrow({ where: { empresaId, nomeFantasia } });
  const [vitta, colegio, hotel] = await Promise.all([cliente("Clínica Vitta"), cliente("Colégio Novo Horizonte"), cliente("Hotel Ipê Real")]);
  const servico = await prisma.servico.findFirstOrThrow({ where: { empresaId, codigo: "PREV-SPL" } });
  const contrato = await prisma.contrato.findFirstOrThrow({ where: { empresaId, status: "ATIVO" }, orderBy: { numero: "asc" }, include: { cliente: true } });

  /* ── faturas e notas de serviço ── */
  type C = typeof vitta;
  const fatura = (n: number, c: C, valor: number, dias: number, extra: object = {}) => prisma.medicao.create({ data: {
    empresaId, clienteId: c.id, numero: `CNF-E${n}`, tipo: "FATURA_UNICA", avulsa: true, status: "PC_RECEBIDO", descricao: "Manutenção de splits",
    valorTotal: valor, valorLiquido: valor, criadoEm: noMes(dias), dataVencimento: new Date(agora.getTime() + 15 * 86_400_000), tokenPublico: randomUUID(), ...extra,
    itens: { create: [{ servicoId: servico.id, descricao: servico.nome, quantidade: 1, valorUnitario: valor, valorTotal: valor }] },
  } });
  const nota = (m: { id: string }, c: C, valor: number, status: string, dias: number, extra: object = {}) => prisma.notaFiscal.create({ data: {
    empresaId, medicaoId: m.id, clienteId: c.id, origem: "MEDICAO", ambiente: "HOMOLOGACAO", status, grupo: `conferencia-${m.id}`, codigoLc116: "14.01",
    aliquotaIss: 5, valorServicos: valor, discriminacao: "Manutenção de splits, conforme fatura.", tomadorCpfCnpj: digitos(c.cpfCnpj ?? ""), tomadorNome: c.nome,
    criadoEm: noMes(dias), avisoVistoEm: agora, ...extra,
    itens: { create: [{ servicoId: servico.id, descricao: servico.nome, quantidade: 1, valorTotal: valor }] },
    eventos: { create: [{ tipo: "ENVIO", status, mensagem: "Nota enviada." }] },
  } });
  const emitida = (numero: number, dias: number) => ({
    numero: String(numero), rpsNumero: String(numero + 1000), rpsSerie: "1", autorizadaEm: noMes(dias), codigoVerificacao: `CNF${numero}`,
    plugnotasId: `conferencia-${numero}`, pdfUrl: "https://notas.exemplo/pdf", xmlUrl: "https://notas.exemplo/xml",
  });
  const f1 = await fatura(1, vitta, 1375, 6, { status: "NF_EMITIDA", nfNumero: "3101" });
  const conta = await prisma.contaReceber.create({ data: { empresaId, clienteId: vitta.id, medicaoId: f1.id, numero: "CNF-E1", descricao: "Manutenção de splits", valor: 1375, status: "A_RECEBER", dataVencimento: new Date(agora.getTime() + 15 * 86_400_000) } });
  await nota(f1, vitta, 1375, "CONCLUIDO", 6, { ...emitida(3101, 6), contaReceberId: conta.id });
  const f2 = await fatura(2, contrato.cliente, 2350, 4, { status: "NF_EMITIDA", nfNumero: "3102", contratoId: contrato.id, tipo: "MENSAL_FIXO", avulsa: false });
  await nota(f2, contrato.cliente, 2350, "CONCLUIDO", 4, emitida(3102, 4));
  const f3 = await fatura(3, colegio, 4900, 3);
  await nota(f3, colegio, 4900, "REJEITADO", 3, { rpsNumero: "4103", rpsSerie: "1", motivo: "Inscrição municipal do tomador inválida." });
  const f4 = await fatura(4, hotel, 990, 5, { status: "CANCELADA" });
  await nota(f4, hotel, 990, "CANCELADO", 5, { ...emitida(3104, 5), canceladaEm: noMes(4), cancelamentoStatus: "CONCLUIDO", cancelamentoCodigo: "1", cancelamentoMotivo: "Nota emitida com o valor errado." });
  await fatura(5, vitta, 1994, 2);
  const f6 = await fatura(6, hotel, 720, 1);
  await prisma.contaReceber.create({ data: { empresaId, clienteId: hotel.id, medicaoId: f6.id, numero: "CNF-E6", descricao: "Manutenção de splits", valor: 720, status: "A_RECEBER", dataVencimento: new Date(agora.getTime() + 20 * 86_400_000) } });

  /* ── notas de produto (série 7, só do robô) ── */
  const peca = await prisma.produto.findFirstOrThrow({ where: { empresaId, codigo: 104 } });
  const nfe = (numero: number, c: C, valor: number, status: string, dias: number, extra: object = {}) => prisma.notaFiscalProduto.create({ data: {
    empresaId, clienteId: c.id, origem: "RECEITA", status, naturezaNome: "Venda de mercadoria", serie: 7, numero, destCpfCnpj: digitos(c.cpfCnpj ?? ""), destNome: c.nome,
    destIndicadorIe: 9, destUf: "GO", consumidorFinal: true, valorProdutos: valor, valorTotal: valor, criadoEm: noMes(dias), ...extra,
    itens: { create: [{ produtoId: peca.id, ordem: 0, codigo: "104", descricao: peca.nome, ncm: "85322510", origem: "0", cfop: "5102", csosn: "102", cstPis: "49", cstCofins: "49", unidade: "un", unidadeTributavel: "un", quantidade: 2, valorUnitario: valor / 2, valorTotal: valor }] },
  } });
  const autorizada = (n: number) => ({ plugnotasId: `conferencia-nfe-${n}`, protocolo: `9990000${n}`, chave: String(n).padStart(44, "5") });
  const contaNfe = await prisma.contaReceber.create({ data: { empresaId, clienteId: colegio.id, numero: "CNF-E7", descricao: "Venda de capacitores", valor: 297, status: "A_RECEBER", dataVencimento: new Date(agora.getTime() + 10 * 86_400_000) } });
  // Autorizada agora: a SEFAZ só cancela em 24 horas
  await nfe(501, colegio, 297, "CONCLUIDO", 0, { ...autorizada(501), autorizadaEm: agora, contaReceberId: contaNfe.id });
  await nfe(502, hotel, 495, "CANCELADO", 3, { ...autorizada(502), autorizadaEm: noMes(3), canceladaEm: noMes(3), cancelamentoStatus: "CONCLUIDO", cancelamentoJustificativa: "Nota emitida com o cliente errado" });
  await nfe(503, vitta, 230, "REJEITADO", 1, { motivo: "Rejeição: NCM do item 1 inválido." });

  /* ── notas recebidas e a busca automática ligada (só a marca: nada é buscado) ── */
  const busca = { recebidasAtiva: true, recebidasAtivadaEm: agora, recebidasNfeEm: agora, recebidasBuscaEm: agora };
  await prisma.empresaFiscal.upsert({ where: { empresaId }, update: busca, create: { empresaId, ...busca } });
  const recebida = (n: number, tipo: string, nome: string, valor: number, dias: number) => prisma.notaRecebida.create({ data: {
    empresaId, tipo, chave: `9990${String(n).padStart(tipo === "NFE" ? 40 : 46, "0")}`, ambiente: "HOMOLOGACAO", emitenteCnpj: digitos(cnpjFicticio(`70${n}8810001`)), emitenteNome: nome,
    numero: String(7000 + n), serie: "1", dataEmissao: noMes(dias), valor, descricao: tipo === "NFE" ? "Venda de mercadoria" : "Locação de equipamento", recebidaEm: noMes(dias),
  } });
  await recebida(1, "NFSE", "Andaimes Planalto Ltda", 640, 3);
  await recebida(2, "NFE", "Frio Norte Distribuidora", 1286.4, 2);

  /* ── clientes: sem documento nem contato, estrangeiro, inativo e com os números do cadastro ── */
  await prisma.cliente.create({ data: { empresaId, tipoPessoa: "FISICA", nome: CLIENTES[0], cidade: "Trindade", estado: "GO" } });
  await prisma.cliente.create({ data: { empresaId, tipoPessoa: "ESTRANGEIRA", nome: CLIENTES[1], nomeFantasia: "Andina Climatización", cpfCnpj: "CL-7788123", pais: "Chile", cidade: "Santiago", email: "contacto@andina.exemplo", telefone: telefone(301) } });
  await prisma.cliente.create({ data: { empresaId, nome: CLIENTES[2], nomeFantasia: "Trigo Novo", cpfCnpj: cnpjFicticio("610220330001"), cidade: "Goiânia", estado: "GO", ativo: false } });
  await prisma.cliente.create({ data: {
    empresaId, nome: CLIENTES[3], nomeFantasia: "Rota Livre", cpfCnpj: cnpjFicticio("620330440001"), codigo: "RL-077", inscricaoEstadual: "102030405", inscricaoMunicipal: "998877",
    indicadorInscricaoEstadual: "CONTRIBUINTE", cidade: "Anápolis", estado: "GO", email: "contato@rotalivre.exemplo", telefone: telefone(302), criadoEm: new Date(agora.getTime() - 200 * 86_400_000),
  } });

  /* ── fornecedores: completo, sem contato e inativo ── */
  await prisma.fornecedor.create({ data: {
    empresaId, nome: FORNECEDORES[0], razaoSocial: "Frio Norte Comércio de Peças Ltda", documento: digitos(cnpjFicticio("701880100010")), email: "vendas@frionorte.exemplo", telefone: telefone(311),
    inscricaoEstadual: "203040506", indicadorInscricaoEstadual: "CONTRIBUINTE", inscricaoMunicipal: "554433", cep: "74000-000", endereco: "Av. dos Buritis", numero: "310", bairro: "Setor Norte", cidade: "Goiânia", estado: "GO",
  } });
  await prisma.fornecedor.create({ data: { empresaId, nome: FORNECEDORES[1] } });
  await prisma.fornecedor.create({ data: { empresaId, nome: FORNECEDORES[2], documento: digitos(cpfFicticio("702330440")), ativo: false } });

  /* ── produtos: saldo negativo, com variações, inativo e kit ── */
  await garantirUnidades(empresaId);
  await prisma.unidadeMedida.upsert({ where: { empresaId_sigla: { empresaId, sigla: UNIDADE } }, update: { ativo: true }, create: { empresaId, sigla: UNIDADE, nome: "Bobina" } });
  const marca = await prisma.marca.findFirst({ where: { empresaId, nome: MARCA } }) ?? await prisma.marca.create({ data: { empresaId, nome: MARCA } });
  const centro = await prisma.centroCusto.findFirst({ where: { empresaId, nome: CENTRO } }) ?? await prisma.centroCusto.create({ data: { empresaId, nome: CENTRO } });
  let codigo = (await prisma.produto.aggregate({ where: { empresaId }, _max: { codigo: true } }))._max.codigo ?? 0;
  const produto = (sku: string, nome: string, valorPadrao: number, saldo: number, extra: object = {}) => prisma.produto.create({ data: { empresaId, codigo: ++codigo, sku, nome, valorPadrao, saldo, ...extra } });
  const movimento = (produtoId: string, tipo: "ENTRADA" | "SAIDA", quantidade: number, saldoApos: number, dias: number, custoUnitario?: number) =>
    prisma.movimentacaoEstoque.create({ data: { empresaId, produtoId, tipo, origem: "AJUSTE", quantidade, saldoApos, custoUnitario, data: noMes(dias) } });
  const controle = await produto("CNE-01", "Controle remoto universal", 89.9, -2, { ncm: "85437099", marcaId: marca.id, centroCustoId: centro.id, descricao: "Serve para split de parede." });
  await movimento(controle.id, "ENTRADA", 1, 1, 9, 41);
  await movimento(controle.id, "SAIDA", -3, -2, 2);
  const pai = await produto("CNE-02", "Compressor rotativo", 1250, 0, { variacaoAtributos: [{ nome: "Capacidade", valores: ["9.000", "12.000"] }] });
  for (const [sku, capacidade, valor, saldo] of [["CNE-02-9", "9.000", 1250, 3], ["CNE-02-12", "12.000", 1390, 1]] as const) {
    const v = await produto(sku, `Compressor rotativo ${capacidade}`, valor, saldo, { produtoPaiId: pai.id, variacaoValores: { Capacidade: capacidade } });
    await movimento(v.id, "ENTRADA", saldo, saldo, 8, valor / 2);
  }
  await produto("CNE-03", "Termostato analógico", 45, 0, { ativo: false });
  const kit = await prisma.kitMaterial.create({ data: { empresaId, nome: KIT, itens: { create: [{ produtoId: controle.id, quantidade: 1, ordem: 0, valorUnitario: 89.9 }, { produtoId: peca.id, quantidade: 1, ordem: 1, valorUnitario: 60.8 }] } } });
  const doKit = await prisma.$transaction((tx) => sincronizarProdutoDoKit(empresaId, kit.id, tx));
  await prisma.produto.update({ where: { id: doKit! }, data: { sku: "CNE-KIT", valorPadrao: 150.7 } });
  await prisma.regraFiscalProduto.create({ data: { empresaId, nome: "Conferência: NCM 8543", ncm: "8543", cfop: "5102" } });
  await prisma.regraFiscalProduto.create({ data: { empresaId, nome: "Conferência: controle remoto", produtoId: controle.id, cfop: "5405", csosn: "500" } });
  console.log("Semente de notas, cadastros e produtos: ok");
}

main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => prisma.$disconnect());
