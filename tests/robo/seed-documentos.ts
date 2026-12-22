/**
 * ROBÔ DE VARREDURA — os registros dos documentos que saem do sistema.
 *
 * Roda depois do seed da demonstração e do robô, no mesmo banco local. Para cada documento, três casos:
 *  - minimo: só o obrigatório; - cheio: 50 itens, 80 fotos, textos longos, nome com acento; - faltando: cliente sem
 *    documento, telefone e endereço, sem datas.
 * Pode rodar de novo: apaga e recria só o que ele mesmo criou (códigos DOC-…). Recusa banco que não seja local.
 *
 *   DATABASE_URL=postgresql://postgres:postgres@localhost:5432/frivo_qa npx vite-node --config vitest.config.ts tests/robo/seed-documentos.ts
 */
import sharp from "sharp";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { exigirBancoLocal } from "@/scripts/vendas/banco-local";
import { totalDoUnitario } from "@/lib/orcamentos/calculo";
import { LOGIN_GESTORA } from "@/scripts/vendas/demo-dados";
import { exigirBancoDeTeste } from "./seguranca.mjs";

const LONGO = "Manutenção preventiva com higienização química da serpentina, desobstrução do dreno, reaperto dos bornes, medição de corrente, tensão, superaquecimento e sub-resfriamento, verificação do isolamento térmico das linhas frigorígenas e emissão de relatório técnico com fotografias antes e depois";
const PARAGRAFO = "A contratada executará os serviços com equipe própria, uniformizada e identificada, em horário previamente combinado com a administração do edifício, respeitando as normas de segurança e de acesso ao local. ";
const NOME_LONGO = "Associação Beneficente Hospitalar São João Batista de Conceição do Araguaia e Região";

/** Fotos de proporções diferentes (deitada, em pé, quadrada, panorâmica), com um círculo: a distorção aparece no olho. */
async function foto(i: number): Promise<string> {
  const [w, h] = [[800, 600], [600, 800], [700, 700], [1200, 450]][i % 4];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="hsl(${(i * 37) % 360} 45% 70%)"/><circle cx="${w / 2}" cy="${h / 2}" r="${Math.min(w, h) / 3}" fill="white"/><text x="50%" y="54%" font-size="90" text-anchor="middle" font-family="sans-serif">${i + 1}</text></svg>`;
  return `data:image/jpeg;base64,${(await sharp(Buffer.from(svg)).jpeg({ quality: 60 }).toBuffer()).toString("base64")}`;
}
const dec = (x: number) => new Prisma.Decimal(x.toFixed(2));

async function main() {
  exigirBancoLocal();
  exigirBancoDeTeste(process.env.DATABASE_URL);
  const u = await prisma.usuario.findFirstOrThrow({ where: { email: LOGIN_GESTORA.email }, select: { id: true, empresaId: true } });
  const empresaId = u.empresaId!;

  // apaga só o que este seed criou
  const orcs = { empresaId, codigo: { startsWith: "DOC-" } };
  await prisma.contaReceber.deleteMany({ where: { empresaId, numero: { startsWith: "DOC-" } } });
  await prisma.medicao.deleteMany({ where: { empresaId, numero: { startsWith: "DOC-" } } });
  await prisma.pedidoCompraInterno.deleteMany({ where: { empresaId, numero: { startsWith: "DOC-" } } });
  await prisma.orcamento.deleteMany({ where: orcs });
  await prisma.ordemServico.deleteMany({ where: { empresaId, numero: { startsWith: "DOC-" } } });
  await prisma.projeto.deleteMany({ where: { empresaId, numero: { startsWith: "DOC-" } } });

  const cliente = async (nome: string, dados: Partial<Prisma.ClienteUncheckedCreateInput>) =>
    (await prisma.cliente.findFirst({ where: { empresaId, nome } })) ?? prisma.cliente.create({ data: { empresaId, nome, cpfCnpj: "", ...dados } });
  const cheio = await cliente(NOME_LONGO, {
    nomeFantasia: "Hospital São João Batista — Unidade Conceição", cpfCnpj: "11222333000181", email: "compras.manutencao.predial@hospital-sao-joao.exemplo", telefone: "6433330000",
    endereco: "Avenida Governador Magalhães Pinto", numero: "12.450", complemento: "Bloco C, 3º andar, sala de máquinas", bairro: "Residencial Conceição", cidade: "Goiânia", estado: "GO", cep: "74000000",
  });
  const vazio = await cliente("João Araújo", { tipoPessoa: "FISICA" });
  const futuro = new Date(Date.now() + 15 * 86400000);

  // Orçamento
  const base = { empresaId, criadoPorId: u.id, status: "ENVIADO" as const, enviadoEm: new Date() };
  await prisma.orcamento.create({ data: { ...base, codigo: "DOC-1", nome: "Visita técnica", clienteId: vazio.id, tokenPublico: "doc-orc-minimo", totalServicos: 150, totalGeral: 150,
    servicos: { create: [{ descricao: "Visita técnica", valorUnitario: 150, valorTotal: 150 }] } } });
  const linhas = (q: number, p: string) => Array.from({ length: q }, (_, i) => {
    const qtd = (i % 5) + (i % 3 ? 1 : 0.5), un = 87.33 * (i + 1);
    return { descricao: i % 6 === 0 ? `${p} ${i + 1}: ${LONGO}` : `${p} ${i + 1} para condicionador de ar de ${9 + i}.000 BTU/h`, quantidade: dec(qtd), valorUnitario: dec(un), valorTotal: dec(totalDoUnitario(qtd, dec(un))), ordem: i, observacao: i % 7 === 0 ? PARAGRAFO : null };
  });
  const serv = linhas(30, "Serviço"), prod = linhas(20, "Peça");
  const soma = (l: { valorTotal: Prisma.Decimal }[]) => l.reduce((a, x) => a + Number(x.valorTotal), 0);
  const cheioOrc = {
    ...base, clienteId: cheio.id, validadeEm: futuro, descricao: PARAGRAFO.repeat(4), observacao: "INTERNO: não mostrar ao cliente",
    condicaoPagamento: "30% na aprovação, 40% na entrega dos equipamentos e 30% em 28 dias da conclusão", formaPagamento: "Boleto bancário", prazoExecucao: "20 dias úteis após a aprovação e a liberação do local",
    garantiaServico: "90 dias", garantiaPecas: "12 meses pelo fabricante", naoIncluso: "Obra civil e pintura\nPonto de energia\nAndaimes e plataformas\nTaxas do condomínio", artNumero: "1020260123456",
  };
  await prisma.orcamento.create({ data: { ...cheioOrc, codigo: "DOC-2", nome: "Climatização do centro cirúrgico e da recepção principal do hospital", tokenPublico: "doc-orc-cheio",
    totalServicos: dec(soma(serv)), totalProdutos: dec(soma(prod)), desconto: 10, tipoDesconto: "PERCENTUAL", totalGeral: dec((soma(serv) + soma(prod)) * 0.9),
    servicos: { create: serv }, produtos: { create: prod } } });
  // Proposta de contrato
  await prisma.orcamento.create({ data: { ...base, codigo: "DOC-3", nome: "Manutenção", tipo: "PROPOSTA_CONTRATO", clienteId: vazio.id, tokenPublico: "doc-prop-minimo", valorMensal: 480 } });
  const eqs = await prisma.equipamento.findMany({ where: { empresaId }, select: { id: true }, take: 40 });
  await prisma.orcamento.create({ data: { ...cheioOrc, codigo: "DOC-4", nome: "Manutenção preventiva e corretiva do parque de climatização", tipo: "PROPOSTA_CONTRATO", tokenPublico: "doc-prop-cheio",
    valorMensal: 12480.5, frequenciaContrato: "MENSAL", diaExecucao: 5, dataInicioContrato: futuro, vigenciaMeses: 24, dataFimContrato: new Date(futuro.getTime() + 730 * 86400000), diaFaturamento: 10,
    exigePcAntesNf: true, visitasPorPeriodo: 2, prazoEmergencial: 4, prazoNormal: 48, horarioAtendimento: "Segunda a sexta, das 8h às 18h", equipamentosCobertos: eqs.map((e) => e.id),
    termoReferencia: Array.from({ length: 24 }, (_, i) => `${i + 1}. ${PARAGRAFO.repeat(2)}`).join("\n\n"), servicos: { create: serv } } });

  // Fatura (medição)
  const itens = serv.concat(prod).map((l, i) => ({ descricao: l.descricao, quantidade: l.quantidade, valorUnitario: l.valorUnitario, valorTotal: l.valorTotal, ordem: i }));
  const bruto = soma(itens);
  await prisma.medicao.create({ data: { empresaId, clienteId: vazio.id, numero: "DOC-1", status: "AGUARDANDO_APROVACAO", tokenPublico: "doc-fat-minimo", valorTotal: 150, valorLiquido: 150, linkEnviadoEm: new Date(),
    itens: { create: [{ descricao: "Visita técnica", valorUnitario: 150, valorTotal: 150 }] } } });
  await prisma.medicao.create({ data: { empresaId, clienteId: cheio.id, numero: "DOC-2", status: "AGUARDANDO_APROVACAO", mes: 12, ano: 2026, tokenPublico: "doc-fat-cheio", descricao: "Serviços de dezembro", observacao: PARAGRAFO.repeat(3),
    valorTotal: dec(bruto), descontoValor: 1000, retIssAliquota: 5, retIrAliquota: 1.5, retInssAliquota: 11, valorRetencoes: dec((bruto - 1000) * 0.175), valorLiquido: dec(bruto - 1000), dataVencimento: futuro, linkEnviadoEm: new Date(), itens: { create: itens } } });

  // Contas recebidas (recibo): simples; com juros e desconto; em duas vezes
  const conta = (numero: string, clienteId: string, valor: number, recs: Partial<Prisma.ContaReceberRecebimentoUncheckedCreateWithoutContaReceberInput>[]) =>
    prisma.contaReceber.create({ data: { empresaId, clienteId, numero, descricao: `${numero === "DOC-1" ? "Visita técnica" : LONGO}`, valor, valorRecebido: valor, status: "RECEBIDO", dataVencimento: new Date("2026-12-01T12:00:00Z"), dataRecebimento: new Date("2026-12-15T12:00:00Z"), formaPagamento: "PIX",
      recebimentos: { create: recs.map((r) => ({ empresaId, valor, data: new Date("2026-12-15T12:00:00Z"), formaPagamento: "PIX" as const, ...r })) } } });
  await conta("DOC-1", vazio.id, 150, [{}]);
  await conta("DOC-2", cheio.id, 1000, [{ jurosMulta: 33.4, multa: 20, desconto: 0 }]);
  await conta("DOC-3", cheio.id, 1000, [{ valor: 400, data: new Date("2026-12-05T12:00:00Z"), formaPagamento: "DINHEIRO" }, { valor: 600 }]);

  // Pedido de compra
  const forn = (await prisma.fornecedor.findFirst({ where: { empresaId, nome: { startsWith: "Distribuidora Açaí" } } })) ??
    (await prisma.fornecedor.create({ data: { empresaId, nome: "Distribuidora Açaí de Refrigeração e Peças do Centro-Oeste Ltda.", documento: "11222333000181", email: "vendas@acai.exemplo", telefone: "62999990000" } }));
  await prisma.pedidoCompraInterno.create({ data: { empresaId, numero: "DOC-1", solicitanteId: u.id, tokenPublico: "doc-pc-minimo", itens: { create: [{ descricao: "Filtro", quantidade: 1 }] } } });
  await prisma.pedidoCompraInterno.create({ data: { empresaId, numero: "DOC-2", solicitanteId: u.id, compradorId: u.id, fornecedorId: forn.id, prazoNecessario: futuro, observacao: PARAGRAFO.repeat(3), tokenPublico: "doc-pc-cheio",
    itens: { create: prod.concat(serv).map((l, i) => ({ descricao: l.descricao, quantidade: l.quantidade, unidade: i % 4 ? "un" : "m", valorEstimado: 77 })) } } });

  // OS com 80 fotos, a partir de uma OS concluída da demonstração
  const modelo = await prisma.ordemServico.findFirstOrThrow({ where: { empresaId, status: "CONCLUIDA", atividades: { some: { equipamentos: { some: {} } } } }, include: { atividades: { include: { equipamentos: true }, take: 1 } } });
  const atv = modelo.atividades[0];
  await prisma.ordemServico.create({ data: { empresaId, numero: "DOC-1", clienteId: vazio.id, criadoPorId: u.id, descricao: "Não gela", status: "ABERTA" } });
  const fotos = await Promise.all(Array.from({ length: 80 }, (_, i) => foto(i)));
  const os = await prisma.ordemServico.create({ data: { empresaId, numero: "DOC-2", clienteId: modelo.clienteId, unidadeId: modelo.unidadeId, tipoOsId: modelo.tipoOsId, criadoPorId: u.id, descricao: `${LONGO}. ${PARAGRAFO.repeat(3)}`, status: "CONCLUIDA" } });
  const nova = await prisma.atividadeOs.create({ data: { empresaId, ordemServicoId: os.id, tipoOsId: atv.tipoOsId, tecnicoId: atv.tecnicoId, titulo: "Higienização completa do parque de climatização", status: "CONCLUIDA", dataAgendada: atv.dataAgendada, iniciadaEm: atv.iniciadaEm ?? atv.dataAgendada, concluidaEm: atv.concluidaEm,
    observacao: PARAGRAFO, relatorioConclusao: PARAGRAFO.repeat(4), relatorioProximoPasso: LONGO, equipamentos: { create: atv.equipamentos.map((e) => ({ equipamentoId: e.equipamentoId, feito: true })) } } });
  await prisma.osAnexo.createMany({ data: fotos.slice(0, 40).map((f, i) => ({ ordemServicoId: os.id, atividadeId: nova.id, nome: `foto-${i + 1}.jpg`, tipo: "image/jpeg", tamanho: f.length, conteudo: f, legenda: i % 5 ? null : LONGO })) });
  await prisma.fotoAtendimento.createMany({ data: fotos.slice(40).map((f, i) => ({ empresaId, atividadeId: nova.id, equipamentoId: atv.equipamentos[i % atv.equipamentos.length].equipamentoId, url: f, momento: i % 2 ? "DEPOIS" as const : "ANTES" as const, legenda: i % 7 ? null : "Serpentina da evaporadora após a higienização" })) });
  // Obras: a vazia (só o obrigatório) e a cheia (50 itens em 3 capítulos), com medição, aditivo e termo
  const tk = (n: string) => `doc-obra-${n}`.padEnd(32, "x");
  const magra = await prisma.projeto.create({ data: { empresaId, numero: "DOC-1", titulo: "Instalação", clienteId: vazio.id, situacao: "EM_EXECUCAO", relatorioToken: tk("rel-minimo"),
    termoEntrega: { create: { empresaId, token: tk("termo-minimo") } } } });
  await prisma.projetoMedicao.create({ data: { empresaId, projetoId: magra.id, numero: 1, periodoInicio: new Date("2026-12-01"), periodoFim: new Date("2026-12-15"), situacao: "ENVIADA", base: "ETAPAS", tokenPublico: tk("med-minimo"), valorBruto: 100, valorLiquido: 100,
    itens: { create: [{ empresaId, ordem: 1, descricao: "Instalação", quantidadeContratada: 1, valorUnitario: 100, quantidadePeriodo: 1, valorPeriodo: 100 }] } } });
  await prisma.projetoAditivo.create({ data: { empresaId, projetoId: magra.id, numero: 1, data: new Date("2026-12-10"), motivo: "Prazo", tipos: "PRAZO", situacao: "ENVIADO", prazoNovo: new Date("2027-01-31"), tokenPublico: tk("adi-minimo") } });
  const obra = await prisma.projeto.create({ data: { empresaId, numero: "DOC-2", titulo: "Climatização do centro cirúrgico, da recepção principal e do bloco administrativo do hospital", clienteId: cheio.id, responsavelId: u.id, situacao: "EM_EXECUCAO",
    dataInicio: new Date("2026-11-03"), dataFim: new Date("2027-02-26"), dataInicioReal: new Date("2026-11-04"), valorFechado: 250000, retencaoPercentual: 5, garantiaMeses: 12, relatorioFinanceiro: true, relatorioToken: tk("rel-cheio"),
    etapas: { create: Array.from({ length: 12 }, (_, i) => ({ empresaId, ordem: i + 1, nome: i % 4 ? `Etapa ${i + 1} da instalação` : LONGO, peso: 8.33, avancoManual: Math.min(100, i * 13), dataInicio: new Date("2026-11-03"), dataFim: new Date("2027-01-15") })) },
    termoEntrega: { create: { empresaId, token: tk("termo-cheio") } } } });
  const capitulos = ["Equipamentos", "Rede frigorígena e drenos", "Elétrica e automação do sistema de climatização"];
  const quebrado = (i: number) => 12.5 + (i % 9);
  await prisma.projetoMedicao.create({ data: { empresaId, projetoId: obra.id, numero: 1, periodoInicio: new Date("2026-11-04"), periodoFim: new Date("2026-11-30"), situacao: "ENVIADA", base: "ITENS", tokenPublico: tk("med-cheio"), observacao: PARAGRAFO.repeat(6),
    valorBruto: 98765.43, descontoEntrada: 9876.54, retencaoPercentual: 5, retencaoValor: 4938.27, valorLiquido: 83950.62,
    itens: { create: prod.concat(serv).map((l, i) => ({ empresaId, ordem: i + 1, capitulo: capitulos[Math.floor(i / 17)], codigo: `${Math.floor(i / 17) + 1}.${(i % 17) + 1}`, descricao: l.descricao, unidade: i % 3 ? "un" : "m²", quantidadeContratada: 1234.5 + i, valorUnitario: l.valorUnitario,
      quantidadeAnterior: 0, quantidadePeriodo: quebrado(i), valorPeriodo: dec(totalDoUnitario(quebrado(i), l.valorUnitario)) })) } } });
  await prisma.projetoAditivo.create({ data: { empresaId, projetoId: obra.id, numero: 1, data: new Date("2026-12-10"), motivo: PARAGRAFO.repeat(3), tipos: "ESCOPO,VALOR,PRAZO", situacao: "ENVIADO", prazoAnterior: new Date("2027-02-26"), prazoNovo: new Date("2027-03-31"), valor: 8450.9, observacao: PARAGRAFO, tokenPublico: tk("adi-cheio"),
    itens: { create: prod.slice(0, 12).map((l, i) => ({ empresaId, ordem: i + 1, tipo: i % 2 ? "NOVO" : "ALTERACAO", capitulo: capitulos[i % 3], codigo: `9.${i}`, descricao: l.descricao, unidade: "un", quantidadeAnterior: i % 2 ? 0 : 10, quantidade: i % 2 ? l.quantidade : -2.5, valorUnitario: l.valorUnitario, valor: dec(totalDoUnitario(i % 2 ? l.quantidade : -2.5, l.valorUnitario)) })) } } });
  console.log("Documentos do robô: orçamento, proposta, fatura, recibo, pedido de compra, OS e obra (mínimo e cheio).");
}

main().catch((e) => { console.error(e.message ?? e); process.exitCode = 1; }).finally(() => prisma.$disconnect());
