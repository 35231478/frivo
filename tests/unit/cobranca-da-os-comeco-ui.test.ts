// @vitest-environment happy-dom
/**
 * Os primeiros 30 minutos, a cobrança da primeira OS: o Faturar que o servidor recusaria vira "Conferir e faturar", o
 * catálogo vazio deixa criar ou digitar o serviço, e a fatura do cliente sai sem a situação interna da nota.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));

let root: Root, caixa: HTMLDivElement;
beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(JSON.stringify(String(url).startsWith("/api/cadastros/") ? [] : { notas: [], podeEmitir: true, medicaoId: null }), { status: 200, headers: { "Content-Type": "application/json" } })));
  Element.prototype.scrollIntoView = () => {};
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); document.body.innerHTML = ""; vi.unstubAllGlobals(); });
const $ = (s: string) => document.querySelector<HTMLElement>(s);
const txt = (e: Element | null) => (e?.textContent ?? "").replace(/\s+/g, " ").trim();
const esperar = () => act(async () => { await new Promise((r) => setTimeout(r, 10)); });
async function montar(filho: React.ReactNode) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: filho })); });
  await esperar();
}

describe("Cobrança da OS concluída", () => {
  const faturamento = { total: 350, faturado: 0, saldo: 350, faturas: [], itensAprovados: { orcado: 350, executado: 350 } };
  const props = (o: object) => ({ osId: "os1", concluida: true, medicoes: [], itensOrcamento: [{ id: "i1", valorTotal: 350, executado: true }], faturamento, ...o });

  it("espera a conferência e a pessoa confere: um botão só, que abre o painel", async () => {
    const { OsFinanceiro } = await import("@/components/os/os-financeiro");
    const abrir = vi.fn();
    await montar(createElement(OsFinanceiro as any, props({ conferirAntes: { rotulo: "Conferir e faturar", abrir } })));
    expect(txt($("[data-conferir-antes]"))).toBe("Conferir e faturar");
    expect($("[data-faturar]")).toBeNull();
    await act(async () => { $("[data-conferir-antes]")!.click(); });
    expect(abrir).toHaveBeenCalledOnce();
  });

  it("sem item nenhum: Adicionar serviço leva à aba, em vez de mandar marcar o que não existe", async () => {
    const { OsFinanceiro } = await import("@/components/os/os-financeiro");
    const onAba = vi.fn();
    await montar(createElement(OsFinanceiro as any, props({ itensOrcamento: [], onAba, faturamento: { ...faturamento, total: 0, saldo: 0, itensAprovados: null } })));
    expect(txt(caixa)).not.toContain("marcado como executado");
    await act(async () => { $("[data-lancar-servico]")!.click(); });
    expect(onAba).toHaveBeenCalledWith("comercial");
  });

  it("sem nada a conferir: o Faturar de sempre", async () => {
    const { OsFinanceiro } = await import("@/components/os/os-financeiro");
    await montar(createElement(OsFinanceiro as any, props({})));
    expect($("[data-conferir-antes]")).toBeNull();
    expect($("[data-faturar]")).not.toBeNull();
  });
});

describe("Adicionar serviço com o catálogo vazio", () => {
  it("oferece criar o serviço e digitar sem catálogo", async () => {
    const { OsOrcamento } = await import("@/components/os/os-orcamento");
    await montar(createElement(OsOrcamento as any, { osId: "os1", itens: [], clienteId: "c1", soTipo: "SERVICO" }));
    await act(async () => { $("[data-acao='adicionar-servico']")!.click(); });
    await esperar();
    await act(async () => { ($("[data-seletor-cadastro='servicos'] button") ?? $("[data-seletor-cadastro='servicos']"))!.click(); });
    await esperar();
    expect(txt(document.body)).toContain("Novo serviço…");
    await act(async () => { $("[data-acao='livre-no-catalogo']")!.click(); });
    expect($("[data-descricao-item]")).not.toBeNull();
  });
});

describe("Fatura que o cliente recebe", () => {
  const doc = async (o: object) => {
    const { MedicaoDocumento } = await import("@/components/medicao/medicao-documento");
    const empresa = { nome: "Brisa Fictícia", cnpj: "41222333000142" }, cliente = { nome: "Padaria Fictícia", cpfCnpj: null };
    await montar(createElement(MedicaoDocumento as any, { empresa, cliente, medicao: { numero: "FAT-1", tipo: "SERVICO", status: "PC_RECEBIDO", avulsa: true, criadoEm: new Date(), valorTotal: 350, valorLiquido: 350, valorDesconto: 0, valorRetencoes: 0, itens: [], ...o } }));
    return txt(caixa);
  };
  it("a avulsa sai sem o \"A emitir\"; a cancelada diz que foi cancelada", async () => {
    expect(await doc({})).not.toContain("A emitir");
    act(() => root.unmount()); caixa.remove();
    expect(await doc({ status: "CANCELADA" })).toContain("Cancelada");
  });
});
