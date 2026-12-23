/**
 * Frivo IA: os ALERTAS do painel, com a rota real no PostgreSQL real:
 *  - cada alerta traz o número da empresa da sessão (a outra empresa tem os mesmos dados) e o botão que resolve;
 *  - permissão e módulo: o técnico não recebe nenhum; quem só consulta recebe "Ver"; módulo desligado: 403;
 *  - dispensar é da pessoa, não volta com a mesma lista nem quando parte é resolvida, e volta com registro novo;
 *  - as contas de folha não entram para quem não tem a permissão Folha.
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/postgres" npx vitest run tests/unit/frivo-ia-alertas-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_ia_alertas_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const DIA = 86_400_000;
const daqui = (n: number) => new Date(`${new Date(Date.now() + n * DIA).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" })}T00:00:00Z`);
const entrar = (o: { empresaId?: string; id?: string; role?: string; permissoes?: Permissoes; somenteLeitura?: boolean } = {}) => {
  sessao.atual = { user: { id: "u1", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), name: "Ana", email: "a@x.com", ...o } };
};

describe.skipIf(!URL_PG)("Frivo IA: alertas (PostgreSQL real)", () => {
  let prisma: any;
  const listar = async () => {
    const res = await (await import("@/app/api/ia/alertas/route")).GET();
    return { status: res.status, alertas: ((await res.json()) as any).alertas as any[] };
  };
  const achar = async (id: string) => (await listar()).alertas.find((a) => a.id === id);
  const dispensar = async (corpo: unknown) => {
    const { POST } = await import("@/app/api/ia/alertas/route");
    return (await POST(new NextRequest("http://localhost/api/ia/alertas", { method: "POST", body: JSON.stringify(corpo) }))).status;
  };
  const receber = (id: string, dias: number, empresaId = "e1") => prisma.contaReceber.create({ data: { id, empresaId, clienteId: `c-${empresaId}`, numero: id, descricao: "Manutenção", valor: 100, status: "A_RECEBER", dataVencimento: daqui(dias) } });
  const pagar = (id: string, extra: object = {}) => prisma.contaPagar.create({ data: { id, empresaId: "e1", numero: id, fornecedor: "Loja de peças", descricao: "Peças", valorTotal: 50, saldoRestante: 50, dataVencimento: daqui(-3), ...extra } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    for (const [i, e] of ["e1", "e2"].entries()) {
      await prisma.empresa.create({ data: { id: e, nome: `Empresa ${e}`, cnpj: `1234567800019${i}`, email: `${e}@x.com` } });
      await prisma.empresaModulo.create({ data: { empresaId: e, modulo: "frivoIa", ativo: true } });
      await prisma.cliente.create({ data: { id: `c-${e}`, empresaId: e, nome: "Padaria", cpfCnpj: `1${e}` } });
      await receber(`${e}-r1`, -10, e);
      await receber(`${e}-r2`, -5, e);
      await prisma.documentoImportado.create({ data: { id: `${e}-velho`, empresaId: e, nome: "a.pdf", tipo: "application/pdf", tamanho: 1, sha256: `v${e}`, criadoEm: daqui(-9) } });
      await prisma.documentoImportado.create({ data: { empresaId: e, nome: "b.pdf", tipo: "application/pdf", tamanho: 1, sha256: `n${e}` } });
      await prisma.empresaFiscal.create({ data: { empresaId: e, certificadoId: "cert", certificadoValidoAte: daqui(-4) } });
      await prisma.contrato.create({ data: { id: `${e}-k`, empresaId: e, clienteId: `c-${e}`, numero: "CT-1", tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", dataInicio: daqui(-355), dataFim: daqui(10), valorMensal: 500 } });
      for (const tipo of ["NFSE", "NFE"]) await prisma.notaRecebida.create({ data: { id: `${e}-${tipo}`, empresaId: e, tipo, chave: `${e}${tipo}`, ambiente: "PRODUCAO", emitenteCnpj: "11222333000181", emitenteNome: "Peças Ltda", numero: "1", dataEmissao: daqui(-2), valor: 80 } });
      await prisma.notaRecebida.create({ data: { empresaId: e, tipo: "NFE", chave: `${e}canc`, ambiente: "PRODUCAO", emitenteCnpj: "11222333000181", emitenteNome: "Peças Ltda", numero: "2", dataEmissao: daqui(-2), valor: 80, situacaoFiscal: "CANCELADA" } });
    }
    // e3: sem o módulo Frivo IA
    await prisma.empresa.create({ data: { id: "e3", nome: "Empresa e3", cnpj: "12345678000193", email: "e3@x.com" } });
    await prisma.empresaModulo.create({ data: { empresaId: "e3", modulo: "frivoIa", ativo: false } });
    await prisma.usuario.createMany({ data: ["u1", "u3"].map((id) => ({ id, empresaId: "e1", nome: "Ana", email: `${id}@x.com`, senha: "x" })) });
    await pagar("p1");
    await prisma.categoriaFinanceira.create({ data: { id: "cat-folha", empresaId: "e1", nome: "Salários", tipo: "DESPESA" } });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });
  beforeEach(() => entrar());

  it("o número de cada alerta é o da empresa da sessão, com o botão que resolve", async () => {
    const { status, alertas } = await listar();
    expect(status).toBe(200);
    const por = Object.fromEntries(alertas.map((a) => [a.id, a]));
    expect(Object.keys(por).sort()).toEqual(["certificadoDigital", "contratosVencendo", "documentosParados", "notasSemDespesa", "pagarVencidas", "receberVencidas"]);
    expect(por.receberVencidas.texto.replace(/\u00a0/g, " ")).toContain("2 contas a receber vencidas, R$ 200,00 no total");
    expect(por.receberVencidas.botoes.map((b: any) => b.rotulo)).toEqual(["Dar baixa", "Cobrar"]);
    // Uma conta só: o botão abre direto o pagamento dela
    expect(por.pagarVencidas.botoes).toEqual([{ rotulo: "Dar baixa", href: "/financeiro/contas-pagar?card=VENCIDO&periodo=todos&conta=p1&painel=pagar" }]);
    expect(por.certificadoDigital).toMatchObject({ titulo: "Certificado digital vencido", botoes: [{ rotulo: "Atualizar certificado", href: "/financeiro/fiscal" }] });
    // Só o parado há mais de 7 dias
    expect(por.documentosParados).toMatchObject({ texto: expect.stringMatching(/^1 documento espera/), botoes: [{ rotulo: "Revisar documentos", href: "/financeiro/importacoes" }] });
    // A nota cancelada não conta
    expect(por.notasSemDespesa.texto).toMatch(/^2 notas de fornecedores/);
    expect(por.contratosVencendo.botoes).toEqual([{ rotulo: "Renovar contrato", href: "/contratos/e1-k" }]);
  });

  it("nota recusada pela prefeitura e fatura liberada sem NFS-e trazem o botão que corrige ou emite", async () => {
    await prisma.notaFiscal.create({ data: { id: "nf-1", empresaId: "e1", clienteId: "c-e1", origem: "OS", ambiente: "PRODUCAO", status: "REJEITADO", grupo: "g", valorServicos: 100, discriminacao: "Serviço", tomadorCpfCnpj: "11222333000181", tomadorNome: "Padaria" } });
    await prisma.medicao.create({ data: { id: "m-1", empresaId: "e1", clienteId: "c-e1", numero: "FAT-1", tokenPublico: "tk-1", status: "PC_RECEBIDO", valorTotal: 300, valorLiquido: 300 } });
    expect(await achar("notasComFalha")).toMatchObject({ tom: "atrasado", botoes: [{ rotulo: "Corrigir nota", href: "/financeiro/notas-fiscais?situacao=falha&periodo=todos" }] });
    expect(await achar("receitasSemNota")).toMatchObject({ texto: expect.stringMatching(/^1 fatura liberada ainda sem NFS-e/), botoes: [{ rotulo: "Emitir nota", href: "/financeiro/faturas/m-1" }] });
  });

  it("pedido de relatório que as palavras não acham: o modelo só escolhe entre os que a pessoa vê, e o uso é registrado", async () => {
    const { acharRelatorios } = await import("@/lib/ia/pedido-relatorio-server");
    const { contextoDaSessao } = await import("@/lib/ia/contexto-server");
    const responde = (text: string) => {
      const create = vi.fn(async () => ({ model: "m", stop_reason: "end_turn", usage: { input_tokens: 10, output_tokens: 2 }, content: [{ type: "text", text }] }));
      return { create, cliente: { beta: { messages: { create } } } as any };
    };
    const ctx = (await contextoDaSessao())!;
    const frase = "aquela tabela que o contador sempre quer ver";
    const bom = responde("dre");
    expect(await acharRelatorios(frase, ctx, bom.cliente)).toMatchObject([{ id: "dre" }]);
    expect(await acharRelatorios(frase, ctx, responde("relatorio-inventado").cliente)).toEqual([]);
    const usos = await prisma.iaUso.findMany({ where: { empresaId: "e1", origem: "relatorio" } });
    expect(usos).toHaveLength(2);
    // As palavras bastam: o modelo não é chamado
    const semUso = responde("dre");
    expect(await acharRelatorios("quem está devendo", ctx, semUso.cliente)).toMatchObject([{ id: "inadimplentes" }]);
    expect(semUso.create).not.toHaveBeenCalled();
  });

  it("técnico não recebe; quem só consulta recebe Ver; sem permissão do assunto, sem o alerta; módulo desligado: 403", async () => {
    entrar({ role: "TECNICO" });
    expect((await listar()).alertas).toEqual([]);
    entrar({ role: "OPERADOR", permissoes: montarPermissoes({ financeiro: ["visualizar"] }) });
    let as = (await listar()).alertas;
    expect(as.find((a) => a.id === "pagarVencidas").botoes[0].rotulo).toBe("Ver contas");
    expect(as.map((a) => a.id)).not.toEqual(expect.arrayContaining(["receberVencidas"]));
    entrar({ somenteLeitura: true });
    as = (await listar()).alertas;
    expect(as.flatMap((a) => a.botoes.map((b: any) => b.rotulo)).filter((r) => !/^Ver /.test(r))).toEqual([]);
    entrar({ empresaId: "e3" });
    expect((await listar()).status).toBe(403);
    expect(await dispensar({ id: "receberVencidas", assinatura: null })).toBe(403);
  });

  it("dispensar: só para a pessoa; não volta ao resolver parte; volta com conta nova", async () => {
    const a = await achar("receberVencidas");
    expect(await dispensar({ id: a.id, assinatura: a.assinatura })).toBe(200);
    expect((await achar("receberVencidas")).dispensado).toBe(true);
    entrar({ id: "u3" });
    expect((await achar("receberVencidas")).dispensado).toBe(false);
    entrar();
    await prisma.contaReceber.update({ where: { id: "e1-r1" }, data: { status: "RECEBIDO", valorRecebido: 100 } });
    expect((await achar("receberVencidas")).dispensado).toBe(true);
    await receber("e1-r3", -1);
    expect((await achar("receberVencidas")).dispensado).toBe(false);
    // Mostrar de novo tira o guardado; corpo estranho é recusado
    const b = await achar("receberVencidas");
    await dispensar({ id: b.id, assinatura: b.assinatura });
    await dispensar({ id: b.id, assinatura: null });
    expect((await achar("receberVencidas")).dispensado).toBe(false);
    expect(await dispensar({ id: "outro", assinatura: "1:a" })).toBe(400);
  });

  it("conta de folha não entra no número nem no botão de quem não tem a permissão Folha", async () => {
    await pagar("p-folha", { descricao: "Salário", categoriaId: "cat-folha" });
    const folha = await prisma.categoriaFinanceira.findUnique({ where: { id: "cat-folha" } });
    const { idsCategoriasFolha } = await import("@/lib/financeiro/sigilo-folha");
    expect(idsCategoriasFolha([folha])).toEqual(["cat-folha"]);
    entrar({ role: "OPERADOR", permissoes: montarPermissoes({ financeiro: ["visualizar", "fluxoCaixa"] }) });
    const a = await achar("pagarVencidas");
    expect(a.texto).toMatch(/^1 conta a pagar vencida,/);
    expect(JSON.stringify(a)).not.toContain("p-folha");
    entrar();
    expect((await achar("pagarVencidas")).texto).toMatch(/^2 contas/);
  });
});
