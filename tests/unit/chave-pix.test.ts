// @vitest-environment happy-dom
/** A chave Pix do fornecedor na despesa: o tipo entendido, o destino que a conta guarda e o campo da tela. Dados fictícios. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { chaveDoDestino, destinoComPix, lerChavePix, MSG_CHAVE_PIX } from "@/lib/financeiro/chave-pix";
import { CampoChavePix } from "@/components/financeiro/campo-chave-pix";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

describe("lerChavePix", () => {
  it.each([
    ["11.222.333/0001-81", "CNPJ", "11222333000181"], ["529.982.247-25", "CPF", "52998224725"], ["Vendas@Tubos.exemplo", "EMAIL", "vendas@tubos.exemplo"],
    ["(31) 98888-0101", "TELEFONE", "+5531988880101"], ["+5531988880101", "TELEFONE", "+5531988880101"], ["31988880101", "TELEFONE", "+5531988880101"],
    ["123E4567-e89b-12d3-a456-426614174000", "ALEATORIA", "123e4567-e89b-12d3-a456-426614174000"],
  ])("%s é %s", (texto, tipo, chave) => expect(lerChavePix(texto)).toMatchObject({ ok: true, tipo, chave }));
  it.each(["11.222.333/0001-82", "123", "tubos", "(31) 3333-0101"])("%s não é chave", (t) => expect(lerChavePix(t)).toEqual({ ok: false, erro: MSG_CHAVE_PIX }));
  it("o destino guarda a chave e quem recebe; a conta bancária que já havia fica", () => {
    const conta = { banco: "Banco Exemplo", agencia: "0001", conta: "12345-6", tipo: null };
    const d = destinoComPix({ tipo: "CNPJ", chave: "11222333000181" }, { nome: "Tubos do Sul", documento: "11.222.333/0001-81" }, { forma: "TRANSFERENCIA", conta, titular: { nome: "x", documento: null } });
    expect(d).toEqual({ forma: "PIX", pix: { tipo: "CNPJ", chave: "11222333000181" }, conta, titular: { nome: "Tubos do Sul", documento: "11222333000181" } });
    expect([chaveDoDestino(d), chaveDoDestino(null)]).toEqual(["11222333000181", null]);
  });
});

describe("CampoChavePix", () => {
  let root: Root, caixa: HTMLElement, trocar: (f: string | null) => void;
  const chaves: Record<string, string> = { f1: "11222333000181", f2: "vendas@tubos.exemplo" };
  const esperar = () => act(async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0)); });
  const campo = () => caixa.querySelector("input")!;
  const montar = async (inicial: string, f: string | null) => {
    function Tela() { const [v, setV] = useState(inicial); const [id, setId] = useState(f); trocar = setId; return createElement(CampoChavePix, { valor: v, onChange: setV, fornecedorId: id }); }
    await act(async () => { root.render(createElement(Tela)); }); await esperar();
  };
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn(async (u: string) => Response.json({ chave: chaves[new URL(u, "http://x").searchParams.get("fornecedorId")!] ?? null })));
    caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  });
  afterEach(() => { act(() => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); });

  it("a última chave do fornecedor entra sozinha e sai quando ele muda", async () => {
    await montar("", "f1");
    expect(campo().value).toBe("11222333000181");
    expect(caixa.querySelector("[data-tipo-chave]")!.textContent).toBe("CNPJ, a última usada com o fornecedor");
    await act(async () => trocar("f2")); await esperar();
    expect(campo().value).toBe("vendas@tubos.exemplo");
    await act(async () => trocar("f3")); await esperar();
    expect(campo().value).toBe("");
  });
  it("no Editar, a chave que a conta já tinha fica; trocado o fornecedor, a do outro não fica", async () => {
    await montar("529.982.247-25", "f1");
    expect(campo().value).toBe("529.982.247-25");
    await act(async () => trocar("f3")); await esperar();
    expect(campo().value).toBe("");
  });
});
