// @vitest-environment happy-dom
import { createElement } from "react";
import { act } from "react-dom/test-utils";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ refresh: vi.fn(), toast: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: h.refresh }) }));
vi.mock("@/components/ui/avisos", () => ({ toast: h.toast }));
import { ConferenciaMudancaClient } from "@/components/implantacao/conferencia-mudanca";
import type { LinhaConferencia } from "@/lib/conferencia-mudanca/servidor";

const linha = (item: string, extra: Partial<LinhaConferencia> = {}): LinhaConferencia => ({
  item, grupo: "Cadastros", rotulo: item, tipo: "quantidade", frivo: 60, anterior: null, diferenca: null, situacao: "informar",
  informadoPor: null, informadoEm: null, fora: [], meses: [], repetidas: [], mesmoValor: [], ...extra,
});
let raiz: Root, casa: HTMLElement, enviados: unknown[], recusa: string | null;
const $ = (s: string) => document.querySelector<HTMLElement>(s);
beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  enviados = []; recusa = null; h.refresh.mockClear(); h.toast.mockClear();
  vi.stubGlobal("fetch", vi.fn(async (_: string, o?: RequestInit) => { enviados.push(JSON.parse(String(o!.body))); return recusa ? Response.json({ erro: recusa }, { status: 400 }) : Response.json({ ok: true }); }));
  casa = document.body.appendChild(document.createElement("div")); raiz = createRoot(casa);
});
afterEach(() => { act(() => raiz.unmount()); casa.remove(); vi.unstubAllGlobals(); });
const abrir = (linhas: LinhaConferencia[], extra = {}) => act(async () => { raiz.render(createElement(ConferenciaMudancaClient, { linhas, arquivos: [], guarda: true, planilhas: { clientes: ["clientes"] }, ...extra })); });
async function digitar(item: string, v: string) {
  const i = $(`[data-campo-anterior='${item}'] input`) as HTMLInputElement;
  await act(async () => {
    i.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(i, v);
    i.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => i.blur());
}

describe("conferência da mudança: a tela", () => {
  it("salva ao sair do campo, só se mudou; vazio apaga; recusado avisa e não atualiza", async () => {
    await abrir([linha("clientes", { anterior: 62 })]);
    await digitar("clientes", "62");
    expect(enviados).toEqual([]);
    await digitar("clientes", "61");
    await digitar("clientes", "");
    expect(enviados).toEqual([{ item: "clientes", valor: 61 }, { item: "clientes", valor: null }]);
    expect(h.refresh).toHaveBeenCalledTimes(2);
    recusa = "Informe um número válido.";
    await digitar("clientes", "7");
    expect(h.toast).toHaveBeenCalledWith(recusa, "erro");
    expect(h.refresh).toHaveBeenCalledTimes(2);
  });
  it("mostra confere, falta e sobra, o resumo e a conta sem saldo inicial", async () => {
    await abrir([
      linha("clientes", { anterior: 60, diferenca: 0, situacao: "confere" }), linha("locais", { anterior: 62, diferenca: -2, situacao: "falta" }),
      linha("receberAberto", { grupo: "Dinheiro", tipo: "valor", frivo: 150, anterior: 100, diferenca: 50, situacao: "sobra", quantidade: 1 }), linha("saldo:x", { grupo: "Saldo das contas", tipo: "valor", frivo: null }),
    ]);
    const dif = (i: string) => $(`[data-linha-conferencia='${i}'] [data-diferenca]`)!.textContent!.replace(/\s/g, " ").trim();
    expect([dif("clientes"), dif("locais"), dif("receberAberto"), dif("saldo:x")]).toEqual(["Confere", "Falta 2", "Sobra R$ 50,00", "A informar"]);
    expect([...document.querySelectorAll("[data-resumo-conferencia] dd")].map((d) => d.textContent)).toEqual(["1", "2", "1"]);
    expect($("[data-linha-conferencia='saldo:x'] [data-frivo]")!.textContent).toBe("Falta o saldo inicial");
    expect($("[data-linha-conferencia='receberAberto']")!.textContent).toContain("1 conta");
  });
  it("Onde procurar abre os meses, o que ficou fora, as repetidas e os arquivos daquele assunto", async () => {
    const conta = { id: "cr1", numero: "1", nome: "Cliente Fictício", descricao: "Mensalidade", vencimento: "2027-02-10", falta: 50 };
    await abrir([linha("clientes", {
      href: "/clientes", fora: [{ rotulo: "Inativos", quantidade: 3, href: "/clientes?inativos=1" }], repetidas: [conta],
      meses: [{ item: "receberAberto:2027-02", mes: "2027-02", rotulo: "fevereiro de 2027", quantidade: 2, frivo: 100, anterior: 50, diferenca: 50, situacao: "sobra", href: "/x" }],
    })], { arquivos: [
      { id: "l1", entidade: "clientes", arquivo: "clientes.xlsx", criadoEm: "2027-01-10T12:00:00.000Z", criados: 60, atualizados: 0, apagados: 0 }, { id: "l2", entidade: "produtos", arquivo: "outro.xlsx", criadoEm: "2027-01-10T12:00:00.000Z", criados: 1, atualizados: 0, apagados: 0 },
    ] });
    expect($("[data-painel-onde]")).toBeNull();
    await act(async () => $("[data-onde-procurar='clientes']")!.click());
    const t = $("[data-painel-onde]")!.textContent!;
    for (const x of ["fevereiro de 2027", "Inativos", "Cliente Fictício", "clientes.xlsx", "60 criados", "Abrir a lista"]) expect(t).toContain(x);
    expect(t).not.toContain("outro.xlsx");
    await digitar("receberAberto:2027-02", "100,00");
    expect(enviados).toEqual([{ item: "receberAberto:2027-02", valor: 100 }]);
  });
  it("sem a tabela: avisa e trava os campos", async () => {
    await abrir([linha("clientes")], { guarda: false });
    expect($("[data-sem-tabela]")).not.toBeNull();
    expect(($("[data-campo-anterior='clientes'] input") as HTMLInputElement).disabled).toBe(true);
  });
});
