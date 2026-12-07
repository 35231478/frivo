/**
 * Item 16 (2ª rodada do app) — FOTOS MÍNIMAS POR EQUIPAMENTO no PostgreSQL real (rotas de verdade, dados fictícios de
 * duas empresas):
 *  - o tipo de OS (API do cadastro): nasce com 1 e 1; a empresa zera ou aumenta; valor fora de 0 a 10 recusa; a edição
 *    sem os campos (a tela do escritório) não mexe neles; outra empresa não alcança;
 *  - o RETRATO leva o mínimo do tipo (o app conta e avisa sem sinal); OS sem tipo, sem regra;
 *  - a FILA confere de novo (nunca confia no aparelho): sem a permissão, sala atendida sem foto recusa a conclusão (com
 *    as salas); com as fotos, conclui; com a permissão (Supervisor, administrador), conclui e o histórico da OS registra
 *    quem pulou e as salas; a permissão tirada do perfil recusa; mínimo 0 e vistoria concluem como antes;
 *  - a atividade já concluída não é reavaliada (o reenvio não grava nada).
 *   PG_TESTE_URL="postgresql://postgres@localhost:5433/postgres" npx vitest run tests/unit/app-fotos-minimas-pg --maxWorkers=1
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, montarPermissoes, permissoesTotais } from "@/lib/permissoes";
import { ACAO_HISTORICO_FOTOS } from "@/lib/tecnico/fotos-minimas";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_item16_fotos_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/push/eventos", async (orig) => ({ ...(await orig<typeof import("@/lib/push/eventos")>()), agendarPush: () => {} }));

const comoTecnico = () => { sessao.atual = { user: { id: "uT", name: "João Demo", email: "uT@demo.test", empresaId: "e1", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: "t1" } }; };
const comoSupervisor = (permissoes: unknown = PRESETS.SUPERVISOR) => { sessao.atual = { user: { id: "uS", name: "Sara Demo", email: "uS@demo.test", empresaId: "e1", role: "OPERADOR", permissoes, tecnicoId: null } }; };
const comoGestor = (empresaId = "e1") => { sessao.atual = { user: { id: empresaId === "e1" ? "uG" : "uX", name: "Ana Demo", email: "ana@demo.test", empresaId, role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } }; };

async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const op = (tipo: string, atividadeId: string, extra: Record<string, unknown> = {}) => ({ id: randomUUID(), tipo, atividadeId, em: new Date().toISOString(), ...extra });
const sync = async (operacoes: unknown[]) => (await chamar("tecnico/sync", "POST", {}, { operacoes, agora: new Date().toISOString() })).json.resultados as any[];
const concluir = async (atividadeId: string) => (await sync([op("concluir", atividadeId, { dados: { resumo: "Serviço feito." } })]))[0];
const retrato = async (atividadeId: string) => (await chamar("tecnico/atividades/[atividadeId]", "GET", { atividadeId })).json;

describe.skipIf(!URL_PG)("Item 16: fotos mínimas por equipamento (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;
  /**
   * Uma atividade (OS nova) do João com os 3 equipamentos: Sala 101 com antes e depois; Sala 102 só com depois; Sala 103
   * marcada como não atendida (fica fora da regra)
   */
  async function atividade(tipoOsId: string | null, o: { status?: string; semFotos?: boolean } = {}) {
    const k = ++n; const osId = `os${k}`; const id = `a${k}`;
    await prisma.ordemServico.create({ data: { id: osId, empresaId: "e1", numero: `OS-${k}`, clienteId: "c1", unidadeId: "un1", criadoPorId: "uG", descricao: "Higienização" } });
    await prisma.atividadeOs.create({ data: {
      id, empresaId: "e1", ordemServicoId: osId, titulo: "Higienização", tipoOsId, tecnicoId: "t1", dataAgendada: new Date(), status: o.status ?? "EM_ANDAMENTO",
      iniciadaEm: new Date(Date.now() - 3_600_000), ...(o.status === "CONCLUIDA" && { concluidaEm: new Date() }),
    } });
    await prisma.atividadeEquipamento.createMany({ data: [
      { atividadeId: id, equipamentoId: "eq1", feito: true, feitoEm: new Date() },
      { atividadeId: id, equipamentoId: "eq2", feito: true, feitoEm: new Date() },
      { atividadeId: id, equipamentoId: "eq3", feito: false, observacao: "Sala trancada" },
    ] });
    if (!o.semFotos) {
      await prisma.fotoAtendimento.createMany({ data: [
        { empresaId: "e1", atividadeId: id, equipamentoId: "eq1", url: "data:image/jpeg;base64,AA", momento: "ANTES" },
        { empresaId: "e1", atividadeId: id, equipamentoId: "eq1", url: "data:image/jpeg;base64,AA", momento: "DEPOIS" },
        { empresaId: "e1", atividadeId: id, equipamentoId: "eq2", url: "data:image/jpeg;base64,AA", momento: "DEPOIS" },
      ] });
    }
    return { id, osId };
  }
  const status = async (id: string) => (await prisma.atividadeOs.findUnique({ where: { id }, select: { status: true } })).status;
  const historico = (osId: string) => prisma.osHistorico.findMany({ where: { ordemServicoId: osId, acao: ACAO_HISTORICO_FOTOS }, select: { usuarioId: true, detalhes: true } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(["tecnico/sync", "tecnico/atividades/[atividadeId]", "cadastros/[entidade]", "cadastros/[entidade]/[id]"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    for (const e of ["e1", "e2"]) {
      await prisma.empresa.create({ data: { id: e, nome: `Empresa Demo ${e}`, cnpj: `00.000.000/000${e === "e1" ? 1 : 2}-00`, email: `${e}@demo.test` } });
      await prisma.configuracao.create({ data: { empresaId: e, appOsSimultaneas: "LIVRE" } });
    }
    await prisma.usuario.createMany({ data: [
      { id: "uT", empresaId: "e1", nome: "João Demo", email: "uT@demo.test", senha: "x", role: "TECNICO" },
      { id: "uS", empresaId: "e1", nome: "Sara Demo", email: "uS@demo.test", senha: "x", role: "OPERADOR" },
      { id: "uG", empresaId: "e1", nome: "Ana Demo", email: "ana@demo.test", senha: "x", role: "OPERADOR" },
      { id: "uX", empresaId: "e2", nome: "Outro Demo", email: "uX@demo.test", senha: "x", role: "OPERADOR" },
    ] });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "João Demo", cpf: "1", telefone: "1", email: "uT@demo.test" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Cliente Demo", cpfCnpj: "1" } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Sede" } });
    const eq = (id: string, nome: string, localizacao: string) => ({ id, empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: "S4", capacidade: "12000", nome, localizacao, setor: "Bloco A" });
    await prisma.equipamento.createMany({ data: [eq("eq1", "Split 1", "Sala 101"), eq("eq2", "Split 2", "Sala 102"), eq("eq3", "Split 3", "Sala 103")] });
    // Os tipos de OS: o de fábrica (1 e 1, pelo DEFAULT), o que a empresa zerou e a vistoria (sem antes e depois)
    await prisma.tipoOs.createMany({ data: [
      { id: "tHig", empresaId: "e1", nome: "Higienização" },
      { id: "tZero", empresaId: "e1", nome: "Corretiva", fotosAntesMinimo: 0, fotosDepoisMinimo: 0 },
      { id: "tVist", empresaId: "e1", nome: "Vistoria", etapasEquipamento: "FOTOS" },
      { id: "tOutra", empresaId: "e2", nome: "Preventiva" },
    ] });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  describe("o tipo de OS (API do cadastro; sem campo novo na tela)", () => {
    const tiposOs = (metodo: string, corpo?: unknown, id?: string) => id
      ? chamar("cadastros/[entidade]/[id]", metodo, { entidade: "tipos-os", id }, corpo)
      : chamar("cadastros/[entidade]", metodo, { entidade: "tipos-os" }, corpo);
    const ler = async (id: string) => prisma.tipoOs.findUnique({ where: { id }, select: { fotosAntesMinimo: true, fotosDepoisMinimo: true } });
    it("nasce com 1 e 1; a empresa zera ou aumenta; a edição sem os campos não mexe; fora de 0 a 10 recusa", async () => {
      comoGestor();
      const novo = await tiposOs("POST", { nome: "Instalação" });
      expect(novo.status).toBe(201);
      expect(await ler(novo.json.id)).toEqual({ fotosAntesMinimo: 1, fotosDepoisMinimo: 1 });
      expect((await tiposOs("PUT", { fotosAntesMinimo: "0", fotosDepoisMinimo: 3 }, novo.json.id)).status).toBe(200);
      expect(await ler(novo.json.id)).toEqual({ fotosAntesMinimo: 0, fotosDepoisMinimo: 3 });
      expect((await tiposOs("PUT", { nome: "Instalação nova", descricao: "x" }, novo.json.id)).status).toBe(200);
      expect(await ler(novo.json.id)).toEqual({ fotosAntesMinimo: 0, fotosDepoisMinimo: 3 });
      expect((await tiposOs("PUT", { fotosDepoisMinimo: 11 }, novo.json.id)).status).toBe(400);
      expect((await tiposOs("POST", { nome: "Outro", fotosAntesMinimo: -1 })).status).toBe(400);
      // A leitura da API traz os dois
      const lista = await tiposOs("GET");
      expect(JSON.stringify(lista.json)).toContain("\"fotosDepoisMinimo\":3");
      await prisma.tipoOs.delete({ where: { id: novo.json.id } });
    });
    it("outra empresa não alcança o tipo (nem lê, nem muda)", async () => {
      comoGestor("e2");
      expect((await tiposOs("PUT", { fotosAntesMinimo: 0 }, "tHig")).status).toBe(404);
      expect(await ler("tHig")).toEqual({ fotosAntesMinimo: 1, fotosDepoisMinimo: 1 });
      expect(JSON.stringify((await tiposOs("GET")).json)).not.toContain("tHig");
    });
  });

  describe("o retrato leva o mínimo do tipo (vale sem sinal)", () => {
    it("Higienização 1 e 1; a zerada 0 e 0; OS sem tipo, sem regra", async () => {
      comoTecnico();
      const hig = await atividade("tHig");
      expect((await retrato(hig.id)).execucao.atividade.tipoOs.fotosMinimas).toEqual({ antes: 1, depois: 1 });
      const zero = await atividade("tZero");
      expect((await retrato(zero.id)).execucao.atividade.tipoOs.fotosMinimas).toEqual({ antes: 0, depois: 0 });
      const semTipo = await atividade(null);
      expect((await retrato(semTipo.id)).execucao.atividade.tipoOs).toBeNull();
    });
  });

  describe("a fila confere de novo ao concluir", () => {
    it("técnico (sem a permissão): sala atendida sem foto recusa, com as salas; nada é gravado", async () => {
      comoTecnico();
      const a = await atividade("tHig");
      const r = await concluir(a.id);
      expect(r).toMatchObject({ ok: false, status: 422 });
      expect(r.erro).toBe("Faltam fotos em Sala 102: tire as fotos para concluir. Concluir sem elas é de quem tem a permissão “Concluir sem as fotos mínimas”.");
      expect(r.extra.fotosMinimas.salas).toEqual([{ equipamentoId: "eq2", sala: "Sala 102", falta: "Sem foto de antes" }]);
      expect(await status(a.id)).toBe("EM_ANDAMENTO");
      expect(await historico(a.osId)).toEqual([]);
      // Tirou a foto que faltava (subiu antes do novo Concluir): conclui, sem nada no histórico de "pulou"
      await prisma.fotoAtendimento.create({ data: { empresaId: "e1", atividadeId: a.id, equipamentoId: "eq2", url: "data:image/jpeg;base64,AA", momento: "ANTES" } });
      expect(await concluir(a.id)).toMatchObject({ ok: true });
      expect(await status(a.id)).toBe("CONCLUIDA");
      expect(await historico(a.osId)).toEqual([]);
    });
    it("Supervisor (com a permissão): conclui, e o histórico da OS registra quem pulou e as salas", async () => {
      comoSupervisor();
      const a = await atividade("tHig", { semFotos: true });
      const r = await concluir(a.id);
      expect(r).toMatchObject({ ok: true, dados: { status: "CONCLUIDA" } });
      expect(r.dados.fotosMinimas.salas.map((s: any) => [s.sala, s.falta])).toEqual([["Sala 101", "Sem foto de antes e de depois"], ["Sala 102", "Sem foto de antes e de depois"]]);
      expect(await status(a.id)).toBe("CONCLUIDA");
      expect(await historico(a.osId)).toEqual([{
        usuarioId: "uS",
        detalhes: "\"Higienização\": concluída no app sem as fotos mínimas do tipo de OS (1 de antes e 1 de depois por equipamento). 2 equipamentos: Sala 101 (sem foto de antes e de depois); Sala 102 (sem foto de antes e de depois)",
      }]);
    });
    it("a permissão tirada do perfil recusa (o servidor não confia no aparelho)", async () => {
      comoSupervisor(montarPermissoes({ ordens: ["visualizar", "criar", "editar", "concluir"] }));
      const a = await atividade("tHig");
      expect(await concluir(a.id)).toMatchObject({ ok: false, status: 422 });
      expect(await status(a.id)).toBe("EM_ANDAMENTO");
    });
    it("mínimo 0 (a empresa desligou), vistoria e OS sem tipo: o técnico conclui sem foto, como antes", async () => {
      comoTecnico();
      for (const tipo of ["tZero", "tVist", null]) {
        const a = await atividade(tipo, { semFotos: true });
        expect(await concluir(a.id)).toMatchObject({ ok: true });
        expect(await historico(a.osId)).toEqual([]);
      }
    });
    it("a atividade já concluída não é reavaliada: o reenvio não recusa nem grava nada", async () => {
      comoTecnico();
      const a = await atividade("tHig", { status: "CONCLUIDA", semFotos: true });
      expect(await concluir(a.id)).toMatchObject({ ok: true, dados: { jaEstava: true } });
      expect(await historico(a.osId)).toEqual([]);
      expect(await prisma.fotoAtendimento.count({ where: { atividadeId: a.id } })).toBe(0);
    });
  });
});
