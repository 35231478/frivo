/**
 * Projetos / obras (O-3, PR C) — orçado × realizado × comprometido, as margens e os avisos de custo, com Prisma real e
 * PostgreSQL real. Contas feitas à mão nos comentários. Dados fictícios.
 *
 * A obra: valor fechado R$ 30.000,00, em execução. Planilha de custo: Rede (tubo 100 m × 12,00 = 1.200,00, na etapa Rede);
 * Mão de obra (3 pessoas × 10 dias × 200,00 = 6.000,00); Terceiros (4.000,00). Orçado: 11.200,00.
 *
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/projetos-orcado-realizado-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_projetos_orcado_realizado_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

describe.skipIf(!URL_PG)("Projetos O-3, PR C — orçado × realizado e os avisos de custo (PostgreSQL real)", () => {
  let prisma: any;
  let obra: string, E1: string, os1: string, os2: string;
  const dias = (n: number) => new Date(Date.now() + n * 86_400_000);

  const mover = async (produtoId: string, operacao: string, valor: number, extra: Record<string, unknown> = {}) => {
    const { movimentar } = await import("@/lib/estoque/servidor");
    await movimentar({ empresaId: "e1", produtoId, operacao: operacao as never, valor, usuarioId: "uA", ...extra } as never);
  };
  let chave = 0;
  const nota = (status: string, lancadaEm: Date | null, itens: any[], extra: Record<string, unknown> = {}) => prisma.notaCompra.create({ data: {
    empresaId: "e1", fornecedorId: "f1", chaveAcesso: `35270100000000000000550010000${String(++chave).padStart(5, "0")}1000000011`, numero: String(100 + chave), serie: "1", dataEmissao: new Date(),
    valorTotal: 1, status, lancadaEm, xml: "<nfe/>", emitenteNome: "Distribuidora Frio Sul (fictícia)", emitenteCnpj: "11111111000191", itens: { create: itens }, ...extra,
  } });
  const novaOs = async (numero: string, etapaId: string, status: string) => {
    const o = await prisma.ordemServico.create({ data: { empresaId: "e1", numero, clienteId: "c1", criadoPorId: "uA", descricao: `OS ${numero} (fictícia)`, status } });
    await prisma.projetoOs.create({ data: { empresaId: "e1", projetoId: obra, etapaId, ordemServicoId: o.id, origem: "VINCULADA" } });
    return o.id as string;
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Ventura Climatização (fictícia)", cnpj: "04.252.011/0001-10", email: "e@x.exemplo" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "o@x.exemplo" },
    ] });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Gabriela (fictícia)", email: "g@x.exemplo", senha: "x" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Condomínio Aurora (fictício)", cpfCnpj: "11222333000181" } });
    await prisma.fornecedor.create({ data: { id: "f1", empresaId: "e1", nome: "Distribuidora Frio Sul (fictícia)" } });
    // Rita: PJ, R$ 4.400,00 ÷ 220 h = R$ 20,00 por hora
    await prisma.tecnico.create({ data: { id: "rita", empresaId: "e1", nome: "Rita Campos (fictícia)", cpf: "00000000191", telefone: "62999990001", salario: 4400 } });
    await prisma.colaboradorFolha.create({ data: { empresaId: "e1", colaboradorId: "rita", regime: "PJ", horasMes: 220 } });
  }, 180_000);
  afterAll(async () => { await prisma?.$disconnect(); execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  beforeEach(async () => {
    await prisma.contaPagar.deleteMany({});
    await prisma.notaCompra.deleteMany({});
    await prisma.pedidoCompraInterno.deleteMany({});
    await prisma.movimentacaoEstoque.deleteMany({});
    await prisma.projeto.deleteMany({});
    await prisma.ordemServico.deleteMany({});
    await prisma.produto.deleteMany({});
    await prisma.produto.createMany({ data: [
      { id: "tubo", empresaId: "e1", codigo: 10, nome: "Tubo de cobre 1/4 (fictício)", unidade: "m" },
      { id: "frete", empresaId: "e1", codigo: 11, nome: "Frete (fictício)", unidade: "vb", controlaEstoque: false },
    ] });
    obra = (await prisma.projeto.create({ data: { empresaId: "e1", numero: "OBR-1", titulo: "Sede (fictícia)", clienteId: "c1", valorFechado: 30000, situacao: "EM_EXECUCAO" } })).id;
    E1 = (await prisma.projetoEtapa.create({ data: { empresaId: "e1", projetoId: obra, ordem: 1, nome: "Rede frigorígena", peso: 100 } })).id;
    const E2 = (await prisma.projetoEtapa.create({ data: { empresaId: "e1", projetoId: obra, ordem: 2, nome: "Vistoria", peso: 0 } })).id;
    const cap = async (ordem: number, nome: string, grupo: string) => (await prisma.projetoCapitulo.create({ data: { empresaId: "e1", projetoId: obra, planilha: "CUSTO", ordem, codigo: String(ordem), nome, grupo } })).id;
    const c1 = await cap(1, "Rede", "MATERIAL"), c2 = await cap(2, "Mão de obra", "MAO_DE_OBRA"), c3 = await cap(3, "Terceiros", "TERCEIROS");
    const item = (capituloId: string, d: Record<string, unknown>) => prisma.projetoItem.create({ data: { empresaId: "e1", projetoId: obra, capituloId, planilha: "CUSTO", ordem: 1, ...d } });
    await item(c1, { descricao: "Tubo", unidade: "m", quantidade: 100, valorUnitario: 12, produtoId: "tubo", etapaId: E1 });
    await item(c2, { descricao: "Instalador", unidade: "dia", quantidade: 30, valorUnitario: 200, pessoas: 3, dias: 10 });
    await item(c3, { descricao: "Içamento", unidade: "vb", quantidade: 1, valorUnitario: 4000 });
    // As OS da Rede: 2 concluídas e 2 agendadas → o avanço da Rede (peso 100) é 50%. A Vistoria (sem material) tem uma concluída.
    os1 = await novaOs("OS-901", E1, "CONCLUIDA"); os2 = await novaOs("OS-902", E1, "CONCLUIDA");
    await novaOs("OS-903", E1, "AGENDADA"); await novaOs("OS-904", E1, "AGENDADA"); await novaOs("OS-905", E2, "CONCLUIDA");
    // Realizado: 20 m de tubo saem para a OS-901 (comprado a 12,00) = 240,00; Rita 8 h na OS-901 × 20,00 = 160,00; o içamento 4.800,00
    await mover("tubo", "ENTRADA", 100, { custoUnitario: 12, origem: "COMPRA" });
    await mover("tubo", "SAIDA", 20, { origem: "OS", refId: os1 });
    await prisma.atividadeOs.create({ data: { empresaId: "e1", ordemServicoId: os1, titulo: "Rede (fictícia)", status: "CONCLUIDA", tecnicoId: "rita", iniciadaEm: new Date("2027-01-04T11:00:00Z"), concluidaEm: new Date("2027-01-04T19:00:00Z") } });
    await prisma.contaPagar.create({ data: { empresaId: "e1", numero: "CP-1", fornecedor: "Içamentos (fictício)", descricao: "Içamento", valorTotal: 4800, saldoRestante: 4800, status: "PENDENTE", projetoId: obra } });
    // Comprometido: pedido da obra em cotação — tubo 50 m sem valor (o último custo, 12,00 = 600,00) e 10 suportes a 15,00 (150,00)
    await prisma.pedidoCompraInterno.create({ data: { empresaId: "e1", numero: "PCI-1", projetoId: obra, solicitanteId: "uA", status: "COTANDO", itens: { create: [
      { produtoId: "tubo", descricao: "Tubo", quantidade: 50, unidade: "m" }, { descricao: "Suporte", quantidade: 10, unidade: "un", valorEstimado: 15 },
    ] } } });
  });

  it("orçado × realizado × comprometido por capítulo e por grupo, e as margens (as contas à mão)", async () => {
    const { orcadoRealizadoDasObras } = await import("@/lib/projetos/orcado-realizado-server");
    const c = (await orcadoRealizadoDasObras("e1", [obra], true)).get(obra)!.comparacao;
    // Rede: orçado 1.200; realizado 240; comprometido 600 + 150 = 750; projetado max(1.200; 990) = 1.200
    // Mão de obra: 6.000; 160; projetado 6.000. Terceiros: 4.000; 4.800 (acima); projetado 4.800
    expect(c.capitulos.map((l) => [l.nome, l.orcado, l.realizado, l.comprometido, l.projetado, l.acima])).toEqual([
      ["Rede", 1200, 240, 750, 1200, false], ["Mão de obra", 6000, 160, 0, 6000, false], ["Terceiros", 4000, 4800, 0, 4800, true],
    ]);
    expect(c.total).toEqual({ orcado: 11200, realizado: 5200, comprometido: 750, projetado: 12000 });
    // Receita 30.000 (valor fechado); até agora 30.000 × 50% (avanço) = 15.000
    // Prevista (30.000 − 11.200) ÷ 30.000 = 62,7%; real (15.000 − 5.200) ÷ 15.000 = 65,3%; projetada (30.000 − 12.000) ÷ 30.000 = 60,0%
    expect([c.receita, c.receitaAteAgora, c.margemPrevista, c.margemReal, c.margemProjetada]).toEqual([30000, 15000, 62.7, 65.3, 60]);
    expect(c.acima).toEqual([{ chave: expect.any(String), nome: "Terceiros", orcado: 4000, realizado: 4800, excesso: 800 }]);
    // A obra que mede usa o medido como receita até agora (sem medição: 0 → sem margem real)
    await prisma.projeto.update({ where: { id: obra }, data: { planoRecebimento: "MEDICAO" } });
    const m = (await orcadoRealizadoDasObras("e1", [obra], true)).get(obra)!.comparacao;
    expect([m.receitaAteAgora, m.margemReal]).toEqual([0, null]);
    // Outra empresa não vê a obra
    expect((await orcadoRealizadoDasObras("e2", [obra], true)).size).toBe(0);
    // Chegaram 20 m do tubo pela nota vinculada ao pedido (Parcial): o comprometido do tubo cai para 30 × 12,00 = 360,00
    // (o que chegou deixa de estar a caminho); Rede: 360 + 150 = 510
    await prisma.projeto.update({ where: { id: obra }, data: { planoRecebimento: null } });
    const pc = await prisma.pedidoCompraInterno.findFirst({ where: { projetoId: obra }, include: { itens: true } });
    await prisma.pedidoCompraInterno.update({ where: { id: pc.id }, data: { status: "PARCIAL" } });
    const n = await nota("LANCADA", new Date(), [{ numeroItem: 1, codigoFornecedor: "TB", descricaoFornecedor: "TUBO", unidade: "m", quantidade: 20, valorUnitario: 12, valorTotal: 240, produtoId: "tubo" }]);
    const ni = await prisma.notaCompraItem.findFirst({ where: { notaId: n.id } });
    await prisma.pedidoCompraVinculo.create({ data: { empresaId: "e1", pedidoId: pc.id, pedidoItemId: pc.itens.find((i: any) => i.produtoId === "tubo").id, notaId: n.id, notaItemId: ni.id, quantidade: 20, valorUnitario: 12 } });
    const p = (await orcadoRealizadoDasObras("e1", [obra], true)).get(obra)!.comparacao;
    expect([p.capitulos[0].comprometido, p.total.comprometido]).toEqual([510, 510]);
  });

  it("material usado em campo sem baixa no estoque: por OS e produto, o que passa das saídas da OS", async () => {
    const { materialSemBaixa } = await import("@/lib/projetos/orcado-realizado-server");
    expect(await materialSemBaixa("e1", obra)).toEqual({ produtos: 0, os: [] });
    const at = async (ordemServicoId: string) => (await prisma.atividadeOs.create({ data: { empresaId: "e1", ordemServicoId, titulo: "Rede (fictícia)" } })).id;
    const a1 = await at(os1), a2 = await at(os2);
    let n = 0;
    const usar = (ordemServicoId: string, atividadeId: string, quantidade: number, extra: Record<string, unknown> = {}) => prisma.atividadeMaterial.create({ data: { empresaId: "e1", ordemServicoId, atividadeId, produtoId: "tubo", descricao: "Tubo", quantidade, clientId: `sb-${++n}`, ...extra } });
    // Não contam: o que já saiu (20 m na OS-901), o do cliente, o removido, o fora do catálogo e o que não controla estoque
    await usar(os1, a1, 20); await usar(os2, a2, 5, { doCliente: true }); await usar(os2, a2, 5, { removidoEm: new Date() });
    await usar(os2, a2, 5, { produtoId: null }); await usar(os2, a2, 1, { produtoId: "frete" });
    expect(await materialSemBaixa("e1", obra)).toEqual({ produtos: 0, os: [] });
    // OS-901 usa mais 3 m que as saídas; OS-902 usa 8 m sem nenhuma: um produto, em duas OS
    await usar(os1, a1, 3); await usar(os2, a2, 8);
    expect(await materialSemBaixa("e1", obra)).toEqual({ produtos: 1, os: [{ osId: os1, numero: "OS-901" }, { osId: os2, numero: "OS-902" }] });
    // Com a saída lançada, o aviso some; outra empresa não vê
    await mover("tubo", "SAIDA", 3, { origem: "OS", refId: os1 }); await mover("tubo", "SAIDA", 8, { origem: "OS", refId: os2 });
    expect((await materialSemBaixa("e1", obra)).produtos).toBe(0);
    await usar(os2, a2, 1);
    expect((await materialSemBaixa("e1", obra)).os.map((o) => o.numero)).toEqual(["OS-902"]);
    expect(await materialSemBaixa("e2", obra)).toEqual({ produtos: 0, os: [] });
  });

  it("os avisos: OS de obra concluída sem material (a etapa previa), nota de compra sem obra, custo acima do orçado", async () => {
    const { contarAvisosDeCusto, notasSemObra, osConcluidasSemMaterial } = await import("@/lib/projetos/orcado-realizado-server");
    // OS-902 (Rede) concluída sem nada lançado; a OS-901 teve saída; a OS-905 (Vistoria) não prevê material; a agendada não
    expect((await osConcluidasSemMaterial("e1")).map((o) => [o.numero, o.etapa])).toEqual([["OS-902", "Rede frigorígena"]]);
    // Um uso em campo na OS-902 tira o aviso
    const at = await prisma.atividadeOs.create({ data: { empresaId: "e1", ordemServicoId: os2, titulo: "x" } });
    const linha = await prisma.atividadeMaterial.create({ data: { empresaId: "e1", ordemServicoId: os2, atividadeId: at.id, descricao: "Abraçadeira", quantidade: 4, clientId: "c-1" } });
    expect(await osConcluidasSemMaterial("e1")).toEqual([]);
    await prisma.atividadeMaterial.update({ where: { id: linha.id }, data: { removidoEm: new Date() } });
    expect((await osConcluidasSemMaterial("e1")).length).toBe(1);

    // Notas: N1 (frete, sem obra, lançada hoje) avisa; N2 igual mas há 40 dias, N3 ligada à obra, N4 só com o que entrou no
    // estoque, N5 do pedido de uma OS e N6 só importada não avisam
    const frete = (extra: Record<string, unknown> = {}) => ({ numeroItem: 1, codigoFornecedor: "FRT", descricaoFornecedor: "FRETE", unidade: "vb", quantidade: 1, valorUnitario: 300, valorTotal: 300, ...extra });
    const n1 = await nota("LANCADA", new Date(), [frete()]);
    await nota("LANCADA", dias(-40), [frete()]);
    await nota("LANCADA", new Date(), [frete({ projetoId: obra })]);
    const n4 = await nota("LANCADA", new Date(), [frete({ codigoFornecedor: "TB", produtoId: "tubo" })]);
    await mover("tubo", "ENTRADA", 1, { custoUnitario: 300, origem: "COMPRA", refId: n4.id });
    const pcOs = await prisma.pedidoCompraInterno.create({ data: { empresaId: "e1", numero: "PCI-2", ordemServicoId: os1, solicitanteId: "uA", status: "CONCLUIDO" } });
    await nota("LANCADA", new Date(), [frete()], { pedidoCompraId: pcOs.id });
    await nota("IMPORTADA", null, [frete()]);
    expect((await notasSemObra("e1")).map((n) => n.id)).toEqual([n1.id]);
    // PRJ-02: o detalhe da obra só conta, com o mesmo filtro da lista
    const { contarNotasSemObra } = await import("@/lib/projetos/orcado-realizado-server");
    expect(await contarNotasSemObra("e1")).toBe(1);
    // A lista de notas com o filtro do aviso traz só ela
    const { carregarListaNotas } = await import("@/lib/compras/notas-lista-server");
    expect((await carregarListaNotas("e1", { semObra: "1" }, { comRecebidas: true })).linhas.map((l) => l.id)).toEqual([n1.id]);

    expect(await contarAvisosDeCusto("e1")).toEqual({
      osObraSemMaterial: 1, osObraSemMaterialObraId: obra, notasSemObra: 1, notaSemObraId: n1.id, obrasCustoAcima: 1, obraCustoAcimaId: obra,
    });
    // Sem obra andando com planilha de custo, a nota sem obra não é aviso
    await prisma.projeto.update({ where: { id: obra }, data: { situacao: "ENCERRADO" } });
    expect(await contarAvisosDeCusto("e1")).toEqual({ osObraSemMaterial: 0, osObraSemMaterialObraId: null, notasSemObra: 0, notaSemObraId: null, obrasCustoAcima: 0, obraCustoAcimaId: null });
    expect(await contarNotasSemObra("e1")).toBe(0);
  });

  it("as Pendências mostram os avisos só para quem vê o custo da obra (o técnico nunca)", async () => {
    const { escopoDoSino } = await import("@/lib/alertas/sino");
    expect(escopoDoSino({ permissoes: permissoesTotais(), role: "OPERADOR", restrito: false }).custoObra).toBe(true);
    expect(escopoDoSino({ permissoes: montarPermissoes({ projetos: ["visualizar", "editar"] }), role: "OPERADOR", restrito: false }).custoObra).toBe(false);
    expect(escopoDoSino({ permissoes: permissoesTotais(), role: "TECNICO", restrito: false }).custoObra).toBe(false);
    expect(escopoDoSino({ permissoes: permissoesTotais(), role: "OPERADOR", restrito: true }).custoObra).toBe(false);
    const { itemPendencia } = await import("@/lib/alertas/pendencias");
    const d = { foraDoNumero: { osObraSemMaterial: 2, osObraSemMaterialObraId: null, notasSemObra: 1, notaSemObraId: "n1", obrasCustoAcima: 1, obraCustoAcimaId: "p1" } } as never;
    expect([itemPendencia("osObraSemMaterial", d).href, itemPendencia("notasSemObra", d).href, itemPendencia("obrasCustoAcima", d).href]).toEqual(["/projetos", "/estoque/notas/n1", "/projetos/p1?aba=custo"]);
    expect([itemPendencia("osObraSemMaterial", d).valor, itemPendencia("notasSemObra", d).valor, itemPendencia("obrasCustoAcima", d).valor]).toEqual([2, 1, 1]);
  });
});
