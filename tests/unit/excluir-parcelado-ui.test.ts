// @vitest-environment happy-dom
/**
 * A janela de excluir o lançamento: a carga que falha, a parcela que impede, o motivo e, no que se repete, o alcance
 * (as regras estão em excluir-parcelado-pg e excluir-recorrente-pg)
 */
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
const $ = <T extends Element = HTMLElement>(s: string) => caixa.querySelector<T>(s);
const clicar = (el: Element | null | undefined) => { expect(el).toBeTruthy(); return act(async () => { (el as HTMLElement).click(); }); };
async function abrir(fetchMock: ReturnType<typeof vi.fn>, onPronto = vi.fn(), lado: "receber" | "pagar" = "receber") {
  (globalThis as any).fetch = fetchMock;
  caixa = document.body.appendChild(document.createElement("div")); root = createRoot(caixa);
  await act(async () => { root.render(createElement(ExcluirParcelado, { lado, contaId: "l1", inteiro: true, onPronto, onCancelar: vi.fn() })); });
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

describe("janela Excluir do lançamento que se repete", () => {
  const ocorrencia = (n: number, posicao: string, impede: string | null = null) => ({ ...parcela(n, impede), rotulo: `${n}/4`, posicao });
  const repetida = (encerra: boolean) => ({ ...previa(null), parcelas: [], repeticao: { encerra, ocorrencias: [ocorrencia(1, "antes", "Já tem recebimento: estorne antes de excluir."), ocorrencia(2, "esta"), ocorrencia(3, "depois"), ocorrencia(4, "depois", "A conta tem nota.")] } });
  const linhas = () => [...caixa.querySelectorAll("[data-ocorrencia-excluir]")].map((l) => [l.getAttribute("data-ocorrencia-excluir"), l.querySelector("[data-parcela-impede]")?.textContent ?? null]);
  const opcoes = () => [...caixa.querySelectorAll("[data-alcance]")].map((i) => i.parentElement!.querySelector(".font-medium")!.textContent);
  const escrever = () => act(async () => { const c = $("[data-motivo-exclusao]")!; Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(c, "Contrato encerrado"); c.dispatchEvent(new Event("input", { bubbles: true })); });

  it("pergunta com os textos do Cancelar e do Editar de cada lista, mais todas; começa em só esta", async () => {
    await abrir(vi.fn().mockResolvedValue(resposta(200, repetida(false))));
    expect(opcoes()).toEqual(["Só esta", "Esta e as próximas em aberto", "Todas as ocorrências"]);
    expect([$<any>("[data-alcance=esta]")!.checked, linhas()]).toEqual([true, []]);
    expect(caixa.textContent).not.toContain("Encerra a repetição");
    act(() => root.unmount()); caixa.remove();
    await abrir(vi.fn().mockResolvedValue(resposta(200, repetida(true))), vi.fn(), "pagar");
    expect(opcoes()).toEqual(["Só esta ocorrência", "Esta e as próximas em aberto", "Todas as ocorrências"]);
    expect(caixa.textContent).toContain("Encerra a repetição. 2 ocorrências saem, 1 fica.");
  });
  it("a lista mostra só as do alcance e, na que fica, o porquê; envia o alcance e diz quantas saíram", async () => {
    const f = vi.fn().mockImplementation(async (_u: string, o?: RequestInit) => resposta(200, o?.method === "DELETE" ? { ok: true, excluidas: 2, ficaram: [{}, {}] } : repetida(false)));
    const pronto = await abrir(f);
    await clicar($("[data-alcance=proximas]"));
    expect(linhas()).toEqual([["2/4", null], ["3/4", null], ["4/4", "Não sai: A conta tem nota."]]);
    await clicar($("[data-alcance=todas]"));
    expect(linhas().map((l) => l[0])).toEqual(["1/4", "2/4", "3/4", "4/4"]);
    await escrever(); await clicar($("[data-confirmar-excluir]"));
    const envio = f.mock.calls.find(([, o]) => o?.method === "DELETE")!;
    expect(JSON.parse(envio[1].body)).toMatchObject({ motivo: "Contrato encerrado", alcance: "todas" });
    expect(pronto).toHaveBeenCalledTimes(1);
  });
  it("o que não se repete não pergunta nem manda alcance", async () => {
    const f = vi.fn().mockResolvedValue(resposta(200, { ...previa(null), parcelas: [], repeticao: null }));
    await abrir(f);
    expect($("[data-alcance-exclusao]")).toBeNull();
    await escrever(); await clicar($("[data-confirmar-excluir]"));
    expect(JSON.parse(f.mock.calls.find(([, o]) => o?.method === "DELETE")![1].body)).not.toHaveProperty("alcance");
  });
});
