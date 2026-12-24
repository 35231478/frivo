/**
 * Conferência, grupo C: conciliação, página da conta, importações, extrato, competência, categorias, centros de custo,
 * histórico e usuários. Tudo inventado. Os lançamentos ficam no mês passado (dias fixos): a conferência não depende do dia de hoje.
 * Rodar de novo apaga o que esta semente criou (e o que o robô lançou na conta de testes) e cria outra vez.
 */
import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { exigirBancoLocal } from "@/scripts/vendas/banco-local";
import { EMPRESA, cnpjFicticio } from "@/scripts/vendas/demo-dados";

const CONTAS = { aurora: "Banco Aurora", testes: "Conta de testes do extrato", horizonte: "Caixa Horizonte" };
const PREFIXO = "CFC-";
const CATEGORIAS = ["Receitas da conferência", "Serviços da conferência", "Rendimentos da conferência", "Despesas da conferência", "Tarifas da conferência", "Combustível da conferência",
  "Material da conferência", "Categoria em uso da conferência", "Categoria padrão da conferência"];
const FORNECEDORES = ["Posto Alvorada Exemplo", "Papelaria Girassol Exemplo", "Energia Clara Exemplo"];
const CENTROS = [["CF-01", "Operação da conferência", true], ["CF-02", "Administração da conferência", true], ["CF-03", "Centro antigo da conferência", false]] as const;
const OPERACAO = "MULTAS_RECEBIDAS";
const DOCUMENTOS = ["nota-energia.pdf", "boleto-papelaria.pdf", "recibo-cliente.pdf", "fatura-cartao.pdf"];
const REGRAS = ["Combustível da frota", "Tarifa da conferência"];
const MUDANCA = "Editou a categoria financeira “Combustível da conferência”\nNome: Gasolina da conferência → Combustível da conferência";
const USUARIOS = [["Bianca Prado", "bianca@polarclima.exemplo"], ["Otávio Reis", "otavio@polarclima.exemplo"]] as const;

async function main() {
  exigirBancoLocal();
  const empresa = await prisma.empresa.findFirstOrThrow({ where: { cnpj: EMPRESA.cnpj }, select: { id: true } });
  const empresaId = empresa.id;
  const usuario = await prisma.usuario.findFirstOrThrow({ where: { empresaId, role: "ADMIN" }, orderBy: { criadoEm: "asc" } });
  const usuarioId = usuario.id;
  const hoje = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Sao_Paulo" }));
  /** Dia do mês passado */
  const dia = (d: number) => new Date(Date.UTC(hoje.getFullYear(), hoje.getMonth() - 1, d));
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const recente = (h: number) => new Date(Date.now() - h * 3_600_000);

  await limpar(empresaId);

  // Contas financeiras
  const conta = async (nome: string, tipo: string, saldo: number, banco?: string) => (await prisma.contaBancaria.create({
    data: { empresaId, nome, tipo, banco, modalidade: "PJ", saldoInicial: saldo, saldoInicialEm: dia(1), ...(banco && { agencia: "0002", conta: "98765-4" }) },
  })).id;
  const aurora = await conta(CONTAS.aurora, "CORRENTE", 10_000, "Banco Aurora Exemplo");
  const testes = await conta(CONTAS.testes, "CORRENTE", 5_000, "Banco Exemplo");
  const horizonte = await conta(CONTAS.horizonte, "CORRENTE", 2_000, "Caixa Horizonte Exemplo");

  // Plano: um grupo de cada lado, com as categorias dentro
  const categoria = async (nome: string, tipo: string, grupoId?: string, codigo?: string) => (await prisma.categoriaFinanceira.create({ data: { empresaId, nome, tipo, grupo: !grupoId, grupoId, codigo } })).id;
  const gReceita = await categoria(CATEGORIAS[0], "RECEITA", undefined, "90");
  const cServico = await categoria(CATEGORIAS[1], "RECEITA", gReceita);
  await categoria(CATEGORIAS[2], "RECEITA", gReceita);
  const gDespesa = await categoria(CATEGORIAS[3], "DESPESA", undefined, "91");
  const cTarifa = await categoria(CATEGORIAS[4], "DESPESA", gDespesa);
  const cCombustivel = await categoria(CATEGORIAS[5], "DESPESA", gDespesa);
  const cMaterial = await categoria(CATEGORIAS[6], "DESPESA", gDespesa);
  const cEmUso = await categoria(CATEGORIAS[7], "DESPESA", gDespesa);
  const cPadrao = await categoria(CATEGORIAS[8], "RECEITA", gReceita);
  // O nome que o plano padrão sugere para a operação Juros pagos: a gaveta mostra o raio da sugestão
  if (!(await prisma.categoriaFinanceira.updateMany({ where: { empresaId, nome: "Juros pagos", tipo: "DESPESA", grupoId: null }, data: { grupoId: gDespesa } })).count
    && !(await prisma.categoriaFinanceira.count({ where: { empresaId, nome: "Juros pagos", tipo: "DESPESA" } }))) await categoria("Juros pagos", "DESPESA", gDespesa);
  if (!(await prisma.categoriaPadrao.findUnique({ where: { empresaId_operacao: { empresaId, operacao: OPERACAO } } }))) {
    await prisma.categoriaPadrao.create({ data: { empresaId, operacao: OPERACAO, categoriaId: cPadrao } });
  }

  const [centro] = await Promise.all(CENTROS.map(([codigo, nome, ativo]) => prisma.centroCusto.create({ data: { empresaId, codigo, nome, ativo } })));
  const [posto, papelaria] = await Promise.all(FORNECEDORES.map((nome, i) => prisma.fornecedor.create({ data: { empresaId, nome, documento: cnpjFicticio(`5512340${i}0001`) } })));
  const cliente = await prisma.cliente.findFirstOrThrow({ where: { empresaId }, orderBy: { criadoEm: "asc" }, select: { id: true } });

  let n = 0;
  const despesa = async (descricao: string, valor: number, d: number, o: { pago?: boolean; contaId?: string; categoriaId?: string; fornecedor?: { id: string; nome: string }; extra?: Prisma.ContaPagarUncheckedCreateInput | object } = {}) => {
    const c = await prisma.contaPagar.create({
      data: {
        empresaId, numero: `${PREFIXO}P${++n}`, descricao, fornecedor: o.fornecedor?.nome ?? papelaria.nome, fornecedorId: o.fornecedor?.id ?? papelaria.id, valorTotal: valor, valorPago: o.pago ? valor : 0,
        saldoRestante: o.pago ? 0 : valor, status: o.pago ? "PAGO_TOTAL" : "PENDENTE", dataVencimento: dia(d), dataCompetencia: dia(d), dataPagamento: o.pago ? dia(d) : null, formaPagamento: "PIX",
        contaBancariaId: o.contaId ?? aurora, categoriaId: o.categoriaId ?? cMaterial, centroCustoId: centro.id, criadoPorId: usuarioId, ...o.extra,
      },
    });
    const pg = o.pago ? await prisma.pagamentoContaPagar.create({ data: { contaPagarId: c.id, valor, dataPagamento: dia(d), formaPagamento: "PIX", contaBancariaId: o.contaId ?? aurora, usuarioId, criadoEm: recente(3) } }) : null;
    return { id: c.id, baixa: pg?.id ?? null };
  };
  const receita = async (descricao: string, valor: number, d: number, o: { pago?: boolean; contaId?: string } = {}) => {
    const c = await prisma.contaReceber.create({
      data: {
        empresaId, clienteId: cliente.id, numero: `${PREFIXO}R${++n}`, descricao, valor, valorRecebido: o.pago ? valor : 0, status: o.pago ? "RECEBIDO" : "A_RECEBER", dataVencimento: dia(d), dataCompetencia: dia(d),
        dataRecebimento: o.pago ? dia(d) : null, formaPagamento: "PIX", contaBancariaId: o.contaId ?? aurora, categoriaId: cServico, centroCustoId: centro.id,
      },
    });
    const r = o.pago ? await prisma.contaReceberRecebimento.create({ data: { empresaId, contaReceberId: c.id, valor, data: dia(d), formaPagamento: "PIX", contaBancariaId: o.contaId ?? aurora, usuarioId, criadoEm: recente(2) } }) : null;
    return { id: c.id, baixa: r?.id ?? null };
  };

  // Banco Aurora: o extrato importado, com linhas conciliadas, pares encontrados e linhas sem lançamento
  const importacao = await prisma.extratoImportacao.create({
    data: { empresaId, contaBancariaId: aurora, arquivoNome: "extrato-aurora.ofx", periodoInicio: dia(1), periodoFim: dia(20), itensNovos: 10, saldoBanco: 11_094.64, saldoBancoEm: dia(20), criadoPorId: usuarioId, criadoEm: recente(5) },
  });
  let i = 0;
  const linha = (d: number, valor: number, descricao: string, situacao = "PENDENTE", extra = {}) => prisma.extratoItem.create({
    data: { empresaId, contaBancariaId: aurora, importacaoId: importacao.id, data: dia(d), valor, descricao, documento: `90${++i}`, idBanco: `aurora-${i}`, situacao, ...extra },
  });
  const ligar = (item: { id: string }, lado: { pagamentoId?: string | null; recebimentoId?: string | null }, automatica: boolean) =>
    prisma.conciliacao.create({ data: { empresaId, extratoItemId: item.id, criadoPorId: usuarioId, automatica, ...lado } });
  await ligar(await linha(5, -39.9, "TARIFA PACOTE DE SERVICOS", "CONCILIADO"), { pagamentoId: (await despesa("Tarifa do pacote de serviços", 39.9, 5, { pago: true, categoriaId: cTarifa })).baixa }, false);
  await ligar(await linha(5, 1200, "PIX RECEBIDO CLINICA", "CONCILIADO"), { recebimentoId: (await receita("Visita técnica da clínica", 1200, 5, { pago: true })).baixa }, true);
  await ligar(await linha(8, -350, "PIX ENVIADO PAPELARIA GIRASSOL", "CONCILIADO"), { pagamentoId: (await despesa("Material de escritório", 350, 8, { pago: true })).baixa }, false);
  await linha(10, -480, "BOLETO PAPELARIA GIRASSOL"); await despesa("Papel e pastas do escritório", 480, 10);
  await linha(12, 900, "TED RECEBIDA MANUTENCAO"); await receita("Manutenção do salão de festas", 900, 14);
  await linha(15, 12.34, "RENDIMENTO APLICACAO");
  await linha(15, -210.5, "COMPRA CARTAO POSTO ALVORADA", "PENDENTE");
  await linha(16, -87.3, "COMPRA CARTAO MERCADO DO BAIRRO");
  await linha(16, 150, "DEPOSITO EM DINHEIRO");
  await linha(17, 88, "LINHA DEIXADA DE LADO", "ARQUIVADO", { arquivadoPorId: usuarioId, arquivadoEm: recente(4) });
  await despesa("Conserto do portão", 260, 18, { pago: true });

  // Caixa Horizonte: a conta lançada no lugar errado, que a busca da conciliação encontra
  await despesa("Peças lançadas em outra conta", 777.7, 11, { contaId: horizonte });
  await despesa("Despesa agendada da conferência", 640.4, 12, { contaId: testes });
  await despesa("Primeira conta para revisar", 120, 13, { contaId: testes });
  await despesa("Segunda conta para revisar", 75, 13, { contaId: testes });

  // Extrato e Competência: vencida, recorrente e recebida em aberto
  await receita("Conserto da câmara fria vencido", 1450, 9, { contaId: horizonte });
  const serie = await prisma.contaPagarRecorrencia.create({
    data: { empresaId, descricao: "Internet do escritório", favorecidoNome: papelaria.nome, fornecedorId: papelaria.id, categoriaId: cMaterial, diaVencimento: 7, valor: 199.9, inicioAno: dia(1).getUTCFullYear(), inicioMes: dia(1).getUTCMonth() + 1, ocorrencias: 1, situacao: "ENCERRADA", contaBancariaId: horizonte },
  });
  await despesa("Internet do escritório", 199.9, 7, { contaId: horizonte, extra: { recorrenciaId: serie.id, recorrenciaNumero: 1, refAno: dia(1).getUTCFullYear(), refMes: dia(1).getUTCMonth() + 1 } });
  await despesa("Lançamento na categoria em uso", 55, 6, { contaId: horizonte, categoriaId: cEmUso });

  // Histórico: uma edição, com o antes e o depois
  const editada = await despesa("Aluguel do galpão", 2100, 4, { contaId: horizonte });
  await prisma.contaPagarEvento.create({ data: { empresaId, contaPagarId: editada.id, tipo: "EDITADA", detalhe: "Valor: R$ 2.000,00 → R$ 2.100,00", usuarioId, criadoEm: recente(1) } });
  // E uma edição de cadastro, que na tela aparece como "1 mudança" e abre no lugar
  await prisma.empresaEvento.create({ data: { empresaId, usuarioId, tipo: "TRILHA_CADASTRO_FINANCEIRO", detalhe: MUDANCA, criadoEm: recente(1) } });

  // Automações: a que só preenche e a que lança sozinha
  await prisma.conciliacaoAutomacao.createMany({
    data: [
      { empresaId, tipo: "DESPESA", nome: REGRAS[0], texto: "posto alvorada", condicoes: [{ campo: "DESCRICAO", operador: "CONTEM", valor: "posto alvorada, posto ipê" }], categoriaId: cCombustivel, fornecedorId: posto.id, ordem: 0, criadoPorId: usuarioId },
      { empresaId, tipo: "DESPESA", nome: REGRAS[1], texto: "tarifa robo", condicoes: [{ campo: "DESCRICAO", operador: "CONTEM", valor: "tarifa robo" }], categoriaId: cTarifa, conciliar: true, ordem: 1, criadoPorId: usuarioId },
    ],
  });

  // Importações: a fila com despesa, receita, um boleto e um PDF com dois lançamentos
  const leitura = (tipo: string, nome: string, valor: number, d: number, extra = {}) => ({
    origem: "XML", tipo, fornecedorDocumento: null, fornecedorNome: nome, numeroDocumento: String(4000 + d), dataEmissao: iso(dia(d)), valor, vencimento: iso(dia(d + 5)), parcelas: [], linhaDigitavel: null, codigoBarras: null,
    chaveNfe: null, destinatarioDocumento: null, fornecedorTelefone: null, fornecedorEmail: null, fornecedorEndereco: null, duvidosos: [], ...extra,
  });
  const PDF = `data:application/pdf;base64,${Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 300]>>endobj\ntrailer<</Root 1 0 R>>\n").toString("base64")}`;
  const documento = (nome: string, l: object, extra = {}) => prisma.documentoImportado.create({
    data: { empresaId, origem: "UPLOAD", nome, tipo: "application/pdf", tamanho: 300, conteudo: PDF, sha256: createHash("sha256").update(`conferencia:${nome}`).digest("hex"), leitura: l as Prisma.InputJsonValue, lidoEm: recente(1), criadoPorId: usuarioId, criadoEm: recente(1), ...extra },
  });
  await documento("nota-energia.pdf", leitura("NFE", FORNECEDORES[2], 318.45, 3));
  await documento("boleto-papelaria.pdf", leitura("BOLETO", FORNECEDORES[1], 480, 5));
  await documento("recibo-cliente.pdf", leitura("RECIBO", "Cliente de Exemplo", 515, 6), { tipoLancamento: "RECEITA" });
  const varios = await documento("fatura-cartao.pdf", leitura("OUTRO", "Livraria do Cerrado Exemplo", 61, 8, { descricao: "Livros técnicos", pagina: 1 }));
  await documento("fatura-cartao.pdf#2", leitura("OUTRO", "Café da Praça Exemplo", 23.5, 9, { descricao: "Café da reunião", pagina: 1 }), { nome: "fatura-cartao.pdf", conteudo: "", documentoOrigemId: varios.id, parte: 2 });

  // Usuários: um que ainda não entrou e um sem nenhum registro
  const perfil = await prisma.perfilAcesso.findFirst({ where: { empresaId }, select: { id: true } });
  for (const [nome, email] of USUARIOS) await prisma.usuario.create({ data: { empresaId, nome, email, senha: "sem-acesso", role: "OPERADOR", perfilAcessoId: perfil?.id } });

  console.log("Semente C: contas, plano, centros, extrato, documentos e usuários da conferência.");
}

/** Apaga o que esta semente criou e o que o robô lançou nas contas dela */
async function limpar(empresaId: string) {
  const contas = (await prisma.contaBancaria.findMany({ where: { empresaId, nome: { in: Object.values(CONTAS) } }, select: { id: true } })).map((c) => c.id);
  const categorias = (await prisma.categoriaFinanceira.findMany({ where: { empresaId, nome: { in: CATEGORIAS } }, select: { id: true } })).map((c) => c.id);
  const centros = (await prisma.centroCusto.findMany({ where: { empresaId, codigo: { in: CENTROS.map((c) => c[0]) } }, select: { id: true } })).map((c) => c.id);
  const daqui = { OR: [{ contaBancariaId: { in: contas } }, { categoriaId: { in: categorias } }, { centroCustoId: { in: centros } }, { numero: { startsWith: PREFIXO } }] };
  await prisma.conciliacao.deleteMany({ where: { empresaId, extratoItem: { contaBancariaId: { in: contas } } } });
  await prisma.extratoItem.deleteMany({ where: { contaBancariaId: { in: contas } } });
  await prisma.extratoImportacao.deleteMany({ where: { contaBancariaId: { in: contas } } });
  const documentos = { empresaId, OR: [{ nome: { in: DOCUMENTOS } }, { nome: { startsWith: "robo-" } }] };
  await prisma.documentoImportado.deleteMany({ where: { ...documentos, documentoOrigemId: { not: null } } });
  await prisma.documentoImportado.deleteMany({ where: documentos });
  await prisma.pagamentoContaPagar.deleteMany({ where: { contaPagar: { empresaId, ...daqui } } });
  await prisma.contaReceberRecebimento.deleteMany({ where: { contaReceber: { empresaId, ...daqui } } });
  await prisma.contaPagar.deleteMany({ where: { empresaId, ...daqui } });
  await prisma.contaReceber.deleteMany({ where: { empresaId, ...daqui } });
  await prisma.contaPagarRecorrencia.deleteMany({ where: { empresaId, contaBancariaId: { in: contas } } });
  await prisma.transferenciaConta.deleteMany({ where: { empresaId, OR: [{ contaOrigemId: { in: contas } }, { contaDestinoId: { in: contas } }] } });
  await prisma.empresaEvento.deleteMany({ where: { empresaId, detalhe: MUDANCA } });
  await prisma.conciliacaoAutomacao.deleteMany({ where: { empresaId, nome: { in: REGRAS } } });
  await prisma.categoriaPadrao.deleteMany({ where: { empresaId, categoriaId: { in: categorias } } });
  await prisma.categoriaFinanceira.deleteMany({ where: { id: { in: categorias }, grupo: false } });
  await prisma.categoriaFinanceira.updateMany({ where: { empresaId, grupoId: { in: categorias } }, data: { grupoId: null } });
  await prisma.categoriaFinanceira.deleteMany({ where: { id: { in: categorias } } });
  await prisma.centroCusto.deleteMany({ where: { id: { in: centros } } });
  await prisma.fornecedor.deleteMany({ where: { empresaId, nome: { in: FORNECEDORES } } });
  await prisma.usuario.deleteMany({ where: { empresaId, email: { in: USUARIOS.map((u) => u[1]) } } });
  await prisma.contaBancaria.deleteMany({ where: { id: { in: contas } } });
}

main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => prisma.$disconnect());
