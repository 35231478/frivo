// @vitest-environment happy-dom
/**
 * Varredura do Financeiro (16/12, 2.4): Enter na busca de serviço/produto (medição, orçamento) não envia o formulário
 * inteiro. Com texto digitado, escolhe o primeiro item achado; sem texto ou sem resultado, não faz nada. Esc fecha a lista.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
afterEach(() => { act(() => root?.unmount()); root = null; document.body.innerHTML = ""; });
const esperar = () => act(async () => { for (let i = 0; i < 4; i++) await new Promise((r) => setTimeout(r, 0)); });

const catalogo = [
  { id: "p1", codigo: "MANG", nome: "Mangueira para dreno", valorPadrao: 12 },
  { id: "p2", codigo: "FITA", nome: "Fita PVC", valorPadrao: 8 },
];

async function montar() {
  const { ItensTabela } = await import("@/components/orcamento/itens-tabela");
  const onChange = vi.fn();
  const onSubmit = vi.fn((e: Event) => e.preventDefault());
  const form = document.createElement("form");
  form.addEventListener("submit", onSubmit);
  document.body.appendChild(form);
  root = createRoot(form);
  await act(async () => {
    root!.render(createElement(ItensTabela, { titulo: "Produtos", labelAdicionar: "Pesquisar produto", catalogo, itens: [], onChange }));
  });
  const campo = document.querySelector('input[placeholder="Pesquisar produto"]') as HTMLInputElement;
  return { campo, onChange, onSubmit };
}
async function digitar(campo: HTMLInputElement, v: string) {
  await act(async () => {
    campo.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(campo, v);
    campo.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await esperar();
}
async function tecla(campo: HTMLInputElement, key: string) {
  const ev = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  await act(async () => { campo.dispatchEvent(ev); });
  await esperar();
  return ev;
}

describe("busca do catálogo: Enter", () => {
  it("com texto: escolhe o primeiro item achado e não envia o formulário", async () => {
    const { campo, onChange } = await montar();
    await digitar(campo, "fita");
    const ev = await tecla(campo, "Enter");
    expect(ev.defaultPrevented).toBe(true);
    expect(onChange).toHaveBeenCalledTimes(1);
    const itens = onChange.mock.calls[0][0] as { descricao?: string; nome?: string }[];
    expect(JSON.stringify(itens)).toContain("Fita PVC");
    expect(campo.value).toBe("");
  });

  it("sem texto ou sem resultado: não escolhe nada e também não envia", async () => {
    const { campo, onChange } = await montar();
    expect((await tecla(campo, "Enter")).defaultPrevented).toBe(true);
    await digitar(campo, "nada parecido");
    expect((await tecla(campo, "Enter")).defaultPrevented).toBe(true);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("Esc fecha a lista", async () => {
    const { campo } = await montar();
    await digitar(campo, "man");
    expect(document.querySelector("[data-opcao-catalogo]")).toBeTruthy();
    await tecla(campo, "Escape");
    expect(document.querySelector("[data-opcao-catalogo]")).toBeNull();
  });
});
