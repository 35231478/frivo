/**
 * SEGUNDA RODADA, ITEM 5 (A24/A30) no servidor (rotas reais, Prisma real, PostgreSQL real; o schema é descartável):
 *  - a fila do app (`corrigirEquipamento`) nos 3 modos da empresa: com conferência grava na hora, só sugere guarda,
 *    "Não" recusa; nada diferente do cadastro não registra; sugestão repetida não duplica; campo obrigatório não apaga;
 *  - a série lida na etiqueta também entra em "Alterados em campo";
 *  - Equipamentos › Conferir cadastro: Manter, Voltar ao anterior, Aplicar, Descartar; mudou depois → nada é trocado;
 *    dois cliques → só um vale; outra empresa não vê nem decide; sem Equipamentos › Editar não decide;
 *  - "Mesmo modelo com tipos diferentes" e "Usar este tipo em todos";
 *  - a unidade externa na ficha: Ligar, Trocar, Desligar; na condensadora, Evaporadoras ligadas;
 *  - os filtros "Sem unidade externa" e "Falta nº de série, marca ou modelo";
 *  - a configuração em Equipes › App do colaborador (PUT /api/configuracoes).
 * Dados fictícios.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/alteracoes-campo-a24-pg --maxWorkers=1
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, permissoesTotais } from "@/lib/permissoes";
import { MSG_CORRECAO_DESLIGADA, MSG_JA_DECIDIDA } from "@/lib/equipamento/alteracoes-campo";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_a24_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const comoCarlos = () => { sessao.atual = { user: { id: "uC", name: "Carlos", email: "uC@ficticio.test", empresaId: "e1", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: "tC" } }; };
const comoEscritorio = () => { sessao.atual = { user: { id: "uA", name: "Ana", email: "uA@ficticio.test", empresaId: "e1", role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } }; };
const comoSoVe = () => { sessao.atual = { user: { id: "uV", name: "Vera", email: "uV@ficticio.test", empresaId: "e1", role: "OPERADOR", permissoes: { equipamentos: { visualizar: true } }, tecnicoId: null } }; };
const comoOutraEmpresa = () => { sessao.atual = { user: { id: "uB", name: "Beto", email: "uB@ficticio.test", empresaId: "e2", role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } }; };

async function chamar(rota: string, metodo: string, params: Record<string, string>, corpo?: unknown, query = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/x${query}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: (res.headers.get("content-type") ?? "").includes("json") ? await res.json() : null };
}
const sync = async (operacoes: unknown[]) => (await chamar("tecnico/sync", "POST", {}, { operacoes })).json.resultados as any[];
const corrigir = (equipamentoId: string, campos: Record<string, string | null>) =>
  ({ id: randomUUID(), tipo: "corrigirEquipamento", atividadeId: "a1", em: new Date().toISOString(), equipamentoId, dados: { campos } });
const gravarSerie = (equipamentoId: string, numeroSerie: string) =>
  ({ id: randomUUID(), tipo: "gravarSerie", atividadeId: "a1", em: new Date().toISOString(), equipamentoId, dados: { numeroSerie } });
const decidir = (id: string, acao: string) => chamar("equipamentos/alteracoes-campo/[id]", "POST", { id }, { acao });
const listar = async (query = "") => (await chamar("equipamentos/alteracoes-campo", "GET", {}, undefined, query)).json.alteracoes as any[];

describe.skipIf(!URL_PG)("A24/A30: alterações em campo, conferir cadastro e unidade externa (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;
  const modo = (appCorrigirEquipamento: string) => prisma.configuracao.update({ where: { empresaId: "e1" }, data: { appCorrigirEquipamento } });
  /** Um equipamento novo na unidade, vinculado à atividade do Carlos */
  async function equipamento(dados: Record<string, unknown> = {}, vincular = true) {
    n++;
    const id = `eq${n}`;
    await prisma.equipamento.create({ data: { id, empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", tipoEquipamentoId: "teSplit", marca: "LG", modelo: `M${n}`, nome: `Split ${n}`, ...dados } });
    if (vincular) await prisma.atividadeEquipamento.create({ data: { atividadeId: "a1", equipamentoId: id } });
    return id;
  }
  const doEquip = (equipamentoId: string) => prisma.equipamentoAlteracaoCampo.findMany({ where: { equipamentoId }, orderBy: { criadoEm: "asc" } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(["tecnico/sync", "equipamentos/alteracoes-campo", "equipamentos/alteracoes-campo/[id]", "equipamentos/mesmo-modelo", "equipamentos/[id]", "equipamentos/[id]/ligacao", "configuracoes"]
      .map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictícia", cnpj: "12.345.678/0001-90", email: "e1@ficticio.test" },
      { id: "e2", nome: "Outra Fictícia", cnpj: "98.765.432/0001-10", email: "e2@ficticio.test" },
    ] });
    await prisma.configuracao.createMany({ data: [{ empresaId: "e1" }, { empresaId: "e2" }] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana Escritório", email: "uA@ficticio.test", senha: "x" },
      { id: "uV", empresaId: "e1", nome: "Vera Consulta", email: "uV@ficticio.test", senha: "x" },
      { id: "uC", empresaId: "e1", nome: "Carlos Fictício", email: "uC@ficticio.test", senha: "x", role: "TECNICO" },
      { id: "uB", empresaId: "e2", nome: "Beto Outra", email: "uB@ficticio.test", senha: "x" },
    ] });
    await prisma.tecnico.create({ data: { id: "tC", empresaId: "e1", nome: "Carlos Fictício", cpf: "1", telefone: "1", email: "uC@ficticio.test" } });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Cliente Fictício", cpfCnpj: "11222333000181" },
      { id: "c3", empresaId: "e1", nome: "Outro Cliente", cpfCnpj: "11222333000343" },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" },
      { id: "un3", empresaId: "e1", clienteId: "c3", nome: "Filial" },
    ] });
    await prisma.tipoEquipamentoCustom.createMany({ data: [
      { id: "teSplit", empresaId: "e1", nome: "Split", chaveEnum: "AR_CONDICIONADO_SPLIT" },
      { id: "teCass", empresaId: "e1", nome: "Cassete", chaveEnum: "CASSETE" },
      { id: "teCond", empresaId: "e1", nome: "Condensadora", chaveEnum: "CONDENSADORA" },
    ] });
    await prisma.ordemServico.create({ data: { id: "osA", empresaId: "e1", numero: "OS-0001", clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "Preventiva fictícia" } });
    await prisma.atividadeOs.create({ data: { id: "a1", empresaId: "e1", ordemServicoId: "osA", titulo: "Preventiva mensal", tecnicoId: "tC", status: "EM_ANDAMENTO" } });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  describe("etiqueta ilegível", () => {
    const ilegivel = (equipamentoId: string) => ({ id: randomUUID(), tipo: "etiquetaIlegivel", atividadeId: "a1", em: new Date().toISOString(), equipamentoId });
    const salvarFicha = (id: string, campos: Record<string, unknown>) => { comoEscritorio(); return chamar("equipamentos/[id]", "PATCH", { id }, campos); };

    it("vira aviso a conferir, uma vez só, sem mudar o cadastro, também com a correção desligada na empresa", async () => {
      const x = await equipamento({ marca: "", modelo: "", nome: null });
      await modo("NAO");
      comoCarlos();
      const r = await sync([ilegivel(x), ilegivel(x)]);
      await modo("CONFERENCIA");
      expect(r.map((o) => [o.ok, o.dados.avisado])).toEqual([[true, true], [true, false]]);
      expect(await prisma.equipamento.findUnique({ where: { id: x }, select: { marca: true, modelo: true } })).toEqual({ marca: "", modelo: "" });
      comoEscritorio();
      const [a, ...resto] = await listar(`?equipamentoId=${x}`);
      expect(resto).toEqual([]);
      expect(a).toMatchObject({ rotulo: "Etiqueta", origem: "ILEGIVEL", acoes: ["manter"], por: "Carlos Fictício", os: { numero: "OS-0001" }, equipamento: { titulo: "Split" } });
      expect(await prisma.osHistorico.count({ where: { ordemServicoId: "osA", acao: "Etiqueta do equipamento ilegível em campo" } })).toBe(1);
      expect((await decidir(a.id, "voltar")).status).toBe(409);
      expect((await decidir(a.id, "manter")).json).toMatchObject({ situacao: "MANTIDA" });
    });

    it("some sozinho quando a marca e o modelo entram na ficha; só um dos dois não basta", async () => {
      const x = await equipamento({ marca: "", modelo: "" });
      comoCarlos();
      await sync([ilegivel(x)]);
      expect((await salvarFicha(x, { marca: "Marca Fria" })).status).toBe(200);
      expect((await doEquip(x))[0].situacao).toBe("PENDENTE");
      comoCarlos();
      await sync([corrigir(x, { modelo: "MF-12" })]);
      expect((await doEquip(x)).find((l: any) => l.origem === "ILEGIVEL")).toMatchObject({ situacao: "MANTIDA", decididoPorId: "uC" });
    });

    it("ficha completa não gera aviso; outra empresa não vê", async () => {
      const x = await equipamento();
      comoCarlos();
      expect((await sync([ilegivel(x)]))[0].dados.avisado).toBe(false);
      const y = await equipamento({ marca: "", modelo: "" });
      await sync([ilegivel(y)]);
      comoOutraEmpresa();
      expect(await listar(`?equipamentoId=${y}`)).toEqual([]);
    });
  });

  it("padrão de fábrica (com conferência): grava na hora, registra antes e depois e o histórico da OS", async () => {
    const x = await equipamento({ numeroSerie: null });
    comoCarlos();
    const [r] = await sync([corrigir(x, { modelo: "S4-NQ", marca: "lg", numeroSerie: "ABC123" })]);
    expect(r).toMatchObject({ ok: true, dados: { modo: "CONFERENCIA", aplicada: true } });
    expect(r.dados.mudancas.map((m: any) => m.campo)).toEqual(["modelo", "numeroSerie"]);
    const eq = await prisma.equipamento.findUnique({ where: { id: x } });
    expect([eq.marca, eq.modelo, eq.numeroSerie]).toEqual(["LG", "S4-NQ", "ABC123"]);
    const linhas = await doEquip(x);
    expect(linhas.map((l: any) => [l.campo, l.valorAntes, l.valorDepois, l.aplicada, l.situacao, l.porId, l.ordemServicoId, l.origem]))
      .toEqual([["modelo", `M${n}`, "S4-NQ", true, "PENDENTE", "uC", "osA", "CORRECAO"], ["numeroSerie", null, "ABC123", true, "PENDENTE", "uC", "osA", "CORRECAO"]]);
    const h = await prisma.osHistorico.findFirst({ where: { ordemServicoId: "osA", acao: "Cadastro do equipamento corrigido em campo" }, orderBy: { criadoEm: "desc" } });
    expect(h.detalhes).toContain("Modelo: M");
    expect(h.detalhes).toContain("→ S4-NQ");
    // Igual ao cadastro: nada registra
    expect((await sync([corrigir(x, { modelo: "s4-nq" })]))[0]).toMatchObject({ ok: true, dados: { aplicada: false, mudancas: [] } });
    expect(await doEquip(x)).toHaveLength(2);
    // Obrigatório não fica vazio
    expect((await sync([corrigir(x, { marca: "" })]))[0]).toMatchObject({ ok: true, dados: { mudancas: [] } });
  });

  it("o tipo corrigido precisa ser da empresa; o tipo grava o par (enum + tipo da empresa)", async () => {
    const x = await equipamento();
    comoCarlos();
    expect((await sync([corrigir(x, { tipoEquipamentoId: "naoExiste" })]))[0]).toMatchObject({ ok: false, status: 400 });
    expect((await sync([corrigir(x, { tipoEquipamentoId: "teCass" })]))[0]).toMatchObject({ ok: true, dados: { aplicada: true } });
    const eq = await prisma.equipamento.findUnique({ where: { id: x } });
    expect([eq.tipo, eq.tipoEquipamentoId]).toEqual(["CASSETE", "teCass"]);
    // Na lista, o tipo aparece pelo nome
    comoEscritorio();
    const l = (await listar(`?equipamentoId=${x}`))[0];
    expect([l.rotulo, l.antes, l.depois, l.atual]).toEqual(["Tipo", "Split", "Cassete", "Cassete"]);
  });

  it("só sugere: o cadastro não muda; a sugestão repetida não duplica; Aplicar grava, Descartar não", async () => {
    const x = await equipamento();
    await modo("SUGERE");
    try {
      comoCarlos();
      const [r] = await sync([corrigir(x, { modelo: "Sugerido", setor: "Recepção" })]);
      expect(r).toMatchObject({ ok: true, dados: { modo: "SUGERE", aplicada: false } });
      expect((await prisma.equipamento.findUnique({ where: { id: x } })).modelo).toBe(`M${n}`);
      await sync([corrigir(x, { modelo: "Sugerido" })]);
      const linhas = await doEquip(x);
      expect(linhas.map((l: any) => [l.campo, l.aplicada])).toEqual([["modelo", false], ["setor", false]]);
      comoEscritorio();
      const [modeloSug, setorSug] = linhas;
      expect((await listar(`?equipamentoId=${x}`)).find((a) => a.id === modeloSug.id).acoes).toEqual(["aplicar", "descartar"]);
      expect(await decidir(modeloSug.id, "manter")).toMatchObject({ status: 409, json: { erro: MSG_JA_DECIDIDA } });
      expect(await decidir(modeloSug.id, "aplicar")).toMatchObject({ status: 200, json: { situacao: "APLICADA" } });
      expect(await decidir(setorSug.id, "descartar")).toMatchObject({ status: 200, json: { situacao: "DESCARTADA" } });
      const eq = await prisma.equipamento.findUnique({ where: { id: x } });
      expect([eq.modelo, eq.setor]).toEqual(["Sugerido", null]);
      const decidida = await prisma.equipamentoAlteracaoCampo.findUnique({ where: { id: modeloSug.id } });
      expect([decidida.decididoPorId, !!decidida.decididoEm]).toEqual(["uA", true]);
    } finally { await modo("CONFERENCIA"); }
  });

  it("\"Não\": o app recebe a recusa e nada muda", async () => {
    const x = await equipamento();
    await modo("NAO");
    try {
      comoCarlos();
      expect((await sync([corrigir(x, { modelo: "Outro" })]))[0]).toMatchObject({ ok: false, status: 403, erro: MSG_CORRECAO_DESLIGADA });
      expect((await prisma.equipamento.findUnique({ where: { id: x } })).modelo).toBe(`M${n}`);
      expect(await doEquip(x)).toHaveLength(0);
    } finally { await modo("CONFERENCIA"); }
  });

  it("equipamento fora da atividade ou de outra empresa: recusado pelo contexto", async () => {
    const x = await equipamento({}, false);
    comoCarlos();
    const [r] = await sync([corrigir(x, { modelo: "Outro" })]);
    expect(r.ok).toBe(false);
    expect(await doEquip(x)).toHaveLength(0);
  });

  it("a série lida na etiqueta entra em Alterados em campo (origem SERIE); com \"Não\", fica como já conferida", async () => {
    const x = await equipamento({ numeroSerie: null });
    comoCarlos();
    expect((await sync([gravarSerie(x, "SER-001")]))[0]).toMatchObject({ ok: true, dados: { gravada: true } });
    expect((await doEquip(x)).map((l: any) => [l.campo, l.valorAntes, l.valorDepois, l.origem, l.situacao])).toEqual([["numeroSerie", null, "SER-001", "SERIE", "PENDENTE"]]);
    const y = await equipamento({ numeroSerie: null });
    await modo("NAO");
    try {
      expect((await sync([gravarSerie(y, "SER-002")]))[0]).toMatchObject({ ok: true });
      expect((await doEquip(y)).map((l: any) => l.situacao)).toEqual(["MANTIDA"]);
    } finally { await modo("CONFERENCIA"); }
  });

  it("Manter e Voltar ao anterior; mudou depois → nada é trocado; dois cliques → só um vale", async () => {
    const x = await equipamento();
    const y = await equipamento();
    comoCarlos();
    await sync([corrigir(x, { modelo: "Campo X" }), corrigir(y, { modelo: "Campo Y", patrimonio: "TAG-9" })]);
    comoEscritorio();
    const [ax] = await doEquip(x);
    expect(await decidir(ax.id, "voltar")).toMatchObject({ status: 200, json: { situacao: "VOLTOU" } });
    expect((await prisma.equipamento.findUnique({ where: { id: x } })).modelo).toMatch(/^M\d+$/);
    expect(await decidir(ax.id, "manter")).toMatchObject({ status: 409, json: { erro: MSG_JA_DECIDIDA } });

    const [ayModelo, ayTag] = await doEquip(y);
    // Alguém trocou o modelo depois: Voltar ao anterior recusa e não troca
    await prisma.equipamento.update({ where: { id: y }, data: { modelo: "Escritório mudou" } });
    const r = await decidir(ayModelo.id, "voltar");
    expect(r.status).toBe(409);
    expect(r.json.erro).toContain("agora: Escritório mudou");
    expect((await prisma.equipamento.findUnique({ where: { id: y } })).modelo).toBe("Escritório mudou");
    // Manter continua possível
    expect(await decidir(ayModelo.id, "manter")).toMatchObject({ status: 200 });
    // Dois cliques ao mesmo tempo: um vale, o outro recebe "já conferida"
    const [r1, r2] = await Promise.all([decidir(ayTag.id, "manter"), decidir(ayTag.id, "voltar")]);
    expect([r1.status, r2.status].sort()).toEqual([200, 409]);
  });

  it("lista: a conferir por padrão, todas com ?situacao=todas; outra empresa não vê nem decide; sem Editar não decide", async () => {
    const x = await equipamento();
    comoCarlos();
    await sync([corrigir(x, { modelo: "Para listar" })]);
    comoEscritorio();
    const pendentes = await listar();
    expect(pendentes.every((a) => a.situacao === "PENDENTE")).toBe(true);
    const item = pendentes.find((a) => a.equipamento.id === x);
    expect(item).toMatchObject({ rotulo: "Modelo", depois: "Para listar", atual: "Para listar", por: "Carlos Fictício", os: { numero: "OS-0001" }, acoes: ["manter", "voltar"], equipamento: { cliente: "Cliente Fictício", unidade: "Matriz" } });
    expect((await listar("?situacao=todas")).some((a) => a.situacao !== "PENDENTE")).toBe(true);
    comoOutraEmpresa();
    expect(await listar()).toEqual([]);
    expect((await decidir(item.id, "voltar")).status).toBe(404);
    comoSoVe();
    expect((await listar()).length).toBeGreaterThan(0);
    expect((await decidir(item.id, "voltar")).status).toBe(403);
    comoEscritorio();
    expect((await decidir(item.id, "acao-invalida")).status).toBe(400);
  });

  it("Mesmo modelo com tipos diferentes: lista os grupos e \"Usar este tipo em todos\" padroniza só o grupo", async () => {
    const a = await equipamento({ marca: "Daikin", modelo: "FTX-20" }, false);
    const b = await equipamento({ marca: "daikin", modelo: "ftx-20" }, false);
    const c = await equipamento({ marca: "Daikin", modelo: "FTX-20", tipo: "CASSETE", tipoEquipamentoId: "teCass" }, false);
    const inativo = await equipamento({ marca: "Daikin", modelo: "FTX-20", tipo: "CASSETE", tipoEquipamentoId: "teCass", ativo: false }, false);
    comoEscritorio();
    const grupos = (await chamar("equipamentos/mesmo-modelo", "GET", {})).json.grupos as any[];
    const g = grupos.find((x) => x.modelo === "FTX-20");
    expect(g.total).toBe(3);
    expect(g.tipos.map((t: any) => [t.tipoNome, t.quantidade])).toEqual([["Split", 2], ["Cassete", 1]]);
    expect((await chamar("equipamentos/mesmo-modelo", "POST", {}, { chave: g.chave, tipoEquipamentoId: "teCond" })).status).toBe(400);
    comoSoVe();
    expect((await chamar("equipamentos/mesmo-modelo", "POST", {}, { chave: g.chave, tipoEquipamentoId: "teSplit" })).status).toBe(403);
    comoEscritorio();
    expect(await chamar("equipamentos/mesmo-modelo", "POST", {}, { chave: g.chave, tipoEquipamentoId: "teSplit" })).toMatchObject({ status: 200, json: { alterados: 1 } });
    const tipos = await prisma.equipamento.findMany({ where: { id: { in: [a, b, c, inativo] } }, select: { id: true, tipo: true, tipoEquipamentoId: true }, orderBy: { id: "asc" } });
    expect(Object.fromEntries(tipos.map((t: any) => [t.id, t.tipoEquipamentoId]))).toEqual({ [a]: "teSplit", [b]: "teSplit", [c]: "teSplit", [inativo]: "teCass" });
    expect((await chamar("equipamentos/mesmo-modelo", "POST", {}, { chave: g.chave, tipoEquipamentoId: "teSplit" })).status).toBe(404);
  });

  it("unidade externa: Ligar, Trocar e Desligar na interna; na condensadora, Evaporadoras ligadas; só do mesmo cliente", async () => {
    const evap = await equipamento({}, false);
    const evap2 = await equipamento({}, false);
    const cond1 = await equipamento({ tipo: "CONDENSADORA", tipoEquipamentoId: "teCond", marca: "LG", modelo: "Ext 1" }, false);
    const cond2 = await equipamento({ tipo: "CONDENSADORA", tipoEquipamentoId: "teCond", marca: "LG", modelo: "Ext 2" }, false);
    const condOutroCliente = await equipamento({ unidadeId: "un3", tipo: "CONDENSADORA", tipoEquipamentoId: "teCond" }, false);
    const ligacao = (id: string) => prisma.equipamento.findUnique({ where: { id }, select: { ligadaAId: true } }).then((e: any) => e.ligadaAId);
    comoEscritorio();
    const op = (await chamar("equipamentos/[id]/ligacao", "GET", { id: evap })).json;
    expect(op.externo).toBe(false);
    expect(op.opcoes.map((o: any) => o.id).sort()).toEqual([cond1, cond2].sort());
    expect((await chamar("equipamentos/[id]/ligacao", "PUT", { id: evap }, { ligadaAId: condOutroCliente })).status).toBe(400);
    expect((await chamar("equipamentos/[id]/ligacao", "PUT", { id: evap }, { ligadaAId: evap2 })).status).toBe(400);
    expect((await chamar("equipamentos/[id]/ligacao", "PUT", { id: evap }, { ligadaAId: cond1 })).status).toBe(200);
    expect(await ligacao(evap)).toBe(cond1);
    // Trocar
    expect((await chamar("equipamentos/[id]/ligacao", "PUT", { id: evap }, { ligadaAId: cond2 })).status).toBe(200);
    expect(await ligacao(evap)).toBe(cond2);
    // Desligar
    expect((await chamar("equipamentos/[id]/ligacao", "PUT", { id: evap }, { ligadaAId: null })).status).toBe(200);
    expect(await ligacao(evap)).toBeNull();
    // Na condensadora: ligar as duas evaporadoras e desligar uma
    const opc = (await chamar("equipamentos/[id]/ligacao", "GET", { id: cond1 })).json;
    expect(opc.externo).toBe(true);
    expect(opc.opcoes.map((o: any) => o.id)).toEqual(expect.arrayContaining([evap, evap2]));
    expect(opc.opcoes.map((o: any) => o.id)).not.toContain(cond2);
    expect(await chamar("equipamentos/[id]/ligacao", "PUT", { id: cond1 }, { adicionar: [evap, evap2] })).toMatchObject({ status: 200, json: { ligadas: 2 } });
    expect(await chamar("equipamentos/[id]/ligacao", "PUT", { id: cond1 }, { remover: [evap2] })).toMatchObject({ status: 200, json: { desligadas: 1 } });
    expect([await ligacao(evap), await ligacao(evap2)]).toEqual([cond1, null]);
    // Evaporadora não recebe evaporadora; condensadora não entra como evaporadora
    expect((await chamar("equipamentos/[id]/ligacao", "PUT", { id: evap }, { adicionar: [evap2] })).status).toBe(400);
    expect((await chamar("equipamentos/[id]/ligacao", "PUT", { id: cond1 }, { adicionar: [cond2] })).status).toBe(400);
    // Permissão e empresa
    comoSoVe();
    expect((await chamar("equipamentos/[id]/ligacao", "GET", { id: evap })).status).toBe(200);
    expect((await chamar("equipamentos/[id]/ligacao", "PUT", { id: evap }, { ligadaAId: null })).status).toBe(403);
    comoOutraEmpresa();
    expect((await chamar("equipamentos/[id]/ligacao", "GET", { id: evap })).status).toBe(404);
    expect((await chamar("equipamentos/[id]/ligacao", "PUT", { id: evap }, { ligadaAId: null })).status).toBe(404);
    expect(await ligacao(evap)).toBe(cond1);
  });

  it("filtros da lista: Sem unidade externa e Falta nº de série, marca ou modelo", async () => {
    const { lerFiltros, montarWhere } = await import("@/lib/equipamento-listagem");
    const semNada = await equipamento({ numeroSerie: "S1" }, false);
    const comDadosExterna = await equipamento({ numeroSerie: "S2", externaNumeroSerie: "EXT-1" }, false);
    const cond = await equipamento({ tipo: "CONDENSADORA", tipoEquipamentoId: "teCond", numeroSerie: "S3" }, false);
    const ligada = await equipamento({ numeroSerie: "S4", ligadaAId: cond }, false);
    const semSerie = await equipamento({ numeroSerie: null, externaMarca: "LG" }, false);
    const comPendente = await equipamento({ numeroSerie: "S5", externaMarca: "LG" }, true);
    comoCarlos();
    await sync([corrigir(comPendente, { capacidade: "12000 BTU" })]);
    const ids = async (sp: Record<string, string>) => {
      const l = await prisma.equipamento.findMany({ where: montarWhere("e1", lerFiltros(sp)), select: { id: true } });
      return new Set(l.map((e: any) => e.id));
    };
    const sem = await ids({ semExterna: "1" });
    expect(sem.has(semNada)).toBe(true);
    for (const x of [comDadosExterna, cond, ligada, semSerie]) expect(sem.has(x)).toBe(false);
    const etq = await ids({ etiqueta: "1" });
    expect(etq.has(semSerie)).toBe(true);
    // 17/12 (EQ M7): o dado alterado em campo a conferir fica só em Conferir cadastro, não neste filtro
    expect(etq.has(comPendente)).toBe(false);
    for (const x of [semNada, comDadosExterna, ligada]) expect(etq.has(x)).toBe(false);
  });

  it("Equipes › App do colaborador: a configuração grava; valor fora da lista é recusado", async () => {
    comoEscritorio();
    expect((await chamar("configuracoes", "PUT", {}, { appCorrigirEquipamento: "SUGERE" })).status).toBe(200);
    expect((await prisma.configuracao.findUnique({ where: { empresaId: "e1" } })).appCorrigirEquipamento).toBe("SUGERE");
    expect((await chamar("configuracoes", "PUT", {}, { appCorrigirEquipamento: "TALVEZ" })).status).toBe(400);
    expect((await prisma.configuracao.findUnique({ where: { empresaId: "e1" } })).appCorrigirEquipamento).toBe("SUGERE");
    await modo("CONFERENCIA");
  });
});
