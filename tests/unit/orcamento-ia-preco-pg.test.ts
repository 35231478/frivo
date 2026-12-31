/**
 * FRIVO IA, Fase 3 (Entrega C) — o preço pelo custo, com o Prisma real num PostgreSQL real. Prova:
 *  - PERMISSÃO: só quem pode ver custo de compra recebe o custo e o preço (na lista, no ajuste, no editor) e vê ou
 *    muda a configuração; sem ela, a resposta é a mesma da Entrega B;
 *  - ISOLAMENTO: a configuração, o custo do estoque, a nota de compra e a equipe de outra empresa nunca entram; a
 *    linha e o orçamento de outra empresa não se mexem;
 *  - as fontes: custo médio do estoque antes da última nota de compra (÷ fator de conversão); serviço por horas ×
 *    custo-hora médio da equipe de campo ativa (o mesmo cálculo do Custo de pessoal); deslocamento por km e visitas;
 *  - o item da tabela do cliente fica com o preço do contrato; a leitura nova guarda a linha do deslocamento e as
 *    horas que o documento escreve.
 *
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/postgres" npx vitest run tests/unit/orcamento-ia-preco-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_orc_ia_preco_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

type Perfil = "admin" | "custo" | "semCusto" | "estoque" | "tecnico";
const logar = (id: string, empresaId: string, perfil: Perfil = "admin") => {
  const permissoes = perfil === "admin" ? permissoesTotais()
    : perfil === "custo" ? montarPermissoes({ orcamentos: ["visualizar", "editar", "verCusto"], configuracoes: ["visualizar", "gerenciar"] })
    : perfil === "estoque" ? montarPermissoes({ orcamentos: ["visualizar", "editar"], estoque: ["visualizar", "gerenciar"] })
    : perfil === "tecnico" ? montarPermissoes({ orcamentos: ["visualizar", "editar", "verCusto"] })
    : montarPermissoes({ orcamentos: ["visualizar", "editar"], configuracoes: ["visualizar", "gerenciar"] });
  sessao.atual = { user: { id, name: id, email: `${id}@x.com`, empresaId, role: perfil === "admin" ? "ADMIN" : perfil === "tecnico" ? "TECNICO" : "OPERADOR", tecnicoId: null, permissoes } };
};

vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("preço pelo custo na lista dos documentos (PostgreSQL real)", () => {
  let prisma: any;
  let itens: typeof import("@/lib/ia/orcamento/itens-server");
  let rotaItens: typeof import("@/app/api/orcamentos/[id]/ia/itens/route");
  let rotaItem: typeof import("@/app/api/orcamentos/[id]/ia/itens/[itemId]/route");
  let rotaDesl: typeof import("@/app/api/orcamentos/[id]/ia/itens/deslocamento/route");
  let rotaCfg: typeof import("@/app/api/configuracoes/preco-custo/route");
  let custoHoraEsperado: number;
  const p1 = (id: string) => ({ params: Promise.resolve({ id }) });
  const p2 = (id: string, itemId: string) => ({ params: Promise.resolve({ id, itemId }) });
  const req = (url: string, method: string, corpo?: unknown) =>
    new NextRequest(`http://localhost${url}`, { method, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const lista = async (id = "o1") => (await rotaItens.GET(req(`/api/orcamentos/${id}/ia/itens`, "GET"), p1(id))).json();
  const patch = (itemId: string, corpo: unknown, id = "o1") => rotaItem.PATCH(req(`/api/orcamentos/${id}/ia/itens/${itemId}`, "PATCH", corpo), p2(id, itemId));

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    delete process.env.ANTHROPIC_API_KEY;
    delete process.env.BLOB_READ_WRITE_TOKEN;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    itens = await import("@/lib/ia/orcamento/itens-server");
    rotaItens = await import("@/app/api/orcamentos/[id]/ia/itens/route");
    rotaItem = await import("@/app/api/orcamentos/[id]/ia/itens/[itemId]/route");
    rotaDesl = await import("@/app/api/orcamentos/[id]/ia/itens/deslocamento/route");
    rotaCfg = await import("@/app/api/configuracoes/preco-custo/route");

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total (fictícia)", cnpj: "12345678000190", email: "e@x.com" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98765432000110", email: "o@x.com" },
    ] });
    await prisma.empresaModulo.createMany({ data: [{ empresaId: "e1", modulo: "frivoIa", ativo: true }, { empresaId: "e2", modulo: "frivoIa", ativo: true }] });
    await prisma.usuario.createMany({ data: [
      { id: "uAna", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x", role: "ADMIN" },
      { id: "uCida", empresaId: "e1", nome: "Cida", email: "c@x.com", senha: "x", role: "OPERADOR" },
      { id: "uSem", empresaId: "e1", nome: "Sérgio", email: "s@x.com", senha: "x", role: "OPERADOR" },
      { id: "uBeto", empresaId: "e2", nome: "Beto", email: "b@x.com", senha: "x", role: "ADMIN" },
    ] });
    await prisma.configuracao.createMany({ data: [{ empresaId: "e1" }, { empresaId: "e2" }] });
    await prisma.tabelaPreco.create({ data: { id: "tab1", empresaId: "e1", nome: "Contrato da clínica (fictício)" } });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Clínica Exemplo (fictícia)", cpfCnpj: "00.000.000/0001-00", tabelaPrecoId: "tab1" },
      { id: "c2", empresaId: "e2", nome: "Hotel Exemplo (fictício)", cpfCnpj: "00.000.000/0002-00" },
    ] });
    await prisma.orcamento.createMany({ data: [
      { id: "o1", empresaId: "e1", codigo: "ORC-1", nome: "Climatização da clínica", clienteId: "c1", criadoPorId: "uAna", tokenPublico: "t1" },
      { id: "o9", empresaId: "e2", codigo: "ORC-9", nome: "Hotel", clienteId: "c2", criadoPorId: "uBeto", tokenPublico: "t9" },
    ] });
    await prisma.produto.createMany({ data: [
      { id: "pMedio", empresaId: "e1", codigo: 1, nome: "Split 12000 BTUs", unidade: "un", valorPadrao: 2890 },
      { id: "pNota", empresaId: "e1", codigo: 2, nome: "Tubo de cobre 1/4", unidade: "m", valorPadrao: 30 },
      { id: "pNada", empresaId: "e1", codigo: 3, nome: "Suporte de condensadora", unidade: "un", valorPadrao: 90 },
      { id: "pTab", empresaId: "e1", codigo: 4, nome: "Filtro G4", unidade: "un", valorPadrao: 120 },
      { id: "pE2", empresaId: "e2", codigo: 1, nome: "Split da outra", unidade: "un" },
    ] });
    await prisma.tabelaPrecoItem.create({ data: { tabelaId: "tab1", produtoId: "pTab", valorFixo: 80, valorFinal: 80 } });
    await prisma.servico.create({ data: { id: "sInst", empresaId: "e1", codigo: "INST", nome: "Instalação de split", unidade: "un", valorPadrao: 650 } });
    // estoque: e1 tem custo médio para pMedio e pTab; a OUTRA empresa grava "custo" para pNada (não pode entrar)
    await prisma.movimentacaoEstoque.createMany({ data: [
      { empresaId: "e1", produtoId: "pMedio", tipo: "ENTRADA", origem: "AJUSTE", quantidade: 10, saldoApos: 10, custoUnitario: 100 },
      { empresaId: "e1", produtoId: "pTab", tipo: "ENTRADA", origem: "AJUSTE", quantidade: 5, saldoApos: 5, custoUnitario: 50 },
      { empresaId: "e2", produtoId: "pNada", tipo: "ENTRADA", origem: "AJUSTE", quantidade: 1, saldoApos: 1, custoUnitario: 777 },
    ] });
    // notas: a da e1 (caixa com 12 m a R$ 120 → R$ 10/m; a mais nova vale) e uma da OUTRA empresa apontando para pNada
    await prisma.fornecedor.createMany({ data: [{ id: "f1", empresaId: "e1", nome: "Distribuidora (fictícia)" }, { id: "f2", empresaId: "e2", nome: "Outra (fictícia)" }] });
    const nota = (id: string, empresaId: string, fornecedorId: string, data: string) => ({
      id, empresaId, fornecedorId, chaveAcesso: `chave-${id}`, numero: id, serie: "1", dataEmissao: new Date(data), valorTotal: 1, xml: "<x/>",
      emitenteNome: "Fornecedor (fictício)", emitenteCnpj: "11111111000111",
    });
    await prisma.notaCompra.createMany({ data: [nota("n1", "e1", "f1", "2026-10-01"), nota("n2", "e1", "f1", "2026-11-01"), nota("n9", "e2", "f2", "2026-12-01")] });
    const item = (notaId: string, numeroItem: number, produtoId: string, valorUnitario: number, fatorConversao: number) => ({
      notaId, numeroItem, produtoId, valorUnitario, fatorConversao, codigoFornecedor: "X", descricaoFornecedor: "Item", unidade: "cx", quantidade: 1, valorTotal: valorUnitario,
    });
    await prisma.notaCompraItem.createMany({ data: [item("n1", 1, "pNota", 240, 12), item("n2", 1, "pNota", 120, 12), item("n9", 1, "pNada", 999, 1)] });
    // equipe: só o técnico de campo ATIVO da e1 entra na média
    await prisma.tecnico.createMany({ data: [
      { id: "t1", empresaId: "e1", nome: "Técnico (fictício)", cpf: "1", telefone: "1", tipo: "TECNICO_CAMPO", salario: 3300 },
      { id: "t2", empresaId: "e1", nome: "Administrativo (fictício)", cpf: "2", telefone: "2", tipo: "ADMINISTRATIVO", salario: 12000 },
      { id: "t3", empresaId: "e1", nome: "Inativo (fictício)", cpf: "3", telefone: "3", tipo: "TECNICO_CAMPO", salario: 9000, ativo: false },
      { id: "t9", empresaId: "e2", nome: "Da outra (fictício)", cpf: "9", telefone: "9", tipo: "TECNICO_CAMPO", salario: 50000 },
    ] });
    const { custosPorHora } = await import("@/lib/projetos/custo-real-server");
    custoHoraEsperado = (await custosPorHora(prisma, "e1", ["t1"])).get("t1")!.custoHora;
    await prisma.orcamentoIaItem.createMany({ data: [
      { id: "i1", empresaId: "e1", orcamentoId: "o1", tipo: "MATERIAL", descricao: "Split 12000", quantidade: 4, produtoId: "pMedio", ordem: 0 },
      { id: "i2", empresaId: "e1", orcamentoId: "o1", tipo: "MATERIAL", descricao: "Tubo 1/4", quantidade: 30, produtoId: "pNota", ordem: 1 },
      { id: "i3", empresaId: "e1", orcamentoId: "o1", tipo: "MATERIAL", descricao: "Suporte", quantidade: 4, produtoId: "pNada", ordem: 2 },
      { id: "i4", empresaId: "e1", orcamentoId: "o1", tipo: "SERVICO", descricao: "Instalação", quantidade: 2, servicoId: "sInst", ordem: 3 },
      { id: "i5", empresaId: "e1", orcamentoId: "o1", tipo: "MATERIAL", descricao: "Filtro", quantidade: 6, produtoId: "pTab", ordem: 4 },
      { id: "i9", empresaId: "e2", orcamentoId: "o9", tipo: "SERVICO", descricao: "Da outra", quantidade: 1, ordem: 0 },
    ] });
    await prisma.orcamentoIaDocumento.create({ data: { id: "dPlan", empresaId: "e1", orcamentoId: "o1", nome: "Quantitativos.csv", mime: "text/csv", tamanho: 100, status: "PRONTO" } });
    await prisma.orcamentoIaDocumentoParte.create({ data: { documentoId: "dPlan", ordem: 0, bytes: Buffer.from("item;qtd;horas\nInstalação de split;2;16\n") } });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  beforeEach(async () => {
    (await import("@/lib/modulos/servidor")).esquecerModulos();
  });

  it("configuração: só quem vê custo lê e salva; valores fora da regra e campo a mais são recusados; cada empresa a sua", async () => {
    const cfg = { margemPct: 30, impostosPct: 10, custoKm: 1.5, custoVisita: 40, custoHora: null, kmVisita: null };
    logar("uSem", "e1", "semCusto");
    expect((await rotaCfg.GET()).status).toBe(403);
    expect((await rotaCfg.PUT(req("/api/configuracoes/preco-custo", "PUT", cfg))).status).toBe(403);

    logar("uCida", "e1", "custo");
    expect(await (await rotaCfg.GET()).json()).toEqual({ config: { margemPct: 0, impostosPct: 0, custoKm: null, custoVisita: null, custoHora: null, kmVisita: null }, equipe: { custoHora: custoHoraEsperado, pessoas: 1 } });
    expect((await rotaCfg.PUT(req("/api/configuracoes/preco-custo", "PUT", { ...cfg, margemPct: 60, impostosPct: 40 }))).status).toBe(400);
    expect((await rotaCfg.PUT(req("/api/configuracoes/preco-custo", "PUT", { ...cfg, empresaId: "e2" }))).status).toBe(400);
    const r = await rotaCfg.PUT(req("/api/configuracoes/preco-custo", "PUT", cfg));
    expect(r.status).toBe(200);
    expect((await r.json()).config).toEqual(cfg);

    logar("uBeto", "e2");
    expect((await (await rotaCfg.GET()).json()).config.margemPct).toBe(0);
    await rotaCfg.PUT(req("/api/configuracoes/preco-custo", "PUT", { margemPct: 50, impostosPct: 0, custoKm: null, custoVisita: null, custoHora: null, kmVisita: null }));
    logar("uCida", "e1", "custo");
    expect((await (await rotaCfg.GET()).json()).config).toEqual(cfg);
  });

  it("a lista com o custo de cada fonte, só desta empresa; sem a permissão, nada do custo", async () => {
    logar("uCida", "e1", "custo");
    const d = await lista();
    const por = Object.fromEntries(d.itens.map((i: any) => [i.id, i.preco]));
    expect(por.i1).toEqual({ custoUnit: 100, fonte: "ESTOQUE", preco: 166.67, falta: null });
    // a nota mais nova, por unidade do produto (R$ 120 a caixa de 12 m)
    expect(por.i2).toMatchObject({ custoUnit: 10, fonte: "NOTA", preco: 16.67 });
    // o custo de estoque e a nota da OUTRA empresa não entram
    expect(por.i3).toEqual({ custoUnit: null, fonte: null, preco: null, falta: "SEM_COMPRA" });
    expect(por.i4.falta).toBe("SEM_HORAS");
    expect(d.preco.custoHora).toBe(custoHoraEsperado);
    expect(d.preco.pessoas).toBe(1);
    expect(d.preco.config.margemPct).toBe(30);

    logar("uSem", "e1", "semCusto");
    const s = await lista();
    expect(s.preco).toBeUndefined();
    expect(s.itens.every((i: any) => !("preco" in i))).toBe(true);
    const rs = await patch("i4", { quantidade: 2 });
    expect(rs.status).toBe(200);
    expect("preco" in (await rs.json()).item).toBe(false);
  });

  it("horas no serviço dão o custo; horas fora do serviço e km fora do deslocamento são recusados; outra empresa, não", async () => {
    logar("uCida", "e1", "custo");
    const r = await patch("i4", { horas: 16 });
    expect(r.status).toBe(200);
    const { item } = await r.json();
    expect(item.horas).toBe(16);
    const unit = Math.round(((16 * custoHoraEsperado) / 2) * 10_000) / 10_000;
    expect(item.preco).toMatchObject({ fonte: "HORAS", custoUnit: unit, preco: Math.round((unit / 0.6) * 100) / 100 });
    expect((await patch("i1", { horas: 3 })).status).toBe(400);
    expect((await patch("i4", { km: 10 })).status).toBe(400);
    expect((await patch("i4", { horas: -1 })).status).toBe(400);
    // a linha da outra empresa, pelo orçamento desta: não encontrada
    expect((await patch("i9", { horas: 3 })).status).toBe(404);
    logar("uBeto", "e2");
    expect((await patch("i4", { horas: 1 }, "o1")).status).toBe(404);
  });

  it("deslocamento: uma linha por orçamento, km e visitas dão o custo; não nasce no orçamento de outra empresa", async () => {
    logar("uCida", "e1", "custo");
    const a = await (await rotaDesl.POST(req("/api/orcamentos/o1/ia/itens/deslocamento", "POST"), p1("o1"))).json();
    const b = await (await rotaDesl.POST(req("/api/orcamentos/o1/ia/itens/deslocamento", "POST"), p1("o1"))).json();
    expect(a.item.id).toBe(b.item.id);
    expect(a.item.tipo).toBe("DESLOCAMENTO");
    expect(a.item.preco).toMatchObject({ custoUnit: 40, fonte: "DESLOCAMENTO" });
    expect((await patch(a.item.id, { cadastroId: "sInst" })).status).toBe(400);
    const r = await (await patch(a.item.id, { km: 120, quantidade: 3 })).json();
    expect(r.item.descricao).toBe("Deslocamento: 120 km, 3 visitas");
    expect(r.item.preco).toMatchObject({ custoUnit: 100, preco: 166.67 });
    expect((await rotaDesl.POST(req("/api/orcamentos/o9/ia/itens/deslocamento", "POST"), p1("o9"))).status).toBe(404);
    expect(await prisma.orcamentoIaItem.count({ where: { orcamentoId: "o9", tipo: "DESLOCAMENTO" } })).toBe(0);
  });

  it("o editor: o preço pelo custo para quem vê custo; o item da tabela do cliente fica com o contrato; sem a permissão, como antes", async () => {
    const com = await itens.linhasParaOEditor("e1", "o1", { veCusto: true });
    const por = Object.fromEntries(com.map((l) => [l.iaItemId, l]));
    expect(por.i1.custo).toMatchObject({ preco: 166.67, fonte: "ESTOQUE" });
    expect(por.i5.custo?.tabelaDoCliente).toBe(true);
    const desl = com.find((l) => l.descricao.startsWith("Deslocamento"))!;
    expect(desl).toMatchObject({ tabela: "SERVICO", catalogoId: null, quantidade: 3, origem: "Deslocamento" });
    expect((await itens.linhasParaOEditor("e1", "o1", { veCusto: false })).every((l) => l.custo === undefined)).toBe(true);
    // sem a opção, lê da sessão
    logar("uSem", "e1", "semCusto");
    expect((await itens.linhasParaOEditor("e1", "o1")).every((l) => l.custo === undefined)).toBe(true);
    logar("uCida", "e1", "custo");
    expect((await itens.linhasParaOEditor("e1", "o1")).some((l) => l.custo)).toBe(true);
  });

  it("Estoque › Visualizar não basta: sem Ver custo e margem em Orçamentos, nem a lista nem o editor trazem o custo", async () => {
    for (const perfil of ["estoque", "tecnico"] as const) {
      logar("uEst", "e1", perfil);
      const r = await lista();
      expect(JSON.stringify(r)).not.toMatch(/custoUnit|"preco"|margem/i);
      expect((await itens.linhasParaOEditor("e1", "o1")).every((l) => l.custo === undefined)).toBe(true);
    }
    logar("uCida", "e1", "custo");
    expect(JSON.stringify(await lista())).toContain("custoUnit");
  });

  it("a leitura nova guarda a linha do deslocamento e as horas que o documento escreve (as de material, não)", async () => {
    const pedidos: any[] = [];
    const cliente = { beta: { messages: { create: vi.fn(async (p: any) => {
      pedidos.push(p);
      return {
        model: "claude-opus-5-5", stop_reason: "end_turn", usage: { input_tokens: 100, output_tokens: 50 },
        content: [{ type: "text", text: JSON.stringify({ cortada: false, itens: [
          { tipo: "SERVICO", descricao: "Instalação de split", unidade: "un", quantidade: 2, horas: 16, documento: 1, pagina: null, linha: 2, trecho: "Instalação de split;2;16" },
          { tipo: "MATERIAL", descricao: "Split 12000 BTUs", unidade: "un", quantidade: 2, horas: 40, documento: 1, pagina: null, linha: 3, trecho: "split" },
        ] }) }],
      };
    }) } } };
    const r = await itens.lerItensDoOrcamento({ empresaId: "e1", usuarioId: "uCida", orcamento: { id: "o1", codigo: "ORC-1", nome: "x", cliente: null, local: null }, cliente: cliente as any });
    const tipos = r.itens.map((i) => [i.tipo, i.horas]);
    expect(tipos).toContainEqual(["SERVICO", 16]);
    expect(tipos).toContainEqual(["MATERIAL", null]);
    expect(r.itens.filter((i) => i.tipo === "DESLOCAMENTO")).toHaveLength(1);
    // o formato fixo pede as horas e as instruções dizem para não estimar
    expect(JSON.stringify(pedidos[0].output_config.format.schema)).toContain("horas");
    expect(pedidos[0].system[0].text).toMatch(/horas: .*Nunca estime/);
  });
});
