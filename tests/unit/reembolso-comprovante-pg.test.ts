/**
 * O COMPROVANTE NA CONTA DO REEMBOLSO (decisão do dono do produto, regra 2) — Prisma real, PostgreSQL real (dados
 * fictícios). Quando o escritório aprova a despesa paga com o dinheiro do técnico, a conta a pagar EM ABERTO para o
 * colaborador leva o comprovante:
 *  (a) duas despesas do mesmo técnico no grupo: um anexo por despesa, com o mesmo arquivo do cupom (nada é copiado);
 *  (b) despesa sem foto: aprova normalmente, sem anexo;
 *  (c) antecipar uma delas: o comprovante dela vai para a conta própria; o da outra fica no grupo;
 *  (d) paga pela empresa continua com o comprovante só na conta já paga (nada muda aqui).
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/frivo_teste" npx vitest run tests/unit/reembolso-comprovante-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { chaveHojeBR } from "@/lib/fuso";

vi.hoisted(() => {
  const noBrasil = new Date(Date.now() - 3 * 3_600_000);
  vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true });
  vi.setSystemTime(new Date(Date.UTC(noBrasil.getUTCFullYear(), noBrasil.getUTCMonth(), noBrasil.getUTCDate(), 15)));
});

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_reemb_comprov_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 90_000 });
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/push/servidor", async (orig) => ({ ...(await orig<typeof import("@/lib/push/servidor")>()), usuariosComAparelho: vi.fn(async () => []), enviarPush: vi.fn(async () => ({ enviados: 0 })) }));

const FOTO = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const HOJE = chaveHojeBR();
const TECNICO = { empresaId: "e1", usuarioId: "uT", escopo: { restrito: true, tecnicoId: "tA" } };

describe.skipIf(!URL_PG)("o comprovante na conta do reembolso (PostgreSQL real)", () => {
  let prisma: any;
  let desp: typeof import("@/lib/execucao/despesas");
  let reemb: typeof import("@/lib/reembolso/servidor");
  let seq = 0;
  const lancar = async (o: { pagamento?: "EMPRESA" | "PROPRIO"; valor?: number; foto?: boolean }) => {
    const r = await desp.lancarDespesa(TECNICO as any, {
      clientId: `rc-${++seq}`, categoria: "COMBUSTIVEL", valor: o.valor ?? 50, data: HOJE, pagamento: o.pagamento ?? "PROPRIO", ...(o.foto !== false && { foto: FOTO }),
    }, null, HOJE);
    expect(r.ok, JSON.stringify(r)).toBe(true);
    return (r as any).dados.id as string;
  };
  const anexosDa = (contaId: string) => prisma.contaPagarAnexo.findMany({ where: { contaPagarId: contaId }, orderBy: { nome: "asc" } });
  const contaDoReembolso = async (despesaId: string) => (await prisma.despesaCampo.findUnique({ where: { id: despesaId }, select: { reembolsoContaId: true } })).reembolsoContaId as string;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    desp = await import("@/lib/execucao/despesas");
    reemb = await import("@/lib/reembolso/servidor");
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Total (fictícia)", cnpj: "12.345.678/0001-90", email: "e@clima.test" } });
    await prisma.configuracao.create({ data: { empresaId: "e1", reembolsoConfig: { exigeFoto: false } } });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana Escritório", email: "uA@clima.test", senha: "x" },
      { id: "uT", empresaId: "e1", nome: "Rafael Moura", email: "uT@clima.test", senha: "x", role: "TECNICO" },
    ] });
    await prisma.tecnico.create({ data: { id: "tA", empresaId: "e1", nome: "Rafael Moura", cpf: "529.982.247-25", telefone: "31988880101", pixTipo: "CPF", pixChave: "52998224725" } });
    await prisma.contaBancaria.create({ data: { id: "cbCaixa", empresaId: "e1", nome: "Caixa da loja", tipo: "CAIXINHA", padrao: true } });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  let d1 = "", d2 = "", grupo = "";
  it("(a) duas despesas no grupo do técnico: um anexo por despesa, com o mesmo arquivo do cupom", async () => {
    d1 = await lancar({ valor: 100 });
    d2 = await lancar({ valor: 30 });
    expect((await desp.aprovarDespesa("e1", d1, "uA")).ok).toBe(true);
    expect((await desp.aprovarDespesa("e1", d2, "uA")).ok).toBe(true);
    grupo = await contaDoReembolso(d1);
    expect(await contaDoReembolso(d2)).toBe(grupo); // a mesma conta EM ABERTO do colaborador
    const conta = await prisma.contaPagar.findUnique({ where: { id: grupo } });
    expect([conta.status, conta.tecnicoId, Number(conta.valorTotal)]).toEqual(["PENDENTE", "tA", 130]);
    const anexos = await anexosDa(grupo);
    expect(anexos.map((a: any) => a.nome).sort()).toEqual([`comprovante-despesa-${d1}.png`, `comprovante-despesa-${d2}.png`].sort());
    expect(anexos.every((a: any) => a.tipo === "image/png" && a.criadoPorId === "uA")).toBe(true);
    // O mesmo arquivo do cupom: a mesma chave no armazenamento, ou o mesmo conteúdo quando ficou no banco
    const cupom = await prisma.despesaCampoFoto.findUnique({ where: { despesaId: d1 } });
    const a1 = anexos.find((a: any) => a.nome.includes(d1));
    expect(cupom.chaveArquivo ? a1.chaveArquivo : a1.conteudo).toBe(cupom.chaveArquivo ?? cupom.conteudo);
  });

  it("(b) despesa sem foto: aprova normalmente, sem anexo novo", async () => {
    const d3 = await lancar({ valor: 12, foto: false });
    const r = await desp.aprovarDespesa("e1", d3, "uA");
    expect(r.ok, JSON.stringify(r)).toBe(true);
    expect(await contaDoReembolso(d3)).toBe(grupo);
    expect((await anexosDa(grupo)).some((a: any) => a.nome.includes(d3))).toBe(false);
    expect(await anexosDa(grupo)).toHaveLength(2);
  });

  it("(c) antecipar uma delas: o comprovante dela vai para a conta própria; o da outra fica no grupo", async () => {
    const r = await reemb.anteciparReembolso("e1", d2, "uA", { dia: HOJE, motivo: "Pedido do técnico" }, HOJE);
    expect(r.ok, JSON.stringify(r)).toBe(true);
    const propria = await contaDoReembolso(d2);
    expect(propria).not.toBe(grupo);
    expect((await anexosDa(propria)).map((a: any) => a.nome)).toEqual([`comprovante-despesa-${d2}.png`]);
    expect((await anexosDa(grupo)).map((a: any) => a.nome)).toEqual([`comprovante-despesa-${d1}.png`]);
  });

  it("(d) paga pela empresa: o comprovante fica só na conta já paga, como no #803", async () => {
    const d4 = await lancar({ pagamento: "EMPRESA", valor: 20 });
    const r = await desp.aprovarDespesa("e1", d4, "uA", { contaBancariaId: "cbCaixa" });
    expect(r.ok, JSON.stringify(r)).toBe(true);
    const contaPaga = (r as any).dados.contaPagarId;
    expect((await anexosDa(contaPaga)).map((a: any) => a.nome)).toEqual(["comprovante-despesa-de-campo.png"]);
    expect(await prisma.contaPagarAnexo.count({ where: { nome: { contains: d4 } } })).toBe(0);
  });
});
