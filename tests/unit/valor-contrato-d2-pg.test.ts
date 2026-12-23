/**
 * D2 (decisão do Edione, 21/12: "igual ao Conta Azul") — mudar o valor do contrato no meio da vigência. Rota real, Prisma
 * real, PostgreSQL real (schema descartável). Prova:
 *  - "apenas a parcela prevista": só a próxima parcela prevista leva o valor novo (com o evento na linha do tempo dela);
 *    o contrato e as demais seguem com o valor de antes; o resto da edição vale;
 *  - "todas as próximas": o contrato muda e as parcelas previstas da competência atual em diante acompanham;
 *  - sem a resposta (tela antiga, integração): todas, como sempre foi;
 *  - a próxima parcela pula a que já virou medição (a já gerada não muda, como no CA);
 *  - o Histórico do contrato guarda o antes e o depois; sem mudança de valor, nenhuma linha.
 *
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/valor-contrato-d2-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_valord2_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2026-11-15T15:00:00.000Z");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/email", () => ({ enviarBoleto: vi.fn(async () => {}), enviarMedicao: vi.fn(async () => {}), enviarConfirmacaoPagamento: vi.fn(async () => {}) }));
vi.mock("next/navigation", () => ({ redirect: (u: string) => { throw new Error(`redirect ${u}`); }, notFound: () => { throw new Error("404"); }, useRouter: () => ({ push: () => {}, refresh: () => {} }) }));

async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", {
    method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: (res.headers.get("content-type") ?? "").includes("json") ? await res.json().catch(() => null) : null };
}

vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("D2: valor do contrato no meio da vigência, como no CA (PostgreSQL real)", () => {
  let prisma: any;
  let seq = 0;
  const sp = (t: string) => t.replace(/\u00a0/g, " ");

  const criar = async () => {
    const body = {
      clienteId: "c1", numero: `CT-V${String(++seq).padStart(2, "0")}`, tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO",
      valorMensal: 1000, dataInicio: "2026-09-01", dataFim: "2027-04-30", diaFaturamento: 10,
    };
    const r = await chamar("contratos", "POST", {}, body);
    expect(r.status).toBe(201);
    return { id: r.json.id as string, body };
  };
  const editar = (ct: { id: string; body: any }, mudar: Record<string, unknown>) => chamar("contratos/[id]", "PUT", { id: ct.id }, { ...ct.body, ...mudar });
  const valores = async (contratoId: string) =>
    (await prisma.contaReceber.findMany({ where: { contratoId }, orderBy: [{ refAno: "asc" }, { refMes: "asc" }] }))
      .map((c: any) => [`${c.refMes}/${c.refAno}`, Number(c.valor)]);
  const historico = async (contratoId: string) =>
    (await prisma.contratoHistoricoStatus.findMany({ where: { contratoId }, orderBy: { createdAt: "asc" } }))
      .map((h: any) => [h.statusAnterior, h.statusNovo, sp(h.motivo ?? "")]);

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" } });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x", role: "ADMIN" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital", cpfCnpj: "11.111.111/0001-11", diaFaturamento: 10 } });
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AGORA);
    sessao.atual = { user: { id: "uA", name: "Ana", email: "ana@x.com", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
  }, 240_000);

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("a próxima parcela prevista é a da competência atual (parcela 3 de 8), pelo mesmo cálculo da tela", async () => {
    const ct = await criar();
    const { proximaParcelaPrevista } = await import("@/lib/contratos/valor-contrato-server");
    const contrato = await prisma.contrato.findUnique({ where: { id: ct.id } });
    const p = await proximaParcelaPrevista(prisma, contrato);
    expect(p).toMatchObject({ refAno: 2026, refMes: 11, numero: 3, total: 8, valor: 1000, vencimento: "2026-11-10" });
  });

  it("apenas a parcela prevista: só ela muda (com evento); o contrato e as demais seguem; o resto da edição vale; Histórico com antes e depois", async () => {
    const ct = await criar();
    const r = await editar(ct, { valorMensal: 1200, observacoes: "Nova observação", aplicarValor: "PROXIMA" });
    expect(r.status).toBe(200);
    const c = await prisma.contrato.findUnique({ where: { id: ct.id }, include: { itens: true } });
    expect(Number(c.valorMensal)).toBe(1000);
    expect(c.itens.map((i: any) => Number(i.valorUnitario))).toEqual([1000]);
    expect(c.observacoes).toBe("Nova observação");
    expect(await valores(ct.id)).toEqual([["11/2026", 1200], ["12/2026", 1000], ["1/2027", 1000], ["2/2027", 1000], ["3/2027", 1000], ["4/2027", 1000]]);
    const nov = await prisma.contaReceber.findFirst({ where: { contratoId: ct.id, refAno: 2026, refMes: 11 } });
    const ev = await prisma.contaReceberEvento.findMany({ where: { contaReceberId: nov.id } });
    expect(ev.map((e: any) => [e.tipo, sp(e.detalhe), e.usuarioId])).toEqual([
      ["EDITADA", `Pelo contrato: contrato ${ct.body.numero}, valor só desta parcela: R$ 1.000,00 → R$ 1.200,00.`, "uA"],
    ]);
    expect(await historico(ct.id)).toEqual([[
      "ATIVO", "ATIVO",
      "Valor só da parcela 3/8, Ref. 11/2026 (vence 10/11/2026): R$ 1.000,00 → R$ 1.200,00. O contrato e as demais parcelas seguem com R$ 1.000,00.",
    ]]);
  });

  it("todas as próximas: o contrato muda e as parcelas previstas acompanham; Histórico com antes e depois", async () => {
    const ct = await criar();
    expect((await editar(ct, { valorMensal: 1200, aplicarValor: "TODAS" })).status).toBe(200);
    expect(Number((await prisma.contrato.findUnique({ where: { id: ct.id } })).valorMensal)).toBe(1200);
    expect(await valores(ct.id)).toEqual([["11/2026", 1200], ["12/2026", 1200], ["1/2027", 1200], ["2/2027", 1200], ["3/2027", 1200], ["4/2027", 1200]]);
    expect(await historico(ct.id)).toEqual([[
      "ATIVO", "ATIVO", "Valor: R$ 1.000,00 → R$ 1.200,00, em todas as próximas parcelas (a partir da parcela 3/8, Ref. 11/2026).",
    ]]);
  });

  it("sem a resposta (tela antiga ou integração): vale para todas, como sempre foi; valor igual: nenhuma linha no Histórico", async () => {
    const ct = await criar();
    expect((await editar(ct, { observacoes: "só texto" })).status).toBe(200);
    // Mudou só o texto: a linha diz quem editou, sem falar de valor (docs/varredura/ao-mesmo-tempo.md)
    expect((await historico(ct.id)).map((h: any) => h[2])).toEqual(["Dados do contrato alterados"]);
    expect((await editar(ct, { valorMensal: 900, aplicarValor: "QUALQUER" })).status).toBe(200);
    expect(Number((await prisma.contrato.findUnique({ where: { id: ct.id } })).valorMensal)).toBe(900);
    expect((await valores(ct.id)).every(([, v]: any) => v === 900)).toBe(true);
    expect((await historico(ct.id)).map((h: any) => h[2])).toEqual([
      "Dados do contrato alterados",
      "Valor: R$ 1.000,00 → R$ 900,00, em todas as próximas parcelas (a partir da parcela 3/8, Ref. 11/2026).",
    ]);
  });

  it("a parcela que já virou medição não muda: o 'apenas a parcela prevista' vai para a seguinte (parcela 4/8)", async () => {
    const ct = await criar();
    expect((await chamar("medicoes/gerar-mes", "POST", {}, { mes: 11, ano: 2026 })).status).toBe(200);
    expect((await prisma.contaReceber.findFirst({ where: { contratoId: ct.id, refAno: 2026, refMes: 11 } })).medicaoId).toBeTruthy();
    expect((await editar(ct, { valorMensal: 1500, aplicarValor: "PROXIMA" })).status).toBe(200);
    expect(await valores(ct.id)).toEqual([["11/2026", 1000], ["12/2026", 1500], ["1/2027", 1000], ["2/2027", 1000], ["3/2027", 1000], ["4/2027", 1000]]);
    expect((await historico(ct.id))[0][2]).toContain("Valor só da parcela 4/8, Ref. 12/2026");
  });
});
