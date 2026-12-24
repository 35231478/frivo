/**
 * VARREDURA DE PERMISSÃO — assinatura dos planos pelo link público (PMOC do contrato), com a rota de verdade e PostgreSQL:
 * link inventado ou vencido não assina; assina uma vez só; só os planos do contrato do link são gravados; e a empresa B
 * não gera nem alcança o link da A.
 */
import { existsSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { URL_PG } from "../util/modulos-pg";
import { bancoComDuasEmpresas, daEmpresa, entrar, pedir } from "../util/varredura-pg";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const ASSINATURA = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const a = (m: string) => daEmpresa("a", m), b = (m: string) => daEmpresa("b", m);
const banco = bancoComDuasEmpresas("teste_varr_pmoc_ass");
const ROTA = "publico/pmoc-assinatura/[token]";
const chegou = existsSync(path.resolve(__dirname, "../../lib/pmoc-assinatura-server.ts"));
const LIB = "@/lib/pmoc-assinatura-server";
const assinar = (token: string, versao: string) => pedir(ROTA, "POST", { params: { token }, corpo: { nome: "Cliente de Teste", cpf: "529.982.247-25", assinaturaUrl: ASSINATURA, versao } });

describe.skipIf(!URL_PG || !chegou)("varredura: assinatura do PMOC pelo link", () => {
  let token = "";
  beforeAll(async () => {
    await banco.subir();
    // As assinaturas do cadastro de teste saem: aqui o pedido nasce pela função de verdade
    await banco.prisma.pmocAssinaturaPlano.deleteMany({});
    await banco.prisma.pmocAssinatura.deleteMany({});
    const dia = (d: string) => new Date(`${d}T00:00:00.000Z`);
    for (const e of [a, b]) {
      const c = await banco.prisma.contrato.update({ where: { id: e("Contrato") }, data: { status: "ATIVO" }, select: { clienteId: true } });
      await banco.prisma.pmoc.update({ where: { id: e("Pmoc") }, data: { status: "PUBLICADO", ativo: true, contratoId: e("Contrato"), clienteId: c.clienteId, dataInicio: dia("2026-06-01"), dataExpiracao: dia("2027-05-31") } });
    }
    const { pedirAssinatura } = await import(/* @vite-ignore */ LIB);
    ({ token } = await pedirAssinatura(a("Empresa"), a("Contrato"), a("Usuario")));
  }, 180_000);
  afterAll(() => banco.descer());
  const versaoDe = async (t: string) => (await (await import(/* @vite-ignore */ LIB)).pedidoPeloToken(t))?.versao ?? "";
  const gravados = async () => (await banco.prisma.pmocAssinaturaPlano.findMany({ select: { pmocId: true } })).map((x: { pmocId: string }) => x.pmocId);

  it("a empresa B não gera o link do contrato da A", async () => {
    entrar(sessao, "b", "administrador");
    const r = await pedir("pmocs/do-contrato/assinatura", "POST", { corpo: { contratoId: a("Contrato") } });
    expect(r.status).toBe(404);
    expect(r.texto).not.toContain(token);
  });
  it("link inventado: indisponível; link vencido: recusa; nada é gravado", async () => {
    sessao.atual = null;
    expect((await assinar("x".repeat(32), "")).status).toBe(404);
    const versao = await versaoDe(token);
    const pedido = await banco.prisma.pmocAssinatura.findUnique({ where: { token } });
    await banco.prisma.pmocAssinatura.update({ where: { token }, data: { enviadoEm: new Date(Date.now() - 200 * 86_400_000) } });
    expect((await assinar(token, versao)).status).toBe(410);
    await banco.prisma.pmocAssinatura.update({ where: { token }, data: { enviadoEm: pedido.enviadoEm } });
    expect(await gravados()).toEqual([]);
  });
  it("plano mudado depois de a página abrir: recusa", async () => {
    const mudou = await assinar(token, "outra");
    expect([mudou.status, JSON.parse(mudou.texto).planosMudaram]).toEqual([409, true]);
    expect(await gravados()).toEqual([]);
  });
  it("assina uma vez, só os planos do contrato do link", async () => {
    const versao = await versaoDe(token);
    const r = await assinar(token, versao);
    expect(r.status, r.texto).toBe(200);
    const segunda = await assinar(token, versao);
    expect([segunda.status, JSON.parse(segunda.texto).jaRespondido]).toEqual([409, true]);
    const ids = await gravados();
    expect(ids).toContain(a("Pmoc"));
    expect(ids).not.toContain(b("Pmoc"));
    expect(new Set(ids).size).toBe(ids.length);
  });
});
