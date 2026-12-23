/**
 * DA VISTORIA AO ORÇAMENTO E À OS no PostgreSQL real (dados fictícios), pelas rotas de verdade:
 *  - o SQL de produção, duas vezes, numa tabela com linha: a coluna nasce vazia e nada muda;
 *  - o técnico mede pelo app: grava na atividade e no histórico; a pendência só nasce ao concluir, com o pedido inteiro;
 *  - o orçamento abre pronto: uma linha por ambiente (serviço, aparelhos, metros), a quantidade escrita, a descrição;
 *  - ao criar, as fotos da vistoria já estão na proposta (menos a tirada do relatório; as da corretiva não vão sozinhas); outra empresa não lê;
 *  - aprovado, a OS gerada leva os itens, os metros, os materiais e a descrição com os ambientes.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/vistoria-orcamento-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-07-05_vistoria_medidas.sql");
const SCHEMA = `teste_vistoria_${process.pid}`;
vi.setConfig({ testTimeout: 60_000 });

const h = vi.hoisted(() => ({ sessao: null as any, emails: [] as string[] }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => h.sessao) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/email", async (orig) => ({ ...(await orig<typeof import("@/lib/email")>()), enviarEmailInterno: vi.fn(async (_e: string, _p: string, _a: string, html: string) => { h.emails.push(html); return { ok: true }; }) }));

const comoTecnico = () => { h.sessao = { user: { id: "uT", name: "João", email: "joao@x.test", empresaId: "e1", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: "t1" } }; };
const comoGestora = (empresaId = "e1", id = "u1") => { h.sessao = { user: { id, name: "Ana", email: "ana@x.test", empresaId, role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } }; };
async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown, busca = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/x${busca}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const op = (tipo: string, atividadeId: string, dados: unknown) => ({ id: randomUUID(), tipo, atividadeId, em: new Date().toISOString(), dados });
const sync = async (operacoes: unknown[]) => (await chamar("tecnico/sync", "POST", {}, { operacoes, agora: new Date().toISOString() })).json.resultados as any[];
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const MEDIDAS = [
  { ambiente: "Showroom", area: 40, btu: 24000, metros: 8, aparelhos: 1 },
  { ambiente: "Escritório", area: 18, btu: 12000, metros: 5, aparelhos: 1 },
];

describe.skipIf(!URL_PG)("SQL de produção: medidas da vistoria (PostgreSQL real)", () => {
  it("duas vezes sobre uma tabela com linha: a coluna nasce vazia, uma vez só, e a linha não muda", () => {
    const esq = `${SCHEMA}_sql`;
    const psql = (...a: string[]) => execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...a], { env: { ...process.env, PGOPTIONS: `--search_path=${esq} --client_min_messages=warning` }, encoding: "utf8" }).trim();
    execFileSync("psql", [URL_PG!, "-q", "-c", `CREATE SCHEMA ${esq};`]);
    try {
      psql("-c", `CREATE TABLE "atividades_os" ("id" TEXT PRIMARY KEY, "titulo" TEXT NOT NULL); INSERT INTO "atividades_os" VALUES ('a1', 'Visita');`);
      psql("-f", ARQUIVO); psql("-f", ARQUIVO);
      expect(psql("-c", `SELECT "id" || '|' || "titulo" || '|' || COALESCE("medidas_orcamento"::text, 'vazio') FROM "atividades_os"`)).toBe("a1|Visita|vazio");
      expect(psql("-c", `SELECT count(*) FROM information_schema.columns WHERE table_schema = '${esq}'`)).toBe("3");
    } finally { execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${esq} CASCADE;`], { stdio: "pipe" }); }
  });
});

describe.skipIf(!URL_PG)("Da vistoria ao orçamento e à OS (PostgreSQL real)", () => {
  let prisma: any;
  let orcamentoId = "";
  const pendencia = (os: string) => prisma.osPendenciaOrcamento.findUnique({ where: { ordemServicoId: os } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima (fictícia)", cnpj: "12.345.678/0001-90", email: "e1@x.test" }, { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "e2@x.test" }] });
    await prisma.configuracao.createMany({ data: [{ empresaId: "e1" }, { empresaId: "e2" }] });
    await prisma.usuario.createMany({ data: [
      { id: "u1", empresaId: "e1", nome: "Ana", email: "ana@x.test", senha: "x", role: "ADMIN" },
      { id: "uT", empresaId: "e1", nome: "João", email: "joao@x.test", senha: "x", role: "TECNICO" },
      { id: "u2", empresaId: "e2", nome: "Beto", email: "beto@x.test", senha: "x", role: "ADMIN" },
    ] });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "João Silva", cpf: "1", telefone: "1", email: "joao@x.test" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Loja Exemplo", cpfCnpj: "1" } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" } });
    await prisma.tipoOs.createMany({ data: [
      { id: "tV", empresaId: "e1", nome: "Vistoria", exigeEquipamento: false, pedirOrcamento: true, materiaisAoConcluir: "NAO_USA" },
      { id: "tC", empresaId: "e1", nome: "Corretiva", exigeEquipamento: false, materiaisAoConcluir: "NAO_USA" },
    ] });
    await prisma.servico.createMany({ data: [
      { id: "sInst", empresaId: "e1", nome: "Instalação de split até 24.000 BTU/h", valorPadrao: 850 },
      { id: "sPonto", empresaId: "e1", nome: "Ponto elétrico dedicado", valorPadrao: 350 },
      { id: "sLimpa", empresaId: "e1", nome: "Limpeza química", valorPadrao: 320 },
    ] });
    await prisma.produto.createMany({ data: [
      { id: "pTubo", empresaId: "e1", nome: "Tubo de cobre", unidade: "M", valorPadrao: 30, controlaEstoque: true },
      { id: "pSup", empresaId: "e1", nome: "Suporte", unidade: "UN", valorPadrao: 60, controlaEstoque: true },
    ] });
    await prisma.kitMaterial.create({ data: { id: "k1", empresaId: "e1", nome: "Kit instalação", comprimentoPadrao: 3, valorMetroAdicional: 120, itens: { create: [
      { produtoId: "pTubo", quantidade: 1, escalaComprimento: true }, { produtoId: "pSup", quantidade: 1 },
    ] } } });
    await prisma.servicoMaterial.create({ data: { servicoId: "sInst", kitId: "k1", quantidade: 1 } });
    const os = (id: string, numero: string, descricao: string) => ({ id, empresaId: "e1", numero, clienteId: "c1", unidadeId: "un1", criadoPorId: "u1", descricao });
    await prisma.ordemServico.createMany({ data: [os("osV", "OS-1", "Vistoria para instalar ar-condicionado"), os("osC", "OS-2", "Não gela")] });
    const a = (id: string, ordemServicoId: string, tipoOsId: string) => ({ id, empresaId: "e1", ordemServicoId, titulo: "Visita", tipoOsId, tecnicoId: "t1", dataAgendada: new Date(), status: "EM_ANDAMENTO", iniciadaEm: new Date(Date.now() - 3_600_000) });
    await prisma.atividadeOs.createMany({ data: [a("aV", "osV", "tV"), a("aC", "osC", "tC")] });
    await prisma.osAnexo.createMany({ data: ["osV", "osV", "osC", "osV"].map((ordemServicoId, i) => ({ ...(i === 3 ? { noRelatorio: false } : {}), id: `f${i}`, ordemServicoId, nome: `f${i}.png`, tipo: "image/png", tamanho: 70, conteudo: PNG, legenda: `Foto ${i}` })) });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("medir durante a visita grava na atividade e no histórico, e ainda não abre a pendência", async () => {
    comoTecnico();
    const [r] = await sync([op("precisaOrcamento", "aV", { marcado: true, observacao: "2 pontos elétricos dedicados", medidas: MEDIDAS })]);
    expect(r).toMatchObject({ ok: true });
    expect(await prisma.atividadeOs.findUnique({ where: { id: "aV" } })).toMatchObject({ precisaOrcamento: true, precisaOrcamentoObs: "2 pontos elétricos dedicados", medidasOrcamento: MEDIDAS });
    expect((await prisma.osHistorico.findFirst({ where: { ordemServicoId: "osV", acao: "Precisa de orçamento" } })).detalhes).toContain("Medidas: Showroom: 40 m²");
    expect(await pendencia("osV")).toBeNull();
  });

  it("a gravação de um aparelho com a versão anterior (sem medidas) não apaga as medidas", async () => {
    comoTecnico();
    await sync([op("precisaOrcamento", "aV", { marcado: true, observacao: "2 pontos elétricos dedicados no quadro" })]);
    expect((await prisma.atividadeOs.findUnique({ where: { id: "aV" } })).medidasOrcamento).toEqual(MEDIDAS);
  });

  it("ao concluir, a pendência nasce com o pedido inteiro (o cartão da OS e o e-mail)", async () => {
    comoTecnico();
    const [r] = await sync([op("concluir", "aV", { resumo: "Local medido." })]);
    expect(r).toMatchObject({ ok: true });
    expect(await pendencia("osV")).toMatchObject({ situacao: "ABERTA", origem: "TECNICO", atividadeId: "aV" });
    comoGestora();
    const p = await chamar("ordens/[id]/pendencia-orcamento", "GET", { id: "osV" });
    expect(p.json.pendencia.pedidoTecnico).toBe("2 pontos elétricos dedicados no quadro\nShowroom: 40 m², 1 aparelho de 24.000 BTU/h, 8 m de tubulação\nEscritório: 18 m², 1 aparelho de 12.000 BTU/h, 5 m de tubulação");
    expect(h.emails.some((e) => e.includes("Showroom: 40 m²"))).toBe(true);
  });

  let dados: any;
  it("o orçamento abre pronto: uma linha por ambiente, a quantidade escrita, a descrição e as fotos contadas", async () => {
    comoGestora();
    const r = await chamar("orcamentos/form-dados", "GET", {}, undefined, "?origemOsId=osV");
    expect(r.status).toBe(200);
    dados = r.json;
    expect(dados.itensDaOs.map((i: any) => [i.catalogoId, i.quantidade, i.metros ?? null])).toEqual([["sInst", 1, 8], ["sInst", 1, 5], ["sPonto", 2, null]]);
    expect(dados.descricaoInicial).toBe("Ambientes medidos na OS-1:\n- Showroom: 40 m², 1 aparelho de 24.000 BTU/h, 8 m de tubulação\n- Escritório: 18 m², 1 aparelho de 12.000 BTU/h, 5 m de tubulação");
    expect(dados.fotosDaVistoria).toBe(2);
    expect(dados.nomeInicial).toContain("Loja Exemplo");
  });

  it("a corretiva não muda: os itens do pedido do técnico continuam vindo, sem foto automática", async () => {
    await prisma.atividadeOs.update({ where: { id: "aC" }, data: { precisaOrcamento: true, precisaOrcamentoObs: "Fazer a limpeza química" } });
    comoGestora();
    const r = await chamar("orcamentos/form-dados", "GET", {}, undefined, "?origemOsId=osC");
    expect(r.json).toMatchObject({ fotosDaVistoria: 0, itensDaOs: [{ catalogoId: "sLimpa", quantidade: 1 }] });
  });

  it("outra empresa não lê a vistoria", async () => {
    comoGestora("e2", "u2");
    const r = await chamar("orcamentos/form-dados", "GET", {}, undefined, "?origemOsId=osV");
    expect(JSON.stringify(r.json)).not.toContain("Showroom");
  });

  it("criar: os materiais seguem os metros medidos e as fotos da vistoria já estão na proposta, uma vez", async () => {
    comoGestora();
    const padrao = await chamar("orcamentos/materiais-padrao", "GET", {}, undefined, "?servicoId=sInst&clienteId=c1");
    const { aplicarMetros } = await import("@/lib/orcamentos/metros-linha");
    const servicos = dados.itensDaOs.map((i: any) => ({
      catalogoId: i.catalogoId, descricao: i.nome, quantidade: i.quantidade, valorUnitario: i.valorUnitario, observacao: i.observacao ?? null,
      ...(i.catalogoId === "sInst" ? { materiais: aplicarMetros(padrao.json.materiais, i.metros), metrosLinha: i.metros, metrosPadrao: 3, valorMetroAdicional: 120 } : {}),
    }));
    const r = await chamar("orcamentos", "POST", {}, { clienteId: "c1", tipo: "COMUM", nome: dados.nomeInicial, descricao: dados.descricaoInicial, servicos, produtos: [], ordensServicoIds: [], osOrigemId: "osV" });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    orcamentoId = r.json.id;
    const anexos = await prisma.orcamentoAnexo.findMany({ where: { orcamentoId }, orderBy: { ordem: "asc" } });
    expect(anexos.map((a: any) => [a.tipo, a.legenda, a.origem])).toEqual([["FOTO", "Foto 0", "OS-1"], ["FOTO", "Foto 1", "OS-1"]]);
    expect(await pendencia("osV")).toMatchObject({ situacao: "ORCADA", orcamentoId });
    // 850 + (8 − 3) × 120; 850 + (5 − 3) × 120; 2 × 350
    const linhas = await prisma.orcamentoServico.findMany({ where: { orcamentoId }, orderBy: { ordem: "asc" }, include: { materiais: { orderBy: { ordem: "asc" } } } });
    expect(linhas.map((l: any) => [Number(l.valorTotal), Number(l.metrosLinha), l.materiais.map((m: any) => Number(m.quantidade))])).toEqual([[1450, 8, [8, 1]], [1090, 5, [5, 1]], [700, 0, []]]);
    const { levarFotosDaVistoria } = await import("@/lib/orcamentos/fotos-vistoria-server");
    expect(await levarFotosDaVistoria("e1", orcamentoId, "osV", "u1")).toBe(0);
  });

  it("aprovado, a OS gerada leva os itens, os metros, os materiais e os ambientes na descrição", async () => {
    await prisma.orcamento.update({ where: { id: orcamentoId }, data: { status: "APROVADO" } });
    const { gerarOsDoOrcamento } = await import("@/lib/orcamentos/gerar-os-server");
    const { prepararExecucao } = await import("@/lib/os/abertura");
    const prep = await prepararExecucao("e1", { tecnicoIds: ["t1"], responsavelId: "t1" });
    if ("erro" in prep) throw new Error(prep.erro);
    const r = await gerarOsDoOrcamento({ empresaId: "e1", usuarioId: "u1", orcamentoId, execucao: prep.execucao });
    expect(r.tipo).toBe("criada");
    const os = await prisma.ordemServico.findUnique({ where: { id: (r as any).os.id } });
    expect(os.descricao).toContain("- Showroom: 40 m², 1 aparelho de 24.000 BTU/h, 8 m de tubulação");
    const ms = await prisma.osMaterial.findMany({ where: { ordemServicoId: os.id } });
    const soma = (p: string) => ms.filter((m: any) => m.produtoId === p).reduce((n: number, m: any) => n + Number(m.quantidade), 0);
    expect([soma("pTubo"), soma("pSup")]).toEqual([13, 2]);
  });
});
