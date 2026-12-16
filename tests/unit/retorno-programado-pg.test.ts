/**
 * Retorno programado (PR 1 de 4): a próxima manutenção do cliente sem contrato, pelas rotas reais com PostgreSQL real.
 *  - combinar, editar e excluir na ficha do cliente; local, equipamentos e serviço só do cliente e da empresa;
 *  - data no passado é recusada; o valor da última vez vem da última OS concluída (só previsão);
 *  - cliente com contrato ativo não ganha retorno; o contrato que passa a ATIVO encerra os em aberto;
 *  - outra empresa não vê; sem a permissão, 403; módulo desligado, 403;
 *  - Configurações: dias de aviso (padrão 30) e mensagem (vazio = a de fábrica), por empresa; a tela geral não mexe.
 *
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/retorno-programado-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { MENSAGEM_RETORNO_PADRAO, MOTIVO_ENCERRADO_CONTRATO, MSG_CLIENTE_COM_CONTRATO, MSG_DATA_PASSADA, dataDoRetorno } from "@/lib/retornos/regras";
import { hojeISO } from "@/lib/pmoc";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_retorno_prog_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const logar = (empresaId = "e1", permissoes: Permissoes = permissoesTotais()) => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Ana", email: "a@x.test", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
const semPermissao = (acao: "visualizar" | "gerenciar") => {
  const p = permissoesTotais() as any;
  p.retornos = { ...p.retornos, [acao]: false, ...(acao === "visualizar" ? { gerenciar: false } : {}) };
  return p as Permissoes;
};

vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("Retorno programado: dados, regras e ficha do cliente (PostgreSQL real)", () => {
  let prisma: any;
  let lista: typeof import("@/app/api/clientes/[id]/retornos/route");
  let item: typeof import("@/app/api/clientes/[id]/retornos/[retornoId]/route");
  let config: typeof import("@/app/api/configuracoes/retornos/route");
  const hoje = hojeISO();
  const emUmAno = dataDoRetorno(hoje, 12);

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    lista = await import("@/app/api/clientes/[id]/retornos/route");
    item = await import("@/app/api/clientes/[id]/retornos/[retornoId]/route");
    config = await import("@/app/api/configuracoes/retornos/route");

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictício", cnpj: "12.345.678/0001-90", email: "e@x.test" },
      { id: "e2", nome: "Outra Fictícia", cnpj: "98.765.432/0001-10", email: "o@x.test" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana (fictícia)", email: "ana@exemplo.com", senha: "x" },
      { id: "uB", empresaId: "e2", nome: "Beto (fictício)", email: "beto@exemplo.com", senha: "x" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Marina Souza (fictícia)", cpfCnpj: "000.000.001-00" },
      { id: "c2", empresaId: "e1", nome: "Loja Brisa (fictícia)", cpfCnpj: "00.000.000/0002-00" },
      { id: "c9", empresaId: "e2", nome: "Cliente da outra (fictício)", cpfCnpj: "00.000.000/0009-00" },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Casa" },
      { id: "un2", empresaId: "e1", clienteId: "c1", nome: "Escritório" },
      { id: "unC2", empresaId: "e1", clienteId: "c2", nome: "Loja" },
      { id: "unX", empresaId: "e2", clienteId: "c9", nome: "Da outra" },
    ] });
    const eq = (id: string, nome: string, unidadeId: string, empresaId = "e1") => ({ id, empresaId, unidadeId, tipo: "AR_CONDICIONADO_SPLIT", marca: "Marca", modelo: "M1", nome });
    await prisma.equipamento.createMany({ data: [
      eq("eqSala", "Split sala", "un1"), eq("eqQuarto", "Split quarto 1", "un1"), eq("eqEsc", "Split escritório", "un2"),
      eq("eqLoja", "Split loja", "unC2"), eq("eqX", "Split da outra", "unX", "e2"),
    ] });
    await prisma.tipoOs.createMany({ data: [
      { id: "tPrev", empresaId: "e1", nome: "Manutenção preventiva" },
      { id: "tX", empresaId: "e2", nome: "Da outra" },
    ] });
    // A última visita da Casa: OS concluída de R$ 410,00 (dois itens)
    await prisma.ordemServico.create({ data: { id: "os1", empresaId: "e1", numero: "OS-1", clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "Preventiva", status: "CONCLUIDA", dataConclusao: new Date() } });
    await prisma.osItemOrcamento.createMany({ data: [
      { ordemServicoId: "os1", descricao: "Limpeza", quantidade: 2, valorUnitario: 180, valorTotal: 360 },
      { ordemServicoId: "os1", descricao: "Deslocamento", quantidade: 1, valorUnitario: 50, valorTotal: 50 },
    ] });
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
  const ctxItem = (id: string, retornoId: string) => ({ params: Promise.resolve({ id, retornoId }) });
  const req = (url: string, method: string, corpo?: unknown) =>
    new NextRequest(`http://localhost${url}`, { method, headers: { "Content-Type": "application/json" }, ...(corpo !== undefined && { body: JSON.stringify(corpo) }) });
  const ler = async (cliente: string) => { const r = await lista.GET(req(`/api/clientes/${cliente}/retornos`, "GET"), ctx(cliente)); return { status: r.status, json: await r.json() }; };
  const criar = async (cliente: string, corpo: unknown) => { const r = await lista.POST(req(`/api/clientes/${cliente}/retornos`, "POST", corpo), ctx(cliente)); return { status: r.status, json: await r.json() }; };
  const editar = async (cliente: string, id: string, corpo: unknown) => { const r = await item.PUT(req(`/api/clientes/${cliente}/retornos/${id}`, "PUT", corpo), ctxItem(cliente, id)); return { status: r.status, json: await r.json() }; };
  const excluir = async (cliente: string, id: string) => { const r = await item.DELETE(req(`/api/clientes/${cliente}/retornos/${id}`, "DELETE"), ctxItem(cliente, id)); return { status: r.status, json: await r.json() }; };

  let r1 = "";

  it("combina na ficha: local, equipamentos, serviço, data; valor da última vez vem da última OS concluída do local", async () => {
    logar();
    const r = await criar("c1", { unidadeId: "un1", equipamentoIds: ["eqSala", "eqQuarto"], tipoOsId: "tPrev", dataPrevista: emUmAno });
    expect(r.status).toBe(201);
    expect(r.json).toMatchObject({
      situacao: "PREVISTO", dataPrevista: emUmAno, unidade: { id: "un1", nome: "Casa" }, tipoOs: { nome: "Manutenção preventiva" },
      equipamentos: [{ id: "eqQuarto", nome: "Split quarto 1" }, { id: "eqSala", nome: "Split sala" }], valorEstimado: 410, criadoPorNome: "Ana",
    });
    r1 = r.json.id;
    const l = await ler("c1");
    expect(l.json.comContrato).toBe(false);
    expect(l.json.retornos.map((x: any) => x.id)).toEqual([r1]);
    // As opções do formulário: os locais do cliente com os equipamentos e os serviços da empresa
    expect(l.json.opcoes.unidades.map((u: any) => u.nome)).toEqual(["Casa", "Escritório"]);
    expect(l.json.opcoes.tiposOs.map((t: any) => t.id)).toEqual(["tPrev"]);
  });

  it("sem OS concluída no local, o valor fica vazio; sem local, vale a última do cliente", async () => {
    logar();
    const esc = await criar("c1", { unidadeId: "un2", dataPrevista: emUmAno });
    expect(esc.json.valorEstimado).toBeNull();
    const semLocal = await criar("c1", { dataPrevista: emUmAno });
    expect(semLocal.json).toMatchObject({ unidade: null, valorEstimado: 410, equipamentos: [] });
    expect((await excluir("c1", esc.json.id)).status).toBe(200);
    expect((await excluir("c1", semLocal.json.id)).status).toBe(200);
  });

  it("recusa data no passado, local de outro cliente, equipamento de outro local e serviço de outra empresa", async () => {
    logar();
    const ontem = dataDoRetorno("2020-01-01", 6);
    expect(await criar("c1", { dataPrevista: ontem })).toMatchObject({ status: 400, json: { campos: { dataPrevista: MSG_DATA_PASSADA } } });
    expect((await criar("c1", { unidadeId: "unC2", dataPrevista: emUmAno })).json.campos.unidadeId).toBeTruthy();
    expect((await criar("c1", { unidadeId: "un1", equipamentoIds: ["eqEsc"], dataPrevista: emUmAno })).json.campos.equipamentoIds).toBeTruthy();
    expect((await criar("c1", { equipamentoIds: ["eqLoja"], dataPrevista: emUmAno })).json.campos.equipamentoIds).toBeTruthy();
    expect((await criar("c1", { tipoOsId: "tX", dataPrevista: emUmAno })).json.campos.tipoOsId).toBeTruthy();
    expect((await criar("c1", { dataPrevista: "2027-02-30" })).status).toBe(400);
    expect(await prisma.retornoProgramado.count({ where: { clienteId: "c1" } })).toBe(1);
  });

  it("edita o em aberto (data, equipamentos e observação) e a outra empresa não vê nem mexe", async () => {
    logar();
    const nova = dataDoRetorno(hoje, 6);
    const r = await editar("c1", r1, { unidadeId: "un1", equipamentoIds: ["eqSala"], tipoOsId: "tPrev", dataPrevista: nova, observacao: "Ligar antes" });
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ dataPrevista: nova, equipamentos: [{ id: "eqSala" }], observacao: "Ligar antes", valorEstimado: 410 });

    logar("e2");
    expect((await ler("c1")).status).toBe(404);
    expect((await editar("c1", r1, { dataPrevista: emUmAno })).status).toBe(404);
    expect((await excluir("c1", r1)).status).toBe(404);
    expect((await criar("c1", { dataPrevista: emUmAno })).status).toBe(404);
    // O retorno de um cliente não se mexe pelo endereço de outro cliente da mesma empresa
    logar();
    expect((await editar("c2", r1, { dataPrevista: emUmAno })).status).toBe(404);
  });

  it("sem Retorno › gerenciar não combina, não edita, não exclui e não recebe as opções; sem visualizar, nem lê", async () => {
    logar("e1", semPermissao("gerenciar"));
    const l = await ler("c1");
    expect(l.status).toBe(200);
    expect(l.json.opcoes).toBeNull();
    expect((await criar("c1", { dataPrevista: emUmAno })).status).toBe(403);
    expect((await editar("c1", r1, { dataPrevista: emUmAno })).status).toBe(403);
    expect((await excluir("c1", r1)).status).toBe(403);
    logar("e1", semPermissao("visualizar"));
    expect((await ler("c1")).status).toBe(403);
  });

  it("módulo Retorno programado desligado: a rota recusa (403) e o dado fica guardado", async () => {
    const { esquecerModulos } = await import("@/lib/modulos/servidor");
    await prisma.empresaModulo.create({ data: { empresaId: "e1", modulo: "retornos", ativo: false } });
    esquecerModulos("e1");
    logar();
    expect((await ler("c1")).status).toBe(403);
    expect((await criar("c1", { dataPrevista: emUmAno })).status).toBe(403);
    expect(await prisma.retornoProgramado.count({ where: { id: r1 } })).toBe(1);
    await prisma.empresaModulo.deleteMany({ where: { empresaId: "e1", modulo: "retornos" } });
    esquecerModulos("e1");
    expect((await ler("c1")).status).toBe(200);
  });

  it("o contrato que passa a ATIVO encerra os retornos em aberto do cliente; depois disso, retorno novo é recusado", async () => {
    logar();
    await prisma.contrato.create({ data: { id: "k1", empresaId: "e1", clienteId: "c1", numero: "CT-1", tipo: "MANUTENCAO_PREVENTIVA", status: "AGUARDANDO_ASSINATURA", dataInicio: new Date("2026-04-01"), dataFim: new Date("2028-03-31") } });
    // Aguardando assinatura não encerra nada
    const { encerrarRetornosPorContrato } = await import("@/lib/retornos/servidor");
    expect(await encerrarRetornosPorContrato("e1", "k1")).toBe(0);
    const { mudarStatusContrato } = await import("@/lib/acoes-massa/regras");
    const r = await mudarStatusContrato("k1", "ATIVO", { empresaId: "e1", usuarioId: "uA", usuarioNome: "Ana" });
    expect(r.ok).toBe(true);
    const fechado = await prisma.retornoProgramado.findUnique({ where: { id: r1 } });
    expect(fechado).toMatchObject({ situacao: "ENCERRADO", motivo: MOTIVO_ENCERRADO_CONTRATO });
    expect(fechado.fechadoEm).toBeInstanceOf(Date);

    const l = await ler("c1");
    expect(l.json.comContrato).toBe(true);
    expect(l.json.retornos[0]).toMatchObject({ id: r1, situacao: "ENCERRADO" });
    expect(await criar("c1", { dataPrevista: emUmAno })).toMatchObject({ status: 409, json: { erro: MSG_CLIENTE_COM_CONTRATO } });
    // O fechado não se edita (cria-se um novo); excluir pode
    expect((await editar("c1", r1, { dataPrevista: emUmAno })).status).toBe(409);
  });

  it("o retorno de outro cliente da mesma empresa não é encerrado pelo contrato do primeiro", async () => {
    logar();
    const loja = await criar("c2", { unidadeId: "unC2", equipamentoIds: ["eqLoja"], dataPrevista: emUmAno });
    expect(loja.status).toBe(201);
    const { encerrarRetornosPorContrato } = await import("@/lib/retornos/servidor");
    expect(await encerrarRetornosPorContrato("e1", "k1")).toBe(0);
    expect((await prisma.retornoProgramado.findUnique({ where: { id: loja.json.id } })).situacao).toBe("PREVISTO");
    // Excluir leva os equipamentos do retorno junto; o equipamento fica
    expect((await excluir("c2", loja.json.id)).status).toBe(200);
    expect(await prisma.retornoProgramadoEquipamento.count({ where: { retornoId: loja.json.id } })).toBe(0);
    expect(await prisma.equipamento.count({ where: { id: "eqLoja" } })).toBe(1);
  });

  describe("Configurações › Retorno programado", () => {
    const lerCfg = async () => { const r = await config.GET(); return { status: r.status, json: await r.json() }; };
    const gravar = async (corpo: unknown) => { const r = await config.PUT(req("/api/configuracoes/retornos", "PUT", corpo)); return { status: r.status, json: await r.json() }; };

    it("sem configuração: 30 dias e a mensagem de fábrica; grava e lê; texto vazio volta ao de fábrica", async () => {
      logar();
      expect((await lerCfg()).json).toEqual({ avisoDias: 30, mensagem: null, mensagemEfetiva: MENSAGEM_RETORNO_PADRAO });
      expect((await gravar({ avisoDias: 45, mensagem: "Oi {contato}, retorno em {data}." })).status).toBe(200);
      expect((await lerCfg()).json).toEqual({ avisoDias: 45, mensagem: "Oi {contato}, retorno em {data}.", mensagemEfetiva: "Oi {contato}, retorno em {data}." });
      expect((await gravar({ mensagem: "  " })).json).toMatchObject({ avisoDias: 45, mensagem: null, mensagemEfetiva: MENSAGEM_RETORNO_PADRAO });
    });

    it("recusa dias fora da faixa e campo desconhecido; a outra empresa continua com o padrão", async () => {
      logar();
      expect((await gravar({ avisoDias: -1 })).status).toBe(400);
      expect((await gravar({ avisoDias: 400 })).status).toBe(400);
      expect((await gravar({ avisoDias: 10, extra: 1 })).status).toBe(400);
      expect((await gravar({})).status).toBe(400);
      expect((await lerCfg()).json.avisoDias).toBe(45);
      logar("e2");
      expect((await lerCfg()).json).toMatchObject({ avisoDias: 30, mensagem: null });
    });

    it("a tela geral de Configurações devolve tudo no PUT e não mexe no retorno", async () => {
      logar();
      const geral = await import("@/app/api/configuracoes/route");
      const atual = await (await geral.GET()).json();
      const r = await geral.PUT(req("/api/configuracoes", "PUT", { ...atual, retornoAvisoDias: 5, retornoMensagem: "x" }));
      expect(r.status).toBe(200);
      expect((await lerCfg()).json).toMatchObject({ avisoDias: 45, mensagem: null });
    });

    it("sem Configurações › gerenciar não grava", async () => {
      const p = permissoesTotais() as any;
      p.configuracoes = { ...p.configuracoes, gerenciar: false };
      logar("e1", p);
      expect((await gravar({ avisoDias: 7 })).status).toBe(403);
      expect((await lerCfg()).json.avisoDias).toBe(45);
    });
  });
});
