/**
 * A17 — Materiais no Concluir, no PostgreSQL real (rotas de verdade, dados fictícios):
 *  - escritório: o tipo de OS novo nasce com o padrão (aba Materiais → Obrigatório; sem ela → Não usa); a escolha vale;
 *    vazio ao editar volta ao padrão; a empresa nova nasce com os tipos padrão em Obrigatório;
 *  - a TRAVA no servidor (a mesma regra do aparelho): Obrigatório sem material nem "Não usei material" → 422, a
 *    atividade continua aberta; Opcional e Não usa concluem;
 *  - "Não usei material": quem e quando (a hora do toque), histórico, idempotente; com material lançado o material
 *    prevalece; lançar material desmarca; depois de concluída, recusado sem segurar as outras atividades;
 *  - a BAIXA do estoque do veículo pela fila (controle LIGADO): SAIDA de origem OS no veículo, idempotente pelo
 *    client_id, saldo negativo não bloqueia; "Do cliente" não baixa (e trocar acerta pela diferença);
 *  - controle DESLIGADO (o padrão): grava o material e baixa do estoque principal; o catálogo não manda saldo;
 *  - outra empresa não alcança a atividade.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5433/frivo" npx vitest run tests/unit/app-a17-materiais-concluir-pg --maxWorkers=1
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, permissoesTotais } from "@/lib/permissoes";
import { MSG_TRAVA_MATERIAIS } from "@/lib/tecnico/materiais-concluir";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_a17_mat_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/push/eventos", async (orig) => ({ ...(await orig<typeof import("@/lib/push/eventos")>()), agendarPush: () => {}, notificarEstoqueNegativo: vi.fn(async () => null) }));
// A configuração "Controlar estoque do veículo" (sessão Escritório): uma decisão só, ligada e desligada por teste
const estoqueVeiculo = vi.hoisted(() => ({ ligado: true, empresas: [] as string[] }));
vi.mock("@/lib/estoque/estoque-veiculo", () => ({
  ESTOQUE_VEICULO_PADRAO: false,
  controlaEstoqueDoVeiculo: vi.fn(async (empresaId: string) => { estoqueVeiculo.empresas.push(empresaId); return estoqueVeiculo.ligado; }),
}));

const comoTecnico = (empresaId = "e1") => {
  sessao.atual = empresaId === "e1"
    ? { user: { id: "uT", name: "João", email: "joao@clima.com", empresaId: "e1", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: "t1" } }
    : { user: { id: "uT2", name: "Beto", email: "beto@outra.com", empresaId: "e2", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: "tE2" } };
};
const comoGestor = () => { sessao.atual = { user: { id: "uG", name: "Ana", email: "ana@clima.com", empresaId: "e1", role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } }; };
async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const op = (tipo: string, atividadeId: string, extra: Record<string, unknown> = {}) => ({ id: randomUUID(), tipo, atividadeId, em: new Date().toISOString(), ...extra });
const sync = async (operacoes: unknown[]) => (await chamar("tecnico/sync", "POST", {}, { operacoes, agora: new Date().toISOString() })).json.resultados as any[];
const concluir = (atividadeId: string) => op("concluir", atividadeId, { dados: { resumo: "Serviço feito." } });
const material = (atividadeId: string, dados: Record<string, unknown>) => op("material", atividadeId, { dados });
const H = 3_600_000;

describe.skipIf(!URL_PG)("A17: materiais no Concluir (PostgreSQL real)", () => {
  let prisma: any;
  // (importado depois do DATABASE_URL do schema de teste: o módulo carrega o Prisma)
  let ACAO_SEM_MATERIAL = ""; let ACAO_SEM_MATERIAL_DESFEITO = "";
  const saldo = async (id: string) => Number((await prisma.produto.findUnique({ where: { id } })).saldo);
  const movs = (refId: string) => prisma.movimentacaoEstoque.findMany({ where: { refId }, orderBy: { criadoEm: "asc" }, select: { tipo: true, quantidade: true, localId: true, origem: true, produtoId: true } });
  const status = async (id: string) => (await prisma.atividadeOs.findUnique({ where: { id } })).status;
  let nAtividade = 0;
  /** Uma atividade nova do João, em andamento, do tipo dado, num veículo */
  async function atividade(tipoOsId: string | null, empresaId = "e1") {
    const n = ++nAtividade;
    const osId = `os${n}`; const id = `a${n}`;
    await prisma.ordemServico.create({ data: { id: osId, empresaId, numero: `OS-${n}`, clienteId: empresaId === "e1" ? "c1" : "cE2", unidadeId: empresaId === "e1" ? "un1" : "unE2", criadoPorId: empresaId === "e1" ? "uG" : "uX", descricao: "Preventiva" } });
    await prisma.atividadeOs.create({ data: {
      id, empresaId, ordemServicoId: osId, titulo: "Preventiva", tipoOsId, tecnicoId: empresaId === "e1" ? "t1" : "tE2", veiculoId: empresaId === "e1" ? "vFiorino" : null,
      dataAgendada: new Date(), status: "EM_ANDAMENTO", iniciadaEm: new Date(Date.now() - H),
    } });
    return { id, osId };
  }

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    ({ ACAO_SEM_MATERIAL, ACAO_SEM_MATERIAL_DESFEITO } = await import("@/lib/execucao/sem-material"));
    await Promise.all(["tecnico/sync", "tecnico/atividades/[atividadeId]", "tecnico/catalogo", "cadastros/[entidade]", "cadastros/[entidade]/[id]"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Exemplo (fictícia)", cnpj: "12.345.678/0001-90", email: "e@x.exemplo" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "o@x.exemplo" },
    ] });
    await prisma.configuracao.createMany({ data: [{ empresaId: "e1", appOsSimultaneas: "LIVRE" }, { empresaId: "e2", appOsSimultaneas: "LIVRE" }] });
    await prisma.usuario.createMany({ data: [
      { id: "uT", empresaId: "e1", nome: "João Técnico", email: "joao@clima.com", senha: "x", role: "TECNICO" },
      { id: "uG", empresaId: "e1", nome: "Ana", email: "ana@clima.com", senha: "x", role: "OPERADOR" },
      { id: "uX", empresaId: "e2", nome: "Bia", email: "bia@outra.com", senha: "x", role: "OPERADOR" },
      { id: "uT2", empresaId: "e2", nome: "Beto", email: "beto@outra.com", senha: "x", role: "TECNICO" },
    ] });
    await prisma.veiculo.create({ data: { id: "vFiorino", empresaId: "e1", placa: "ABC1D23", modelo: "Fiorino" } });
    await prisma.tecnico.createMany({ data: [
      { id: "t1", empresaId: "e1", nome: "João Técnico", cpf: "1", telefone: "1", email: "joao@clima.com" },
      { id: "tE2", empresaId: "e2", nome: "Beto", cpf: "2", telefone: "2", email: "beto@outra.com" },
    ] });
    await prisma.cliente.createMany({ data: [{ id: "c1", empresaId: "e1", nome: "Mercado Exemplo", cpfCnpj: "1" }, { id: "cE2", empresaId: "e2", nome: "Da outra", cpfCnpj: "2" }] });
    await prisma.unidade.createMany({ data: [{ id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" }, { id: "unE2", empresaId: "e2", clienteId: "cE2", nome: "Sede" }] });
    await prisma.produto.createMany({ data: [
      { id: "pGas", empresaId: "e1", codigo: 101, nome: "Gás R410A", unidade: "kg", saldo: 10, controlaEstoque: true, gtin: "7891234567895" },
      { id: "pFita", empresaId: "e1", codigo: 102, nome: "Fita PVC", unidade: "un", saldo: 1, controlaEstoque: true },
    ] });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  describe("o tipo de OS (escritório)", () => {
    const tiposOs = (metodo: string, corpo?: unknown, id?: string) => id
      ? chamar("cadastros/[entidade]/[id]", metodo, { entidade: "tipos-os", id }, corpo)
      : chamar("cadastros/[entidade]", metodo, { entidade: "tipos-os" }, corpo);
    it("tipo novo: com a aba Materiais nasce Obrigatório, sem ela Não usa; a escolha vale; vazio ao editar volta ao padrão", async () => {
      comoGestor();
      const comAba = await tiposOs("POST", { nome: "Preventiva" });
      expect(comAba.status).toBe(201);
      const semAba = await tiposOs("POST", { nome: "Vistoria", abaMateriais: false });
      const opcional = await tiposOs("POST", { nome: "Corretiva", materiaisAoConcluir: "OPCIONAL" });
      const modo = async (id: string) => (await prisma.tipoOs.findUnique({ where: { id } })).materiaisAoConcluir;
      expect([await modo(comAba.json.id), await modo(semAba.json.id), await modo(opcional.json.id)]).toEqual(["OBRIGATORIO", "NAO_USA", "OPCIONAL"]);
      expect((await tiposOs("POST", { nome: "Outro", materiaisAoConcluir: "TALVEZ" })).status).toBe(400);
      // editar sem o campo não mexe; com vazio, volta ao padrão pela aba (a da edição, ou a gravada)
      expect((await tiposOs("PUT", { nome: "Corretiva", descricao: "Chamado" }, opcional.json.id)).status).toBe(200);
      expect(await modo(opcional.json.id)).toBe("OPCIONAL");
      expect((await tiposOs("PUT", { nome: "Corretiva", materiaisAoConcluir: "" }, opcional.json.id)).status).toBe(200);
      expect(await modo(opcional.json.id)).toBe("OBRIGATORIO");
      expect((await tiposOs("PUT", { nome: "Corretiva", abaMateriais: false, materiaisAoConcluir: "" }, opcional.json.id)).status).toBe(200);
      expect(await modo(opcional.json.id)).toBe("NAO_USA");
      await prisma.tipoOs.deleteMany({ where: { id: { in: [comAba.json.id, semAba.json.id, opcional.json.id] } } });
    });

    it("a empresa nova nasce com os tipos padrão em Obrigatório (os padrão têm a aba Materiais)", async () => {
      const { completarPadroesDaEmpresa } = await import("@/lib/empresa/criar-empresa");
      await prisma.empresa.create({ data: { id: "eNova", nome: "Nova (fictícia)", cnpj: "11.444.777/0001-61", email: "n@x.exemplo" } });
      await completarPadroesDaEmpresa(prisma, "eNova", { tiposOs: true });
      const tipos = await prisma.tipoOs.findMany({ where: { empresaId: "eNova" }, select: { abaMateriais: true, materiaisAoConcluir: true } });
      expect(tipos.length).toBeGreaterThan(0);
      expect(tipos.every((t: any) => t.abaMateriais && t.materiaisAoConcluir === "OBRIGATORIO")).toBe(true);
    });
  });

  describe("a trava no servidor", () => {
    beforeAll(async () => {
      await prisma.tipoOs.createMany({ data: [
        { id: "tObr", empresaId: "e1", nome: "Instalação", exigeEquipamento: false, materiaisAoConcluir: "OBRIGATORIO" },
        { id: "tOpc", empresaId: "e1", nome: "Corretiva", exigeEquipamento: false, materiaisAoConcluir: "OPCIONAL" },
        { id: "tNao", empresaId: "e1", nome: "Vistoria", exigeEquipamento: false, abaMateriais: false, materiaisAoConcluir: "NAO_USA" },
        // antes do SQL de preenchimento: vazio = Opcional (ninguém passa a ser travado)
        { id: "tVazio", empresaId: "e1", nome: "Antigo", exigeEquipamento: false },
      ] });
    });

    it("Obrigatório sem material nem 'Não usei material': 422 com a frase do aparelho; a atividade continua aberta; o lote segue nas outras", async () => {
      comoTecnico();
      const a = await atividade("tObr");
      const b = await atividade("tOpc");
      const [ra, rb] = await sync([concluir(a.id), concluir(b.id)]);
      expect(ra).toMatchObject({ ok: false, status: 422, erro: MSG_TRAVA_MATERIAIS });
      expect(await status(a.id)).toBe("EM_ANDAMENTO");
      expect(rb).toMatchObject({ ok: true });
      expect(await status(b.id)).toBe("CONCLUIDA");
    });

    it("Opcional, Não usa e o tipo sem valor concluem sem material", async () => {
      comoTecnico();
      for (const t of ["tOpc", "tNao", "tVazio"]) {
        const a = await atividade(t);
        const [r] = await sync([concluir(a.id)]);
        expect(r, String(t)).toMatchObject({ ok: true });
      }
    });

    it("QA-22 — Opcional com material previsto: 422 até confirmar ou 'Não usei material'; o tipo sem valor gravado, com o mesmo previsto, conclui", async () => {
      comoTecnico();
      await prisma.servico.create({ data: { id: "sQa22", empresaId: "e1", codigo: "QA22", nome: "Carga de gás", valorPadrao: 100 } });
      await prisma.servicoMaterial.create({ data: { servicoId: "sQa22", produtoId: "pGas", quantidade: 1 } });
      const comPrevisto = async (tipo: string) => {
        const a = await atividade(tipo);
        await prisma.osItemOrcamento.create({ data: { ordemServicoId: a.osId, tipo: "SERVICO", servicoId: "sQa22", descricao: "Carga de gás", quantidade: 1, valorUnitario: 100, valorTotal: 100, valorBase: 100 } });
        return a;
      };
      const a = await comPrevisto("tOpc");
      const [r1] = await sync([concluir(a.id)]);
      expect(r1).toMatchObject({ ok: false, status: 422, erro: MSG_TRAVA_MATERIAIS });
      expect(await status(a.id)).toBe("EM_ANDAMENTO");
      const [rMarca, r2] = await sync([op("semMaterial", a.id, { dados: { marcar: true } }), concluir(a.id)]);
      expect(rMarca).toMatchObject({ ok: true });
      expect(r2).toMatchObject({ ok: true });
      expect(await status(a.id)).toBe("CONCLUIDA");
      const v = await comPrevisto("tVazio");
      const [r3] = await sync([concluir(v.id)]);
      expect(r3).toMatchObject({ ok: true });
    });

    it("'Não usei material': libera a conclusão; quem e quando (a hora do toque) e o histórico; a mesma marca de novo não muda nada", async () => {
      comoTecnico();
      const a = await atividade("tObr");
      const toque = new Date(Date.now() - 5 * 60_000).toISOString();
      const marca = { ...op("semMaterial", a.id, { dados: { marcar: true } }), em: toque };
      const [r1] = await sync([marca]);
      expect(r1).toMatchObject({ ok: true });
      const gravada = await prisma.atividadeOs.findUnique({ where: { id: a.id } });
      expect(gravada.semMaterialPorId).toBe("uT");
      // a hora do TOQUE (5 min atrás), corrigida só pela diferença de relógio aparelho × servidor (milissegundos aqui)
      const em = gravada.semMaterialEm.toISOString();
      expect(Math.abs(Date.parse(em) - Date.parse(toque))).toBeLessThan(2000);
      // a mesma de novo (outro toque): fica a primeira
      await sync([op("semMaterial", a.id, { dados: { marcar: true } })]);
      expect((await prisma.atividadeOs.findUnique({ where: { id: a.id } })).semMaterialEm.toISOString()).toBe(em);
      expect(await prisma.osHistorico.count({ where: { ordemServicoId: a.osId, acao: ACAO_SEM_MATERIAL } })).toBe(1);
      // o retrato leva quem e quando
      const ret = (await chamar("tecnico/atividades/[atividadeId]", "GET", { atividadeId: a.id })).json;
      expect(ret.execucao.semMaterial).toEqual({ por: "João Técnico", em });
      expect(ret.execucao.atividade.tipoOs.materiaisAoConcluir).toBe("OBRIGATORIO");
      const [rc] = await sync([concluir(a.id)]);
      expect(rc).toMatchObject({ ok: true });
      // depois de concluída: desmarcar é recusado (já concluída), e não segura outra atividade do mesmo lote
      const outra = await atividade("tOpc");
      const [rd, ro] = await sync([op("semMaterial", a.id, { dados: { marcar: false } }), concluir(outra.id)]);
      expect(rd.ok).toBe(false);
      expect(ro).toMatchObject({ ok: true });
      expect((await prisma.atividadeOs.findUnique({ where: { id: a.id } })).semMaterialPorId).toBe("uT");
    });

    it("desmarcar volta a travar; lançar material desmarca; com material lançado, marcar não vale (o material prevalece)", async () => {
      comoTecnico();
      const a = await atividade("tObr");
      await sync([op("semMaterial", a.id, { dados: { marcar: true } }), op("semMaterial", a.id, { dados: { marcar: false } })]);
      expect(await prisma.osHistorico.count({ where: { ordemServicoId: a.osId, acao: ACAO_SEM_MATERIAL_DESFEITO } })).toBe(1);
      expect((await sync([concluir(a.id)]))[0]).toMatchObject({ ok: false, status: 422 });
      await sync([op("semMaterial", a.id, { dados: { marcar: true } })]);
      const [rm] = await sync([material(a.id, { clientId: "a17-desmarca", produtoId: "pFita", quantidade: 1 })]);
      expect(rm).toMatchObject({ ok: true });
      expect((await prisma.atividadeOs.findUnique({ where: { id: a.id } })).semMaterialEm).toBeNull();
      const [rs] = await sync([op("semMaterial", a.id, { dados: { marcar: true } })]);
      expect(rs).toMatchObject({ ok: true, dados: { marcado: false } });
      expect((await prisma.atividadeOs.findUnique({ where: { id: a.id } })).semMaterialEm).toBeNull();
      expect((await sync([concluir(a.id)]))[0]).toMatchObject({ ok: true });
    });

    it("material REMOVIDO não conta: volta a travar", async () => {
      comoTecnico();
      const a = await atividade("tObr");
      await sync([material(a.id, { clientId: "a17-remov", produtoId: "pFita", quantidade: 1 }), op("materialRemover", a.id, { dados: { clientId: "a17-remov" } })]);
      expect((await sync([concluir(a.id)]))[0]).toMatchObject({ ok: false, status: 422, erro: MSG_TRAVA_MATERIAIS });
    });

    it("outra empresa não alcança a atividade (nem marca, nem lança)", async () => {
      const a = await atividade("tObr");
      comoTecnico("e2");
      const rs = await sync([op("semMaterial", a.id, { dados: { marcar: true } }), material(a.id, { clientId: "a17-outra", produtoId: "pGas", quantidade: 1 })]);
      expect(rs.every((r) => !r.ok)).toBe(true);
      expect((await prisma.atividadeOs.findUnique({ where: { id: a.id } })).semMaterialEm).toBeNull();
      expect(await prisma.atividadeMaterial.count({ where: { atividadeId: a.id } })).toBe(0);
    });
  });

  describe("a baixa do estoque do veículo", () => {
    it("LIGADO: SAIDA de origem OS no veículo da atividade; idempotente pelo client_id (reenviar não baixa de novo)", async () => {
      estoqueVeiculo.ligado = true; estoqueVeiculo.empresas = [];
      comoTecnico();
      const a = await atividade("tObr");
      const antes = await saldo("pGas");
      const m = material(a.id, { clientId: "a17-gas-1", produtoId: "pGas", quantidade: 1.5 });
      const [r1] = await sync([m]);
      expect(r1).toMatchObject({ ok: true });
      expect(estoqueVeiculo.empresas).toContain("e1");
      expect(await saldo("pGas")).toBe(antes - 1.5);
      const mv = await movs(a.osId);
      expect(mv.map((x: any) => [x.tipo, Number(x.quantidade), x.localId, x.origem])).toEqual([["SAIDA", -1.5, "vFiorino", "OS"]]);
      // a mesma operação reenviada, e outra operação com o mesmo client_id: nada duplica
      await sync([m]);
      await sync([material(a.id, { clientId: "a17-gas-1", produtoId: "pGas", quantidade: 1.5 })]);
      expect(await prisma.atividadeMaterial.count({ where: { atividadeId: a.id } })).toBe(1);
      expect(await saldo("pGas")).toBe(antes - 1.5);
      expect(await movs(a.osId)).toHaveLength(1);
      expect((await sync([concluir(a.id)]))[0]).toMatchObject({ ok: true });
    });

    it("LIGADO: saldo negativo não bloqueia (lança e baixa)", async () => {
      estoqueVeiculo.ligado = true;
      comoTecnico();
      const a = await atividade("tObr");
      const [r] = await sync([material(a.id, { clientId: "a17-fita-neg", produtoId: "pFita", quantidade: 3 })]);
      expect(r).toMatchObject({ ok: true });
      expect(await saldo("pFita")).toBeLessThan(0);
      expect((await sync([concluir(a.id)]))[0]).toMatchObject({ ok: true });
    });

    it("LIGADO: 'Do cliente' não baixa; trocar para nosso baixa a diferença, e voltar para do cliente estorna", async () => {
      estoqueVeiculo.ligado = true;
      comoTecnico();
      const a = await atividade("tObr");
      const antes = await saldo("pGas");
      const [r] = await sync([material(a.id, { clientId: "a17-cli", produtoId: "pGas", quantidade: 2, doCliente: true })]);
      expect(r).toMatchObject({ ok: true });
      const l = await prisma.atividadeMaterial.findFirst({ where: { clientId: "a17-cli" } });
      expect(l).toMatchObject({ doCliente: true });
      expect(Number(l.baixado)).toBe(0);
      expect(await saldo("pGas")).toBe(antes);
      expect(await movs(a.osId)).toHaveLength(0);
      // o retrato diz "do cliente"
      const ret = (await chamar("tecnico/atividades/[atividadeId]", "GET", { atividadeId: a.id })).json;
      expect(ret.execucao.materiais[0]).toMatchObject({ clientId: "a17-cli", doCliente: true });
      await sync([material(a.id, { clientId: "a17-cli", quantidade: 2, doCliente: false })]);
      expect(await saldo("pGas")).toBe(antes - 2);
      await sync([material(a.id, { clientId: "a17-cli", quantidade: 2, doCliente: true })]);
      expect(await saldo("pGas")).toBe(antes);
      // a saída e o estorno dela (tipo SAIDA com sinal contrário): o razão só cresce
      expect((await movs(a.osId)).map((x: any) => `${x.tipo} ${Number(x.quantidade)}`)).toEqual(["SAIDA -2", "SAIDA 2"]);
      // material do cliente também confirma o passo
      expect((await sync([concluir(a.id)]))[0]).toMatchObject({ ok: true });
    });

    it("DESLIGADO (o padrão): grava o material, ligado ao equipamento, e baixa do estoque principal; o catálogo não manda saldo", async () => {
      estoqueVeiculo.ligado = false;
      try {
        comoTecnico();
        const a = await atividade("tObr");
        await prisma.equipamento.create({ data: { id: "eqA17", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: "X", nome: "Split Sala 1" } });
        await prisma.atividadeEquipamento.create({ data: { atividadeId: a.id, equipamentoId: "eqA17" } });
        const antes = await saldo("pGas");
        const [r] = await sync([material(a.id, { clientId: "a17-off", produtoId: "pGas", quantidade: 1, equipamentoId: "eqA17" })]);
        expect(r).toMatchObject({ ok: true });
        const l = await prisma.atividadeMaterial.findFirst({ where: { clientId: "a17-off" } });
        expect(l).toMatchObject({ equipamentoId: "eqA17", doCliente: false });
        expect([Number(l.baixado), l.veiculoId]).toEqual([1, null]);
        expect(await saldo("pGas")).toBe(antes - 1);
        expect((await movs(a.osId)).map((m: any) => m.localId)).toEqual([null]);
        // corrigir lança a diferença; remover devolve tudo
        await sync([material(a.id, { clientId: "a17-off", quantidade: 3 })]);
        expect(await saldo("pGas")).toBe(antes - 3);
        await sync([op("materialRemover", a.id, { dados: { clientId: "a17-off" } })]);
        expect(await saldo("pGas")).toBe(antes);
        // o catálogo: sem saldo (sem aviso de saldo no aparelho)
        const cat = (await chamar("tecnico/catalogo", "GET")).json.produtos as any[];
        expect(cat.find((p) => p.id === "pGas")).toMatchObject({ saldo: null, gtin: "7891234567895" });
      } finally { estoqueVeiculo.ligado = true; }
    });
  });
});
