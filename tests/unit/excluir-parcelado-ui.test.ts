// @vitest-environment happy-dom
/** A janela de excluir o lançamento parcelado: a carga que falha, a parcela que impede e o motivo (a regra está em excluir-parcelado-pg) */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ExcluirParcelado } from "@/components/financeiro/excluir-parcelado";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));
const parcela = (n: number, impede: string | null = null) => ({ id: `p${n}`, numero: `CR-${n}`, rotulo: `${n}/2`, valor: 50, status: "A_RECEBER", vencimento: "2026-12-28", impede });
const previa = (impede: string | null) => ({ id: "l1", numero: "CR-1", descricao: "Troca do chiller", pessoa: "Hotel", valor: 100, impede: null, parcelas: [parcela(1), parcela(2, impede)] });
const resposta = (status: number, corpo: unknown) => ({ ok: status < 400, status, headers: new Headers(), json: async () => corpo });

let root: Root; let caixa: HTMLDivElement;
const $ = (s: string) => caixa.querySelector<HTMLElement>(s);
const clicar = (el: Element | null | undefined) => { expect(el).toBeTruthy(); return act(async () => { (el as HTMLElement).click(); }); };
async function abrir(fetchMock: ReturnType<typeof vi.fn>, onPronto = vi.fn()) {
  (globalThis as any).fetch = fetchMock;
  caixa = document.body.appendChild(document.createElement("div")); root = createRoot(caixa);
  await act(async () => { root.render(createElement(ExcluirParcelado, { lado: "receber", contaId: "l1", inteiro: true, onPronto, onCancelar: vi.fn() })); });
  return onPronto;
}
afterEach(() => { act(() => root.unmount()); caixa.remove(); });

describe("janela Excluir lançamento parcelado", () => {
  it("a carga que falha mostra o motivo e o Tentar de novo carrega; sem a prévia não há como excluir", async () => {
    await abrir(vi.fn().mockResolvedValueOnce(resposta(500, { erro: "Banco fora." })).mockResolvedValue(resposta(200, previa(null))));
    expect(caixa.textContent).toContain("Banco fora.");
    expect($("[data-confirmar-excluir]")).toBeNull();
    await clicar([...caixa.querySelectorAll("button")].find((b) => b.textContent!.includes("Tentar de novo")));
    expect(caixa.querySelectorAll("[data-parcela-excluir]")).toHaveLength(2);
    expect($("[data-confirmar-excluir]")).not.toBeNull();
  });
  it("a parcela que impede diz o porquê e não pede motivo nem oferece excluir", async () => {
    await abrir(vi.fn().mockResolvedValue(resposta(200, previa("já tem recebimento. Estorne antes de excluir."))));
    expect($('[data-parcela-excluir="2/2"] [data-parcela-impede]')!.textContent).toBe("Impede a exclusão: já tem recebimento. Estorne antes de excluir.");
    expect([$("[data-motivo-exclusao]"), $("[data-confirmar-excluir]")]).toEqual([null, null]);
  });
  it("sem motivo não envia; com motivo, um DELETE e avisa quem abriu", async () => {
    const f = vi.fn().mockResolvedValue(resposta(200, previa(null)));
    const pronto = await abrir(f);
    const deletes = () => f.mock.calls.filter(([, o]) => o?.method === "DELETE");
    await clicar($("[data-confirmar-excluir]"));
    expect([$("[data-erro-excluir]")!.textContent, deletes().length]).toEqual(["Informe o motivo da exclusão.", 0]);
    await act(async () => { const c = $("[data-motivo-exclusao]")!; Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(c, "Lançado errado"); c.dispatchEvent(new Event("input", { bubbles: true })); });
    await clicar($("[data-confirmar-excluir]"));
    expect(deletes().map(([u, o]) => [u, JSON.parse(o.body).motivo])).toEqual([["/api/contas-receber/l1", "Lançado errado"]]);
    expect(pronto).toHaveBeenCalledTimes(1);
  });
});
