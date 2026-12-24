/** O cadastro rápido de cliente é comprido: a recusa do servidor sai também no aviso do topo, à vista no celular. */
import { afterEach, describe, expect, it, vi } from "vitest";

const toast = vi.hoisted(() => vi.fn());
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<object>()), toast }));
import { CLIENTE } from "@/components/cadastro-rapido/definicoes";

const FALTA = "Informe o celular (WhatsApp) e o CEP: obrigatório nas preferências da empresa.";
const responder = (ok: boolean, corpo: unknown) => vi.stubGlobal("fetch", vi.fn(async () => ({ ok, json: async () => corpo })));
afterEach(() => { vi.unstubAllGlobals(); toast.mockClear(); });

describe("cadastro rápido de cliente", () => {
  it("campo exigido em falta: avisa no topo e mantém a frase na janela", async () => {
    responder(false, { erro: FALTA });
    await expect(CLIENTE.criar({ nome: "Cliente Teste" })).rejects.toThrow(FALTA);
    expect(toast).toHaveBeenCalledWith(FALTA, "erro");
  });
  it("sem conexão: também avisa", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("Sem conexão."); }));
    await expect(CLIENTE.criar({ nome: "Cliente Teste" })).rejects.toThrow();
    expect(toast).toHaveBeenCalledTimes(1);
  });
  it("documento incompleto: avisa sem chamar o servidor", async () => {
    responder(true, {});
    await expect(CLIENTE.criar({ nome: "Cliente Teste", cpfCnpj: "123" })).rejects.toThrow("O CPF tem 11 dígitos");
    expect(toast).toHaveBeenCalledTimes(1);
    expect(fetch).not.toHaveBeenCalled();
  });
  it("cadastro aceito: nenhum aviso de erro", async () => {
    responder(true, { id: "c1", nome: "Cliente Teste" });
    await expect(CLIENTE.criar({ nome: "Cliente Teste" })).resolves.toMatchObject({ id: "c1" });
    expect(toast).not.toHaveBeenCalled();
  });
});
