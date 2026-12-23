/** LGPD, prévia dos prazos de guarda com PostgreSQL real e as duas empresas canário (um registro em cada tabela) */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { bancoDeTeste, chamarRota, logarComo, URL_PG } from "@/tests/util/modulos-pg";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/navigation", async (o) => ({ ...(await o<typeof import("next/navigation")>()), redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); } }));
vi.setConfig({ testTimeout: 60_000, hookTimeout: 240_000 });

const A = "cana0Empresa", B = "canb0Empresa";
const banco = bancoDeTeste("teste_guarda");
const HOJE = new Date("2040-06-15T15:00:00Z");

describe.skipIf(!URL_PG)("prévia dos prazos de guarda", () => {
  let previa: typeof import("@/lib/guarda/servidor"), regras: typeof import("@/lib/guarda/regras"), condicoes: { modelo: string; tabela: string; condicao: string }[];
  beforeAll(async () => {
    await banco.subir();
    execFileSync(path.resolve("node_modules/.bin/vite-node"), ["--config", "vitest.config.ts", "tests/robo/seed-isolamento.ts"], { env: { ...process.env }, stdio: "pipe" });
    previa = await import("@/lib/guarda/servidor"); regras = await import("@/lib/guarda/regras");
    condicoes = (await import("@/lib/encerramento/classificacao")).tabelasDoEncerramento();
  });
  afterAll(() => banco.descer());
  beforeEach(async () => { await banco.prisma.plataformaConfig.deleteMany(); logarComo(sessao, { id: "dono", empresaId: B, role: "SUPER_ADMIN" }); });

  const linha = async (assunto: string, prazos: Record<string, number> = {}, empresa = A) =>
    (await previa.previaDaGuarda(empresa, regras.prazosEmVigor(prazos), HOJE)).find((l) => l.assunto === assunto)!;
  const impressao = async () => {
    const s: string[] = [];
    for (const t of condicoes) for (const e of [A, B]) {
      const [r] = await banco.prisma.$queryRawUnsafe(`SELECT md5(coalesce(string_agg(x::text, '|' ORDER BY x::text), '')) AS m FROM (SELECT * FROM "${t.tabela}" WHERE ${t.condicao}) x`, e);
      s.push(`${t.tabela}:${r.m}`);
    }
    return s;
  };

  it("todas as consultas rodam, contam só a empresa pedida e não mudam nada", async () => {
    const antes = await impressao();
    const l = await previa.previaDaGuarda(A, regras.prazosEmVigor(null), HOJE);
    expect(l.map((x) => x.assunto)).toEqual([...regras.ASSUNTOS]);
    let total = 0;
    for (const t of condicoes) total += (await banco.prisma.$queryRawUnsafe(`SELECT count(*)::int AS n FROM "${t.tabela}" WHERE ${t.condicao}`, A))[0].n;
    expect(l.reduce((s, x) => s + x.registros, 0)).toBe(total);
    for (const x of l) { expect(x.registros, x.assunto).toBeGreaterThan(0); expect(x.desde, x.assunto).toBeTruthy(); expect(x.vencidos).toBeLessThanOrEqual(x.registros); }
    expect(await impressao()).toEqual(antes);
    // Empresa que não existe: zero em tudo
    expect((await previa.previaDaGuarda("nao-existe", regras.prazosEmVigor(null), HOJE)).every((x) => !x.registros && !x.vencidos)).toBe(true);
  });

  it("uma mensagem nova em A aparece em A e não em B; antiga vence pelo prazo configurado", async () => {
    const [a, b] = [await linha("CHAT"), await linha("CHAT", {}, B)];
    const m = await banco.prisma.osComentario.findFirst({ where: { empresaId: A } });
    await banco.prisma.osComentario.create({ data: { ...m, id: "novo", clientId: null, criadoEm: new Date("2038-07-01T12:00:00Z") } });
    expect((await linha("CHAT")).registros).toBe(a.registros + 1);
    expect(await linha("CHAT", {}, B)).toEqual(b);
    const v24 = (await linha("CHAT", { CHAT: 24 })).vencidos, v23 = (await linha("CHAT", { CHAT: 23 })).vencidos;
    expect(v23).toBe(v24 + 1); // 01/07/2038: com 24 meses vence em julho de 2040; com 23, já venceu
  });

  it("o que está em aberto não vence: OS, foto, conta, contrato e colaborador na empresa", async () => {
    const velho = new Date("2000-01-01T12:00:00Z");
    const p = banco.prisma;
    const os = await p.ordemServico.findFirst({ where: { empresaId: A } });
    await p.$executeRawUnsafe(`UPDATE ordens_servico SET criado_em = $1::timestamp WHERE empresa_id = $2`, velho, A);
    await p.ordemServico.updateMany({ where: { empresaId: A }, data: { status: "ABERTA", dataConclusao: null } });
    const aberta = [await linha("OS"), await linha("FOTOS")];
    await p.ordemServico.updateMany({ where: { empresaId: A }, data: { status: "CONCLUIDA", dataConclusao: new Date("2030-01-01T12:00:00Z") } });
    const fechada = [await linha("OS"), await linha("FOTOS")];
    expect(os).toBeTruthy();
    expect(fechada[0].vencidos).toBeGreaterThan(aberta[0].vencidos);
    expect(fechada[1].vencidos).toBeGreaterThan(aberta[1].vencidos);

    await p.contaPagar.updateMany({ where: { empresaId: A }, data: { status: "PENDENTE", dataVencimento: velho } });
    const emAberto = (await linha("FINANCEIRO")).vencidos;
    await p.contaPagar.updateMany({ where: { empresaId: A }, data: { status: "PAGO_TOTAL", dataPagamento: velho } });
    expect((await linha("FINANCEIRO")).vencidos).toBeGreaterThan(emAberto);

    await p.contrato.updateMany({ where: { empresaId: A }, data: { status: "ATIVO", dataInicio: velho, dataFim: velho } });
    const ativo = (await linha("CONTRATOS")).vencidos;
    await p.contrato.updateMany({ where: { empresaId: A }, data: { status: "ENCERRADO" } });
    expect((await linha("CONTRATOS")).vencidos).toBeGreaterThan(ativo);

    await p.tecnico.updateMany({ where: { empresaId: A }, data: { ativo: true, dataDemissao: null } });
    await p.$executeRawUnsafe(`UPDATE folha_lancamentos SET criado_em = $1::timestamp WHERE empresa_id = $2`, velho, A);
    const naEmpresa = (await linha("FOLHA", { FOLHA: 60 })).vencidos;
    await p.tecnico.updateMany({ where: { empresaId: A }, data: { ativo: false, dataDemissao: velho } });
    expect((await linha("FOLHA", { FOLHA: 60 })).vencidos).toBeGreaterThan(naEmpresa);
  });

  it("nota: conta de 1º de janeiro do ano seguinte ao da emissão", async () => {
    const em = async (d: string) => { await banco.prisma.notaFiscal.updateMany({ where: { empresaId: A }, data: { autorizadaEm: new Date(d) } }); return (await linha("NOTAS")).vencidos; };
    expect(await em("2034-12-31T12:00:00Z")).toBeGreaterThan(await em("2035-01-01T12:00:00Z"));
  });

  it("salvar: só o dono do Frivo; inválido volta com o campo; o prazo salvo passa a valer sem mexer no de reativar", async () => {
    const corpo = Object.fromEntries(regras.COM_PRAZO.map((a) => [a, String(regras.REGRAS[a].sugerido)]));
    for (const role of ["ADMIN", "GERENTE", "FINANCEIRO", "TECNICO", "OPERADOR"]) { logarComo(sessao, { empresaId: A, role }); expect((await chamarRota("admin/guarda", "PUT", corpo)).status, role).toBe(403); }
    sessao.atual = null; expect((await chamarRota("admin/guarda", "PUT", corpo)).status).toBe(401);
    expect(await banco.prisma.plataformaConfig.count()).toBe(0);
    await banco.prisma.plataformaConfig.create({ data: { prazoEncerramentoDias: 45 } });
    logarComo(sessao, { id: "dono", empresaId: B, role: "SUPER_ADMIN" });
    expect(await chamarRota("admin/guarda", "PUT", { ...corpo, NOTAS: "12" })).toMatchObject({ status: 400, json: { campos: { NOTAS: expect.any(String) } } });
    expect((await chamarRota("admin/guarda", "PUT", { ...corpo, CHAT: "7" })).status).toBe(200);
    expect(await previa.lerPrazosDeGuarda()).toMatchObject({ CHAT: 7, CADASTROS: null });
    expect(await banco.prisma.plataformaConfig.findFirst()).toMatchObject({ prazoEncerramentoDias: 45, atualizadoPorId: "dono" });
  });

  it("a tela: administrador de empresa não abre", async () => {
    const { default: Pagina } = await import("@/app/(dashboard)/admin/empresas/guarda/page");
    const abrir = () => Pagina({ searchParams: Promise.resolve({ empresa: A }) });
    logarComo(sessao, { empresaId: A, role: "ADMIN" });
    await expect(abrir()).rejects.toThrow("REDIRECT /sem-permissao");
  });
});
