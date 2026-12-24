/** A avaria em aberto: o alerta do checklist vale até um checklist mais novo responder o item sem alerta (não só no dia) */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ItensChecklist } from "@/components/veiculos/itens-checklist";
import { haQuantosDias, manutencaoDepois, rotuloAvarias } from "@/lib/veiculos/avarias";

const URL_PG = process.env.PG_TESTE_URL, SCHEMA = `teste_avaria_${process.pid}`, RAIZ = path.resolve(__dirname, "../..");

describe("avaria (textos)", () => {
  it("o selo, a idade e a manutenção que veio depois", () => {
    expect(rotuloAvarias(["Pneus"])).toBe("Avaria: Pneus");
    expect(rotuloAvarias(["Pneus", "Freios"])).toBe("Avaria: 2 itens");
    expect([haQuantosDias("2026-12-24", "2026-12-24"), haQuantosDias("2026-12-23", "2026-12-24"), haQuantosDias("2026-12-17", "2026-12-24")]).toEqual(["hoje", "desde ontem", "há 7 dias"]);
    const m = [{ dataRealizacao: "2026-12-10T00:00:00.000Z" }, { dataRealizacao: "2026-12-18T00:00:00.000Z" }];
    expect(manutencaoDepois(m, "2026-12-17")).toBe(m[1]);
    expect(manutencaoDepois(m, "2026-12-19")).toBeNull();
  });
});

describe("a foto da avaria no checklist", () => {
  const item = { id: "p", categoria: "Geral", descricao: "Pneus", tipo: "OK_NOK", obrigatorio: true, opcoes: [] } as any;
  const html = (valor: string | null, foto: string | null, somenteLeitura = false) => renderToStaticMarkup(createElement(ItensChecklist, { itens: [item], respostas: { p: { valor, foto } }, somenteLeitura }));
  it("o item com alerta aceita foto, sem obrigar; o item OK não a pede; no detalhe, aparece a que existe", () => {
    expect(html("NOK", null)).toContain("Tirar foto");
    expect(html("NOK", null)).not.toContain("Foto obrigatória");
    expect(html("OK", null)).not.toContain("Tirar foto");
    expect(html("NOK", "data:image/png;base64,AA", true)).toContain("data-foto-item");
    expect(html("NOK", null, true)).not.toContain("Sem foto");
  });
});

describe.skipIf(!URL_PG)("avaria em aberto (PostgreSQL real)", () => {
  let prisma: any, avariasEmAberto: typeof import("@/lib/veiculos/avarias-server").avariasEmAberto, n = 0;
  const checklist = (dia: string, itens: Record<string, [string, boolean]>, extra: object = {}, empresaId = "e1", veiculoId = "v1") => prisma.checklistPreenchido.create({
    data: { id: `c${++n}`, empresaId, veiculoId, templateId: `t-${empresaId}`, criadoEm: new Date(`${dia}T11:00:00Z`), status: Object.values(itens).some((i) => i[1]) ? "COM_ALERTAS" : "CONCLUIDO",
      itens: { create: Object.entries(itens).map(([id, [valor, alerta]]) => ({ itemTemplateId: `${id}-${empresaId}`, valor, alerta, foto: alerta ? "data:image/png;base64,AA" : null })) }, ...extra } });
  beforeAll(async () => {
    const url = `${URL_PG}?schema=${SCHEMA}&connection_limit=12`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url; (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    ({ avariasEmAberto } = await import("@/lib/veiculos/avarias-server"));
    for (const [e, cnpj] of [["e1", "12345678000190"], ["e2", "12345678000270"]]) {
      await prisma.empresa.create({ data: { id: e, nome: e, cnpj, email: `${e}@x.com` } });
      await prisma.checklistTemplate.create({ data: { id: `t-${e}`, empresaId: e, nome: "Diário", itens: { create: ["pneus", "freios"].map((i, ordem) => ({ id: `${i}-${e}`, categoria: "Segurança", descricao: i === "pneus" ? "Pneus" : "Freios", opcoes: ["OK", "NOK"], ordem })) } } });
    }
    await prisma.tecnico.createMany({ data: [["gil", "Gil"], ["hugo", "Hugo"]].map(([id, nome]) => ({ id, empresaId: "e1", nome, cpf: id, telefone: "1" })) });
    await prisma.veiculo.createMany({ data: [["v1", "e1", "AAA1A11"], ["v2", "e1", "BBB1B11"], ["vx", "e2", "CCC1C11"]].map(([id, empresaId, placa]) => ({ id, empresaId, placa, modelo: "Master" })) });
  }, 180_000);
  afterAll(async () => { await prisma?.$disconnect(); execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });
  beforeEach(async () => { await prisma.checklistPreenchido.deleteMany({}); await prisma.veiculo.updateMany({ data: { status: "ATIVO" } }); });

  it("continua nos dias seguintes, com o primeiro alerta, e sai quando o item volta sem alerta", async () => {
    await checklist("2026-12-10", { pneus: ["NOK", true] });
    await checklist("2026-12-15", { pneus: ["OK", false], freios: ["OK", false] });
    await checklist("2026-12-17", { pneus: ["NOK", true], freios: ["OK", false] }, { colaboradorId: "gil", observacaoGeral: "Pneu careca" });
    await checklist("2026-12-18", { pneus: ["NOK", true], freios: ["OK", false] });
    const [a, ...resto] = await avariasEmAberto("e1");
    expect(resto).toEqual([]);
    expect(a).toMatchObject({ veiculoId: "v1", item: "Pneus", valor: "NOK", temFoto: true, desde: "2026-12-17T11:00:00.000Z", em: "2026-12-18T11:00:00.000Z" });
    const { contarAlertasVeiculos } = await import("@/lib/veiculo-server");
    expect(await contarAlertasVeiculos("e1")).toMatchObject({ checklistsComAlertas: 1, checklistAlertaVeiculoId: "v1" });
    // Um checklist sem o item não fecha a avaria; o que responde OK, sim
    await checklist("2026-12-19", { freios: ["OK", false] });
    expect(await avariasEmAberto("e1")).toHaveLength(1);
    await checklist("2026-12-20", { pneus: ["OK", false] });
    expect(await avariasEmAberto("e1")).toEqual([]);
  });

  it("na dupla, o OK do colega no mesmo dia não apaga a avaria; fecha o da mesma pessoa ou o de qualquer um no dia seguinte", async () => {
    const em = (h: string) => ({ criadoEm: new Date(`2026-12-${h}:00Z`) });
    await checklist("", { pneus: ["NOK", true] }, { colaboradorId: "gil", ...em("17T10:10") });
    await checklist("", { pneus: ["OK", false] }, { colaboradorId: "hugo", ...em("17T10:20") });
    // 23h30 do dia 17 em Brasília já é dia 18 em UTC: ainda é o mesmo dia
    await checklist("", { pneus: ["OK", false] }, { colaboradorId: "hugo", ...em("18T02:30") });
    expect(await avariasEmAberto("e1")).toMatchObject([{ item: "Pneus", colaborador: "Gil", em: "2026-12-17T10:10:00.000Z" }]);
    // Os dois respondem o mesmo no dia seguinte: a avaria é a mesma, desde o primeiro dia
    await checklist("", { pneus: ["NOK", true] }, { colaboradorId: "gil", ...em("18T10:10") });
    await checklist("", { pneus: ["OK", false] }, { colaboradorId: "hugo", ...em("18T10:20") });
    expect(await avariasEmAberto("e1")).toMatchObject([{ em: "2026-12-18T10:10:00.000Z", desde: "2026-12-17T10:10:00.000Z" }]);
    await checklist("", { pneus: ["OK", false] }, { colaboradorId: "gil", ...em("18T18:00") });
    expect(await avariasEmAberto("e1")).toEqual([]);
    await checklist("", { pneus: ["NOK", true] }, { colaboradorId: "gil", ...em("19T10:10") });
    await checklist("", { pneus: ["OK", false] }, { colaboradorId: "hugo", ...em("20T10:20") });
    expect(await avariasEmAberto("e1")).toEqual([]);
  });

  it("não conta o veículo inativo, o checklist inativado nem o de outra empresa; e filtra por veículo", async () => {
    await checklist("2026-12-17", { pneus: ["NOK", true] });
    await checklist("2026-12-18", { freios: ["NOK", true] }, { inativadoEm: new Date() }, "e1", "v2");
    await checklist("2026-12-18", { pneus: ["NOK", true] }, {}, "e2", "vx");
    expect((await avariasEmAberto("e1")).map((a) => a.veiculoId)).toEqual(["v1"]);
    expect(await avariasEmAberto("e1", ["v2", "vx"])).toEqual([]);
    expect(await avariasEmAberto("e1", [])).toEqual([]);
    await prisma.veiculo.update({ where: { id: "v1" }, data: { status: "INATIVO" } });
    expect(await avariasEmAberto("e1")).toEqual([]);
  });
});
