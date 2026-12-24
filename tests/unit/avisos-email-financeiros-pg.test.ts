/**
 * Os dois avisos por e-mail que faltavam (lacunas do Conta Azul, 22/12, linha 131): resumo financeiro do dia e nota
 * fiscal rejeitada. Vêm desligados (só recebe quem ligar); os avisos de antes continuam ligados sem escolha gravada.
 *  - regra: padrão por tipo; quem vê os avisos novos em Meu perfil; o corpo do resumo só com o que a pessoa alcança;
 *  - PostgreSQL real (o envio do e-mail é simulado, nada sai da máquina): o resumo vai só a quem ligou, pelo filtro das
 *    listas, só com a empresa de cada pessoa; dia sem nada = sem e-mail; a nota rejeitada avisa quem a enviou (pela
 *    consulta do emissor), não quem desligou nem quem perdeu a permissão Fiscal; a rota do cron exige o segredo.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/avisos-email-financeiros-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes } from "@/lib/permissoes";
import { DEF_TIPOS_EMAIL, emailLigado, tiposEmailDoUsuario } from "@/lib/notificacoes-email/tipos";

const enviados = vi.hoisted(() => ({ lista: [] as { para: string; assunto: string; html: string; empresaId: string }[] }));
vi.mock("@/lib/email", async (orig) => ({
  ...(await orig<typeof import("@/lib/email")>()),
  baseUrl: () => "https://app.exemplo",
  enviarEmailInterno: vi.fn(async (empresaId: string, para: string, assunto: string, html: string) => { enviados.lista.push({ empresaId, para, assunto, html }); return { ok: true }; }),
}));
vi.setConfig({ testTimeout: 60_000 });

const AGORA = new Date("2026-12-22T15:00:00.000Z");

describe("avisos novos: regra", () => {
  it("os novos vêm desligados; os de antes seguem ligados sem escolha gravada", () => {
    expect(emailLigado({}, "RESUMO_FINANCEIRO")).toBe(false);
    expect(emailLigado({}, "NFSE_REJEITADA")).toBe(false);
    expect(emailLigado({ RESUMO_FINANCEIRO: true }, "RESUMO_FINANCEIRO")).toBe(true);
    expect(emailLigado({}, "ORCAMENTO_RESPOSTA")).toBe(true);
    expect(DEF_TIPOS_EMAIL.filter((t) => t.padrao === false).map((t) => t.id)).toEqual(["RESUMO_FINANCEIRO", "NFSE_REJEITADA"]);
  });

  it("Meu perfil oferece os novos só a quem tem o financeiro (resumo) ou o fiscal (nota rejeitada)", () => {
    const ids = (p: ReturnType<typeof montarPermissoes>) => tiposEmailDoUsuario(p, "OPERADOR", new Set()).map((t) => t.id).filter((t) => t === "RESUMO_FINANCEIRO" || t === "NFSE_REJEITADA");
    expect(ids(montarPermissoes({ financeiro: ["visualizar", "fiscal"] }))).toEqual(["RESUMO_FINANCEIRO", "NFSE_REJEITADA"]);
    expect(ids(montarPermissoes({ financeiro: ["contasReceber"] }))).toEqual(["RESUMO_FINANCEIRO"]);
    expect(ids(montarPermissoes({ ordens: ["visualizar"] }))).toEqual([]);
  });

  it("o corpo do resumo: só o que a pessoa alcança, com o link da lista; nada = sem e-mail", async () => {
    const { corpoResumoDoDia } = await import("@/lib/notificacoes-email/avisos-financeiros-server");
    const r = { pagar: { hoje: { q: 1, v: 500 }, vencidas: { q: 0, v: 0 } }, receber: { hoje: { q: 0, v: 0 }, vencidas: { q: 2, v: 1250.5 } } };
    const so = corpoResumoDoDia(r, { pagar: true, receber: false }, "https://app.exemplo", AGORA)!;
    expect(so).toContain("A pagar hoje");
    expect(so).toContain("https://app.exemplo/financeiro/contas-pagar?card=VENCE_HOJE");
    expect(so).not.toContain("A receber");
    const tudo = corpoResumoDoDia(r, { pagar: true, receber: true }, "", AGORA)!;
    expect(tudo).toContain("A receber vencidas");
    expect(tudo).toContain("1.250,50");
    expect(corpoResumoDoDia({ ...r, pagar: { hoje: { q: 0, v: 0 }, vencidas: { q: 0, v: 0 } } }, { pagar: true, receber: false }, "", AGORA)).toBeNull();
  });
});

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_avisos_fin_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

describe.skipIf(!URL_PG)("avisos novos (PostgreSQL real)", () => {
  let prisma: any;
  const dia = (d: string) => new Date(`${d}T12:00:00.000Z`);
  const ligar = (usuarioId: string, valor: Record<string, boolean>) =>
    prisma.preferenciaUsuario.create({ data: { usuarioId, chave: "email:tipos", valor } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    vi.resetModules();
    ({ prisma } = await import("@/lib/prisma"));
    const { CHAVE_PREFERENCIA_EMAIL } = await import("@/lib/notificacoes-email/tipos");
    expect(CHAVE_PREFERENCIA_EMAIL).toBe("email:tipos");
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Exemplo", cnpj: "12345678000190", email: "e1@x.test" },
      { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "e2@x.test" },
    ] });
    await prisma.perfilAcesso.createMany({ data: [
      { id: "pPagar", empresaId: "e1", nome: "Só a pagar", permissoes: montarPermissoes({ financeiro: ["visualizar"] }) },
      { id: "pOrdens", empresaId: "e1", nome: "Campo", permissoes: montarPermissoes({ ordens: ["visualizar"] }) },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uAdm", empresaId: "e1", nome: "Ana", email: "ana@x.test", senha: "x", role: "ADMIN" },
      { id: "uPag", empresaId: "e1", nome: "Bia", email: "bia@x.test", senha: "x", role: "OPERADOR", perfilAcessoId: "pPagar" },
      { id: "uCampo", empresaId: "e1", nome: "Caio", email: "caio@x.test", senha: "x", role: "OPERADOR", perfilAcessoId: "pOrdens" },
      { id: "uDesl", empresaId: "e1", nome: "Dani", email: "dani@x.test", senha: "x", role: "ADMIN" },
      { id: "uOutra", empresaId: "e2", nome: "Edu", email: "edu@x.test", senha: "x", role: "ADMIN" },
    ] });
    await ligar("uAdm", { RESUMO_FINANCEIRO: true, NFSE_REJEITADA: true });
    await ligar("uPag", { RESUMO_FINANCEIRO: true });
    await ligar("uCampo", { RESUMO_FINANCEIRO: true });
    await ligar("uDesl", { ORCAMENTO_RESPOSTA: false });
    await ligar("uOutra", { RESUMO_FINANCEIRO: true });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hospital Exemplo", cpfCnpj: "11111111000111" },
      { id: "c2", empresaId: "e2", nome: "Cliente da outra", cpfCnpj: "22222222000122" },
    ] });
    let n = 0;
    const receber = (empresaId: string, clienteId: string, valor: number, venc: string, status: string) => prisma.contaReceber.create({ data: {
      empresaId, clienteId, numero: `CR-${++n}`, descricao: "Serviço", valor, status, dataCompetencia: dia(venc), dataVencimento: dia(venc),
    } });
    const pagar = (empresaId: string, valor: number, venc: string, status: string) => prisma.contaPagar.create({ data: {
      empresaId, numero: `CP-${++n}`, fornecedor: "Fornecedor Fictício", descricao: "Despesa", valorTotal: valor, saldoRestante: valor, status,
      dataCompetencia: dia(venc), dataVencimento: dia(venc),
    } });
    await receber("e1", "c1", 1200, "2026-12-22", "A_RECEBER");
    await receber("e1", "c1", 800, "2026-12-10", "ATRASADO");
    await pagar("e1", 450, "2026-12-22", "PENDENTE");
    await pagar("e1", 300, "2026-12-15", "VENCIDO");
    await receber("e2", "c2", 9999, "2026-12-22", "A_RECEBER");
  }, 180_000);
  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });
  beforeEach(() => { enviados.lista = []; });

  it("os números do dia pelo filtro das listas, só da empresa", async () => {
    const { resumoDoDia } = await import("@/lib/notificacoes-email/avisos-financeiros-server");
    expect(await resumoDoDia("e1", AGORA)).toEqual({
      pagar: { hoje: { q: 1, v: 450 }, vencidas: { q: 1, v: 300 } },
      receber: { hoje: { q: 1, v: 1200 }, vencidas: { q: 1, v: 800 } },
    });
  });

  it("o resumo vai só a quem ligou e tem o financeiro; cada um vê o que o perfil alcança; outra empresa com os números dela", async () => {
    const { enviarResumosFinanceiros } = await import("@/lib/notificacoes-email/avisos-financeiros-server");
    const r = await enviarResumosFinanceiros(AGORA);
    expect(r).toEqual({ empresas: 2, enviados: 3 });
    const por = Object.fromEntries(enviados.lista.map((e) => [e.para, e]));
    expect(Object.keys(por).sort()).toEqual(["ana@x.test", "bia@x.test", "edu@x.test"]);
    expect(por["ana@x.test"].html).toContain("A receber hoje");
    expect(por["ana@x.test"].html).toContain("A pagar vencidas");
    // Bia só vê contas a pagar
    expect(por["bia@x.test"].html).toContain("A pagar hoje");
    expect(por["bia@x.test"].html).not.toContain("A receber");
    // A outra empresa: só a conta dela, com o remetente da empresa dela
    expect(por["edu@x.test"].empresaId).toBe("e2");
    expect(por["edu@x.test"].html).toContain("9.999,00");
    expect(por["edu@x.test"].html).not.toContain("A pagar");
    expect(por["ana@x.test"].assunto).toBe("Resumo financeiro do dia");
  });

  it("nota rejeitada: avisa quem enviou, se ligou; quem não ligou ou perdeu o Fiscal não recebe", async () => {
    const nota = (id: string) => ({ id, empresaId: "e1", clienteId: "c1", origem: "MEDICAO", ambiente: "HOMOLOGACAO", status: "PROCESSANDO", grupo: "g",
      valorServicos: 1200, discriminacao: "Serviço", tomadorCpfCnpj: "11111111000111", tomadorNome: "Hospital Exemplo", plugnotasId: `pn-${id}` });
    await prisma.notaFiscal.createMany({ data: [nota("n1"), nota("n2"), nota("n3")] });
    await prisma.notaFiscalEvento.createMany({ data: [
      { notaId: "n1", tipo: "ENVIO", usuarioId: "uAdm", status: "PROCESSANDO", mensagem: "Enviada" },
      { notaId: "n2", tipo: "ENVIO", usuarioId: "uDesl", status: "PROCESSANDO", mensagem: "Enviada" },
      { notaId: "n3", tipo: "ENVIO", usuarioId: "uCampo", status: "PROCESSANDO", mensagem: "Enviada" },
    ] });
    await prisma.preferenciaUsuario.update({ where: { usuarioId_chave: { usuarioId: "uCampo", chave: "email:tipos" } }, data: { valor: { NFSE_REJEITADA: true } } });
    const { aplicarSituacao } = await import("@/lib/nfse/emissao-server");
    for (const id of ["n1", "n2", "n3"]) {
      const n = await prisma.notaFiscal.findUnique({ where: { id } });
      await aplicarSituacao(n, { status: "REJEITADO", mensagem: "E-SP 105: código de serviço não permitido" } as any, null);
    }
    expect(enviados.lista.map((e) => [e.para, e.assunto])).toEqual([["ana@x.test", "NFS-e rejeitada: Hospital Exemplo"]]);
    expect(enviados.lista[0].html).toContain("E-SP 105: código de serviço não permitido");
    expect(enviados.lista[0].html).toContain("https://app.exemplo/financeiro/notas-fiscais?situacao=falha");
    // Só na mudança: a mesma rejeição de novo não manda outro e-mail
    const n1 = await prisma.notaFiscal.findUnique({ where: { id: "n1" } });
    await aplicarSituacao(n1, { status: "REJEITADO", mensagem: "E-SP 105" } as any, null);
    expect(enviados.lista).toHaveLength(1);
  });

  it("a rota do cron exige o segredo", async () => {
    const { GET } = await import("@/app/api/cron/resumo-financeiro/route");
    process.env.CRON_SECRET = "segredo-de-teste";
    expect((await GET(new NextRequest("http://localhost/api/cron/resumo-financeiro"))).status).toBe(401);
    expect((await GET(new NextRequest("http://localhost/api/cron/resumo-financeiro", { headers: { authorization: "Bearer outro" } }))).status).toBe(401);
    const ok = await GET(new NextRequest("http://localhost/api/cron/resumo-financeiro", { headers: { authorization: "Bearer segredo-de-teste" } }));
    expect(ok.status).toBe(200);
  });
});
