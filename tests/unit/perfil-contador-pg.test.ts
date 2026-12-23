/**
 * Acesso e contador, PR 3 — o perfil Contador em PostgreSQL real, com o Auth.js real.
 *
 * O cenário: a pessoa está logada com um perfil comum; o administrador troca o perfil dela para o tipo Contador. O
 * cookie dela não tem a marca de somente leitura, e o middleware só lê o cookie: se ele continuasse valendo, ela
 * gravaria. Por isso a sessão acaba na requisição seguinte (o login seguinte já traz a marca). E quem entra como
 * contador recebe a marca e as permissões limitadas ao perfil pronto, mesmo com mais marcas ligadas na matriz.
 * Multiempresa: o perfil de outra empresa não muda nada.
 * Pula sem PG_TESTE_URL.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { decode, encode } from "next-auth/jwt";
import { PRESETS, montarPermissoes } from "@/lib/permissoes";
import { linhaDaSessao } from "./helpers/cookie-da-resposta";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_contador_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const SEGREDO = "segredo-de-teste-contador-pg-com-32-caracteres!";
const COOKIE = "authjs.session-token";
const FINANCEIRO = montarPermissoes({ financeiro: ["visualizar", "contasReceber", "fluxoCaixa", "fiscal"] });
const COM_MAIS = montarPermissoes({ financeiro: ["visualizar", "contasReceber", "fluxoCaixa", "fiscal", "perdas"], ordens: ["visualizar"], clientes: ["visualizar"] });

describe.skipIf(!URL_PG)("perfil Contador (PostgreSQL real + Auth.js real)", () => {
  let prisma: any;
  let handlers: typeof import("@/lib/auth").handlers;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.AUTH_SECRET = SEGREDO;
    process.env.AUTH_URL = "http://localhost/api/auth";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    ({ handlers } = await import("@/lib/auth"));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total (fictícia)", cnpj: "12.345.678/0001-90", email: "c@climatotal.exemplo" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "o@outra.exemplo" },
    ] });
    await prisma.perfilAcesso.createMany({ data: [
      { id: "pFin", empresaId: "e1", nome: "Financeiro", tipo: "FINANCEIRO", cor: "#8B5CF6", permissoes: FINANCEIRO },
      { id: "pCont", empresaId: "e1", nome: "Contador", tipo: "CONTADOR", cor: "#8B5CF6", permissoes: COM_MAIS },
      { id: "pOutra", empresaId: "e2", nome: "Contador", tipo: "CONTADOR", cor: "#8B5CF6", permissoes: PRESETS.CONTADOR },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uF", empresaId: "e1", nome: "Fátima", email: "fatima@climatotal.exemplo", senha: "x", role: "OPERADOR", perfilAcessoId: "pFin" },
      { id: "uC", empresaId: "e1", nome: "Renata", email: "renata@contabil.exemplo", senha: "x", role: "OPERADOR", perfilAcessoId: "pCont" },
    ] });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  const cookieDe = async (id: string, email: string, extra: Record<string, unknown> = {}) => `${COOKIE}=${await encode({
    salt: COOKIE, secret: SEGREDO,
    token: { sub: id, id, name: id, email, empresaId: "e1", role: "OPERADOR", permissoes: FINANCEIRO, ...extra },
  })}`;

  async function lerSessao(cookie: string) {
    const res = await handlers.GET(new NextRequest("http://localhost/api/auth/session", { headers: { cookie } }));
    const valor = linhaDaSessao(res, COOKIE).slice(COOKIE.length + 1).split(";")[0] || undefined;
    return { sessao: await res.json(), token: valor ? ((await decode({ salt: COOKIE, secret: SEGREDO, token: valor })) as any) : null };
  }

  it("quem entra como contador tem a marca e só as permissões do perfil pronto (as marcas a mais não valem)", async () => {
    const { sessao, token } = await lerSessao(await cookieDe("uC", "renata@contabil.exemplo", { somenteLeitura: true }));
    expect(sessao.user.somenteLeitura).toBe(true);
    expect(sessao.user.permissoes.financeiro.perdas).toBe(false);
    expect(sessao.user.permissoes.ordens?.visualizar ?? false).toBe(false);
    expect(sessao.user.permissoes.clientes?.visualizar ?? false).toBe(false);
    expect(sessao.user.permissoes.financeiro.fiscal).toBe(true);
    // o cookie regravado (o que o middleware lê) também
    expect(token?.permissoes?.ordens?.visualizar ?? false).toBe(false);
  });

  it("o perfil de quem está logado vira Contador: o cookie sem a marca não vale mais (a sessão acaba)", async () => {
    const cookie = await cookieDe("uF", "fatima@climatotal.exemplo");
    const antes = await lerSessao(cookie);
    expect(antes.sessao?.user?.id).toBe("uF");
    expect(antes.sessao.user.somenteLeitura ?? false).toBe(false);

    await prisma.perfilAcesso.update({ where: { id: "pFin" }, data: { tipo: "CONTADOR" } });
    const depois = await lerSessao(cookie);
    expect(depois.sessao?.user ?? null).toBeNull();

    // entrando de novo (com a marca), a sessão vale
    const novo = await lerSessao(await cookieDe("uF", "fatima@climatotal.exemplo", { somenteLeitura: true }));
    expect(novo.sessao.user.somenteLeitura).toBe(true);
    await prisma.perfilAcesso.update({ where: { id: "pFin" }, data: { tipo: "FINANCEIRO" } });
  });

  it("o perfil volta a ser comum: a marca sai e o cookie é regravado sem ela", async () => {
    const { sessao, token } = await lerSessao(await cookieDe("uF", "fatima@climatotal.exemplo", { somenteLeitura: true }));
    expect(sessao.user.somenteLeitura ?? false).toBe(false);
    expect(token?.somenteLeitura ?? false).toBe(false);
  });

  it("multiempresa: o perfil Contador de outra empresa não muda o acesso de ninguém aqui", async () => {
    await prisma.perfilAcesso.update({ where: { id: "pOutra" }, data: { permissoes: COM_MAIS } });
    const { sessao } = await lerSessao(await cookieDe("uF", "fatima@climatotal.exemplo"));
    expect(sessao.user.empresaId).toBe("e1");
    expect(sessao.user.somenteLeitura ?? false).toBe(false);
  });
});
