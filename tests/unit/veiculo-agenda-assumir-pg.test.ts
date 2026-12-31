/**
 * O VEÍCULO ACOMPANHA A TROCA DE TÉCNICO NA AGENDA E NO ASSUMIR VISITA (30/12) — rotas reais, Prisma e PostgreSQL reais,
 * schema descartável. Dados fictícios. A regra é uma só (lib/veiculo-sugestao): muda quando estava vazio ou era o sugerido
 * de quem estava antes; o escolhido à mão fica; desfazer volta o veículo junto; Histórico da OS; nenhum aviso novo.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5432/postgres" npx vitest run tests/unit/veiculo-agenda-assumir-pg --maxWorkers=1
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_veic_agenda_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const sessao = vi.hoisted(() => ({ atual: null as any }));
const pushes = vi.hoisted(() => [] as any[]);
/** Como em produção, o aviso roda depois da resposta. Rodando na hora, ele relia a visita antes do commit e às vezes não saía */
const depois = vi.hoisted(() => [] as (() => Promise<unknown>)[]);
vi.mock("next/server", async (o) => ({ ...(await o<object>()), after: (fn: () => Promise<unknown>) => { depois.push(fn); } }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/push/servidor", async (o) => ({ ...(await o<object>()), enviarPush: vi.fn(async (p: any) => { pushes.push(p); return null; }) }));

const escritorio = (empresaId = "e1", id = "uA") => { sessao.atual = { user: { id, name: id, email: `${id}@ficticio.test`, empresaId, role: "ADMIN", permissoes: PRESETS.ADMIN } }; };
const app = (l: string) => { sessao.atual = { user: { id: `u${l}`, name: `Pessoa ${l}`, email: `u${l}@ficticio.test`, empresaId: "e1", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: `t${l}` } }; };
async function chamar(rota: string, corpo: unknown) {
  const { POST } = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const res: Response = await POST(new NextRequest("http://localhost/api/x", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }));
  while (depois.length) await depois.shift()!();
  return { status: res.status, json: await res.json() };
}
const diaBR = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(d);
const HOJE = diaBR(new Date());
const as = (hora: string) => new Date(`${HOJE}T${hora}:00-03:00`);
const mover = (atividadeId: string, de: string | null, para: string, hora = "14:00") => chamar("linha-do-tempo/mover", { atividadeId, de, para, dia: HOJE, hora, confirmarConflito: true });
/** `em`: quando o técnico tocou no aparelho; sem sinal, o pedido sobe depois */
const op = (tipo: string, atividadeId: string, dados: object, em = new Date()) => ({ id: randomUUID(), tipo, atividadeId, em: em.toISOString(), dados });
const subir = async (...ops: object[]) => (await chamar("tecnico/sync", { operacoes: ops, agora: new Date().toISOString() })).json.resultados;

describe.skipIf(!URL_PG)("o veículo acompanha na Agenda e no Assumir visita (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;
  const veiculo = async (id: string) => (await prisma.atividadeOs.findUnique({ where: { id } })).veiculoId;
  const historico = async (id: string) => prisma.osHistorico.findMany({ where: { ordemServicoId: `os-${id}` }, orderBy: { criadoEm: "asc" } });
  const criar = async (dados: Record<string, unknown> = {}, empresaId = "e1") => {
    const id = `v${++n}`;
    await prisma.ordemServico.create({ data: {
      id: `os-${id}`, empresaId, numero: `OS-${id}`, clienteId: empresaId === "e1" ? "c1" : "c2", criadoPorId: empresaId === "e1" ? "uA" : "uZ", descricao: "Fictícia", status: "AGENDADA",
      atividades: { create: [{ id, empresaId, titulo: "Visita", dataAgendada: as("14:00"), ...(empresaId === "e1" && { tipoOsId: "tipoP" }), ...dados }] },
    } });
    return id;
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima Fictícia", cnpj: "1", email: "e1@ficticio.test" }, { id: "e2", nome: "Outra Fictícia", cnpj: "2", email: "e2@ficticio.test" }] });
    await prisma.configuracao.create({ data: { empresaId: "e1", appAssumirVisita: true } });
    await prisma.tipoOs.create({ data: { id: "tipoP", empresaId: "e1", nome: "Preventiva" } });
    await prisma.usuario.createMany({ data: [["uA", "e1"], ["uB", "e1"], ["uJ", "e1"], ["uM", "e1"], ["uZ", "e2"]].map(([id, empresaId]) => ({ id, empresaId, nome: `Pessoa ${id[1]}`, email: `${id}@ficticio.test`, senha: "x", ...(!["uA", "uZ"].includes(id) && { role: "TECNICO" }) })) });
    const v = (id: string, extra: Record<string, unknown> = {}) => ({ id, empresaId: "e1", placa: id.toUpperCase(), modelo: "Furgão", ...extra });
    await prisma.cliente.createMany({ data: [{ id: "c1", empresaId: "e1", nome: "Cliente Fictício", cpfCnpj: "1" }, { id: "c2", empresaId: "e2", nome: "Cliente da Outra", cpfCnpj: "2" }] });
    await prisma.veiculo.createMany({ data: [v("vb"), v("vj"), v("vmao"), v("vz", { empresaId: "e2" })] });
    // Bruno (líder), João e Marta na equipe 1. Marta não tem veículo padrão
    for (const [l, veiculoId] of [["B", "vb"], ["J", "vj"], ["M", null]] as const)
      await prisma.tecnico.create({ data: { id: `t${l}`, empresaId: "e1", nome: `Pessoa ${l}`, cpf: l, telefone: "1", email: `u${l}@ficticio.test`, veiculoId, competencias: { connect: [{ id: "tipoP" }] } } });
    await prisma.tecnico.create({ data: { id: "tZ", empresaId: "e2", nome: "Pessoa Z", cpf: "Z", telefone: "1", email: "z@ficticio.test", veiculoId: "vz" } });
    await prisma.equipe.create({ data: { id: "eq1", empresaId: "e1", nome: "Equipe 1", liderId: "tB", membros: { connect: [{ id: "tJ" }, { id: "tM" }] } } });
    await prisma.veiculo.create({ data: v("veq", { equipeId: "eq1" }) });
  }, 180_000);
  afterAll(async () => { await prisma?.$disconnect(); if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });
  beforeEach(async () => {
    pushes.length = 0; escritorio();
    await prisma.veiculo.updateMany({ data: { status: "ATIVO" } });
    await prisma.tecnico.update({ where: { id: "tJ" }, data: { veiculoId: "vj" } });
  });

  describe("Agenda", () => {
    it("arrastar para outro técnico leva o veículo, com o Histórico; arrastar de volta devolve; nenhum aviso fala do veículo", async () => {
      const id = await criar({ tecnicoId: "tB", veiculoId: "vb" });
      expect((await mover(id, "tB", "tJ")).status).toBe(200);
      expect(await veiculo(id)).toBe("vj");
      const [h] = await historico(id);
      expect(h.detalhes).toMatch(/\(de Pessoa B para Pessoa J\)\. Veículo: VB → VJ\.$/);
      expect(h.alteracoes).toEqual({ atividadeId: id, mudancas: [{ campo: "Veículo", antes: "VB", depois: "VJ" }] });
      // Os de sempre: "Nova OS" a quem entrou e a saída a quem saiu
      const idas = pushes.map((p) => p.tipo).sort();
      pushes.length = 0;
      const semVeiculo = await criar({ tecnicoId: "tB", veiculoId: "vmao" });
      await mover(semVeiculo, "tB", "tJ");
      expect(pushes.map((p) => p.tipo).sort()).toEqual(idas);
      expect((await mover(id, "tJ", "tB")).status).toBe(200);
      expect(await veiculo(id)).toBe("vb");
    });

    it("escolhido à mão fica e o Histórico não fala dele; vazio recebe o de quem entra", async () => {
      const mao = await criar({ tecnicoId: "tB", veiculoId: "vmao" }), vazio = await criar({ tecnicoId: "tB" });
      await mover(mao, "tB", "tJ"); await mover(vazio, "tB", "tJ");
      expect([await veiculo(mao), await veiculo(vazio)]).toEqual(["vmao", "vj"]);
      expect((await historico(mao))[0].detalhes).not.toContain("Veículo");
      expect((await historico(vazio))[0].detalhes).toContain("Veículo: sem veículo → VJ.");
    });

    it("quem entra não tem veículo: a visita não segue com o do anterior; voltou, volta", async () => {
      const id = await criar({ tecnicoId: "tB", veiculoId: "vb" });
      await mover(id, "tB", "tM");
      expect(await veiculo(id)).toBeNull();
      await mover(id, "tM", "tB");
      expect(await veiculo(id)).toBe("vb");
    });

    it("mudar só a hora, ou trocar só quem acompanha, não mexe no veículo", async () => {
      const id = await criar({ tecnicoId: "tB", tecnicosEquipe: { create: [{ tecnicoId: "tM" }] } });
      await mover(id, "tB", "tB", "15:00");
      await mover(id, "tM", "tJ", "15:00");
      expect(await veiculo(id)).toBeNull();
      expect((await prisma.atividadeOs.findUnique({ where: { id } })).tecnicoId).toBe("tB");
    });

    it("visita da equipe: trocou o responsável, o veículo segue sendo o da equipe", async () => {
      const id = await criar({ tecnicoId: "tB", equipeId: "eq1", equipes: { create: [{ equipeId: "eq1" }] }, veiculoId: "veq" });
      await mover(id, "tB", "tJ");
      expect(await veiculo(id)).toBe("veq");
      expect((await historico(id))[0].detalhes).not.toContain("Veículo");
    });

    it("veículo inativo ou na oficina não entra; o do anterior que saiu de uso não fica", async () => {
      for (const status of ["INATIVO", "MANUTENCAO"]) {
        await prisma.veiculo.update({ where: { id: "vj" }, data: { status } });
        const id = await criar({ tecnicoId: "tB", veiculoId: "vb" });
        await mover(id, "tB", "tJ");
        expect(await veiculo(id)).toBeNull();
      }
      await prisma.veiculo.updateMany({ data: { status: "ATIVO" } });
      await prisma.veiculo.update({ where: { id: "vb" }, data: { status: "INATIVO" } });
      const id = await criar({ tecnicoId: "tB", veiculoId: "vb" });
      await mover(id, "tB", "tJ");
      expect(await veiculo(id)).toBe("vj");
    });

    it("trocar o técnico de várias pela lista: cada uma pela regra", async () => {
      const a = await criar({ tecnicoId: "tB", veiculoId: "vb" }), b = await criar({ tecnicoId: "tB", veiculoId: "vmao" }), c = await criar({ tecnicoId: "tB", veiculoId: "vb" });
      const r = await chamar("atividades/lote", { acao: "trocar-tecnico", ids: [a, b, c], de: "tB", destinos: { [a]: "tJ", [b]: "tJ", [c]: "tM" }, confirmarConflito: true });
      expect(r.json.itens.map((i: any) => i.ok)).toEqual([true, true, true]);
      expect([await veiculo(a), await veiculo(b), await veiculo(c)]).toEqual(["vj", "vmao", null]);
    });

    it("outra empresa: a visita dela não muda e o veículo dela não entra", async () => {
      const dela = await criar({ tecnicoId: "tZ", veiculoId: "vz" }, "e2");
      expect((await mover(dela, "tZ", "tJ")).status).toBe(404);
      expect(await veiculo(dela)).toBe("vz");
      await prisma.tecnico.update({ where: { id: "tJ" }, data: { veiculoId: "vz" } }); // vínculo errado no cadastro
      const id = await criar({ tecnicoId: "tB", veiculoId: "vb" });
      await mover(id, "tB", "tJ");
      expect(await veiculo(id)).toBeNull();
    });
  });

  describe("Assumir visita", () => {
    it("assumir leva o veículo; o mesmo pedido de novo não repete; desfazer devolve", async () => {
      const id = await criar({ tecnicoId: "tB", veiculoId: "vb" });
      app("J");
      const o = op("assumirVisita", id, { deTecnicoId: "tB" });
      expect([(await subir(o))[0].ok, (await subir(o))[0].ok]).toEqual([true, true]);
      expect(await veiculo(id)).toBe("vj");
      expect(pushes.map((p) => p.tipo)).toEqual(["OS_REAGENDADA", "VISITA_ASSUMIDA"]); // os de sempre
      expect((await subir(op("devolverVisita", id, {})))[0].ok).toBe(true);
      expect(await veiculo(id)).toBe("vb");
      const h = (await historico(id)).filter((x: any) => x.acao.startsWith("Visita"));
      expect(h.map((x: any) => x.detalhes)).toEqual(["“Visita”: de Pessoa B para Pessoa J. Veículo: VB → VJ.", "“Visita”: de Pessoa J para Pessoa B. Veículo: VJ → VB."]);
      expect(h[0].alteracoes.mudancas).toEqual([{ campo: "Técnico responsável", antes: "Pessoa B", depois: "Pessoa J" }, { campo: "Veículo", antes: "VB", depois: "VJ" }]);
    });

    it("desfazer deixa como estava: a que nasceu sem veículo volta sem, e a escolhida à mão nunca muda", async () => {
      const vazia = await criar({ tecnicoId: "tB" }), mao = await criar({ tecnicoId: "tB", veiculoId: "vmao" });
      app("J");
      await subir(op("assumirVisita", vazia, { deTecnicoId: "tB" }), op("assumirVisita", mao, { deTecnicoId: "tB" }));
      expect([await veiculo(vazia), await veiculo(mao)]).toEqual(["vj", "vmao"]);
      await subir(op("devolverVisita", vazia, {}), op("devolverVisita", mao, {}));
      expect([await veiculo(vazia), await veiculo(mao)]).toEqual([null, "vmao"]);
    });

    it("aparelho sem sinal: o pedido sobe depois e vale o veículo que o escritório escolheu nesse meio tempo", async () => {
      const [a, b] = [await criar({ tecnicoId: "tB", veiculoId: "vb" }), await criar({ tecnicoId: "tB", veiculoId: "vb" })];
      const tocou = new Date(Date.now() - 20 * 60_000);
      await prisma.atividadeOs.update({ where: { id: a }, data: { veiculoId: "vmao" } });
      app("J");
      const [ra, rb] = await subir(op("assumirVisita", a, { deTecnicoId: "tB" }, tocou), op("assumirVisita", b, { deTecnicoId: "tB" }, tocou));
      expect([ra.ok, rb.ok]).toEqual([true, true]);
      expect([await veiculo(a), await veiculo(b)]).toEqual(["vmao", "vj"]);
      // O desfazer também sobe depois: o que o escritório trocou à mão fica
      await prisma.atividadeOs.update({ where: { id: b }, data: { veiculoId: "vmao" } });
      expect((await subir(op("devolverVisita", b, {}, tocou)))[0].ok).toBe(true);
      expect(await veiculo(b)).toBe("vmao");
    });

    it("sem sinal, assumir e desfazer sobem juntos: a visita fica como estava", async () => {
      const id = await criar({ tecnicoId: "tB", veiculoId: "vb" });
      app("J");
      const r = await subir(op("assumirVisita", id, { deTecnicoId: "tB" }), op("devolverVisita", id, {}));
      expect(r.map((x: any) => x.ok)).toEqual([true, true]);
      expect([(await prisma.atividadeOs.findUnique({ where: { id } })).tecnicoId, await veiculo(id)]).toEqual(["tB", "vb"]);
    });

    it("pedido recusado não mexe no veículo: o colega começou, ou outro assumiu antes", async () => {
      const comecou = await criar({ tecnicoId: "tB", veiculoId: "vb", status: "EM_ANDAMENTO" }), levada = await criar({ tecnicoId: "tM" });
      app("J");
      const r = await subir(op("assumirVisita", comecou, { deTecnicoId: "tB" }), op("assumirVisita", levada, { deTecnicoId: "tB" }));
      expect(r.map((x: any) => x.ok)).toEqual([false, false]);
      expect([await veiculo(comecou), await veiculo(levada)]).toEqual(["vb", null]);
    });

    it("desfazer com o veículo do colega fora de uso: não volta o inativo; assumida antes desta regra: o veículo fica", async () => {
      const id = await criar({ tecnicoId: "tB", veiculoId: "vb" }), antiga = await criar({ tecnicoId: "tJ", veiculoId: "vb" });
      app("J");
      await subir(op("assumirVisita", id, { deTecnicoId: "tB" }));
      await prisma.veiculo.update({ where: { id: "vb" }, data: { status: "INATIVO" } });
      await subir(op("devolverVisita", id, {}));
      expect(await veiculo(id)).toBeNull();
      await prisma.osHistorico.create({ data: { ordemServicoId: `os-${antiga}`, usuarioId: "uJ", acao: "Visita assumida pelo app", alteracoes: { atividadeId: antiga, de: { id: "tB", nome: "Pessoa B" } } } });
      expect((await subir(op("devolverVisita", antiga, {})))[0].ok).toBe(true);
      expect(await veiculo(antiga)).toBe("vb");
    });
  });
});
