// @vitest-environment happy-dom
/**
 * Anotação do Edione (varredura operacional, PR 6): na ficha do veículo, seguro, IPVA e licenciamento têm o Valor (com
 * vencimento, vira conta a pagar ao salvar), o link da conta gerada e o destaque "vencendo" com os dias da empresa.
 * Dados fictícios.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, type Permissoes } from "@/lib/permissoes";
import { chaveHojeBR } from "@/lib/fuso";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: () => {}, back: () => {} }),
  usePathname: () => "/veiculos", useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/ui/avisos", async (original) => {
  const real = await original<typeof import("@/components/ui/avisos")>();
  return { ...real, toast: vi.fn(real.toast) };
});

let root: Root, caixa: HTMLDivElement;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];
let respostaSalvar: unknown = {};
const esperar = () => act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); });
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const $ = <T extends Element = HTMLElement>(sel: string, dentro: ParentNode = document) => dentro.querySelector(sel) as T | null;
const $$ = (sel: string, dentro: ParentNode = document) => [...dentro.querySelectorAll(sel)] as HTMLElement[];

async function montar(el: ReactElement, permissoes: Permissoes) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: el })); });
  await esperar();
}

beforeAll(async () => {
  await import("@/components/ui/avisos");
  await import("@/components/providers/permissoes-provider");
  await import("@/components/forms/veiculo-form");
}, 180_000);
beforeEach(async () => {
  chamadas.length = 0; respostaSalvar = {}; nav.push.mockClear();
  vi.mocked((await import("@/components/ui/avisos")).toast).mockClear();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    chamadas.push({ url, metodo, corpo: typeof init.body === "string" && init.body ? JSON.parse(init.body) : null });
    const corpo = metodo === "PUT" ? respostaSalvar : url.startsWith("/api/tecnicos") || url.startsWith("/api/equipes") || url.startsWith("/api/checklists") ? [] : {};
    return new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const daqui = (dias: number) => { const d = new Date(`${chaveHojeBR()}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + dias); return d.toISOString().slice(0, 10); };
const INICIAL = {
  id: "v1", placa: "FRV1A01", marca: "Fiat", modelo: "Fiorino", tipo: "CARRO", status: "ATIVO", responsavelId: "", equipeId: "", fotos: [], fotosRotulos: [], checklists: [], manutencoes: [],
  documentos: [
    { tipo: "IPVA", nome: "IPVA 2027", arquivoUrl: null, dataVencimento: `${daqui(40)}T00:00:00.000Z`, valor: 1234.56, contaPagarId: "cp1" },
    { tipo: "CNH_MOTORISTA", nome: "CNH", arquivoUrl: null, dataVencimento: null, valor: null, contaPagarId: null },
  ],
};
const GERENCIA = montarPermissoes({ veiculos: ["visualizar", "gerenciar"], financeiro: ["visualizar"] });

async function abrir(props: Record<string, unknown>) {
  const { VeiculoForm } = await import("@/components/forms/veiculo-form");
  await montar(createElement(VeiculoForm, { initialData: INICIAL, abaInicial: "documentos", ...props }), GERENCIA);
}

describe("despesas do veículo na ficha", () => {
  it("com o Financeiro: Valor só no IPVA (não na CNH), link da conta e o destaque com os dias que faltam", async () => {
    await abrir({ geraConta: true, diasAviso: 45, contasDespesa: { cp1: { numero: "CP-2026-0007", status: "PENDENTE" } } });
    const [ipva, cnh] = $$("[data-documento-veiculo]");
    expect(ipva.getAttribute("data-documento-veiculo")).toBe("IPVA");
    expect($<HTMLInputElement>("[data-valor-despesa]", ipva)?.value).toBe("1.234,56");
    expect($("[data-valor-despesa]", cnh)).toBeNull();
    const link = $<HTMLAnchorElement>("[data-conta-despesa]", ipva);
    expect(txt(link)).toBe("Conta a pagar CP-2026-0007");
    expect(link?.getAttribute("href")).toBe("/financeiro/contas-pagar/cp1");
    expect(txt(ipva)).toContain("Vence em 40 dias");
  });

  it("mês da frota: a multa (Multa ou outro) também tem o Valor", async () => {
    await abrir({ geraConta: true, initialData: { ...INICIAL, documentos: [{ tipo: "OUTRO", nome: "Multa", arquivoUrl: null, dataVencimento: `${daqui(10)}T00:00:00.000Z`, valor: 195.23, contaPagarId: null }] } });
    const [multa] = $$("[data-documento-veiculo]");
    expect($<HTMLInputElement>("[data-valor-despesa]", multa)?.value).toBe("195,23");
    const tipo = ($$("select", multa) as HTMLSelectElement[]).find((s) => s.value === "OUTRO")!;
    expect([...tipo.options].find((o) => o.value === "OUTRO")!.textContent).toBe("Multa ou outro");
  });

  it("D-43: o IPVA pago mostra Pago no lugar do aviso, vencendo ou vencido; o seguro continua avisando", async () => {
    const { VeiculoForm } = await import("@/components/forms/veiculo-form");
    const doc = (tipo: string, dias: number) => ({ ...INICIAL.documentos[0], tipo, nome: tipo, dataVencimento: `${daqui(dias)}T00:00:00.000Z`, pago: true });
    await montar(createElement(VeiculoForm, { initialData: { ...INICIAL, documentos: [doc("IPVA", 10), doc("CRLV", -5), doc("SEGURO", 10)] }, abaInicial: "documentos", geraConta: true, diasAviso: 30 }), GERENCIA);
    const [ipva, crlv, seguro] = $$("[data-documento-veiculo]");
    for (const d of [ipva, crlv]) { expect(txt($("[data-documento-pago]", d))).toBe("Pago"); expect(txt(d)).not.toMatch(/Vence em|Vencido/); }
    expect($("[data-documento-pago]", seguro)).toBeNull();
    expect(txt(seguro)).toContain("Vence em 10 dias");
  });

  it("D-44: a manutenção tem Lançar no financeiro para quem cria conta; lançada, o link da conta; cancelada, o botão volta", async () => {
    const mn = (id: string, contaPagarId: string | null) => ({ id, tipo: "CORRETIVA", descricao: `Serviço ${id}`, custo: 450, dataRealizacao: "2026-12-01T00:00:00.000Z", contaPagarId, fornecedor: { id: "f1", nome: "Oficina Central" } });
    const manutencoes = [mn("m1", null), mn("m2", "cp1"), mn("m3", "cp2")];
    const contasDespesa = { cp1: { numero: "CP-1", status: "PAGO_TOTAL" }, cp2: { numero: "CP-2", status: "CANCELADO" } };
    const { VeiculoForm } = await import("@/components/forms/veiculo-form");
    const abrirCom = (lancaManutencao: boolean) => montar(createElement(VeiculoForm, { initialData: { ...INICIAL, manutencoes }, abaInicial: "manutencoes", geraConta: true, contasDespesa, lancaManutencao }), GERENCIA);
    await abrirCom(true);
    expect($$("[data-lancar-manutencao]").map((e) => [e.getAttribute("data-lancar-manutencao"), e.getAttribute("href")])).toEqual([
      ["m1", "/financeiro/contas-pagar/nova?manutencao=m1"], ["m3", "/financeiro/contas-pagar/nova?manutencao=m3"],
    ]);
    expect($$("[data-conta-manutencao]").map(txt)).toEqual(["Conta a pagar CP-1"]);
    expect(txt(caixa)).toContain("Oficina Central");
    act(() => root.unmount()); caixa.remove();
    await abrirCom(false);
    expect($$("[data-lancar-manutencao]")).toEqual([]);
  });

  it("sem o Financeiro: nenhum Valor; o destaque segue os dias da empresa (40 dias fora de 30)", async () => {
    await abrir({ geraConta: false, diasAviso: 30 });
    expect($("[data-valor-despesa]")).toBeNull();
    expect($("[data-conta-despesa]")).toBeNull();
    expect(txt($$("[data-documento-veiculo]")[0])).not.toMatch(/Vence em/);
  });

  it("documento com arquivo: 'Abrir arquivo' abre o arquivo numa aba nova; sem arquivo, só 'Anexar arquivo'", async () => {
    const pdf = `data:application/pdf;base64,${btoa("%PDF-1.4 teste")}`;
    const { VeiculoForm } = await import("@/components/forms/veiculo-form");
    const comArquivo = { ...INICIAL, documentos: [{ ...INICIAL.documentos[0], arquivoUrl: pdf }, INICIAL.documentos[1]] };
    await montar(createElement(VeiculoForm, { initialData: comArquivo, abaInicial: "documentos", geraConta: false, diasAviso: 30 }), GERENCIA);
    const [ipva, cnh] = $$("[data-documento-veiculo]");
    expect($("[data-abrir-documento]", cnh)).toBeNull();
    expect(txt(cnh)).toContain("Anexar arquivo");
    const criar = vi.fn((b: Blob) => { expect(b.type).toBe("application/pdf"); return "blob:teste"; });
    vi.stubGlobal("URL", Object.assign(Object.create(URL), { createObjectURL: criar, revokeObjectURL: vi.fn() }));
    const abrirAba = vi.spyOn(window, "open").mockReturnValue(null);
    await act(async () => { $<HTMLButtonElement>("[data-abrir-documento]", ipva)!.click(); });
    expect(criar).toHaveBeenCalledTimes(1);
    expect(abrirAba).toHaveBeenCalledWith("blob:teste", "_blank", "noopener");
    expect(txt(ipva)).toContain("Trocar arquivo");
  });

  it("salvar manda o valor e a conta de cada documento e avisa a conta gerada", async () => {
    respostaSalvar = { id: "v1", despesas: { criadas: 1, atualizadas: 0 } };
    await abrir({ geraConta: true, diasAviso: 30 });
    await act(async () => { $<HTMLButtonElement>("[data-salvar-veiculo]")!.click(); });
    await esperar();
    const put = chamadas.find((c) => c.metodo === "PUT");
    expect(put?.corpo.documentos.map((d: any) => [d.tipo, d.valor, d.contaPagarId])).toEqual([["IPVA", "1234.56", "cp1"], ["CNH_MOTORISTA", "", null]]);
    const { toast } = await import("@/components/ui/avisos");
    expect(vi.mocked(toast).mock.calls[0][0]).toBe("Veículo salvo. Conta a pagar gerada.");
  });
});
