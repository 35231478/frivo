import { describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";
import { encode } from "next-auth/jwt";
import { COOKIE_DA_SESSAO, cookieGravado, tokenDoCookie } from "../util/cookie-sessao";
import { pedacosDaSessao } from "@/lib/acesso/cookie-sessao";
import { regravarSessaoAtual } from "@/lib/acesso/sessao-cookie";

const SEGREDO = "segredo-de-teste-com-mais-de-32-caracteres";
vi.stubEnv("AUTH_SECRET", SEGREDO);

/** Um token como o do administrador, com muitas permissões: passa dos 4 KB de um cookie */
const muitas = Object.fromEntries(Array.from({ length: 220 }, (_, i) => [`acao${i}`, true]));

describe("cookie da sessão acima de 4 KB", () => {
  it("trocar a senha regrava em pedaços que o navegador aceita; o pedaço velho e o nome base são apagados", async () => {
    const token = await encode({ salt: COOKIE_DA_SESSAO, secret: SEGREDO, token: { id: "u1", fs: "velha", permissoes: { x: muitas } } });
    const pedacos = pedacosDaSessao(COOKIE_DA_SESSAO, token);
    expect(pedacos.length).toBeGreaterThan(1);
    const cookie = [...pedacos, { nome: `${COOKIE_DA_SESSAO}.9`, valor: "" }].map((p) => `${p.nome}=${p.valor}`).join("; ");
    const res = NextResponse.json({});
    expect(await regravarSessaoAtual(new NextRequest("http://localhost/x", { headers: { cookie } }), res, (t) => ({ ...t, fs: "nova" }))).toBe(true);
    for (const linha of res.headers.getSetCookie()) expect(linha.split(";")[0].length).toBeLessThan(4096);
    expect(await tokenDoCookie(cookieGravado(res).cookie, SEGREDO)).toMatchObject({ id: "u1", fs: "nova" });
    const apagados = res.headers.getSetCookie().filter((l) => /^[^=]+=;/.test(l)).map((l) => l.split("=")[0]);
    expect(apagados.sort()).toEqual([COOKIE_DA_SESSAO, `${COOKIE_DA_SESSAO}.9`]);
  });

  it("até o limite, um cookie só", () => {
    expect(pedacosDaSessao("n", "a".repeat(3936))).toHaveLength(1);
    expect(pedacosDaSessao("n", "a".repeat(3937)).map((p) => [p.nome, p.valor.length])).toEqual([["n.0", 3936], ["n.1", 1]]);
  });
});
