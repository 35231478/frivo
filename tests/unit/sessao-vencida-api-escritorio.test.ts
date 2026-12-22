/**
 * App do gestor, sessão vencida (tests/robo/app-gestor-fluxos.mjs › sessao-vencida): o fetch da tela seguia o 307 da
 * API até o POST /login e recebia HTML 200. O formulário de cliente achava que tinha salvo, ia para a lista, caía no
 * login, e o que a pessoa digitou no celular se perdia sem aviso. A API do escritório agora responde 401 em JSON (o
 * formulário mostra o aviso e fica com os dados); a navegação do navegador continua indo para o login.
 */
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { MSG_SESSAO_EXPIRADA_API, MSG_SESSAO_EXPIRADA_ESCRITORIO, semSessao } from "@/lib/acesso/sem-sessao";

process.env.AUTH_SECRET = "segredo-de-teste-sessao-vencida-api-0123456789abc";
process.env.AUTH_URL = "http://localhost/api/auth";

async function portao(caminho: string, init: { method?: string; accept?: string } = {}) {
  const { default: middleware } = await import("@/middleware");
  const req = new NextRequest(`http://localhost${caminho}`, { method: init.method ?? "GET", headers: init.accept ? { accept: init.accept } : {} });
  return (await (middleware as any)(req, {})) as Response;
}

describe("regra pura: pedido sem sessão", () => {
  it("API do escritório chamada pela tela: 401 com o aviso de que nada foi salvo", () => {
    expect(semSessao("/api/clientes", { metodo: "POST", aceita: "*/*" })).toEqual({ tipo: "api", mensagem: MSG_SESSAO_EXPIRADA_ESCRITORIO });
    expect(semSessao("/api/clientes/c1", { metodo: "PUT", aceita: "application/json" })).toEqual({ tipo: "api", mensagem: MSG_SESSAO_EXPIRADA_ESCRITORIO });
    expect(semSessao("/api/ordens-servico", { metodo: "GET", aceita: "*/*" })).toEqual({ tipo: "api", mensagem: MSG_SESSAO_EXPIRADA_ESCRITORIO });
  });

  it("navegação do navegador (GET pedindo HTML, um link de PDF) continua indo para o login", () => {
    expect(semSessao("/api/orcamentos/o1/pdf", { metodo: "GET", aceita: "text/html,application/xhtml+xml" })).toEqual({ tipo: "login", motivo: null });
    expect(semSessao("/clientes", { metodo: "GET", aceita: "text/html" })).toEqual({ tipo: "login", motivo: null });
  });

  it("o app do técnico não muda", () => {
    expect(semSessao("/api/tecnico/sync", { metodo: "POST", aceita: "*/*" })).toEqual({ tipo: "api" });
    expect(semSessao("/tecnico", { metodo: "GET", aceita: "text/html" })).toEqual({ tipo: "login", motivo: "expirou" });
  });
});

describe("o portão do middleware sem sessão", () => {
  it("POST de formulário do escritório: 401 em JSON, sem ir para o login", async () => {
    const r = await portao("/api/clientes", { method: "POST", accept: "*/*" });
    expect(r.status).toBe(401);
    expect(r.headers.get("location")).toBeNull();
    expect(await r.json()).toEqual({ erro: MSG_SESSAO_EXPIRADA_ESCRITORIO });
  });

  it("o app do técnico continua com o aviso dele", async () => {
    const r = await portao("/api/tecnico/meu-dia", { accept: "*/*" });
    expect(r.status).toBe(401);
    expect(await r.json()).toEqual({ erro: MSG_SESSAO_EXPIRADA_API });
  });

  it("página do escritório: o login, voltando para ela", async () => {
    const r = await portao("/clientes/novo", { accept: "text/html" });
    expect(r.status).toBe(307);
    expect(r.headers.get("location")).toBe("http://localhost/login?callbackUrl=%2Fclientes%2Fnovo");
  });
});
