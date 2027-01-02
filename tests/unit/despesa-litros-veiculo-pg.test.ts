/**
 * LITROS E VEÍCULO NA DESPESA DE CAMPO, com o SQL de produção (prisma/sql/2027-07-15_despesa_litros_veiculo.sql) rodado
 * duas vezes num banco sem as colunas, e com as rotas reais, Prisma real e PostgreSQL real:
 *  - o SQL só acrescenta, não muda a despesa que já existe e dá exatamente o que o Prisma espera;
 *  - o app recebe o veículo de cada dia (o do último checklist; sem checklist, o padrão; "não vou usar", nenhum);
 *  - o app de antes, que não manda o veículo, grava o do dia; o vazio escolhido fica vazio; o de outra empresa não entra;
 *  - litros só no combustível; a correção que não manda os campos não apaga o que já estava;
 *  - o escritório lança, corrige (com a trilha) e exporta.
 *   PG_TESTE_URL="postgresql://..." npx vitest run tests/unit/despesa-litros-veiculo-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, permissoesTotais } from "@/lib/permissoes";
import { chaveHojeBR, diaCivilDeChave, inicioHojeBR } from "@/lib/fuso";
import { SEM_OS } from "@/lib/tecnico/despesas";
import { semTravar } from "./helpers/sem-travar";

vi.hoisted(() => {
  const noBrasil = new Date(Date.now() - 3 * 3_600_000);
  vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true });
  vi.setSystemTime(new Date(Date.UTC(noBrasil.getUTCFullYear(), noBrasil.getUTCMonth(), noBrasil.getUTCDate(), 15)));
});
const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_despesa_litros_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-07-15_despesa_litros_veiculo.sql");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
const comoTecnico = () => { sessao.atual = { user: { id: "uT", name: "João", email: "joao@clima.test", empresaId: "e1", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: "t1" } }; };
const comoEscritorio = () => { sessao.atual = { user: { id: "uA", name: "Ana", email: "ana@clima.test", empresaId: "e1", role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } }; };
async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown, query = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const res: Response = await mod[metodo](new NextRequest(`http://localhost/api/x${query}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) }), { params: Promise.resolve(params) });
  const texto = await res.text();
  return { status: res.status, texto, json: (() => { try { return JSON.parse(texto); } catch { return null; } })() };
}
const HOJE = chaveHojeBR(), ONTEM = chaveHojeBR(-1), ANTEONTEM = chaveHojeBR(-2);
const base = (clientId: string, x: Record<string, unknown> = {}) => ({ clientId, categoria: "COMBUSTIVEL", valor: 250, data: HOJE, pagamento: "PROPRIO", ...x });
const enviar = async (tipo: string, dados: unknown) => (await chamar("tecnico/sync", "POST", {}, { operacoes: [{ id: randomUUID(), tipo, atividadeId: SEM_OS, em: new Date().toISOString(), dados }] })).json.resultados[0];

describe("o SQL só acrescenta (leitura do arquivo)", () => {
  const corpo = readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  it("BEGIN/COMMIT, IF NOT EXISTS e nenhum comando que mude ou apague dado", () => {
    expect(corpo).toMatch(/^\s*BEGIN;[\s\S]*COMMIT;\s*$/m);
    expect(corpo.replace(/ON DELETE SET NULL ON UPDATE CASCADE/g, "")).not.toMatch(/\b(UPDATE|DELETE|DROP|TRUNCATE|CREATE TYPE|ALTER TYPE|ALTER COLUMN|RENAME|INSERT)\b/i);
    expect(corpo.match(/ADD COLUMN IF NOT EXISTS/g)).toHaveLength(2);
  });
});

describe.skipIf(!URL_PG)("litros e veículo na despesa de campo (PostgreSQL real)", () => {
  let prisma: any;
  const da = async (clientId: string) => {
    const d = await prisma.despesaCampo.findFirst({ where: { clientId }, select: { id: true, litros: true, veiculoId: true } });
    return [d.litros == null ? null : Number(d.litros), d.veiculoId];
  };
  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    const bin = path.join(RAIZ, "node_modules/.bin/prisma");
    const psql = (...args: string[]) => execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], { env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: "pipe" });
    execFileSync(bin, ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    // Produção hoje: sem as colunas, com uma despesa lançada
    psql("-c", `ALTER TABLE despesas_campo DROP COLUMN litros, DROP COLUMN veiculo_id;
      INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES ('e1', 'Clima Total', '12.345.678/0001-90', 'e@x.test', now()), ('e2', 'Outra', '98.765.432/0001-10', 'o@x.test', now());
      INSERT INTO usuarios (id, empresa_id, nome, email, senha, role, atualizado_em) VALUES ('uA', 'e1', 'Ana', 'ana@clima.test', 'x', 'OPERADOR', now()), ('uT', 'e1', 'João', 'joao@clima.test', 'x', 'TECNICO', now());
      INSERT INTO tecnicos (id, empresa_id, nome, cpf, telefone, email, atualizado_em) VALUES ('t1', 'e1', 'João Silva', '1', '1', 'joao@clima.test', now());
      INSERT INTO despesas_campo (id, empresa_id, tecnico_id, usuario_id, categoria, valor, data, pagamento, client_id, atualizado_em) VALUES ('d0', 'e1', 't1', 'uT', 'COMBUSTIVEL', 150, '${ONTEM}', 'PROPRIO', 'antiga', now());`);
    psql("-f", ARQUIVO); psql("-f", ARQUIVO);
    const diff = await semTravar(bin, ["migrate", "diff", "--from-url", url, "--to-schema-datamodel", "prisma/schema.prisma", "--script"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url } });
    expect(diff.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--"))).toEqual([]);

    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    const v = (id: string, placa: string, empresaId = "e1", status = "ATIVO") => ({ id, empresaId, placa, marca: "Fiat", modelo: "Fiorino", status });
    await prisma.veiculo.createMany({ data: [v("vP", "AAA1A11"), v("vC", "BBB2B22"), v("vI", "CCC3C33", "e1", "INATIVO"), v("vFora", "DDD4D44", "e2")] });
    await prisma.tecnico.update({ where: { id: "t1" }, data: { veiculoId: "vP" } });
    await prisma.configuracao.create({ data: { empresaId: "e1", reembolsoConfig: { exigeFoto: false } } });
    await prisma.checklistTemplate.create({ data: { id: "ct", empresaId: "e1", nome: "Diário" } });
    const feito = (criadoEm: Date, veiculoId: string, inativadoEm: Date | null = null) => ({ empresaId: "e1", templateId: "ct", colaboradorId: "t1", veiculoId, criadoEm, inativadoEm });
    const h = (dia: number, hora: number) => new Date(inicioHojeBR(new Date(), dia).getTime() + hora * 3_600_000);
    // Ontem: começou com o padrão e trocou às 13h; o excluído das 23h não vale. Anteontem: "não vou usar o veículo"
    await prisma.checklistPreenchido.createMany({ data: [feito(h(-1, 7), "vP"), feito(h(-1, 13), "vC"), feito(h(-1, 23), "vP", new Date())] });
    await prisma.checklistDiario.create({ data: { empresaId: "e1", tecnicoId: "t1", usuarioId: "uT", veiculoId: "vP", dia: diaCivilDeChave(ANTEONTEM)!, situacao: "NAO_VAI_USAR", feitoEm: h(-2, 7), clientId: "nvu" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital", cpfCnpj: "1" } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" } });
    await prisma.ordemServico.create({ data: { id: "os1", empresaId: "e1", numero: "OS-1", clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "Preventiva" } });
    await prisma.atividadeOs.create({ data: { id: "a1", empresaId: "e1", ordemServicoId: "os1", titulo: "Preventiva", tecnicoId: "t1", dataAgendada: new Date() } });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("a despesa que já existia fica com os dois campos vazios", async () => {
    expect(await da("antiga")).toEqual([null, null]);
    expect(Number((await prisma.despesaCampo.findUnique({ where: { id: "d0" } })).valor)).toBe(150);
  });

  it("o Meu dia leva o veículo de cada dia; o inativo e o de outra empresa não entram na lista", async () => {
    comoTecnico();
    const v = (await chamar("tecnico/meu-dia", "GET")).json.veiculosDespesa;
    expect(v.lista).toEqual([{ id: "vP", placa: "AAA1A11", modelo: "Fiat Fiorino" }, { id: "vC", placa: "BBB2B22", modelo: "Fiat Fiorino" }]);
    expect(v.padrao).toBe("vP");
    expect(v.porDia).toEqual({ [ONTEM]: "vC", [ANTEONTEM]: null });
  });

  it("o app de antes não manda o veículo: grava o do dia; o vazio escolhido fica vazio", async () => {
    comoTecnico();
    for (const [c, x] of [["hoje", {}], ["ontem", { data: ONTEM }], ["anteontem", { data: ANTEONTEM }], ["semVeiculo", { veiculoId: null }], ["pedagio", { categoria: "PEDAGIO", data: ONTEM }]] as const) {
      expect((await enviar("despesa", base(c, x))).ok).toBe(true);
    }
    expect(await Promise.all(["hoje", "ontem", "anteontem", "semVeiculo", "pedagio"].map(da))).toEqual([[null, "vP"], [null, "vC"], [null, null], [null, null], [null, "vC"]]);
  });

  it("os litros só ficam no combustível; o veículo de outra empresa cai no do dia, sem prender a despesa", async () => {
    comoTecnico();
    expect((await enviar("despesa", base("cheio", { litros: 45.32, veiculoId: "vC" }))).ok).toBe(true);
    expect((await enviar("despesa", base("almoco", { categoria: "ALIMENTACAO", litros: 10, veiculoId: "vC" }))).ok).toBe(true);
    expect((await enviar("despesa", base("fora", { veiculoId: "vFora" }))).ok).toBe(true);
    expect(await Promise.all(["cheio", "almoco", "fora"].map(da))).toEqual([[45.32, "vC"], [null, null], [null, "vP"]]);
    expect((await enviar("despesa", base("demais", { litros: 4532 }))).ok).toBe(false);
  });

  it("a correção sem os campos não apaga; com eles, muda e fica na trilha", async () => {
    comoTecnico();
    expect((await enviar("despesaEditar", base("cheio", { valor: 260 }))).ok).toBe(true);
    expect(await da("cheio")).toEqual([45.32, "vC"]);
    expect((await enviar("despesaEditar", base("cheio", { valor: 260, litros: null, veiculoId: "vP" }))).ok).toBe(true);
    expect(await da("cheio")).toEqual([null, "vP"]);
    const t = await prisma.despesaCampoHistorico.findMany({ where: { clientId: "cheio" }, orderBy: { criadoEm: "asc" }, select: { detalhes: true } });
    expect(t.map((x: any) => x.detalhes)).toEqual(["Valor: R$ 250,00 → R$ 260,00", "Litros: 45,32 L → (sem) · Veículo: BBB2B22 → AAA1A11"]);
  });

  it("o escritório vê, lança pela OS, corrige com o motivo e exporta", async () => {
    comoEscritorio();
    expect((await chamar("despesas-campo/veiculos", "GET", {}, undefined, "?tecnicoId=t1")).json.veiculos.porDia[ONTEM]).toBe("vC");
    const corpo = { atividadeId: "a1", tecnicoId: "t1", categoria: "COMBUSTIVEL", valor: 200, data: ONTEM, pagamento: "PROPRIO" };
    expect((await chamar("ordens/[id]/despesas-campo", "POST", { id: "os1" }, { ...corpo, veiculoId: "vFora" })).status).toBe(422);
    const { id } = (await chamar("ordens/[id]/despesas-campo", "POST", { id: "os1" }, { ...corpo, litros: 40, veiculoId: "vC" })).json;
    const na = async () => (await chamar("ordens/[id]/despesas-campo", "GET", { id: "os1" })).json.despesas[0];
    expect(await na()).toMatchObject({ litros: 40, veiculo: { id: "vC", placa: "BBB2B22" } });
    const corrigir = (x: Record<string, unknown>) => chamar("despesas-campo/[id]/corrigir", "POST", { id }, { valor: 200, categoria: "COMBUSTIVEL", motivo: "Cupom conferido", ...x });
    expect((await corrigir({})).status).toBe(400);
    expect((await corrigir({ litros: 38.5 })).status).toBe(200);
    expect(await na()).toMatchObject({ litros: 38.5, veiculo: { placa: "BBB2B22" } });
    expect((await na()).correcoesEscritorio[0].detalhes).toBe("Litros: 40 L → 38,5 L · Motivo: Cupom conferido");
    // Virou alimentação: os dois campos saem
    expect((await corrigir({ categoria: "ALIMENTACAO" })).status).toBe(200);
    expect(await na()).toMatchObject({ litros: null, veiculo: null });
    const csv = (await chamar("despesas-campo/exportar", "GET", {}, undefined, "?status=TODAS")).texto.split("\n");
    expect(csv[0]).toMatch(/"Conta a pagar";"Litros";"Veículo"$/);
    expect(csv.some((l) => l.includes(`"Pedágio"`) && l.endsWith(`"";"BBB2B22"`))).toBe(true);
  });

  it("outra empresa só vê os veículos dela, sem o dia nem o padrão do colaborador de fora", async () => {
    const { veiculosDaDespesa } = await import("@/lib/execucao/veiculo-despesa-server");
    expect(await veiculosDaDespesa("e2", "t1")).toMatchObject({ lista: [{ id: "vFora" }], padrao: null, porDia: {} });
  });
});
