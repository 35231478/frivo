/**
 * Decimal do Prisma nas páginas do escritório — o que vai ao componente cliente atravessa a fronteira?
 * Com PostgreSQL real e as páginas de verdade, montadas até a fronteira (tests/unit/helpers/fronteira-cliente):
 *  - a página da OS com item de orçamento (e materiais), a pendência de orçamento da vistoria (#425) aberta,
 *    serviço adicional com valor, orçamento ligado e medição com conta a receber: nenhum Decimal vai ao cliente,
 *    os valores chegam como número (3, 180, 540) e o verCusto continua decidindo o custo; outra empresa = 404;
 *  - a varredura: cada página do escritório (OS, orçamento, contrato, financeiro, estoque, compras e projetos)
 *    montada com dados que têm Decimal em todas as colunas que ela lê — nenhuma entrega Decimal ao cliente;
 *  - Configurações: todo item do menu (Dados da empresa com multa e juros do boleto incluídos) — nenhum entrega Decimal.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5433/frivo" npx vitest run tests/unit/decimal-paginas-pg --maxWorkers=1
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { SECOES_CONFIGURACOES } from "@/lib/navegacao/configuracoes";
import { conferirFronteira, datasEmTexto, decimaisEm } from "./helpers/fronteira-cliente";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_decimal_paginas_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/navigation", () => ({
  notFound: () => { throw new Error("NOT_FOUND"); },
  redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); },
  permanentRedirect: (u: string) => { throw new Error(`REDIRECT ${u}`); },
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {}, back: () => {}, prefetch: () => {} }),
  usePathname: () => "/", useSearchParams: () => new URLSearchParams(), useParams: () => ({}),
}));
// O painel inicial lê a preferência num cookie: fora de um pedido do Next, sem cookie nenhum
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, getAll: () => [], has: () => false }), headers: async () => new Headers() }));
vi.setConfig({ testTimeout: 90_000 });

const logar = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1", role = "ADMIN", id = "u1") => {
  sessao.atual = { user: { id, name: "Ana", email: `${id}@x.com`, empresaId, role, permissoes, tecnicoId: null } };
};
const D = (s: string) => new Date(`${s}T12:00:00.000Z`);

describe.skipIf(!URL_PG)("Decimal não atravessa para o cliente nas páginas do escritório (PostgreSQL real)", () => {
  let prisma: any;

  async function pagina(arquivo: string, params: Record<string, string> = {}, searchParams: Record<string, string> = {}) {
    const { default: Pagina } = await import(/* @vite-ignore */ `@/app/(dashboard)/${arquivo}`);
    const arvore = await Pagina({ params: Promise.resolve(params), searchParams: Promise.resolve(searchParams) });
    return { arvore, ...(await conferirFronteira(`app/(dashboard)/${arquivo}.tsx`, arvore)) };
  }

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictícia", cnpj: "12345678000190", email: "e1@x.com" },
      { id: "e2", nome: "Outra Fictícia", cnpj: "98765432000110", email: "e2@x.com" },
    ] });
    await prisma.configuracao.create({ data: { empresaId: "e1", issAliquota: 5 } });
    // "Leads do site" nasce desligado (QA-06): ligado aqui para a varredura abrir a tela
    await prisma.empresaModulo.create({ data: { empresaId: "e1", modulo: "leadsSite", ativo: true } });
    await prisma.usuario.createMany({ data: [
      { id: "u1", empresaId: "e1", nome: "Ana", email: "u1@x.com", senha: "x", role: "ADMIN" },
      { id: "u2", empresaId: "e2", nome: "Beto", email: "u2@x.com", senha: "x", role: "ADMIN" },
    ] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hotel Exemplo Ltda", cpfCnpj: "11222333000181" } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz", cidade: "Cidade Teste", estado: "MG" } });
    await prisma.servico.create({ data: { id: "s1", empresaId: "e1", codigo: "PREV", nome: "Manutenção Preventiva", valorPadrao: 180, aliquotaISS: 5 } });
    await prisma.produto.create({ data: { id: "p1", empresaId: "e1", codigo: 101, nome: "Tubo de cobre", unidade: "m", valorPadrao: 25.5, saldo: 12.5, margemVenda: 30 } });
    await prisma.movimentacaoEstoque.create({ data: { empresaId: "e1", produtoId: "p1", tipo: "ENTRADA", origem: "COMPRA", quantidade: 12.5, saldoApos: 12.5, custoUnitario: 12.3456, data: D("2026-11-01") } });

    // A OS: item de orçamento (com material), atividade, serviço adicional, orçamento ligado, medição com conta a receber
    await prisma.ordemServico.create({ data: { id: "os1", empresaId: "e1", numero: "OS-0001", clienteId: "c1", unidadeId: "un1", criadoPorId: "u1", status: "EM_ANDAMENTO", descricao: "Vistoria do split" } });
    await prisma.atividadeOs.create({ data: { id: "at1", empresaId: "e1", ordemServicoId: "os1", titulo: "Vistoria", status: "CONCLUIDA", precisaOrcamento: true, precisaOrcamentoObs: "Trocar o capacitor" } });
    await prisma.osItemOrcamento.create({ data: {
      id: "it1", ordemServicoId: "os1", servicoId: "s1", descricao: "Manutenção Preventiva", quantidade: 3, valorUnitario: 180, valorTotal: 540, valorBase: 500, ajusteMateriais: 40, ordem: 0,
      materiais: { create: [{ ordemServicoId: "os1", produtoId: "p1", descricao: "Tubo de cobre", unidade: "m", comportamento: "INCLUSO_NO_SERVICO", quantidade: 2.5, quantidadePadrao: 2, valorVendaUnit: 25.5, custoUnit: 12.3456, ordem: 0 }] },
    } });
    // #425: a pendência de orçamento da vistoria, aberta (o técnico marcou "Precisa de orçamento")
    await prisma.osPendenciaOrcamento.create({ data: { empresaId: "e1", ordemServicoId: "os1", origem: "TECNICO", atividadeId: "at1", prazoEm: D("2026-12-20"), situacao: "ABERTA" } });
    await prisma.servicoAdicional.create({ data: { empresaId: "e1", ordemServicoId: "os1", atividadeId: "at1", descricao: "Troca do capacitor", valor: 85.9 } });
    await prisma.orcamento.create({ data: {
      id: "orc1", empresaId: "e1", codigo: "ORC-0001", nome: "Reparo do split", clienteId: "c1", criadoPorId: "u1", tokenPublico: "tok-orc1", status: "APROVADO",
      totalServicos: 540, totalProdutos: 51, desconto: 10, totalGeral: 581, issAliquota: 5, valorIss: 27, osOrigemId: "os1",
      servicos: { create: [{ id: "os-s1", servicoId: "s1", descricao: "Manutenção Preventiva", quantidade: 3, valorUnitario: 180, valorTotal: 540, ordem: 0 }] },
      produtos: { create: [{ produtoId: "p1", descricao: "Tubo de cobre", quantidade: 2, valorUnitario: 25.5, valorTotal: 51, ordem: 0 }] },
      ordensServico: { create: [{ ordemServicoId: "os1" }] },
    } });
    await prisma.medicao.create({ data: {
      id: "med1", empresaId: "e1", clienteId: "c1", numero: "MED-0001", tokenPublico: "tok-med1", status: "APROVADA", valorTotal: 540, valorLiquido: 530, descontoValor: 10,
      itens: { create: [{ ordemServicoId: "os1", descricao: "OS-0001", quantidade: 1, valorUnitario: 540, valorTotal: 540 }] },
      contasReceber: { create: [{ empresaId: "e1", clienteId: "c1", numero: "CR-0001", descricao: "Medição MED-0001", valor: 530, valorRecebido: 100, dataVencimento: D("2026-12-15") }] },
    } });
    // A OS de outra empresa (multiempresa): mesma forma
    await prisma.cliente.create({ data: { id: "c2", empresaId: "e2", nome: "Padaria Teste", cpfCnpj: "11222333000181" } });
    await prisma.ordemServico.create({ data: { id: "os2", empresaId: "e2", numero: "OS-0001", clienteId: "c2", criadoPorId: "u2", descricao: "Outra" } });
    await prisma.osItemOrcamento.create({ data: { id: "it2", ordemServicoId: "os2", descricao: "Serviço", quantidade: 1, valorUnitario: 99, valorTotal: 99 } });

    // Para a varredura: um registro de cada, com Decimal (e casas) em todas as colunas que as páginas leem
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "João Silva", cpf: "11122233344", telefone: "11999990000", salario: 3200.5,
      folha: { create: { empresaId: "e1", valorDiaria: 150.25, adicionalPercent: 30, valeTransporte: 220.4, planoSaude: 310.9, descontos: 45.1 } } } });
    await prisma.atividadeMaterial.create({ data: { empresaId: "e1", ordemServicoId: "os1", atividadeId: "at1", produtoId: "p1", descricao: "Tubo de cobre", quantidade: 1.75, baixado: 0.5, clientId: "cli-mat-1" } });
    await prisma.despesaCampo.create({ data: { empresaId: "e1", tecnicoId: "t1", usuarioId: "u1", ordemServicoId: "os1", categoria: "COMBUSTIVEL", valor: 87.35, data: D("2026-11-20"), pagamento: "PROPRIO", clientId: "cli-desp-1" } });
    await prisma.orcamento.create({ data: {
      id: "orc2", empresaId: "e1", codigo: "ORC-0002", nome: "Instalação (rascunho)", clienteId: "c1", criadoPorId: "u1", tokenPublico: "tok-orc2", status: "RASCUNHO",
      totalServicos: 900, totalProdutos: 76.5, desconto: 0, totalGeral: 976.5, descontoServicos: 2.5, descontoProdutos: 1.25, issAliquota: 5, valorIss: 45,
      servicos: { create: [{ id: "orc2-s1", servicoId: "s1", descricao: "Instalação", quantidade: 2, valorUnitario: 450, valorTotal: 900, valorBase: 860, ajusteMateriais: 40, metrosLinha: 4.5, metrosPadrao: 3, valorMetroAdicional: 55.5, ordem: 0 }] },
      produtos: { create: [{ produtoId: "p1", descricao: "Tubo de cobre", quantidade: 3, valorUnitario: 25.5, valorTotal: 76.5, ordem: 0 }] },
    } });
    await prisma.orcamentoMaterial.create({ data: { orcamentoId: "orc2", orcamentoServicoId: "orc2-s1", produtoId: "p1", descricao: "Tubo de cobre", comportamento: "INCLUSO_NO_SERVICO", quantidade: 1.5, quantidadePadrao: 1, valorVendaUnit: 25.5, custoUnit: 12.3456, quantidadePorMetro: 1.25 } });
    await prisma.contrato.create({ data: {
      id: "ct1", empresaId: "e1", clienteId: "c1", numero: "CT-0001", tipo: "MANUTENCAO_PREVENTIVA", dataInicio: D("2026-01-01"), servicoId: "s1",
      valorMensal: 1500.5, valorTotal: 18006, reajustePercentual: 4.567, unidades: { create: [{ unidadeId: "un1" }] },
      reajustes: { create: [{ empresaId: "e1", indice: "IPCA", percentual: 4.5, valorAnterior: 1435.9, valorNovo: 1500.5 }] },
    } });
    await prisma.medicao.create({ data: {
      id: "med2", empresaId: "e1", clienteId: "c1", contratoId: "ct1", numero: "MED-0002", tokenPublico: "tok-med2", status: "RASCUNHO", valorTotal: 1500.5, valorLiquido: 1500.5, retIssAliquota: 2,
      itens: { create: [{ descricao: "Mensalidade", quantidade: 1, valorUnitario: 1500.5, valorTotal: 1500.5, aliquotaISS: 2 }] },
    } });
    await prisma.contaReceber.create({ data: { id: "cr2", empresaId: "e1", clienteId: "c1", numero: "CR-0002", descricao: "Avulsa", valor: 250.75, valorRecebido: 50.25, dataVencimento: D("2026-12-10"),
      recebimentos: { create: [{ empresaId: "e1", valor: 50.25, data: D("2026-11-30") }] } } });
    await prisma.fornecedor.create({ data: { id: "f1", empresaId: "e1", nome: "Refrigeração Fictícia", documento: "33444555000166" } });
    await prisma.contaPagar.create({ data: { id: "cp1", empresaId: "e1", numero: "CP-0001", fornecedor: "Refrigeração Fictícia", fornecedorId: "f1", descricao: "Compra de tubos", valorTotal: 300.4, valorPago: 100.1, saldoRestante: 200.3, dataVencimento: D("2026-12-12"),
      pagamentos: { create: [{ valor: 100.1, jurosMulta: 1.5, dataPagamento: D("2026-11-28") }] } } });
    await prisma.notaCompra.create({ data: { id: "nc1", empresaId: "e1", fornecedorId: "f1", chaveAcesso: "35261133444555000166550010000001231000001234", numero: "123", serie: "1", dataEmissao: D("2026-11-25"), valorTotal: 255.5, xml: "<nfe/>", emitenteNome: "Refrigeração Fictícia", emitenteCnpj: "33444555000166",
      itens: { create: [{ numeroItem: 1, codigoFornecedor: "TB-1", descricaoFornecedor: "TUBO COBRE 1/4", unidade: "M", quantidade: 10.5, valorUnitario: 24.3333, valorTotal: 255.5, fatorConversao: 1.5, produtoId: "p1", precoVenda: 31.9, margemVenda: 30 }] } } });
    await prisma.notaFiscal.create({ data: { id: "nf1", empresaId: "e1", clienteId: "c1", origem: "MEDICAO", ambiente: "HOMOLOGACAO", grupo: "g1", valorServicos: 540, aliquotaIss: 5, valorDesconto: 10, discriminacao: "Serviços", tomadorCpfCnpj: "11222333000181", tomadorNome: "Hotel Exemplo Ltda",
      itens: { create: [{ descricao: "Manutenção", quantidade: 1, valorTotal: 540, valorDesconto: 10 }] } } });
    await prisma.contagemEstoque.create({ data: { id: "cg1", empresaId: "e1", numero: 1, responsavelId: "u1",
      itens: { create: [{ empresaId: "e1", produtoId: "p1", quantidade: 11.5, saldoSistema: 12.5, custoUnitario: 12.3456 }] } } });
    await prisma.pedidoCompraInterno.create({ data: { id: "pc1", empresaId: "e1", numero: "PCI-2026-0001", solicitanteId: "u1", status: "COTANDO",
      itens: { create: [{ produtoId: "p1", descricao: "Tubo de cobre", quantidade: 10.5, valorEstimado: 250.4 }] } } });
    await prisma.projeto.create({ data: { id: "pj1", empresaId: "e1", numero: "PRJ-0001", titulo: "Obra do hotel", clienteId: "c1", valorFechado: 50000.5, retencaoPercentual: 5, avancoManual: 12.5,
      etapas: { create: [{ id: "pje1", empresaId: "e1", ordem: 0, nome: "Infra", peso: 40, quantidadePrevista: 120.5, valor: 20000.25 }] },
      parcelas: { create: [{ empresaId: "e1", tipo: "ENTRADA", ordem: 0, vencimento: D("2026-12-01"), valor: 10000.1 }] } } });
    await prisma.projetoCapitulo.create({ data: { id: "pjc1", empresaId: "e1", projetoId: "pj1", planilha: "MATERIAIS", ordem: 0, nome: "Tubulação",
      itens: { create: [{ empresaId: "e1", projetoId: "pj1", planilha: "MATERIAIS", ordem: 0, descricao: "Tubo", quantidade: 120.5, valorUnitario: 24.3333, pessoas: 2.5, dias: 3.5 }] } } });
    await prisma.projetoOs.create({ data: { empresaId: "e1", projetoId: "pj1", ordemServicoId: "os1", etapaId: "pje1", quantidadeExecutada: 10.5 } });
    // As outras telas do escritório (cadastros, configurações, frota, ART, desempenho)
    await prisma.equipamento.create({ data: { id: "eq1", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "Daikin", modelo: "FTXS", nome: "Split Sala 1" } });
    await prisma.veiculo.create({ data: { id: "v1", empresaId: "e1", placa: "ABC1D23", modelo: "Fiorino",
      manutencoes: { create: [{ descricao: "Troca de óleo", dataRealizacao: D("2026-11-10"), custo: 289.9 }] } } });
    await prisma.art.create({ data: { id: "art1", empresaId: "e1", clienteId: "c1", numero: "ART-123", valor: 99.64 } });
    await prisma.tabelaPreco.create({ data: { id: "tp1", empresaId: "e1", nome: "Tabela Hotel",
      itens: { create: [{ servicoId: "s1", valorFixo: 170.5, descontoPercent: 5.25, valorFinal: 161.55 }] } } });
    await prisma.kitMaterial.create({ data: { id: "kit1", empresaId: "e1", nome: "Kit instalação", comprimentoPadrao: 3.5, valorMetroAdicional: 55.5,
      itens: { create: [{ produtoId: "p1", quantidade: 3.5 }] } } });
    await prisma.servicoMaterial.create({ data: { servicoId: "s1", produtoId: "p1", quantidade: 1.25 } });
    await prisma.comissaoRegra.create({ data: { empresaId: "e1", quemTipo: "PAPEL", sobreTipo: "TODOS", base: "PERCENTUAL", valor: 2.5, papel: "EXECUTOR" } });
    await prisma.pedidoCliente.create({ data: { empresaId: "e1", clienteId: "c1", numero: "PC-77", data: D("2026-11-15"), valor: 581.25, ordens: { connect: [{ id: "os1" }] } } });
    logar();
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("página da OS com item de orçamento e pendência de orçamento: nada de Decimal ao cliente; valores como número; verCusto decide o custo", async () => {
    logar();
    const { arvore, problemas, clientes } = await pagina("ordens/[id]/page", { id: "os1" });
    expect(problemas).toEqual([]);
    const props = (arvore as any).props;
    expect(clientes.map((c) => c.nome)).toContain("OsDetalhe");
    // o que vai ao cliente é serializável: nenhum Decimal e o JSON de ida e volta igual ao original (datas viram texto, como no RSC)
    expect(decimaisEm(props)).toEqual([]);
    expect(JSON.parse(JSON.stringify(props.os))).toEqual(datasEmTexto(props.os));
    const item = props.os.itensOrcamento[0];
    expect([item.quantidade, item.valorUnitario, item.valorTotal, item.valorBase, item.ajusteMateriais]).toEqual([3, 180, 540, 500, 40]);
    expect(item.materiais[0]).toMatchObject({ quantidade: 2.5, quantidadePadrao: 2, valorVendaUnit: 25.5, custoUnit: 12.3456 });
    expect(props.verCusto).toBe(true);
    expect(props.os.servicosAdicionais[0].valor).toBe(85.9);
    expect(props.os.orcamentos[0].orcamento.totalGeral).toBe(581);
    expect(props.os.medicoes[0].valorTotal).toBe(540);
    expect(props.os.medicoes[0].contasReceber[0].valor).toBe(530);
    expect(props.os.orcamentoOrigem).toBeNull();

    // Sem "ver custo" (supervisor de OS): o custo continua fora (a chave some) e o resto chega como número
    logar(montarPermissoes({ ordens: ["visualizar", "criar", "editar"] }), "e1", "OPERADOR");
    const sup = await pagina("ordens/[id]/page", { id: "os1" });
    expect(sup.problemas).toEqual([]);
    const supProps = (sup.arvore as any).props;
    expect(supProps.verCusto).toBe(false);
    expect(JSON.stringify(supProps.os.itensOrcamento)).not.toMatch(/custoUnit/);
    expect(supProps.os.itensOrcamento[0]).toMatchObject({ quantidade: 3, valorUnitario: 180, valorTotal: 540 });
    expect(supProps.os.itensOrcamento[0].materiais[0]).toMatchObject({ quantidade: 2.5, valorVendaUnit: 25.5 });

    // Multiempresa: a OS de outra empresa não existe para quem é da e1
    logar();
    await expect(pagina("ordens/[id]/page", { id: "os2" })).rejects.toThrow("NOT_FOUND");
  });

  it("OS que ficou para trás: o ajuste da abertura já aparece na primeira leitura, com a linha no histórico", async () => {
    logar();
    await prisma.ordemServico.create({ data: { id: "os-atras", empresaId: "e1", numero: "OS-0900", clienteId: "c1", criadoPorId: "u1", descricao: "Atrasada", status: "ABERTA",
      atividades: { create: [{ id: "at-atras", empresaId: "e1", titulo: "Visita", status: "EM_ANDAMENTO" }] } } });
    const abrir = async () => ((await pagina("ordens/[id]/page", { id: "os-atras" })).arvore as any).props.os;
    const primeira = await abrir();
    expect(primeira.status).toBe("EM_ANDAMENTO");
    expect(primeira.dataInicio).not.toBeNull();
    expect(primeira.historico.map((h: any) => [h.acao, h.detalhes])).toEqual([["Status automático", "ABERTA → EM_ANDAMENTO"]]);
    // Sem nada para ajustar, abrir de novo mostra o mesmo
    expect((await abrir()).historico).toHaveLength(1);
    await prisma.ordemServico.delete({ where: { id: "os-atras" } });
  });

  it("editar contrato: o formulário recebe valor mensal/total, % de reajuste e o histórico como número; quem só vê vai para a visualização", async () => {
    logar();
    const { problemas, clientes } = await pagina("contratos/[id]/editar/page", { id: "ct1" });
    expect(problemas).toEqual([]);
    const form = clientes.find((c) => c.nome === "ContratoForm")!.props.initialData as any;
    expect([form.valorMensal, form.valorTotal, form.reajustePercentual]).toEqual([1500.5, 18006, 4.567]);
    expect(form.reajustes[0]).toMatchObject({ percentual: 4.5, valorAnterior: 1435.9, valorNovo: 1500.5 });
    expect(form.dataInicio).toBeInstanceOf(Date);
    expect(decimaisEm(form)).toEqual([]);
    logar(montarPermissoes({ contratos: ["visualizar"] }), "e1", "OPERADOR");
    await expect(pagina("contratos/[id]/editar/page", { id: "ct1" })).rejects.toThrow("REDIRECT /contratos/ct1");
    logar(permissoesTotais(), "e2", "ADMIN", "u2");
    await expect(pagina("contratos/[id]/editar/page", { id: "ct1" })).rejects.toThrow("NOT_FOUND");
  });

  it("pedidos de compra (lista): a linha que vai à <ListaCompras> chega sem Decimal, com a quantidade por extenso", async () => {
    logar();
    const { problemas, clientes } = await pagina("compras/pedidos/page");
    expect(problemas).toEqual([]);
    const linhas = clientes.find((c) => c.nome === "ListaCompras")!.props.linhas as any[];
    expect(linhas.map((l) => l.itens)).toEqual(["Tubo de cobre (10,5 un)"]);
    // outra empresa não vê o pedido
    logar(permissoesTotais(), "e2", "ADMIN", "u2");
    expect(((await pagina("compras/pedidos/page")).clientes.find((c) => c.nome === "ListaCompras")!.props.linhas as any[])).toEqual([]);
  });

  // [arquivo da página, params, searchParams] — cada uma montada com os dados acima (admin da e1)
  const PAGINAS: [string, Record<string, string>?, Record<string, string>?][] = [
    ["ordens/page"], ["ordens/[id]/page", { id: "os1" }], ["ordens/[id]/atividades/[atividadeId]/executar/page", { id: "os1", atividadeId: "at1" }],
    ["ordens/etapas/page"],
    // Relatórios do Operacional (ordens/cumprimento só redireciona para a aba Prazos): cada aba e a lista em reais
    ...["atividades", "formularios", "pontuacao", "mapa", "orcamentos", "ordens", "prazos"].map((aba): [string, Record<string, string>, Record<string, string>] => ["relatorios/page", {}, { aba, periodo: "todos" }]),
    ["relatorios/page", {}, { aba: "orcamentos", periodo: "todos", lista: "orc-aprovados" }], ["relatorios/page", {}, { aba: "ordens", periodo: "todos", lista: "os-abertas" }], ["relatorios/page", {}, { aba: "prazos", periodo: "todos", lista: "prazos" }],
    ["orcamentos/page"], ["orcamentos/[id]/page", { id: "orc1" }], ["orcamentos/[id]/page", { id: "orc2" }], ["orcamentos/[id]/editar/page", { id: "orc2" }],
    ["orcamentos/novo/page"], ["orcamentos/novo/page", {}, { osId: "os1" }],
    ["contratos/page"], ["contratos/[id]/page", { id: "ct1" }], ["contratos/[id]/editar/page", { id: "ct1" }], ["contratos/novo/page"],
    ["contratos/reajustes/page"], ["contratos/relatorio/page"],
    ["financeiro/page"], ["financeiro/contas-receber/page"], ["financeiro/contas-receber/nova/page"],
    ["financeiro/contas-pagar/page"], ["financeiro/contas-pagar/[id]/editar/page", { id: "cp1" }], ["financeiro/contas-pagar/nova/page"],
    ["financeiro/faturas/page"], ["financeiro/faturas/[id]/page", { id: "med1" }], ["financeiro/faturas/[id]/page", { id: "med2" }], ["financeiro/faturas/[id]/editar/page", { id: "med2" }],
    // (financeiro/medicoes/page só redireciona para as faturas; ordens/nova/page é "use client" e só o layout é servidor)
    ["financeiro/faturas/nova/page"],
    ["financeiro/notas-fiscais/page"], ["financeiro/fiscal/page"], ["financeiro/fluxo-caixa/page"], ["financeiro/faturamento-contratos/page"],
    ["financeiro/despesas-campo/page"], ["financeiro/contas-financeiras/page"],
    // (financeiro/fornecedores/page só redireciona para a tela única; o cadastro só de fornecedor é clientes/fornecedor/[id])
    ["financeiro/custo-pessoal/page"], ["financeiro/custo-pessoal/colaborador/[id]/page", { id: "t1" }], ["financeiro/custo-pessoal/encargos/page"], ["financeiro/custo-pessoal/importar/page"],
    ["estoque/page"], ["estoque/[produtoId]/page", { produtoId: "p1" }], ["estoque/contagens/page"], ["estoque/contagens/[id]/page", { id: "cg1" }], ["estoque/contagens/[id]/contar/page", { id: "cg1" }],
    ["estoque/notas/page"], ["estoque/notas/[id]/page", { id: "nc1" }], ["estoque/separacao/page"], ["estoque/separacao/[osId]/page", { osId: "os1" }],
    ["estoque/devolucao/page"], ["estoque/devolucao/[osId]/page", { osId: "os1" }],
    ["compras/pedidos/page"], ["compras/pedidos/[id]/page", { id: "pc1" }], ["compras/pedidos/novo/page"],
    ["projetos/page"], ["projetos/[id]/page", { id: "pj1" }],
  ];

  // As demais páginas de servidor do escritório (fora das áreas acima), para a mesma regra
  const OUTRAS: [string, Record<string, string>?, Record<string, string>?][] = [
    // (as rotas antigas que só redirecionam — tecnicos/*, equipes/page, equipes/novo, prazos, configuracoes/<item> — ficam de fora:
    // o item de configuração é montado pela própria página de Configurações, com ?secao=)
    ["dashboard/page"], ["pendencias/page"], ["calendario/page"], ["mapa/page"], ["atendimento/page"], ["conversas/page"],
    ["clientes/page"], ["clientes/[id]/page", { id: "c1" }], ["clientes/[id]/editar/page", { id: "c1" }], ["clientes/novo/page"],
    ["clientes/fornecedor/[id]/page", { id: "f1" }],
    ["equipamentos/page"], ["equipamentos/[id]/page", { id: "eq1" }], ["equipamentos/[id]/editar/page", { id: "eq1" }], ["equipamentos/novo/page"],
    ["colaboradores/page"], ["colaboradores/[id]/editar/page", { id: "t1" }], ["colaboradores/novo/page"],
    ["veiculos/page"], ["veiculos/[id]/editar/page", { id: "v1" }], ["veiculos/novo/page"], ["veiculos/checklist/page"],
    ["arts/page"], ["pmoc/page"], ["pmoc/novo/page"], ["qrcodes/page"], ["leads-site/page"], ["admissoes/page"],
    ["documentacao-equipe/page"], ["documentacao-equipe/novo/page"],
    ["desempenho/page"], ["desempenho/colaborador/[id]/page", { id: "t1" }], ["desempenho/configuracao/page"], ["desempenho/fechamento/page"], ["desempenho/premiacoes/page"], ["desempenho/revisao/page"],
    ["configuracoes/page"],
    // Todo item de Configurações, tirado do próprio menu (um item novo entra sozinho na varredura): foi um item fora
    // da lista antiga (Dados da empresa, com a multa e os juros do boleto) que levou Decimal ao cliente
    ...SECOES_CONFIGURACOES.flatMap((s) => s.subgrupos.flatMap((g) => g.itens.filter((i) => !i.pagina)
      .map((i): [string, Record<string, string>, Record<string, string>] => ["configuracoes/page", {}, { aba: s.id, secao: i.id }]))),
    ["configuracoes/checklists-veiculo/page"],
  ];

  async function varrer(lista: typeof PAGINAS) {
    const achados: Record<string, string[]> = {};
    const montadas: string[] = [];
    for (const [arquivo, params = {}, busca = {}] of lista) {
      logar();
      const chave = `${arquivo} ${JSON.stringify({ ...params, ...busca })}`;
      try {
        const r = await pagina(arquivo, params, busca);
        if (r.problemas.length) achados[chave] = r.problemas;
        montadas.push(`${chave}: ${r.clientes.length} cliente(s)`);
      } catch (e) {
        achados[chave] = [`não montou: ${(e as Error).message.split("\n")[0]}`];
      }
    }
    if (process.env.DECIMAL_VERBOSO) console.log(montadas.join("\n"));
    return achados;
  }

  it("varredura: nenhuma página do escritório (OS, orçamento, contrato, financeiro, estoque, compras, projetos) entrega Decimal ao cliente", async () => {
    expect(await varrer(PAGINAS)).toEqual({});
  });

  it("varredura: nem as demais páginas do escritório (cadastros, configurações, frota, ART, desempenho)", async () => {
    expect(await varrer(OUTRAS)).toEqual({});
  });
});
