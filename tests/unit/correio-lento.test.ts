/**
 * O provedor de e-mail lento, fora do ar ou no limite (lib/email-provedor), com a biblioteca de verdade do Resend contra
 * um servidor local. Nada sai para fora. O prazo é encurtado só no relógio do teste (AbortSignal.timeout).
 */
import http from "node:http";
import { readdirSync, readFileSync, statSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { mandarPeloProvedor as Mandar } from "@/lib/email-provedor";

type Resposta = "nada" | { status: number; corpo: unknown; espera?: string };
let respostas: Resposta[] = [];
const chaves: string[] = [];
const servidor = http.createServer((req, res) => {
  chaves.push(String(req.headers["idempotency-key"]));
  const r = respostas.shift() ?? { status: 200, corpo: { id: "ok" } };
  if (r === "nada") return; // aceitou a conexão e não respondeu
  res.writeHead(r.status, { "Content-Type": "application/json", ...(r.espera ? { "retry-after": r.espera } : {}) }).end(typeof r.corpo === "string" ? r.corpo : JSON.stringify(r.corpo));
});
let mandar: typeof Mandar;
const MSG = { from: "Empresa <a@exemplo.test>", to: "b@exemplo.test", subject: "Teste", html: "<p>x</p>" };
const erro = (status: number, name: string) => ({ status, corpo: { statusCode: status, name, message: "english text" } });
const real = AbortSignal.timeout.bind(AbortSignal);
const prazos: number[] = [];

beforeAll(async () => {
  await new Promise<void>((r) => servidor.listen(0, "127.0.0.1", () => r()));
  // O endereço é lido quando a biblioteca carrega: por isso a importação vem depois
  vi.stubEnv("RESEND_BASE_URL", `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`);
  vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => { prazos.push(ms); return real(150); });
  mandar = (await import("@/lib/email-provedor")).mandarPeloProvedor;
});
afterAll(async () => { vi.restoreAllMocks(); vi.unstubAllEnvs(); servidor.closeAllConnections(); await new Promise((r) => servidor.close(r)); });
beforeEach(() => { respostas = []; chaves.length = 0; prazos.length = 0; });

describe("correio lento ou fora do ar", () => {
  it("sem resposta: encerra no prazo, tenta mais uma vez com a mesma chave e o e-mail sai uma vez", async () => {
    respostas = ["nada"];
    expect(await mandar("re_ficticia", MSG)).toEqual({ ok: true, id: "ok" });
    expect(chaves).toHaveLength(2);
    expect(chaves[0]).toBe(chaves[1]);
    expect(chaves[0]).not.toBe("undefined");
  });

  it("fora do ar nas duas vezes: a frase é em português e diz o que fazer", async () => {
    for (const r of ["nada", erro(500, "internal_server_error"), { status: 502, corpo: "<html>" }] as Resposta[]) {
      respostas = [r, r];
      expect(await mandar("re_ficticia", MSG)).toEqual({ ok: false, erro: "O serviço de e-mail está fora do ar ou lento. Tente de novo em alguns minutos." });
    }
  });

  it("limite por segundo: espera e manda, com a mesma chave", async () => {
    respostas = [erro(429, "rate_limit_exceeded")];
    expect(await mandar("re_ficticia", MSG, "cr:1")).toEqual({ ok: true, id: "ok" });
    expect(chaves).toEqual(["cr:1", "cr:1"]);
  });

  it("limite por segundo recusado várias vezes: respeita a espera pedida e manda uma vez só", async () => {
    const pedido = { ...erro(429, "rate_limit_exceeded"), espera: "0.05" };
    respostas = [pedido, pedido, pedido, pedido, pedido];
    const inicio = Date.now();
    expect(await mandar("re_ficticia", MSG, "cr:2")).toEqual({ ok: true, id: "ok" });
    expect(chaves).toEqual(Array(6).fill("cr:2"));
    expect(Date.now() - inicio).toBeLessThan(5_000); // com a espera fixa de 1,2 s seriam 6 s
  });

  it("espera pedida longa demais: desiste e diz o que houve, sem segurar a rotina", async () => {
    respostas = [{ ...erro(429, "rate_limit_exceeded"), espera: "60" }];
    const inicio = Date.now();
    expect(await mandar("re_ficticia", MSG)).toEqual({ ok: false, erro: "Muitos e-mails ao mesmo tempo. Tente de novo em alguns minutos." });
    expect(Date.now() - inicio).toBeLessThan(2_000);
  });

  it("credencial recusada: não insiste e diz onde conferir", async () => {
    respostas = [erro(403, "invalid_api_key")];
    const r = await mandar("re_ficticia", MSG);
    expect(r).toEqual({ ok: false, erro: "Credencial do e-mail recusada. Confira a chave em Configurações › E-mail." });
    expect(chaves).toHaveLength(1);
  });

  it("dois envios diferentes não levam a mesma chave", async () => {
    await mandar("re_ficticia", MSG); await mandar("re_ficticia", MSG);
    expect(new Set(chaves).size).toBe(2);
  });

  it("a mensagem com anexo tem mais tempo", async () => {
    await mandar("re_ficticia", MSG); await mandar("re_ficticia", { ...MSG, attachments: [{ filename: "a.pdf", content: Buffer.from("a") }] });
    expect(prazos).toEqual([12_000, 30_000]);
  });

  it("ninguém manda por fora: só lib/email-provedor chama o envio da biblioteca", () => {
    const andar = (d: string): string[] => readdirSync(d).flatMap((n) => { const p = `${d}/${n}`; return statSync(p).isDirectory() ? andar(p) : /\.tsx?$/.test(n) ? [p] : []; });
    const quem = [...andar("lib"), ...andar("app")].filter((p) => /\.emails\s*\.send\(/.test(readFileSync(p, "utf8")));
    expect(quem).toEqual(["lib/email-provedor.ts"]);
  });
});
