/**
 * A17 (segunda rodada, item 1): MATERIAIS NO ESCRITÓRIO, rotas reais, Prisma real, PostgreSQL real:
 *  - Cadastro do serviço › Material do campo: Por OS (sem faixa) e Por equipamento gravados com a empresa;
 *  - fila "Conferir materiais": quem entra (material lançado; sem material só quando era esperado), destaques,
 *    correção com registro, aprovação em lote (quem/quando + histórico), escopo "Ver só os próprios", outra empresa,
 *    permissão nova, desligada (404/409, rota fora do menu);
 *  - Configurações: conferência, tolerância e "Controlar estoque do veículo";
 *  - "Carregado" (contrato com o App): desligado 409; ligado grava a transferência e o saldo do veículo sobe, o da
 *    empresa não muda; veículo e produto de outra empresa recusados;
 *  - contagem de veículo com o estoque do veículo ligado: a primeira vira a base (sem diferença); a seguinte compara
 *    com base + carregado − usado; desligado, o de sempre;
 *  - "O que levar": o serviço com material do campo prevê pelas regras × equipamentos;
 *  - higienização: o "Produto usado" sai do material lançado com registro.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/a17-materiais-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_a17_materiais_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
const comoEscritorio = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1", id = "uA", nome = "Ana") => {
  sessao.atual = { user: { id, name: nome, email: `${id}@ficticio.test`, empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
const comoTecnico = () => { sessao.atual = { user: { id: "uT", name: "João", email: "uT@ficticio.test", empresaId: "e1", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: "t1" } }; };

async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown, query = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/x${query}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const fila = (query = "") => chamar("materiais/conferencia", "GET", {}, undefined, query);
const aprovar = (osIds: string[]) => chamar("materiais/conferencia", "POST", {}, { osIds });
const configurar = (corpo: Record<string, unknown>) => chamar("configuracoes", "PUT", {}, corpo);
const carregado = (corpo: Record<string, unknown>) => chamar("tecnico/estoque/carregado", "POST", {}, corpo);
const H = 3_600_000;

describe.skipIf(!URL_PG)("A17: materiais no escritório (PostgreSQL real)", () => {
  let prisma: any;
  let registrarContagem: typeof import("@/lib/estoque/contagem-server").registrarContagem;
  let materiaisPorOs: typeof import("@/lib/tecnico/o-que-levar-server").materiaisPorOs;
  let rotasDesligadasPorConfiguracao: typeof import("@/lib/navegacao/rotas-por-configuracao").rotasDesligadasPorConfiguracao;
  const agora = Date.now();
  const material = (osId: string, atividadeId: string, produtoId: string, descricao: string, quantidade: number, extra: Record<string, unknown> = {}) => ({
    empresaId: "e1", ordemServicoId: osId, atividadeId, produtoId, descricao, quantidade, clientId: randomUUID(), criadoPorId: "uT", ...extra,
  });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    ({ registrarContagem } = await import("@/lib/estoque/contagem-server"));
    ({ materiaisPorOs } = await import("@/lib/tecnico/o-que-levar-server"));
    ({ rotasDesligadasPorConfiguracao } = await import("@/lib/navegacao/rotas-por-configuracao"));
    await Promise.all(["materiais/conferencia", "configuracoes", "tecnico/estoque/carregado", "cadastros/[entidade]", "ordens/[id]/materiais-campo/[linhaId]",
      "ordens/[id]/atividades/[atividadeId]/relatorio-conteudo"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Refrigeração Teste (fictícia)", cnpj: "45.723.174/0001-10", email: "e1@ficticio.test" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "11.222.333/0001-81", email: "e2@ficticio.test" },
    ] });
    await prisma.configuracao.create({ data: { empresaId: "e1" } });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana", email: "uA@ficticio.test", senha: "x" },
      { id: "uS", empresaId: "e1", nome: "Sérgio", email: "uS@ficticio.test", senha: "x" },
      { id: "uT", empresaId: "e1", nome: "João", email: "uT@ficticio.test", senha: "x", role: "TECNICO" },
      { id: "uE2", empresaId: "e2", nome: "Beto", email: "uE2@ficticio.test", senha: "x" },
    ] });
    await prisma.veiculo.createMany({ data: [
      { id: "vS", empresaId: "e1", placa: "TST1A23", modelo: "Utilitário" },
      { id: "vE2", empresaId: "e2", placa: "TST9Z87", modelo: "Da outra" },
    ] });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "João Teste", cpf: "1", telefone: "1", email: "uT@ficticio.test", veiculoId: "vS" } });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Cliente Teste A", cpfCnpj: "1" },
      { id: "cE2", empresaId: "e2", nome: "Cliente da outra", cpfCnpj: "2" },
    ] });
    await prisma.unidade.createMany({ data: [{ id: "un1", empresaId: "e1", clienteId: "c1", nome: "Sede" }, { id: "unE2", empresaId: "e2", clienteId: "cE2", nome: "Sede" }] });
    const eq = (id: string, capacidade: string, unidadeId = "un1", empresaId = "e1") => ({ id, empresaId, unidadeId, tipo: "AR_CONDICIONADO_SPLIT", marca: "Marca", modelo: "M", nome: `Split ${id}`, capacidade });
    await prisma.equipamento.createMany({ data: [eq("eq9", "9000"), eq("eq12", "12000"), eq("eq30", "30000"), eq("eqE2", "9000", "unE2", "e2")] });
    await prisma.tipoOs.createMany({ data: [
      { id: "tObr", empresaId: "e1", nome: "Corretiva", materiaisAoConcluir: "OBRIGATORIO" },
      { id: "tOpc", empresaId: "e1", nome: "Higienização" },
      { id: "tNao", empresaId: "e1", nome: "Vistoria", materiaisAoConcluir: "NAO_USA" },
    ] });
    await prisma.produto.createMany({ data: [
      { id: "pBac", empresaId: "e1", codigo: 1, nome: "Bactericida (fictício)", unidade: "L", saldo: 10, controlaEstoque: true, fabricante: "Fabricante Teste", registro: "3.0000.0000.000-0" },
      { id: "pFita", empresaId: "e1", codigo: 2, nome: "Fita PVC", unidade: "un", saldo: -1, controlaEstoque: true },
      { id: "pServ", empresaId: "e1", codigo: 3, nome: "Sem estoque", unidade: "un", controlaEstoque: false },
      { id: "pE2", empresaId: "e2", codigo: 1, nome: "Da outra", unidade: "un" },
    ] });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("cadastro do serviço: Por OS e Por equipamento gravam com a empresa; Por OS com faixa é recusado", async () => {
    comoEscritorio();
    const corpo = (materiaisEquipamento: unknown) => ({ nome: "Higienização completa", materiaisEquipamento });
    const ruim = await chamar("cadastros/[entidade]", "POST", { entidade: "servicos" }, corpo([{ produtoId: "pFita", quantidade: 2, por: "OS", capacidadeMin: 9000 }]));
    expect(ruim.status).toBe(400);
    const r = await chamar("cadastros/[entidade]", "POST", { entidade: "servicos" }, corpo([
      { produtoId: "pBac", quantidade: "0,5", por: "EQUIPAMENTO", capacidadeMin: null, capacidadeMax: "12.000" },
      { produtoId: "pFita", quantidade: 2, por: "OS" },
    ]));
    expect(r.status).toBe(201);
    const linhas = await prisma.servicoMaterialEquipamento.findMany({ where: { servicoId: r.json.id }, orderBy: { ordem: "asc" } });
    expect(linhas.map((l: any) => [l.empresaId, l.produtoId, Number(l.quantidade), l.por, l.capacidadeMinBtuh, l.capacidadeMaxBtuh])).toEqual([
      ["e1", "pBac", 0.5, "EQUIPAMENTO", null, 12000], ["e1", "pFita", 2, "OS", null, null],
    ]);
    (globalThis as any).__sHig = r.json.id;
  });

  describe("fila Conferir materiais", () => {
    const sHig = () => (globalThis as any).__sHig as string;
    beforeAll(async () => {
      const os = (id: string, numero: number, o: Record<string, unknown> = {}) => ({
        id, empresaId: "e1", numero: `OS-${numero}`, clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "Teste",
        status: "CONCLUIDA", dataConclusao: new Date(agora - (100 - numero) * H), ...o,
      });
      await prisma.ordemServico.createMany({ data: [
        os("os1", 1), os("os2", 2), os("os3", 3), os("os4", 4), os("os5", 5), os("os6", 6, { status: "ABERTA", dataConclusao: null }), os("os7", 7, { criadoPorId: "uS" }),
      ] });
      await prisma.ordemServico.create({ data: { id: "osE2", empresaId: "e2", numero: "OS-1", clienteId: "cE2", unidadeId: "unE2", criadoPorId: "uE2", descricao: "Da outra", status: "CONCLUIDA", dataConclusao: new Date(agora) } });
      const at = (id: string, osId: string, tipoOsId: string, status = "CONCLUIDA", empresaId = "e1") => ({ id, empresaId, ordemServicoId: osId, titulo: "Atividade", tecnicoId: empresaId === "e1" ? "t1" : null, tipoOsId, status, dataAgendada: new Date(agora - 50 * H) });
      await prisma.atividadeOs.createMany({ data: [
        at("a1", "os1", "tOpc"), at("a2", "os2", "tObr"), at("a3", "os3", "tOpc"), at("a4", "os4", "tNao"), at("a5", "os5", "tOpc"),
        at("a6", "os6", "tOpc", "EM_ANDAMENTO"), at("a7", "os7", "tOpc"),
      ] });
      await prisma.atividadeOs.create({ data: { id: "aE2", empresaId: "e2", ordemServicoId: "osE2", titulo: "Da outra", status: "CONCLUIDA" } });
      await prisma.atividadeEquipamento.createMany({ data: [
        { atividadeId: "a1", equipamentoId: "eq9", feito: true }, { atividadeId: "a1", equipamentoId: "eq12", feito: true }, { atividadeId: "a1", equipamentoId: "eq30", feito: true },
        { atividadeId: "a4", equipamentoId: "eq9", feito: true }, { atividadeId: "a5", equipamentoId: "eq9", feito: true },
      ] });
      const item = (ordemServicoId: string) => ({ ordemServicoId, descricao: "Higienização completa", quantidade: 1, valorUnitario: 100, valorTotal: 100, valorBase: 100, servicoId: sHig() });
      await prisma.osItemOrcamento.createMany({ data: [item("os1"), item("os4"), item("os5")] });
      await prisma.atividadeMaterial.createMany({ data: [
        material("os1", "a1", "pBac", "Bactericida (fictício)", 3, { id: "mBac1" }), material("os1", "a1", "pFita", "Fita PVC", 2),
        material("os6", "a6", "pBac", "Bactericida (fictício)", 1), material("os7", "a7", "pBac", "Bactericida (fictício)", 0.5),
        { ...material("osE2", "aE2", "pE2", "Da outra", 1), empresaId: "e2" },
      ] });
    });

    it("entra quem tem material ou era esperado; fica fora a aberta, a sem previsto, a do tipo que não usa e a de outra empresa", async () => {
      comoEscritorio();
      const r = await fila();
      expect(r.status).toBe(200);
      // pendentes: as mais antigas primeiro
      expect(r.json.itens.map((i: any) => i.id)).toEqual(["os1", "os2", "os5", "os7"]);
      expect(r.json.toleranciaPct).toBe(50);
      const os1 = r.json.itens[0];
      // previsto: 0,5 L × 2 equipamentos até 12.000 BTU/h; a fita por OS, uma vez
      expect(os1.previstos).toEqual([
        { produtoId: "pBac", nome: "Bactericida (fictício)", unidade: "L", quantidade: 1 },
        { produtoId: "pFita", nome: "Fita PVC", unidade: "un", quantidade: 2 },
      ]);
      expect(os1.destaques).toEqual([
        { tipo: "ESTOQUE_NEGATIVO", texto: "Fita PVC: saldo -1 un", produtoId: "pFita" },
        { tipo: "FORA_DO_PREVISTO", texto: "Bactericida (fictício): lançado 3 L, previsto 1 L", produtoId: "pBac" },
      ]);
      expect(os1.lancados.find((l: any) => l.id === "mBac1")).toMatchObject({ quantidade: 3, tecnico: "João", corrigido: false });
      expect(r.json.itens[1].destaques.map((d: any) => d.tipo)).toEqual(["SEM_MATERIAL"]);
      expect(r.json.itens[2].destaques.map((d: any) => d.tipo)).toEqual(["SEM_MATERIAL"]);
      expect((await fila("?busca=OS-7")).json.itens.map((i: any) => i.id)).toEqual(["os7"]);
    });

    it("corrigir a linha é a correção de sempre: fica marcado como corrigido e o destaque some", async () => {
      comoEscritorio();
      expect((await chamar("ordens/[id]/materiais-campo/[linhaId]", "PATCH", { id: "os1", linhaId: "mBac1" }, { quantidade: 1.2 })).status).toBe(200);
      const os1 = (await fila()).json.itens[0];
      expect(os1.lancados.find((l: any) => l.id === "mBac1")).toMatchObject({ quantidade: 1.2, corrigido: true });
      expect(os1.destaques.map((d: any) => d.tipo)).toEqual(["ESTOQUE_NEGATIVO"]);
    });

    it("permissão nova: sem 'Conferir materiais' não vê nem aprova", async () => {
      comoTecnico();
      expect((await fila()).status).toBe(403);
      comoEscritorio(montarPermissoes({ ordens: ["visualizar", "editar"] }));
      expect((await aprovar(["os1"])).status).toBe(403);
      expect(PRESETS.SUPERVISOR.ordens?.conferirMateriais).toBe(true);
    });

    it("'Ver só os próprios': lista e aprova só as dele", async () => {
      comoEscritorio(montarPermissoes({ ordens: ["visualizar", "conferirMateriais", "verSoProprios"] }), "e1", "uS", "Sérgio");
      expect((await fila()).json.itens.map((i: any) => i.id)).toEqual(["os7"]);
      expect((await aprovar(["os1", "os2"])).json).toEqual({ conferidas: 0 });
      expect(await prisma.ordemServico.count({ where: { materiaisConferidosEm: { not: null } } })).toBe(0);
    });

    it("aprovação em lote: só concluídas da empresa; quem e quando, histórico; não aprova duas vezes", async () => {
      comoEscritorio();
      const r = await aprovar(["os1", "os2", "os6", "osE2", "naoExiste"]);
      expect(r).toEqual({ status: 200, json: { conferidas: 2 } });
      expect((await fila()).json.itens.map((i: any) => i.id)).toEqual(["os5", "os7"]);
      const conferidas = (await fila("?situacao=conferidas")).json.itens;
      expect(conferidas.map((i: any) => i.id).sort()).toEqual(["os1", "os2"]);
      expect(conferidas[0]).toMatchObject({ conferidoPor: "Ana" });
      expect(conferidas[0].conferidoEm).toBeTruthy();
      const hist = await prisma.osHistorico.findMany({ where: { acao: "Materiais conferidos" }, select: { ordemServicoId: true, usuarioId: true } });
      expect(hist.map((h: any) => h.ordemServicoId).sort()).toEqual(["os1", "os2"]);
      expect(hist.every((h: any) => h.usuarioId === "uA")).toBe(true);
      expect((await aprovar(["os1"])).json).toEqual({ conferidas: 0 });
      expect((await prisma.ordemServico.findUnique({ where: { id: "osE2" } })).materiaisConferidosEm).toBeNull();
      expect((await aprovar([])).status).toBe(400);
    });

    it("tolerância da empresa e desligar: a fila responde 404, a aprovação 409 e a rota sai do menu", async () => {
      comoEscritorio();
      expect((await configurar({ materiaisToleranciaPct: 0 })).status).toBe(400);
      expect((await configurar({ materiaisToleranciaPct: 30 })).status).toBe(200);
      expect((await fila()).json.toleranciaPct).toBe(30);
      expect(await rotasDesligadasPorConfiguracao("e1")).toEqual([]);
      expect((await configurar({ conferirMateriais: false })).status).toBe(200);
      expect((await fila()).status).toBe(404);
      expect((await aprovar(["os5"])).status).toBe(409);
      expect(await rotasDesligadasPorConfiguracao("e1")).toEqual(["/ordens/conferir-materiais"]);
      // outra empresa sem linha de configuração: o padrão de fábrica (ligada)
      expect(await rotasDesligadasPorConfiguracao("e2")).toEqual([]);
      expect((await configurar({ conferirMateriais: true, materiaisToleranciaPct: 50 })).status).toBe(200);
      expect((await fila()).status).toBe(200);
    });
  });

  describe("estoque do veículo", () => {
    it("Carregado: desligado (o padrão) recusa e nada grava", async () => {
      comoTecnico();
      expect((await carregado({ produtoId: "pBac", quantidade: 2 })).status).toBe(409);
      expect(await prisma.estoqueTransferencia.count()).toBe(0);
    });

    it("ligado: grava do estoque da empresa para o veículo do técnico; o saldo da empresa não muda; outra empresa recusada", async () => {
      comoEscritorio();
      expect((await configurar({ controlarEstoqueVeiculo: true })).status).toBe(200);
      comoTecnico();
      const saldoAntes = Number((await prisma.produto.findUnique({ where: { id: "pBac" } })).saldo);
      const r = await carregado({ produtoId: "pBac", quantidade: 2, ordemServicoId: "os6", atividadeId: "a6" });
      expect(r.status).toBe(201);
      // sem contagem do veículo: o saldo do veículo é desconhecido
      expect(r.json.saldoVeiculo).toBeNull();
      const t = await prisma.estoqueTransferencia.findFirst({ where: { id: r.json.id } });
      expect([t.empresaId, t.veiculoId, t.produtoId, Number(t.quantidade), t.criadoPorId]).toEqual(["e1", "vS", "pBac", 2, "uT"]);
      expect(Number((await prisma.produto.findUnique({ where: { id: "pBac" } })).saldo)).toBe(saldoAntes);
      expect(await prisma.movimentacaoEstoque.count({ where: { refId: r.json.id } })).toBe(0);
      expect((await carregado({ produtoId: "pBac", quantidade: 1, veiculoId: "vE2" })).status).toBe(400);
      expect((await carregado({ produtoId: "pE2", quantidade: 1 })).status).toBe(400);
      expect((await carregado({ produtoId: "pServ", quantidade: 1 })).status).toBe(400);
      expect((await carregado({ produtoId: "pBac", quantidade: 0 })).status).toBe(400);
      expect((await carregado({ produtoId: "pBac", quantidade: 1, ordemServicoId: "osE2" })).status).toBe(400);
      expect(await prisma.estoqueTransferencia.count()).toBe(1);
    });

    it("contagem do veículo: a primeira vira a base sem diferença; a seguinte compara com base + carregado − usado", async () => {
      const ator = { empresaId: "e1", usuarioId: "uA", role: "OPERADOR", permissoes: permissoesTotais() };
      const contagem = (id: string, numero: number) => prisma.contagemEstoque.create({ data: { id, empresaId: "e1", numero, localTipo: "VEICULO", veiculoId: "vS", responsavelId: "uA" } });
      await contagem("cv1", 1);
      await registrarContagem(ator, "cv1", [{ produtoId: "pBac", quantidade: 5 }]);
      const primeira = await prisma.contagemEstoqueItem.findFirst({ where: { contagemId: "cv1" } });
      expect([Number(primeira.quantidade), Number(primeira.saldoSistema)]).toEqual([5, 5]);
      // aprovada: vira a base do veículo
      await prisma.contagemEstoqueItem.update({ where: { id: primeira.id }, data: { situacao: "APROVADO", aprovadoEm: new Date() } });
      await new Promise((r) => setTimeout(r, 20));
      comoTecnico();
      expect((await carregado({ produtoId: "pBac", quantidade: 2 })).json.saldoVeiculo).toBe(7);
      await prisma.atividadeMaterial.create({ data: material("os6", "a6", "pBac", "Bactericida (fictício)", 1.5, { veiculoId: "vS" }) });
      // o que saiu de uma separação da OS não sai do veículo
      await prisma.atividadeMaterial.create({ data: material("os6", "a6", "pBac", "Bactericida (fictício)", 9, { veiculoId: "vS", osMaterialId: null, removidoEm: new Date() }) });
      await new Promise((r) => setTimeout(r, 20));
      await contagem("cv2", 2);
      await registrarContagem(ator, "cv2", [{ produtoId: "pBac", quantidade: 5 }]);
      const segunda = await prisma.contagemEstoqueItem.findFirst({ where: { contagemId: "cv2" } });
      expect([Number(segunda.quantidade), Number(segunda.saldoSistema)]).toEqual([5, 5.5]);

      // desligado: a contagem do veículo compara com o razão, como sempre (o saldo da empresa)
      comoEscritorio();
      expect((await configurar({ controlarEstoqueVeiculo: false })).status).toBe(200);
      const razao = await prisma.movimentacaoEstoque.findFirst({ where: { produtoId: "pBac" }, orderBy: [{ data: "desc" }, { criadoEm: "desc" }] });
      await contagem("cv3", 3);
      await registrarContagem(ator, "cv3", [{ produtoId: "pBac", quantidade: 5 }]);
      expect(Number((await prisma.contagemEstoqueItem.findFirst({ where: { contagemId: "cv3" } })).saldoSistema)).toBe(razao ? Number(razao.saldoApos) : 0);
    });
  });

  it("O que levar: o serviço com material do campo prevê pelas regras × equipamentos (com o produto)", async () => {
    await prisma.ordemServico.create({ data: { id: "osL", empresaId: "e1", numero: "OS-20", clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "Levar" } });
    await prisma.atividadeOs.create({ data: { id: "aL", empresaId: "e1", ordemServicoId: "osL", titulo: "Higienização", tecnicoId: "t1", dataAgendada: new Date(agora + 24 * H) } });
    await prisma.atividadeEquipamento.createMany({ data: [{ atividadeId: "aL", equipamentoId: "eq9" }, { atividadeId: "aL", equipamentoId: "eq12" }, { atividadeId: "aL", equipamentoId: "eq30" }] });
    await prisma.osItemOrcamento.create({ data: { ordemServicoId: "osL", descricao: "Higienização completa", quantidade: 1, valorUnitario: 100, valorTotal: 100, valorBase: 100, servicoId: (globalThis as any).__sHig } });
    const r = (await materiaisPorOs("e1", ["osL"])).get("osL")!;
    expect(r.map((m) => [m.produtoId, m.descricao, m.unidade, m.quantidade])).toEqual([
      ["pBac", "Bactericida (fictício)", "L", 1], ["pFita", "Fita PVC", "un", 2],
    ]);
    // outra empresa não lê
    expect((await materiaisPorOs("e2", ["osL"])).size).toBe(0);
  });

  it("higienização: o Produto usado sai do material lançado na atividade com registro", async () => {
    comoEscritorio();
    const r = await chamar("ordens/[id]/atividades/[atividadeId]/relatorio-conteudo", "GET", { id: "os1", atividadeId: "a1" });
    expect(r.status).toBe(200);
    expect(r.json.higienizacaoDosMateriais).toEqual({ produto: "Bactericida (fictício)", fabricante: "Fabricante Teste", registro: "3.0000.0000.000-0" });
    const sem = await chamar("ordens/[id]/atividades/[atividadeId]/relatorio-conteudo", "GET", { id: "os2", atividadeId: "a2" });
    expect(sem.json.higienizacaoDosMateriais).toBeNull();
  });
});
