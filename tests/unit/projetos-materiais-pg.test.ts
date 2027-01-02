/**
 * Projetos / obras (O-3, PR A) — os materiais da obra com rotas reais, Prisma real e PostgreSQL real: a etapa na planilha
 * de custo, as necessidades (previsto, estoque, reservado, solicitado, comprado, recebido, usado, saldo, falta), o
 * "Solicitar compra dos faltantes" (idempotente, dois cliques juntos), a nota de compra ligada à obra (pelo pedido e à
 * mão), a reserva pela separação da OS e o consumo. Contas feitas à mão nos comentários. Dados fictícios.
 *
 * A obra: Tubo de cobre (controla estoque, 30 m no estoque a R$ 12,00), Split (controla, 0 no estoque) e Gás (não controla).
 * Planilha de custo: Tubo 100 m na etapa Rede (começa daqui a 3 dias) e 60 m na Equipamentos (daqui a 40 dias); Gás 12 kg
 * na Rede; Split 4 un na Equipamentos; Frete (linha livre, sem produto: não é material do catálogo).
 *
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/projetos-materiais-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Acao, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_projetos_materiais_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const como = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Gabriela (fictícia)", email: "g@x.exemplo", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
const so = (m: Record<string, Acao[]>) => como(montarPermissoes(m));

const ROTAS = {
  projetos: "projetos", planilha: "projetos/[id]/planilhas/[planilha]", materiais: "projetos/[id]/materiais", compra: "projetos/[id]/materiais/compra",
  reserva: "projetos/[id]/materiais/reserva", notaObra: "compras/notas/[id]/obra", pedidos: "pedidos-compra", pedido: "pedidos-compra/[id]",
} as const;
type Op = { id?: string; planilha?: string; corpo?: unknown; query?: string };
async function chamar(rota: keyof typeof ROTAS, metodo: string, op: Op = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${ROTAS[rota]}/route`);
  const init: RequestInit = { method: metodo, headers: { "Content-Type": "application/json" }, body: op.corpo === undefined ? undefined : JSON.stringify(op.corpo) };
  const res: Response = await mod[metodo](new NextRequest(`http://localhost/api/x${op.query ? `?${op.query}` : ""}`, init as never), { params: Promise.resolve({ id: op.id ?? "", planilha: op.planilha ?? "" }) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

const hojeBR = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
const maisDias = (n: number) => new Date(Date.parse(`${hojeBR()}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

describe.skipIf(!URL_PG)("Projetos O-3, PR A — os materiais da obra (PostgreSQL real)", () => {
  let prisma: any;
  let obra: string, E1: string, E2: string;
  let os1: string, os2: string, osOutra: string;

  const materiais = async (horizonte = 0) => {
    const r = await chamar("materiais", "GET", { id: obra, query: `horizonte=${horizonte}` });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    return r.json;
  };
  const linha = (m: any, produtoId: string) => m.linhas.find((l: any) => l.produtoId === produtoId);
  const numeros = (l: any) => [l.previsto, l.emEstoque, l.reservado, l.solicitado, l.comprado, l.recebido, l.usado, l.saldo, l.falta, l.faltaHorizonte];
  const comprar = (horizonte: number) => chamar("compra", "POST", { id: obra, corpo: { horizonte } });
  const entrada = async (produtoId: string, q: number, custo: number, refId: string | null = null) => {
    const { movimentar } = await import("@/lib/estoque/servidor");
    await movimentar({ empresaId: "e1", produtoId, operacao: "ENTRADA", valor: q, custoUnitario: custo, origem: "COMPRA", refId: refId ?? undefined, usuarioId: "uA" });
  };
  const saldo = async (id: string) => Number((await prisma.produto.findUnique({ where: { id }, select: { saldo: true } })).saldo);
  const trilha = async (acao: string) => (await prisma.projetoHistorico.findMany({ where: { projetoId: obra, acao }, orderBy: { criadoEm: "asc" }, select: { detalhes: true } })).map((h: any) => h.detalhes);
  const novaOs = async (numero: string, etapaId: string | null, projetoId: string | null, status = "AGENDADA") => {
    const o = await prisma.ordemServico.create({ data: { empresaId: "e1", numero, clienteId: "c1", criadoPorId: "uA", descricao: `OS ${numero} (fictícia)`, status } });
    if (projetoId) await prisma.projetoOs.create({ data: { empresaId: "e1", projetoId, etapaId, ordemServicoId: o.id, origem: "VINCULADA" } });
    return o.id as string;
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(Object.values(ROTAS).map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Ventura Climatização (fictícia)", cnpj: "04.252.011/0001-10", email: "e@x.exemplo" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "o@x.exemplo" },
    ] });
    // A outra empresa não usa Compras (gravado antes de qualquer leitura dos módulos)
    await prisma.empresaModulo.create({ data: { empresaId: "e2", modulo: "compras", ativo: false } });
    await prisma.usuario.createMany({ data: [{ id: "uA", empresaId: "e1", nome: "Gabriela (fictícia)", email: "g@x.exemplo", senha: "x" }, { id: "uB", empresaId: "e2", nome: "Beto (fictício)", email: "b@x.exemplo", senha: "x" }] });
    await prisma.cliente.createMany({ data: [{ id: "c1", empresaId: "e1", nome: "Condomínio Aurora (fictício)", cpfCnpj: "11222333000181" }, { id: "c2", empresaId: "e2", nome: "Cliente B (fictício)", cpfCnpj: "11222333000262" }] });
    await prisma.fornecedor.create({ data: { id: "f1", empresaId: "e1", nome: "Distribuidora Frio Sul (fictícia)" } });
  }, 180_000);
  afterAll(async () => { await prisma?.$disconnect(); execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  beforeEach(async () => {
    await prisma.pedidoCompraInterno.deleteMany({});
    await prisma.notaCompra.deleteMany({});
    await prisma.movimentacaoEstoque.deleteMany({});
    await prisma.projeto.deleteMany({});
    await prisma.ordemServico.deleteMany({});
    await prisma.produto.deleteMany({});
    await prisma.numeracao.deleteMany({});
    como();
    await prisma.produto.createMany({ data: [
      { id: "tubo", empresaId: "e1", codigo: 10, nome: "Tubo de cobre 1/4 (fictício)", unidade: "m" },
      { id: "split", empresaId: "e1", codigo: 11, nome: "Split 12.000 BTU/h (fictício)", unidade: "un" },
      { id: "gas", empresaId: "e1", codigo: 12, nome: "Gás R-410A (fictício)", unidade: "kg", controlaEstoque: false },
      { id: "outroP", empresaId: "e2", codigo: 1, nome: "Produto da outra (fictício)", unidade: "un" },
    ] });
    await entrada("tubo", 30, 12);
    obra = (await chamar("projetos", "POST", { corpo: { titulo: "Sede (fictícia)", clienteId: "c1", dataInicio: maisDias(1), dataFim: maisDias(90) } })).json.id;
    E1 = (await prisma.projetoEtapa.create({ data: { empresaId: "e1", projetoId: obra, ordem: 1, nome: "Rede frigorígena", dataInicio: new Date(`${maisDias(3)}T00:00:00Z`), dataFim: new Date(`${maisDias(30)}T00:00:00Z`) } })).id;
    E2 = (await prisma.projetoEtapa.create({ data: { empresaId: "e1", projetoId: obra, ordem: 2, nome: "Equipamentos", dataInicio: new Date(`${maisDias(40)}T00:00:00Z`), dataFim: new Date(`${maisDias(60)}T00:00:00Z`) } })).id;
    // A planilha de custo pela rota real: a etapa nos itens de material é o que este PR trouxe
    const base = (await chamar("planilha", "GET", { id: obra, planilha: "custo" })).json.versao;
    const item = (descricao: string, unidade: string, quantidade: number, valorUnitario: number, produtoId: string | null, etapaId: string | null) =>
      ({ id: null, codigo: null, descricao, unidade, quantidade, valorUnitario, produtoId, etapaId, cargoId: null, pessoas: null, dias: null, custoDiaOrigem: null });
    const r = await chamar("planilha", "PUT", { id: obra, planilha: "custo", corpo: { base, capitulos: [
      { id: null, codigo: "1", nome: "Rede frigorígena", grupo: "MATERIAL", itens: [item("Tubo de cobre 1/4", "m", 100, 12, "tubo", E1), item("Tubo de cobre 1/4", "m", 60, 12, "tubo", E2), item("Gás R-410A", "kg", 12, 80, "gas", E1)] },
      { id: null, codigo: "2", nome: "Equipamentos", grupo: "MATERIAL", itens: [item("Split 12.000", "un", 4, 2500, "split", E2), item("Frete", "vb", 1, 300, null, null)] },
    ] } });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    os1 = await novaOs("OS-901", E1, obra);
    os2 = await novaOs("OS-902", null, obra);
    osOutra = await novaOs("OS-903", null, null);
  });

  it("a etapa fica gravada no item de material da planilha de custo (e a etapa de outra obra é recusada no campo)", async () => {
    const p = (await chamar("planilha", "GET", { id: obra, planilha: "custo" })).json;
    expect(p.capitulos[0].itens.map((i: any) => [i.descricao, i.etapaId])).toEqual([["Tubo de cobre 1/4", E1], ["Tubo de cobre 1/4", E2], ["Gás R-410A", E1]]);
    const outra = (await chamar("projetos", "POST", { corpo: { titulo: "Outra obra (fictícia)", clienteId: "c1" } })).json.id;
    const eOutra = (await prisma.projetoEtapa.create({ data: { empresaId: "e1", projetoId: outra, ordem: 1, nome: "Alheia" } })).id;
    p.capitulos[0].itens[0].etapaId = eOutra;
    const r = await chamar("planilha", "PUT", { id: obra, planilha: "custo", corpo: { base: p.versao, capitulos: p.capitulos } });
    expect(r.status).toBe(404);
    expect(r.json.campos).toEqual({ "capitulos.0.itens.0.etapaId": "Etapa não encontrada. Atualize a página." });
  });

  it("as necessidades: o previsto por etapa contra o estoque; o horizonte olha só as etapas que começam nele", async () => {
    const m = await materiais(0);
    // Frete (sem produto) não é material do catálogo: fica de fora
    expect(m.linhas.map((l: any) => l.produtoId)).toEqual(["tubo", "gas", "split"]);
    // Tubo: 160 previstos (Rede 100, Equipamentos 60); estoque 30 → falta 160 − 30 = 130 (Rede 70, Equipamentos 60)
    expect(numeros(linha(m, "tubo"))).toEqual([160, 30, 0, 0, 0, 0, 0, 160, 130, 130]);
    expect(linha(m, "tubo").etapas.map((e: any) => [e.nome, e.previsto, e.falta])).toEqual([["Rede frigorígena", 100, 70], ["Equipamentos", 60, 60]]);
    // Gás não controla estoque: sem "em estoque"; falta 12
    expect(numeros(linha(m, "gas"))).toEqual([12, null, 0, 0, 0, 0, 0, 12, 12, 12]);
    expect(numeros(linha(m, "split"))).toEqual([4, 0, 0, 0, 0, 0, 0, 4, 4, 4]);
    // Próximas 2 semanas: só a Rede (começa em 3 dias) → Tubo 70, Gás 12, Split 0 (a Equipamentos começa em 40 dias)
    const h = await materiais(2);
    expect(h.linhas.map((l: any) => [l.produtoId, l.faltaHorizonte])).toEqual([["tubo", 70], ["gas", 12], ["split", 0]]);
    expect(h.osAbertas.map((o: any) => o.numero).sort()).toEqual(["OS-901", "OS-902"]);
    expect(m.estoque && m.compras).toBe(true);
  });

  it("Solicitar compra dos faltantes: o pedido da obra (Solicitado, com o valor da última compra do tubo; o gás nunca foi comprado); dois cliques juntos não duplicam; depois acrescenta só a diferença", async () => {
    // Dois cliques ao mesmo tempo (próximas 2 semanas): um cria, o outro vê que já está tudo pedido
    const [a, b] = await Promise.all([comprar(2), comprar(2)]);
    expect([a.status, b.status].sort()).toEqual([200, 201]);
    const pedidos = await prisma.pedidoCompraInterno.findMany({ where: { projetoId: obra }, include: { itens: { orderBy: { descricao: "asc" } } } });
    expect(pedidos).toHaveLength(1);
    const pc = pedidos[0];
    expect([pc.status, pc.ordemServicoId, pc.orcamentoId, pc.observacao]).toEqual(["SOLICITADO", null, null, `Gerado da obra ${(await prisma.projeto.findUnique({ where: { id: obra } })).numero}: materiais que faltam para as próximas 2 semanas.`]);
    expect(pc.itens.map((i: any) => [i.produtoId, Number(i.quantidade), i.unidade, i.valorEstimado && Number(i.valorEstimado)])).toEqual([["gas", 12, "kg", null], ["tubo", 70, "m", 12]]);
    expect([a.json, b.json].find((x: any) => x.acao === "nada")?.pedido?.numero).toBe(pc.numero);
    expect(await trilha("COMPRA_SOLICITADA")).toEqual([`${pc.numero}: Tubo de cobre 1/4 (fictício) 70 m; Gás R-410A (fictício) 12 kg`]);

    // Agora sem horizonte: o Tubo da Equipamentos (60) e o Split (4) entram NO MESMO pedido (ainda Solicitado)
    // Tubo: cobre 30 (estoque) + 70 (solicitado) = 100 = a Rede; falta a Equipamentos, 60.
    let m = await materiais(0);
    expect(numeros(linha(m, "tubo"))).toEqual([160, 30, 0, 70, 0, 0, 0, 160, 60, 60]);
    const c = await comprar(0);
    expect([c.status, c.json.acao, c.json.pedido.numero]).toEqual([200, "acrescentado", pc.numero]);
    const itens = await prisma.pedidoCompraItem.findMany({ where: { pedidoId: pc.id }, orderBy: { descricao: "asc" } });
    expect(itens.map((i: any) => [i.produtoId, Number(i.quantidade)])).toEqual([["gas", 12], ["split", 4], ["tubo", 130]]);

    // Em cotação: vira "comprado"; clicar de novo não cria nada (tudo a caminho)
    await prisma.pedidoCompraInterno.update({ where: { id: pc.id }, data: { status: "COTANDO" } });
    m = await materiais(0);
    expect(numeros(linha(m, "tubo"))).toEqual([160, 30, 0, 0, 130, 0, 0, 160, 0, 0]);
    const d = await comprar(0);
    expect([d.status, d.json.acao]).toEqual([200, "nada"]);
    expect(await prisma.pedidoCompraInterno.count({ where: { projetoId: obra } })).toBe(1);

    // Mais 10 m previstos na Rede: só a diferença nasce, num pedido NOVO (o aberto já foi para cotação)
    await prisma.projetoItem.updateMany({ where: { projetoId: obra, produtoId: "tubo", etapaId: E1 }, data: { quantidade: 110 } });
    const e = await comprar(0);
    expect([e.status, e.json.acao]).toEqual([201, "criado"]);
    expect((await prisma.pedidoCompraItem.findMany({ where: { pedidoId: e.json.pedido.id } })).map((i: any) => [i.produtoId, Number(i.quantidade)])).toEqual([["tubo", 10]]);
  });

  it("o pedido da obra aparece na obra, tem a obra como origem e filtra por Obra na lista de pedidos", async () => {
    await comprar(0);
    const l = await chamar("pedidos", "GET", { query: `projetoId=${obra}` });
    expect(l.json.map((p: any) => p.projeto?.id)).toEqual([obra]);
    const um = await chamar("pedido", "GET", { id: l.json[0].id });
    expect(um.json.origem).toMatchObject({ tipo: "OBRA", obra: { id: obra } });
    const { wherePedidosCompra } = await import("@/lib/listas/filtros");
    expect(await prisma.pedidoCompraInterno.count({ where: wherePedidosCompra("e1", { origem: "OBRA" }) })).toBe(1);
    expect(await prisma.pedidoCompraInterno.count({ where: wherePedidosCompra("e1", { origem: "AVULSO" }) })).toBe(0);
    // Quem só vê Projetos vê os pedidos da obra; sem Projetos nem Compras, 403
    so({ projetos: ["visualizar"] });
    expect((await chamar("pedidos", "GET", { query: `projetoId=${obra}` })).status).toBe(200);
    so({ clientes: ["visualizar"] });
    expect((await chamar("pedidos", "GET", { query: `projetoId=${obra}` })).status).toBe(403);
  });

  it("a NF vinculada ao pedido da obra leva a obra aos itens dela: recebido sobe, comprado desce; desvincular desfaz", async () => {
    await comprar(0);
    const pc = await prisma.pedidoCompraInterno.findFirst({ where: { projetoId: obra } });
    await prisma.pedidoCompraInterno.update({ where: { id: pc.id }, data: { status: "COTANDO" } });
    const nota = await prisma.notaCompra.create({ data: {
      empresaId: "e1", fornecedorId: "f1", chaveAcesso: "35270100000000000000550010000001231000000011", numero: "123", serie: "1", dataEmissao: new Date(), valorTotal: 600,
      status: "LANCADA", xml: "<nfe/>", emitenteNome: "Distribuidora Frio Sul (fictícia)", emitenteCnpj: "11111111000191",
      itens: { create: [{ numeroItem: 1, codigoFornecedor: "TB14", descricaoFornecedor: "TUBO COBRE 1/4", unidade: "m", quantidade: 50, valorUnitario: 12, valorTotal: 600, produtoId: "tubo" }] },
    }, include: { itens: true } });
    await entrada("tubo", 50, 12, nota.id); // o lançamento da nota: a entrada no estoque
    const { vincularNota, desvincularNota } = await import("@/lib/compras/conciliacao-server");
    await prisma.$transaction((tx: any) => vincularNota(tx, { empresaId: "e1", usuarioId: "uA", notaId: nota.id, pedidoId: pc.id }));
    expect((await prisma.notaCompraItem.findUnique({ where: { id: nota.itens[0].id } })).projetoId).toBe(obra);
    // Tubo: pedido 130, chegaram 50 → comprado 80; recebido 50; estoque 30 + 50 = 80. Restante 160, cobre 80 + 80 = 160 → falta 0
    const m = await materiais(0);
    expect(numeros(linha(m, "tubo"))).toEqual([160, 80, 0, 0, 80, 50, 0, 160, 0, 0]);
    await prisma.$transaction((tx: any) => desvincularNota(tx, { empresaId: "e1", usuarioId: "uA", notaId: nota.id, pedidoId: pc.id }));
    expect((await prisma.notaCompraItem.findUnique({ where: { id: nota.itens[0].id } })).projetoId).toBeNull();
  });

  it("a nota de compra ligada à mão: inteira ou por item, com a trilha; a obra de outra empresa e o item de outra nota são recusados", async () => {
    const nota = await prisma.notaCompra.create({ data: {
      empresaId: "e1", fornecedorId: "f1", chaveAcesso: "35270100000000000000550010000004561000000011", numero: "456", serie: "1", dataEmissao: new Date(), valorTotal: 940,
      status: "LANCADA", xml: "<nfe/>", emitenteNome: "Distribuidora Frio Sul (fictícia)", emitenteCnpj: "11111111000191",
      itens: { create: [
        { numeroItem: 1, codigoFornecedor: "G410", descricaoFornecedor: "GAS R410A", unidade: "kg", quantidade: 8, valorUnitario: 80, valorTotal: 640, produtoId: "gas" },
        { numeroItem: 2, codigoFornecedor: "FRT", descricaoFornecedor: "FRETE", unidade: "vb", quantidade: 1, valorUnitario: 300, valorTotal: 300 },
      ] },
    }, include: { itens: { orderBy: { numeroItem: "asc" } } } });
    const [i1, i2] = nota.itens;
    const r = await chamar("notaObra", "PUT", { id: nota.id, corpo: { itens: [{ id: i1.id, projetoId: obra }, { id: i2.id, projetoId: obra }] } });
    expect([r.status, r.json.mudou]).toEqual([200, true]);
    // Gás: recebido 8 pela nota (não passa pelo estoque: cobre direto). Restante 12 − 8 → falta 4
    expect(numeros(linha(await materiais(0), "gas"))).toEqual([12, null, 0, 0, 0, 8, 0, 12, 4, 4]);
    // ES-20 (varredura 16/12): a rota GET saiu (sem chamador); a obra de cada item é a que a tela da nota lê do lib
    const { obraDosItensDaNota } = await import("@/lib/projetos/materiais-server");
    expect((await obraDosItensDaNota("e1", nota.id)).map((i: any) => i.projetoId)).toEqual([obra, obra]);
    // Por item: o frete sai da obra
    expect((await chamar("notaObra", "PUT", { id: nota.id, corpo: { itens: [{ id: i1.id, projetoId: obra }, { id: i2.id, projetoId: null }] } })).status).toBe(200);
    expect(await trilha("NOTA_LIGADA")).toEqual(["NF 456/1 (Distribuidora Frio Sul (fictícia)): a nota inteira"]);
    expect(await trilha("NOTA_DESLIGADA")).toEqual(["NF 456/1 (Distribuidora Frio Sul (fictícia)): 1 item"]);
    // Gravar de novo o mesmo: nada muda, nada na trilha
    expect((await chamar("notaObra", "PUT", { id: nota.id, corpo: { itens: [{ id: i1.id, projetoId: obra }] } })).json.mudou).toBe(false);
    // Obra de outra empresa: no campo do item
    const obraB = await prisma.projeto.create({ data: { empresaId: "e2", numero: "OBR-1", titulo: "B (fictícia)", clienteId: "c2" } });
    const x = await chamar("notaObra", "PUT", { id: nota.id, corpo: { itens: [{ id: i2.id, projetoId: obraB.id }] } });
    expect([x.status, x.json.campos]).toEqual([404, { "itens.0.projetoId": "Obra não encontrada. Atualize a página." }]);
    const y = await chamar("notaObra", "PUT", { id: nota.id, corpo: { itens: [{ id: "item-de-outra-nota", projetoId: obra }] } });
    expect([y.status, y.json.campos]).toEqual([404, { "itens.0.id": "Item não pertence a esta nota." }]);
    // A nota de outra empresa não existe para a e2; sem Estoque nem Compras › Gerenciar, 403
    como(permissoesTotais(), "e2");
    expect((await chamar("notaObra", "PUT", { id: nota.id, corpo: { itens: [{ id: i1.id, projetoId: null }] } })).status).toBe(404);
    so({ projetos: ["visualizar"], estoque: ["visualizar"] });
    expect((await chamar("notaObra", "PUT", { id: nota.id, corpo: { itens: [{ id: i1.id, projetoId: null }] } })).status).toBe(403);
    so({ estoque: ["gerenciar"] });
    expect((await chamar("notaObra", "PUT", { id: nota.id, corpo: { itens: [{ id: i1.id, projetoId: null }] } })).status).toBe(403);
  });

  it("reservar para a obra: a separação da OS (o item 'Materiais da obra' de valor zero, a RESERVA no estoque); de novo, no mesmo material", async () => {
    const numero = (await prisma.projeto.findUnique({ where: { id: obra } })).numero;
    const r = await chamar("reserva", "POST", { id: obra, corpo: { produtoId: "tubo", ordemServicoId: os1, quantidade: "20" } });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.json.os.numero).toBe("OS-901");
    const itemOs = await prisma.osItemOrcamento.findMany({ where: { ordemServicoId: os1 }, include: { materiais: true } });
    expect(itemOs.map((i: any) => [i.descricao, i.tipo, Number(i.valorTotal), i.valorManual])).toEqual([[`Materiais da obra ${numero}`, "SERVICO", 0, true]]);
    expect(itemOs[0].materiais.map((m: any) => [m.produtoId, m.comportamento, Number(m.quantidade), Number(m.quantidadeSeparada), m.estadoSeparacao, Number(m.custoUnit), Number(m.valorVendaUnit)]))
      .toEqual([["tubo", "INCLUSO_NO_SERVICO", 20, 20, "SEPARADO", 12, 0]]);
    // Estoque: 30 − 20 reservados = 10 (o saldo do Estoque já é o disponível)
    expect(await saldo("tubo")).toBe(10);
    expect((await prisma.movimentacaoEstoque.findMany({ where: { produtoId: "tubo", tipo: "RESERVA" } })).map((m: any) => [Number(m.quantidade), m.refId, m.origem])).toEqual([[-20, os1, "OS"]]);
    // De novo (5 m): o mesmo item e o mesmo material, 25 separados; saldo 5
    expect((await chamar("reserva", "POST", { id: obra, corpo: { produtoId: "tubo", ordemServicoId: os1, quantidade: 5 } })).status).toBe(200);
    const mats = await prisma.osMaterial.findMany({ where: { ordemServicoId: os1 } });
    expect(mats.map((m: any) => [Number(m.quantidade), Number(m.quantidadeSeparada)])).toEqual([[25, 25]]);
    expect(await prisma.osItemOrcamento.count({ where: { ordemServicoId: os1 } })).toBe(1);
    expect(await saldo("tubo")).toBe(5);
    // A obra vê: reservado 25, estoque 5. Restante 160; cobre 25 + 5 = 30 → falta 130 (a reserva não some do que cobre)
    expect(numeros(linha(await materiais(0), "tubo"))).toEqual([160, 5, 25, 0, 0, 0, 0, 160, 130, 130]);
    // Só a etapa da OS que reservou tem menos a separar
    const porEtapa = linha(await materiais(0), "tubo").etapas;
    expect(porEtapa.map((e: any) => e.restante - e.aReservar)).toEqual(porEtapa.map((e: any) => (e.nome === "Rede frigorígena" ? 25 : 0)));
    expect(await trilha("MATERIAL_RESERVADO")).toEqual(["20 m de Tubo de cobre 1/4 (fictício) para a OS OS-901 (Rede frigorígena)", "5 m de Tubo de cobre 1/4 (fictício) para a OS OS-901 (Rede frigorígena)"]);
    // A fila "A separar" da casa vê a OS como separada por inteiro (não pede de novo)
    const { filaSeparacao } = await import("@/lib/estoque/separacao-server");
    expect((await filaSeparacao("e1")).map((o: any) => o.numero)).not.toContain("OS-901");
  });

  it("reservar: a recusa no campo (OS concluída, de fora da obra, produto que não controla estoque, quantidade); saldo que não cobre só avisa", async () => {
    const osFechada = await novaOs("OS-904", E1, obra, "CONCLUIDA");
    const tentar = (corpo: any) => chamar("reserva", "POST", { id: obra, corpo });
    let r = await tentar({ produtoId: "tubo", ordemServicoId: osFechada, quantidade: 1 });
    expect([r.status, r.json.campos]).toEqual([409, { ordemServicoId: "A OS já foi concluída ou cancelada." }]);
    r = await tentar({ produtoId: "tubo", ordemServicoId: osOutra, quantidade: 1 });
    expect([r.status, r.json.campos]).toEqual([404, { ordemServicoId: "A OS não é desta obra." }]);
    r = await tentar({ produtoId: "gas", ordemServicoId: os1, quantidade: 1 });
    expect([r.status, r.json.campos]).toEqual([400, { produtoId: "O produto não controla estoque: não há o que reservar." }]);
    r = await tentar({ produtoId: "outroP", ordemServicoId: os1, quantidade: 1 });
    expect([r.status, r.json.campos]).toEqual([404, { produtoId: "Produto não encontrado. Atualize a página." }]);
    r = await tentar({ produtoId: "tubo", ordemServicoId: os1, quantidade: "0" });
    expect([r.status, r.json.campos?.quantidade]).toEqual([400, "Informe a quantidade (maior que zero)."]);
    // Nada ficou para trás das recusas
    expect(await prisma.osItemOrcamento.count({ where: { ordemServicoId: { in: [os1, osFechada] } } })).toBe(0);
    // Mais que o estoque (30): reserva e avisa, como a separação
    r = await tentar({ produtoId: "tubo", ordemServicoId: os1, quantidade: 40 });
    expect(r.status).toBe(200);
    expect(r.json.avisos.length).toBe(1);
    expect(await saldo("tubo")).toBe(-10);
    // Sem Estoque › Separar material: 403
    so({ projetos: ["visualizar", "editar"], estoque: ["visualizar", "gerenciar"] });
    expect((await tentar({ produtoId: "tubo", ordemServicoId: os1, quantidade: 1 })).status).toBe(403);
  });

  it("o usado: a separação consumida e o material de campo fora da separação, sem contar duas vezes", async () => {
    await chamar("reserva", "POST", { id: obra, corpo: { produtoId: "tubo", ordemServicoId: os1, quantidade: 25 } });
    const mat = await prisma.osMaterial.findFirst({ where: { ordemServicoId: os1 } });
    // O escritório informa o consumo de 18 m (E4.2): a reserva vira saída — o saldo não muda (30 − 25 = 5)
    const { consumirMateriais } = await import("@/lib/estoque/consumo-server");
    await consumirMateriais("e1", os1, "uA", [{ id: mat.id, quantidade: 18 }]);
    expect(await saldo("tubo")).toBe(5);
    // O técnico lançou 2 m numa OS sem etapa, fora da separação (uma linha removida não conta)
    const at = await prisma.atividadeOs.create({ data: { empresaId: "e1", ordemServicoId: os2, titulo: "Visita (fictícia)" } });
    await prisma.atividadeMaterial.createMany({ data: [
      { empresaId: "e1", ordemServicoId: os2, atividadeId: at.id, produtoId: "tubo", descricao: "Tubo", unidade: "m", quantidade: 2, clientId: "c-1" },
      { empresaId: "e1", ordemServicoId: os2, atividadeId: at.id, produtoId: "tubo", descricao: "Tubo", unidade: "m", quantidade: 9, clientId: "c-2", removidoEm: new Date() },
      // a linha do campo ligada à separação já está no consumido dela: não soma de novo
      { empresaId: "e1", ordemServicoId: os1, atividadeId: at.id, produtoId: "tubo", descricao: "Tubo", unidade: "m", quantidade: 18, clientId: "c-3", osMaterialId: mat.id },
    ] });
    // Usado 18 (Rede) + 2 (sem etapa) = 20; reservado 25 − 18 = 7; saldo 160 − 20 = 140.
    // Restante: Rede 100 − 18 = 82, menos os 2 soltos = 80; Equipamentos 60. Cobre 7 + 5 = 12 → falta 140 − 12 = 128.
    const l = linha(await materiais(0), "tubo");
    expect(numeros(l)).toEqual([160, 5, 7, 0, 0, 0, 20, 140, 128, 128]);
    expect(l.etapas.map((e: any) => [e.nome, e.usado, e.restante, e.falta])).toEqual([["Rede frigorígena", 18, 80, 68], ["Equipamentos", 0, 60, 60]]);
  });

  it("multiempresa, módulo e permissões", async () => {
    como(permissoesTotais(), "e2");
    expect((await chamar("materiais", "GET", { id: obra })).status).toBe(404);
    expect((await chamar("compra", "POST", { id: obra, corpo: {} })).status).toBe(403); // Compras desligado na e2
    como();
    so({ estoque: ["visualizar"] });
    expect((await chamar("materiais", "GET", { id: obra })).status).toBe(403);
    // Só ver a obra não compra
    so({ projetos: ["visualizar"] });
    expect((await chamar("compra", "POST", { id: obra, corpo: {} })).status).toBe(403);
    // Compras › Gerenciar sem ver a obra também não
    so({ compras: ["visualizar", "gerenciar"] });
    expect((await chamar("compra", "POST", { id: obra, corpo: {} })).status).toBe(403);
    so({ projetos: ["visualizar"], compras: ["visualizar", "gerenciar"] });
    expect((await chamar("compra", "POST", { id: obra, corpo: {} })).status).toBe(201);
    // Obra encerrada não compra
    await prisma.projeto.update({ where: { id: obra }, data: { situacao: "ENCERRADO" } });
    const r = await chamar("compra", "POST", { id: obra, corpo: {} });
    expect([r.status, r.json.erro]).toEqual([409, "Obra encerrada ou cancelada: não há compra a solicitar."]);
  });

  it("nada falta: a recusa diz isso e nada nasce", async () => {
    await entrada("tubo", 200, 12);
    await entrada("split", 10, 2500);
    await prisma.projetoItem.deleteMany({ where: { projetoId: obra, produtoId: "gas" } });
    const r = await comprar(0);
    expect([r.status, r.json.erro]).toEqual([400, "Nenhum material da obra está faltando."]);
    expect(await prisma.pedidoCompraInterno.count()).toBe(0);
  });
});
