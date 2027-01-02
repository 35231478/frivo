/**
 * Projetos / obras (O-5, PR C) — a entrega da obra, com Prisma real, PostgreSQL real e as rotas reais: o cadastro em lote
 * dos equipamentos na ficha do cliente (o do campo ligado, nunca duplicado; os novos no local da obra; os erros por
 * linha; o QR só com o módulo), as pendências e a trava da entrega, o termo de entrega pelo link (a assinatura entrega a
 * obra e aplica a garantia) e anexado pelo escritório, a OS de start-up, a garantia na ficha do cliente e na OS, o PDF
 * do termo sem custo e a multiempresa. Dados fictícios.
 *
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/projetos-entrega-pg
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { textoDoPdf, pdfDeTeste, PNG, dataUrl } from "./pmoc-pdf-util";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_projetos_entrega_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const como = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Gabriela (fictícia)", email: "g@x.exemplo", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
type Resposta = { status: number; tipo: string; json: any; bytes: Uint8Array | null };
async function responder(res: Response): Promise<Resposta> {
  const tipo = res.headers.get("content-type") ?? "";
  return { status: res.status, tipo, json: tipo.includes("json") ? await res.json().catch(() => null) : null, bytes: tipo.includes("json") ? null : new Uint8Array(await res.arrayBuffer()) };
}
async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown, cabecalhos: Record<string, string> = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json", ...cabecalhos }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  return responder(await mod[metodo](req, { params: Promise.resolve(params) }));
}
async function chamarForm(rota: string, params: Record<string, string>, campos: Record<string, string | Blob>) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const f = new FormData();
  for (const [k, v] of Object.entries(campos)) f.set(k, v as never);
  return responder(await mod.POST(new NextRequest("http://localhost/api/x", { method: "POST", body: f }), { params: Promise.resolve(params) }));
}
const br = (dia: string, hora = "12:00") => new Date(`${dia}T${hora}:00-03:00`);
const ENTREGA = "projetos/[id]/entrega", LOTE = "projetos/[id]/entrega/equipamentos", STARTUP = "projetos/[id]/entrega/startup";
const PENDENCIAS = "projetos/[id]/entrega/pendencias", PENDENCIA = "projetos/[id]/entrega/pendencias/[pendenciaId]", ENTREGAR = "projetos/[id]/entrega/entregar";
const TERMO = "projetos/[id]/entrega/termo", ENVIAR = "projetos/[id]/entrega/termo/enviar", ANEXAR = "projetos/[id]/entrega/termo/anexar", PDF = "projetos/[id]/entrega/termo/pdf";
const ASSINAR = "publico/obras/termos/[token]/assinar", SITUACAO = "projetos/[id]/situacao";
const ASSINATURA = dataUrl(PNG, "image/png");
const linha = (extra: Record<string, unknown> = {}) => ({ tipoEquipamentoId: "t1", marca: "Marca Polar (fictícia)", modelo: "HW-12", capacidade: "12.000 BTU/h", numeroSerie: "", patrimonio: "", setor: "Bloco B", localizacao: "Sala 1", ...extra });

describe.skipIf(!URL_PG)("Projetos O-5, PR C — a entrega da obra (PostgreSQL real)", () => {
  let prisma: any;
  let obra: string, osCampo: string, atvCampo: string;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(["projetos", ENTREGA, LOTE, STARTUP, PENDENCIAS, PENDENCIA, ENTREGAR, TERMO, ENVIAR, ANEXAR, PDF, ASSINAR, SITUACAO].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Ventura Climatização (fictícia)", cnpj: "04.252.011/0001-10", email: "e@x.exemplo" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "o@x.exemplo" },
    ] });
    await prisma.usuario.createMany({ data: [{ id: "uA", empresaId: "e1", nome: "Gabriela (fictícia)", email: "g@x.exemplo", senha: "x" }, { id: "uB", empresaId: "e2", nome: "Beto (fictício)", email: "b@x.exemplo", senha: "x" }] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Condomínio Aurora (fictício)", cpfCnpj: "11222333000181", celular: "62999990000", email: "sindico@aurora.exemplo" },
      { id: "c2", empresaId: "e1", nome: "Outro cliente (fictício)", cpfCnpj: "22333444000181" },
      { id: "c3", empresaId: "e2", nome: "Cliente da outra (fictício)", cpfCnpj: "33444555000181" },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Torre A" }, { id: "un2", empresaId: "e1", clienteId: "c2", nome: "Galpão" }, { id: "un3", empresaId: "e2", clienteId: "c3", nome: "Sede" },
    ] });
    await prisma.tipoEquipamentoCustom.createMany({ data: [
      { id: "t1", empresaId: "e1", nome: "Split (fictício)", chaveEnum: "AR_CONDICIONADO_SPLIT" }, { id: "tInativo", empresaId: "e1", nome: "Antigo", ativo: false },
      { id: "t3", empresaId: "e2", nome: "Split da outra" },
    ] });
    await prisma.tipoOs.createMany({ data: [{ id: "to1", empresaId: "e1", nome: "Start-up (fictício)" }, { id: "to3", empresaId: "e2", nome: "Outro tipo" }] });
    await prisma.tecnico.create({ data: { id: "rita", empresaId: "e1", nome: "Rita Campos (fictícia)", cpf: "00000000191", telefone: "62999990001", competencias: { connect: [{ id: "to1" }] } } });
  }, 180_000);
  afterAll(async () => { vi.useRealTimers(); await prisma?.$disconnect(); execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });
  afterEach(() => { vi.useRealTimers(); });

  beforeEach(async () => {
    await prisma.qrcode.deleteMany({});
    await prisma.projeto.deleteMany({});
    await prisma.ordemServico.deleteMany({});
    await prisma.equipamento.deleteMany({});
    await prisma.numeracao.deleteMany({});
    await prisma.empresaModulo.deleteMany({});
    (await import("@/lib/modulos/servidor")).esquecerModulos();
    como();
    obra = (await chamar("projetos", "POST", {}, { titulo: "Climatização da Torre A (fictícia)", clienteId: "c1", unidadeId: "un1", dataInicio: "2027-01-04", dataFim: "2027-03-31" })).json.id;
    await prisma.projeto.update({ where: { id: obra }, data: { situacao: "EM_EXECUCAO" } });
    // O equipamento cadastrado em campo numa OS da obra
    await prisma.equipamento.create({ data: { id: "eqCampo", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", tipoEquipamentoId: "t1", marca: "Marca Polar (fictícia)", modelo: "HW-18", numeroSerie: "SN-CAMPO-1", localizacao: "Recepção" } });
    osCampo = (await prisma.ordemServico.create({ data: { empresaId: "e1", numero: "OS-501", clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "Instalação (fictícia)", status: "EM_ANDAMENTO" } })).id;
    await prisma.projetoOs.create({ data: { empresaId: "e1", projetoId: obra, ordemServicoId: osCampo, origem: "VINCULADA" } });
    atvCampo = (await prisma.atividadeOs.create({ data: { empresaId: "e1", ordemServicoId: osCampo, titulo: "Instalação", status: "EM_ANDAMENTO", dataAgendada: br("2027-02-10") } })).id;
    await prisma.atividadeEquipamento.create({ data: { atividadeId: atvCampo, equipamentoId: "eqCampo" } });
  });

  const equipamentosDoCliente = () => prisma.equipamento.findMany({ where: { unidade: { clienteId: "c1" } }, orderBy: { criadoEm: "asc" }, select: { id: true, projetoId: true, unidadeId: true, tipo: true, tipoEquipamentoId: true, marca: true, modelo: true, numeroSerie: true, garantiaInicio: true, garantiaAte: true } });
  const trilha = async (acao: string) => (await prisma.projetoHistorico.findMany({ where: { projetoId: obra, acao }, orderBy: { criadoEm: "asc" }, select: { detalhes: true, usuarioNome: true } })).map((h: any) => h.detalhes);

  it("as OS abertas da obra: todas contam, a lista respeita Ver só os próprios, a concluída fica fora; entregar segue liberado", async () => {
    const os2 = await prisma.ordemServico.create({ data: { empresaId: "e1", numero: "OS-502", clienteId: "c1", criadoPorId: "uA", descricao: "x", status: "CONCLUIDA" } });
    await prisma.projetoOs.create({ data: { empresaId: "e1", projetoId: obra, ordemServicoId: os2.id, origem: "VINCULADA" } });
    await prisma.ordemServico.create({ data: { empresaId: "e1", numero: "OS-503", clienteId: "c1", criadoPorId: "uA", descricao: "fora da obra", status: "ABERTA" } });
    const ler = async () => (await chamar(ENTREGA, "GET", { id: obra })).json.osAbertas;
    expect(await ler()).toEqual({ total: 1, lista: [{ id: osCampo, numero: "OS-501", status: "EM_ANDAMENTO", dia: "2027-02-10" }] });
    const { carregarEntrega } = await import("@/lib/projetos/entrega-server");
    expect((await carregarEntrega("e1", obra, new Date(), { criadoPorId: "ninguem" })).osAbertas).toEqual({ total: 1, lista: [] });
    expect((await chamar(ENTREGAR, "POST", { id: obra }, { garantiaMeses: 12 })).status).toBe(200);
  });

  describe("os equipamentos da obra na ficha do cliente", () => {
    it("o do campo é ligado (nunca duplicado), os novos nascem no local da obra com a obra; a trilha; o QR com o módulo", async () => {
      const cap = await prisma.projetoCapitulo.create({ data: { empresaId: "e1", projetoId: obra, planilha: "CONTRATO", ordem: 1, nome: "Equipamentos" } });
      await prisma.projetoItem.create({ data: { empresaId: "e1", projetoId: obra, capituloId: cap.id, planilha: "CONTRATO", ordem: 1, descricao: "Split hi-wall 12.000 BTU/h (fictício)", unidade: "un", quantidade: 2, valorUnitario: 4321.98 } });
      const g = await chamar(ENTREGA, "GET", { id: obra });
      expect(g.status).toBe(200);
      expect(g.json.doCampo.map((e: any) => [e.id, e.osNumero])).toEqual([["eqCampo", "OS-501"]]);
      expect(g.json.linhasContrato).toEqual([{ id: expect.any(String), descricao: "Split hi-wall 12.000 BTU/h (fictício)", unidade: "un", quantidade: 2 }]);
      expect(JSON.stringify(g.json)).not.toMatch(/4321|valorUnitario/);
      expect(g.json.tiposEquipamento).toEqual([{ id: "t1", nome: "Split (fictício)" }]);

      const r = await chamar(LOTE, "POST", { id: obra }, { vincular: ["eqCampo"], linhas: [linha({ numeroSerie: "SN-1", patrimonio: "TAG-01" }), linha({ numeroSerie: "SN-2" })] });
      expect(r.status).toBe(201);
      expect(r.json).toEqual({ criados: 2, vinculados: 1, qrcodes: 2, avisoQr: null });
      const eqs = await equipamentosDoCliente();
      expect(eqs).toHaveLength(3);
      expect(eqs.every((e: any) => e.projetoId === obra && e.unidadeId === "un1")).toBe(true);
      expect(eqs.filter((e: any) => e.id !== "eqCampo").map((e: any) => [e.tipo, e.tipoEquipamentoId, e.marca, e.numeroSerie])).toEqual([
        ["AR_CONDICIONADO_SPLIT", "t1", "Marca Polar (fictícia)", "SN-1"], ["AR_CONDICIONADO_SPLIT", "t1", "Marca Polar (fictícia)", "SN-2"],
      ]);
      expect(await prisma.qrcode.count({ where: { equipamentoId: { in: eqs.filter((e: any) => e.id !== "eqCampo").map((e: any) => e.id) } } })).toBe(2);
      expect(await trilha("EQUIPAMENTOS")).toEqual(["Cadastrou 2 equipamentos na ficha do cliente; ligou à obra 1 equipamento cadastrado em campo."]);
      const depois = (await chamar(ENTREGA, "GET", { id: obra })).json;
      expect(depois.doCampo).toEqual([]);
      expect(depois.equipamentos.map((e: any) => [e.numeroSerie, e.patrimonio, e.setor, e.localizacao])).toEqual([["SN-CAMPO-1", null, null, "Recepção"], ["SN-1", "TAG-01", "Bloco B", "Sala 1"], ["SN-2", null, "Bloco B", "Sala 1"]]);
      // Ligar de novo o mesmo: recusado, nada duplicado
      expect((await chamar(LOTE, "POST", { id: obra }, { vincular: ["eqCampo"], linhas: [] })).status).toBe(404);
      expect(await prisma.equipamento.count()).toBe(3);
    });

    it("cada linha com as regras do cadastro: o erro no campo da linha; a série repetida; o tipo de outra empresa; nada gravado", async () => {
      const r = await chamar(LOTE, "POST", { id: obra }, { vincular: ["eqCampo"], linhas: [linha(), linha({ marca: " " }), linha({ tipoEquipamentoId: "t3" }), linha({ numeroSerie: "sn-campo-1" }), linha({ tipoEquipamentoId: "tInativo" })] });
      expect(r.status).toBe(400);
      expect(r.json.campos).toEqual({
        "linha:1.marca": "Informe a marca", "linha:2.tipoEquipamentoId": "Tipo de equipamento não encontrado. Atualize a página.",
        "linha:3.numeroSerie": "Já existe um equipamento com este número de série neste cliente.", "linha:4.tipoEquipamentoId": "Tipo de equipamento inativo: escolha um ativo.",
      });
      expect(r.json.erro).toBe("Corrija as 4 linhas marcadas.");
      expect(await prisma.equipamento.count()).toBe(1);
      expect((await prisma.equipamento.findUnique({ where: { id: "eqCampo" } })).projetoId).toBeNull();
      // A série repetida dentro do lote
      const d = await chamar(LOTE, "POST", { id: obra }, { linhas: [linha({ numeroSerie: "SN-9" }), linha({ numeroSerie: "sn-9" })] });
      expect(d.json.campos).toEqual({ "linha:1.numeroSerie": "Já existe um equipamento com este número de série neste cliente." });
    });

    it("a obra sem local: recusa no campo do local (ligar os do campo ainda vale)", async () => {
      const semLocal = (await chamar("projetos", "POST", {}, { titulo: "Retrofit (fictício)", clienteId: "c1" })).json.id;
      const r = await chamar(LOTE, "POST", { id: semLocal }, { linhas: [linha()] });
      expect([r.status, r.json.campos]).toEqual([400, { unidadeId: "Defina o local da obra." }]);
      expect(await prisma.equipamento.count()).toBe(1);
    });

    it("o QR só com o módulo QR Codes ligado; o equipamento nasce de qualquer jeito", async () => {
      const { definirModulo } = await import("@/lib/modulos/servidor");
      await definirModulo("e1", "qrcodes", false, "uA");
      const r = await chamar(LOTE, "POST", { id: obra }, { linhas: [linha()] });
      expect(r.json).toMatchObject({ criados: 1, qrcodes: 0 });
      expect(await prisma.qrcode.count()).toBe(0);
      await definirModulo("e1", "qrcodes", true, "uA");
      expect((await chamar(LOTE, "POST", { id: obra }, { linhas: [linha()] })).json).toMatchObject({ criados: 1, qrcodes: 1 });
      expect(await prisma.qrcode.count()).toBe(1);
    });

    it("multiempresa e cliente: a outra empresa não vê nem grava; o equipamento de outro cliente não entra; sem permissão, 403", async () => {
      await prisma.equipamento.create({ data: { id: "eqOutroCliente", empresaId: "e1", unidadeId: "un2", tipo: "AR_CONDICIONADO_SPLIT", marca: "X", modelo: "Y" } });
      await prisma.atividadeEquipamento.create({ data: { atividadeId: atvCampo, equipamentoId: "eqOutroCliente" } });
      await prisma.equipamento.create({ data: { id: "eqOutraEmpresa", empresaId: "e2", unidadeId: "un3", tipo: "AR_CONDICIONADO_SPLIT", marca: "X", modelo: "Y" } });
      expect((await chamar(ENTREGA, "GET", { id: obra })).json.doCampo.map((e: any) => e.id)).toEqual(["eqCampo"]);
      expect((await chamar(LOTE, "POST", { id: obra }, { vincular: ["eqOutroCliente"] })).status).toBe(404);
      expect((await chamar(LOTE, "POST", { id: obra }, { vincular: ["eqOutraEmpresa"] })).status).toBe(404);
      expect(await prisma.equipamento.count({ where: { projetoId: { not: null } } })).toBe(0);
      como(permissoesTotais(), "e2");
      expect((await chamar(ENTREGA, "GET", { id: obra })).status).toBe(404);
      expect((await chamar(LOTE, "POST", { id: obra }, { linhas: [linha({ tipoEquipamentoId: "t3" })] })).status).toBe(404);
      expect((await chamar(PENDENCIAS, "POST", { id: obra }, { descricao: "Intrusa" })).status).toBe(404);
      como(montarPermissoes({ projetos: ["visualizar", "editar"] }));
      expect((await chamar(LOTE, "POST", { id: obra }, { linhas: [linha()] })).status).toBe(403);
      expect((await chamar(STARTUP, "POST", { id: obra }, { tipoOsId: "to1", tecnicoId: "rita", equipamentoIds: ["eqCampo"] })).status).toBe(403);
      como(montarPermissoes({ projetos: ["visualizar"], equipamentos: ["criar"] }));
      expect((await chamar(ENTREGA, "GET", { id: obra })).status).toBe(200);
      expect((await chamar(LOTE, "POST", { id: obra }, { linhas: [linha()] })).status).toBe(403);
      expect((await chamar(PENDENCIAS, "POST", { id: obra }, { descricao: "Sem editar" })).status).toBe(403);
      expect((await chamar(ENTREGA, "PUT", { id: obra }, { garantiaMeses: 12 })).status).toBe(403);
      expect(await prisma.equipamento.count({ where: { empresaId: "e1" } })).toBe(2);
    });
  });

  describe("as pendências da obra", () => {
    it("o CRUD com a trilha; a aberta trava a entrega (situação, entregar e termo); justificar pede o texto", async () => {
      const nova = await chamar(PENDENCIAS, "POST", { id: obra }, { descricao: "Rejunte da casa de máquinas", responsavelId: "uA", prazo: "2027-03-10" });
      expect(nova.status).toBe(201);
      const id = nova.json.id;
      expect((await chamar(PENDENCIAS, "POST", { id: obra }, { descricao: " " })).json.campos).toEqual({ descricao: "Descreva a pendência." });
      expect((await chamar(PENDENCIA, "PUT", { id: obra, pendenciaId: id }, { descricao: "Rejunte da casa de máquinas", responsavelId: null, prazo: "2027-03-12" })).json).toEqual({ mudou: true });
      // A aberta trava: a mudança de situação de sempre, "Entregar sem termo" e o envio do termo
      const s = await chamar(SITUACAO, "POST", { id: obra }, { situacao: "ENTREGUE" });
      expect([s.status, s.json]).toEqual([409, { erro: "Resolva ou justifique a pendência aberta." }]);
      expect((await chamar(ENTREGAR, "POST", { id: obra }, {})).json.erro).toBe("Resolva ou justifique a pendência aberta.");
      expect((await chamar(ENVIAR, "POST", { id: obra }, { canal: "LINK" })).status).toBe(409);
      expect((await prisma.projeto.findUnique({ where: { id: obra } })).situacao).toBe("EM_EXECUCAO");
      // Justificar sem o texto: no campo
      const j = await chamar(PENDENCIA, "POST", { id: obra, pendenciaId: id }, { acao: "JUSTIFICAR", justificativa: "" });
      expect([j.status, j.json.campos]).toEqual([400, { justificativa: "Informe a justificativa." }]);
      expect((await chamar(PENDENCIA, "POST", { id: obra, pendenciaId: id }, { acao: "JUSTIFICAR", justificativa: "Fica com a construtora (fictícia)." })).json).toEqual({ situacao: "JUSTIFICADA" });
      expect((await chamar(PENDENCIA, "POST", { id: obra, pendenciaId: id }, { acao: "RESOLVER" })).status).toBe(409);
      await chamar(PENDENCIA, "POST", { id: obra, pendenciaId: id }, { acao: "REABRIR" });
      await chamar(PENDENCIA, "POST", { id: obra, pendenciaId: id }, { acao: "RESOLVER" });
      const segunda = (await chamar(PENDENCIAS, "POST", { id: obra }, { descricao: "Etiquetas dos drenos" })).json.id;
      expect((await chamar(PENDENCIA, "DELETE", { id: obra, pendenciaId: segunda })).status).toBe(200);
      expect(await trilha("PENDENCIA")).toEqual([
        "Pendência aberta: Rejunte da casa de máquinas (responsável Gabriela (fictícia), prazo 10/03/2027)",
        "Pendência editada: Rejunte da casa de máquinas (responsável —, prazo 12/03/2027)",
        "Pendência justificada: Rejunte da casa de máquinas — Justificativa: Fica com a construtora (fictícia).",
        "Pendência reaberta: Rejunte da casa de máquinas",
        "Pendência resolvida: Rejunte da casa de máquinas",
        "Pendência aberta: Etiquetas dos drenos",
        "Pendência excluída: Etiquetas dos drenos",
      ]);
      // Sem aberta, a mudança de situação de sempre entrega
      expect((await chamar(SITUACAO, "POST", { id: obra }, { situacao: "ENTREGUE" })).status).toBe(200);
    });

    it("a vencida aparece marcada na aba", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(br("2027-03-15"));
      await chamar(PENDENCIAS, "POST", { id: obra }, { descricao: "Vencida", prazo: "2027-03-14" });
      await chamar(PENDENCIAS, "POST", { id: obra }, { descricao: "No prazo", prazo: "2027-03-15" });
      expect((await chamar(ENTREGA, "GET", { id: obra })).json.pendencias.map((p: any) => [p.descricao, p.vencida])).toEqual([["Vencida", true], ["No prazo", false]]);
    });
  });

  describe("o termo de entrega", () => {
    async function prepararEquipamentos() {
      await prisma.equipamento.update({ where: { id: "eqCampo" }, data: { garantiaInicio: new Date("2027-01-01"), garantiaAte: new Date("2029-06-30") } });
      await chamar(LOTE, "POST", { id: obra }, { vincular: ["eqCampo"], linhas: [linha({ numeroSerie: "SN-1" }), linha({ numeroSerie: "SN-2" })] });
      expect((await chamar(ENTREGA, "PUT", { id: obra }, { garantiaMeses: 12 })).json).toEqual({ mudou: true });
    }
    const tokenAtual = async () => (await prisma.projetoTermoEntrega.findUnique({ where: { projetoId: obra } }))?.token as string;

    it("pelo link: assinar entrega a obra (data, trilha, IP) e aplica a garantia a quem não tinha; o token antigo ou errado, 404; assinado não assina de novo", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(br("2027-03-15", "10:00"));
      await prepararEquipamentos();
      const env = await chamar(ENVIAR, "POST", { id: obra }, { canal: "LINK" });
      expect(env.status).toBe(200);
      const antigo = await tokenAtual();
      expect(antigo).toMatch(/^[A-Za-z0-9_-]{32}$/);
      expect(env.json.publicUrl).toBe(`http://localhost/obra/termo/${antigo}`);
      expect((await chamar(TERMO, "PUT", { id: obra }, { novoLink: true })).status).toBe(200);
      const token = await tokenAtual();
      expect(token).not.toBe(antigo);
      const corpo = { nome: "Síndico Aurora (fictício)", documento: "Síndico", assinaturaUrl: ASSINATURA };
      expect((await chamar(ASSINAR, "POST", { token: antigo }, corpo)).status).toBe(404);
      expect((await chamar(ASSINAR, "POST", { token: "curto" }, corpo)).status).toBe(404);
      const { carregarTermo } = await import("@/lib/projetos/entrega-server");
      expect(await carregarTermo({ token: antigo })).toBeNull();
      // A assinatura sem o quadro: no campo
      expect((await chamar(ASSINAR, "POST", { token }, { nome: "Síndico Aurora (fictício)" })).json.campos).toEqual({ assinaturaUrl: "Assine no quadro." });
      const a = await chamar(ASSINAR, "POST", { token }, corpo, { "x-forwarded-for": "200.10.20.30" });
      expect([a.status, a.json]).toEqual([200, { ok: true }]);
      const p = await prisma.projeto.findUnique({ where: { id: obra } });
      expect([p.situacao, p.dataEntrega.toISOString().slice(0, 10)]).toEqual(["ENTREGUE", "2027-03-15"]);
      expect(await prisma.projetoTermoEntrega.findUnique({ where: { projetoId: obra } })).toMatchObject({ situacao: "ASSINADO", nome: "Síndico Aurora (fictício)", documento: "Síndico", ip: "200.10.20.30", assinaturaUrl: ASSINATURA });
      const eqs = await equipamentosDoCliente();
      expect(eqs.map((e: any) => [e.numeroSerie, e.garantiaInicio?.toISOString().slice(0, 10), e.garantiaAte?.toISOString().slice(0, 10)])).toEqual([
        ["SN-CAMPO-1", "2027-01-01", "2029-06-30"], ["SN-1", "2027-03-15", "2028-03-15"], ["SN-2", "2027-03-15", "2028-03-15"],
      ]);
      expect(await trilha("TERMO")).toEqual([
        "Enviou o termo de entrega pelo link copiado.", "Gerou novo link do termo de entrega: o anterior deixou de abrir.",
        "Termo de entrega assinado pelo cliente no link (Síndico Aurora (fictício), Síndico). IP 200.10.20.30.",
      ]);
      expect(await trilha("SITUACAO")).toContain("Em execução → Entregue");
      expect(await trilha("GARANTIA")).toEqual(["Garantia da obra: Sem garantia da obra → 12 meses", "Garantia da obra (12 meses, até 15/03/2028) aplicada a 2 equipamentos sem garantia."]);
      // Assinado não assina de novo
      const de2 = await chamar(ASSINAR, "POST", { token }, { ...corpo, nome: "Outro (fictício)" });
      expect([de2.status, de2.json.erro]).toEqual([409, "O termo de entrega já foi assinado."]);
      // O equipamento que entra depois da entrega já nasce com a garantia da obra
      await chamar(LOTE, "POST", { id: obra }, { linhas: [linha({ numeroSerie: "SN-3" })] });
      expect((await prisma.equipamento.findFirst({ where: { numeroSerie: "SN-3" } })).garantiaAte.toISOString().slice(0, 10)).toBe("2028-03-15");
    });

    it("a pendência reaberta depois do envio deixa o termo em revisão: a assinatura é recusada e a obra não muda", async () => {
      const id = (await chamar(PENDENCIAS, "POST", { id: obra }, { descricao: "Limpeza final" })).json.id;
      await chamar(PENDENCIA, "POST", { id: obra, pendenciaId: id }, { acao: "RESOLVER" });
      await chamar(ENVIAR, "POST", { id: obra }, { canal: "LINK" });
      await chamar(PENDENCIA, "POST", { id: obra, pendenciaId: id }, { acao: "REABRIR" });
      const token = await tokenAtual();
      const { carregarTermo } = await import("@/lib/projetos/entrega-server");
      expect(await carregarTermo({ token })).toMatchObject({ podeAssinar: false, emRevisao: true });
      const a = await chamar(ASSINAR, "POST", { token }, { nome: "Síndico Aurora (fictício)", assinaturaUrl: ASSINATURA });
      expect([a.status, a.json.erro]).toEqual([409, "O termo está em revisão pela empresa."]);
      expect((await prisma.projeto.findUnique({ where: { id: obra } })).situacao).toBe("EM_EXECUCAO");
      expect((await prisma.projetoTermoEntrega.findUnique({ where: { projetoId: obra } })).situacao).toBe("PENDENTE");
    });

    it("anexado pelo escritório: vira documento Termo de entrega, a obra é entregue com a garantia; com pendência aberta, nada é gravado", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(br("2027-03-20"));
      const pdf = new Blob([Buffer.from(await pdfDeTeste(1, "Termo assinado"))], { type: "application/pdf" });
      const pend = (await chamar(PENDENCIAS, "POST", { id: obra }, { descricao: "Forro da sala 3" })).json.id;
      const preso = await chamarForm(ANEXAR, { id: obra }, { nome: "Síndico Aurora (fictício)", arquivo: new File([pdf], "termo.pdf", { type: "application/pdf" }) });
      expect([preso.status, preso.json.erro]).toEqual([409, "Resolva ou justifique a pendência aberta."]);
      expect(await prisma.projetoDocumento.count({ where: { projetoId: obra } })).toBe(0);
      await chamar(PENDENCIA, "POST", { id: obra, pendenciaId: pend }, { acao: "JUSTIFICAR", justificativa: "Forro a cargo do cliente (fictício)." });
      expect((await chamarForm(ANEXAR, { id: obra }, { nome: "Jo" })).json.campos).toEqual({ nome: "Informe quem assinou o termo.", arquivo: "Escolha o arquivo." });
      const r = await chamarForm(ANEXAR, { id: obra }, { nome: "Síndico Aurora (fictício)", garantiaMeses: "24", arquivo: new File([pdf], "termo.pdf", { type: "application/pdf" }) });
      expect(r.status).toBe(200);
      const doc = await prisma.projetoDocumento.findFirst({ where: { projetoId: obra } });
      expect([doc.tipo, doc.descricao, doc.arquivoNome]).toEqual(["TERMO_ENTREGA", "Termo de entrega assinado por Síndico Aurora (fictício)", "termo.pdf"]);
      expect(await prisma.projetoTermoEntrega.findUnique({ where: { projetoId: obra } })).toMatchObject({ situacao: "ASSINADO", nome: "Síndico Aurora (fictício)", documentoId: doc.id });
      const p = await prisma.projeto.findUnique({ where: { id: obra } });
      expect([p.situacao, p.dataEntrega.toISOString().slice(0, 10), p.garantiaMeses]).toEqual(["ENTREGUE", "2027-03-20", 24]);
      expect(await trilha("TERMO")).toEqual(["Anexou o termo de entrega assinado por Síndico Aurora (fictício) (termo.pdf)."]);
      // O termo assinado não é anexado de novo
      expect((await chamarForm(ANEXAR, { id: obra }, { nome: "Síndico Aurora (fictício)", arquivo: new File([pdf], "t2.pdf", { type: "application/pdf" }) })).status).toBe(409);
    });

    it("o PDF do termo: pelo escritório e pelo link, sem nenhum valor de custo nem do contrato", async () => {
      await prepararEquipamentos();
      const cap = await prisma.projetoCapitulo.create({ data: { empresaId: "e1", projetoId: obra, planilha: "CUSTO", ordem: 1, nome: "Material", grupo: "MATERIAL" } });
      await prisma.projetoItem.create({ data: { empresaId: "e1", projetoId: obra, capituloId: cap.id, planilha: "CUSTO", ordem: 1, descricao: "Split (custo fictício)", unidade: "un", quantidade: 2, valorUnitario: 77.77 } });
      await prisma.projeto.update({ where: { id: obra }, data: { valorFechado: 98765.43 } });
      const id = (await chamar(PENDENCIAS, "POST", { id: obra }, { descricao: "Pintura do shaft" })).json.id;
      await chamar(PENDENCIA, "POST", { id: obra, pendenciaId: id }, { acao: "JUSTIFICAR", justificativa: "Pintura a cargo do cliente (fictício)." });
      const pdf = await chamar(PDF, "GET", { id: obra });
      expect(pdf.tipo).toBe("application/pdf");
      expect(Buffer.from(pdf.bytes!.slice(0, 5)).toString()).toBe("%PDF-");
      const texto = await textoDoPdf(pdf.bytes!);
      expect(texto).toMatch(/Termo de entrega/);
      expect(texto).toMatch(/Marca Polar/);
      expect(texto).toMatch(/HW-12/);
      expect(texto).toMatch(/SN-1/);
      expect(texto).toMatch(/Pintura a cargo do cliente/);
      expect(texto).toMatch(/12 meses contados da entrega/);
      expect(texto).not.toMatch(/77[.,]77|98[.]?765|R\$|custo/i);
      await chamar(ENVIAR, "POST", { id: obra }, { canal: "LINK" });
      const publico = await import("@/app/(publico)/obra/termo/[token]/pdf/route");
      const res = await publico.GET(new NextRequest("http://localhost/obra/termo/x/pdf"), { params: Promise.resolve({ token: await tokenAtual() }) });
      expect([res.status, res.headers.get("content-type")]).toEqual([200, "application/pdf"]);
      const nao = await publico.GET(new NextRequest("http://localhost/obra/termo/x/pdf"), { params: Promise.resolve({ token: "A".repeat(32) }) });
      expect(nao.status).toBe(404);
      como(permissoesTotais(), "e2");
      expect((await chamar(PDF, "GET", { id: obra })).status).toBe(404);
    });
  });

  describe("a OS de start-up", () => {
    it("cria a OS do cliente e do local da obra, ligada à obra, com os equipamentos na atividade; o start-up de cada um", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(br("2027-03-08"));
      await chamar(LOTE, "POST", { id: obra }, { vincular: ["eqCampo"], linhas: [linha({ numeroSerie: "SN-1" })] });
      const ids = (await equipamentosDoCliente()).map((e: any) => e.id);
      expect((await chamar(STARTUP, "POST", { id: obra }, { tecnicoId: "rita", equipamentoIds: ids })).json.campos).toEqual({ tipoOsId: "Escolha o tipo de OS." });
      expect((await chamar(STARTUP, "POST", { id: obra }, { tipoOsId: "to1", equipamentoIds: ids })).json.campos).toEqual({ tecnicoId: "Escolha quem executa: uma equipe ou um ou mais colaboradores." });
      expect((await chamar(STARTUP, "POST", { id: obra }, { tipoOsId: "to3", tecnicoId: "rita", equipamentoIds: ids })).status).toBe(404);
      const r = await chamar(STARTUP, "POST", { id: obra }, { tipoOsId: "to1", tecnicoId: "rita", dataAgendada: "2027-03-10", equipamentoIds: ids });
      expect(r.status).toBe(201);
      const os = await prisma.ordemServico.findUnique({ where: { id: r.json.id }, include: { atividades: { include: { equipamentos: true } }, projetoVinculo: true } });
      expect([os.clienteId, os.unidadeId, os.projetoVinculo.projetoId, os.projetoVinculo.origem]).toEqual(["c1", "un1", obra, "VINCULADA"]);
      expect(os.atividades).toHaveLength(1);
      expect([os.atividades[0].tipoOsId, os.atividades[0].tecnicoId, os.atividades[0].equipamentos.map((e: any) => e.equipamentoId).sort()]).toEqual(["to1", "rita", [...ids].sort()]);
      expect(await trilha("STARTUP")).toEqual([`${os.numero} (Start-up (fictício)): 2 equipamentos.`]);
      let e = (await chamar(ENTREGA, "GET", { id: obra })).json.equipamentos;
      expect(e.map((x: any) => x.startup.texto)).toEqual(["Em andamento", "Em andamento"]);
      // Concluída com o equipamento atendido: concluído com a data e a OS
      await prisma.atividadeOs.update({ where: { id: os.atividades[0].id }, data: { status: "CONCLUIDA", concluidaEm: br("2027-03-10", "16:00") } });
      await prisma.atividadeEquipamento.updateMany({ where: { atividadeId: os.atividades[0].id, equipamentoId: ids[1] }, data: { feito: true } });
      e = (await chamar(ENTREGA, "GET", { id: obra })).json.equipamentos;
      expect(e.map((x: any) => x.startup.texto)).toEqual(["Em andamento", `Concluído em 10/03/2027 (${os.numero})`]);
      // O equipamento que não é da obra não entra
      await prisma.equipamento.create({ data: { id: "eqSolto", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "X", modelo: "Y" } });
      expect((await chamar(STARTUP, "POST", { id: obra }, { tipoOsId: "to1", tecnicoId: "rita", equipamentoIds: ["eqSolto"] })).status).toBe(404);
    });
  });

  describe("a garantia da obra na ficha do cliente e na OS", () => {
    it("a ficha mostra a obra entregue com a garantia e a situação; a OS mostra a obra e a garantia ao lado do equipamento", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(br("2027-03-15"));
      await chamar(LOTE, "POST", { id: obra }, { vincular: ["eqCampo"], linhas: [] });
      await chamar(ENTREGAR, "POST", { id: obra }, { garantiaMeses: 12 });
      const { carregarFichaCliente } = await import("@/lib/clientes/ficha-server");
      const ficha = await carregarFichaCliente("c1", "e1");
      const numero = (await prisma.projeto.findUnique({ where: { id: obra } })).numero;
      expect(ficha!.dados.obrasEntregues).toEqual([{ id: obra, numero, titulo: "Climatização da Torre A (fictícia)", dataEntrega: "2027-03-15", garantiaMeses: 12, garantiaAte: "2028-03-15", situacaoGarantia: "vigente" }]);
      vi.setSystemTime(br("2028-03-01"));
      expect((await carregarFichaCliente("c1", "e1"))!.dados.obrasEntregues[0].situacaoGarantia).toBe("vencendo");
      vi.setSystemTime(br("2028-03-16"));
      expect((await carregarFichaCliente("c1", "e1"))!.dados.obrasEntregues[0].situacaoGarantia).toBe("vencida");
      expect((await carregarFichaCliente("c2", "e1"))!.dados.obrasEntregues).toEqual([]);
      // A OS aberta depois para o equipamento da obra
      const { carregarExecucao } = await import("@/lib/execucao/dados");
      const ex = await carregarExecucao("e1", osCampo, atvCampo);
      expect(ex!.equipamentos[0].equipamento).toMatchObject({ id: "eqCampo", obra: { id: obra, numero }, garantiaAte: "2028-03-15T00:00:00.000Z" });
    });
  });
});
