/**
 * Robô de varredura: o monitor da aba (tests/robo/checagens.mjs) com uma página de mentira. O navegador só escreve
 * "Failed to load resource": o achado precisa dizer qual pedido falhou, e a própria tela que não existe não conta duas vezes.
 */
import { EventEmitter } from "node:events";
import { describe, expect, it } from "vitest";
import { monitorar } from "../robo/checagens.mjs";
import { excecaoDe } from "../robo/excecoes.mjs";

const BASE = "http://localhost:3410";
const FALHA = (s: string) => `Failed to load resource: the server responded with a status of ${s}`;

function aba() {
  const page = new EventEmitter();
  const monitor = monitorar(page as never, BASE);
  const erro = (texto: string, url = "") => page.emit("console", { type: () => "error", text: () => texto, location: () => ({ url }) });
  const pedido = (url: string, tipo: string) => page.emit("request", { url: () => url, resourceType: () => tipo });
  return { monitor, erro, pedido };
}

describe("robô: erro de rede no console", () => {
  it("leva o caminho do pedido, sem os parâmetros", () => {
    const a = aba();
    a.erro(FALHA("403 (Forbidden)"), `${BASE}/api/contador/fechamento?mes=2026-11`);
    expect(a.monitor.colher()).toEqual([{ tipo: "erro-console", detalhe: `${FALHA("403 (Forbidden)")} [/api/contador/fechamento]` }]);
  });

  it("a própria tela que responde 404 não vira erro de console; um pedido dela, sim", () => {
    const a = aba();
    a.pedido(`${BASE}/configuracoes/assinatura`, "document");
    a.pedido(`${BASE}/api/x`, "fetch");
    a.erro(FALHA("404 (Not Found)"), `${BASE}/configuracoes/assinatura`);
    expect(a.monitor.colher()).toEqual([]);
    a.erro(FALHA("404 (Not Found)"), `${BASE}/api/x`);
    expect(a.monitor.colher()).toHaveLength(1);
  });

  it("os outros erros continuam iguais, e a exceção do código IBGE ainda casa", () => {
    const a = aba();
    a.erro("TypeError: x");
    expect(a.monitor.colher()).toEqual([{ tipo: "erro-console", detalhe: "TypeError: x" }]);
    a.erro(FALHA("404 (Not Found)"), `${BASE}/api/fiscal/municipio?cep=1`);
    const [x] = a.monitor.colher();
    expect(excecaoDe({ ...x, detalhe: `${x.detalhe} (depois de um clique)`, padrao: "/configuracoes/dados-fiscais", perfil: "admin", tela: "390" })).toBeTruthy();
  });
});
