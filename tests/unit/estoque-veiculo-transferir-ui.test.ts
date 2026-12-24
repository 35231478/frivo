// @vitest-environment happy-dom
/**
 * Frente F, item 2: a janela "Transferir" do Estoque › Veículos, num DOM de verdade e com a API simulada.
 *  - abre na ida (almoxarifado → veículo) com os produtos ativos; a volta troca a lista para o que está no veículo;
 *  - mostra o saldo no veículo e o da empresa do produto escolhido;
 *  - POST com o produto, a quantidade em número ("2,5" → 2.5), o sentido e a observação; fecha e atualiza a tela;
 *  - sem produto, sem quantidade ou acima do saldo conhecido do veículo: avisa e não manda nada;
 *  - o erro da API aparece na janela.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh, back: () => {} }),
  usePathname: () => "/estoque/veiculos", useSearchParams: () => new URLSearchParams(),
}));
const toast = vi.fn();
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<object>()), toast: (...a: unknown[]) => toast(...a) }));

let root: Root; let caixa: HTMLDivElement;
let resposta: { status: number; corpo: unknown };
const chamadas: { url: string; corpo: any }[] = [];

const IDA = [
  { id: "pGas", codigo: 1, nome: "Gás R410A", unidade: "kg", saldoEmpresa: 20, saldoVeiculo: 6 },
  { id: "pCap", codigo: 2, nome: "Capacitor", unidade: "un", saldoEmpresa: 10, saldoVeiculo: null },
  { id: "pFiltro", codigo: 3, nome: "Filtro", unidade: "un", saldoEmpresa: 4, saldoVeiculo: null },
];
const VOLTA = IDA.slice(0, 2);

beforeAll(async () => { await import("@/components/estoque/transferir-veiculo"); }, 120_000);

beforeEach(async () => {
  chamadas.length = 0; refresh.mockClear(); toast.mockClear();
  resposta = { status: 201, corpo: { id: "t1", saldoVeiculo: 8 } };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    chamadas.push({ url: String(url), corpo: init.body ? JSON.parse(String(init.body)) : null });
    return new Response(JSON.stringify(resposta.corpo), { status: resposta.status, headers: { "Content-Type": "application/json" } });
  }));
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  const { TransferirVeiculo } = await import("@/components/estoque/transferir-veiculo");
  await act(async () => { root.render(createElement(TransferirVeiculo, { veiculoId: "v1", rotuloVeiculo: "TST1A01", produtosIda: IDA, produtosVolta: VOLTA })); });
});

afterEach(async () => {
  await act(async () => root.unmount());
  caixa.remove();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector(s) as T | null;

describe("Ações do veículo, na lista", () => {
  const itens = async (p: { podeTransferir: boolean; podeInventario: boolean }) => {
    const { AcoesVeiculoEstoque } = await import("@/components/estoque/acoes-veiculo");
    await act(async () => { root.render(createElement(AcoesVeiculoEstoque, { id: "v1", rotulo: "TST1A01", comBotao: true, ...p })); });
    await clicar($("[data-acoes-veiculo=v1]"));
    return [...document.querySelectorAll("[role=menuitem]")].map((a) => [a.textContent?.trim(), a.getAttribute("href")]);
  };
  it("ver, transferir e inventariar; quem só vê tem só o estoque do veículo", async () => {
    expect(await itens({ podeTransferir: true, podeInventario: true })).toEqual([
      ["Ver estoque do veículo", "/estoque/veiculos?veiculo=v1"], ["Transferir", "/estoque/veiculos?veiculo=v1&transferir=1"], ["Novo inventário", "/estoque/contagens/nova?veiculo=v1"],
    ]);
  });
  it("sem permissão de gerenciar", async () => {
    expect(await itens({ podeTransferir: false, podeInventario: false })).toEqual([["Ver estoque do veículo", "/estoque/veiculos?veiculo=v1"]]);
  });
  it("vindo de Transferir, a janela já abre, e recarregar não abre de novo", async () => {
    window.history.replaceState(null, "", "/estoque/veiculos?veiculo=v1&transferir=1");
    const { TransferirVeiculo } = await import("@/components/estoque/transferir-veiculo");
    await act(async () => { root.render(createElement("div", null, createElement(TransferirVeiculo, { veiculoId: "v1", rotuloVeiculo: "TST1A01", produtosIda: IDA, produtosVolta: VOLTA, abertoAoEntrar: true }))); });
    expect($("[data-form-transferencia]")).toBeTruthy();
    expect(window.location.search).toBe("?veiculo=v1");
  });
});
const clicar = async (el: Element | null) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); };
async function digitar(sel: string, valor: string) {
  const el = $<HTMLInputElement>(sel)!;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  await act(async () => { setter.call(el, valor); el.dispatchEvent(new Event("input", { bubbles: true })); });
}
async function escolher(produtoId: string) {
  await clicar($("[data-produto-transferencia] [data-busca-select]"));
  await clicar($(`[data-opcao-produto-transferencia="${produtoId}"]`));
}
const opcoes = () => [...document.querySelectorAll("[data-opcao-produto-transferencia]")].map((o) => o.getAttribute("data-opcao-produto-transferencia"));
const enviar = async () => { await act(async () => { $<HTMLFormElement>("[data-form-transferencia]")!.requestSubmit(); }); };

describe("Estoque › Veículos — Transferir", () => {
  it("ida: lista os produtos ativos, mostra os saldos e manda a transferência", async () => {
    await clicar($("[data-transferir]"));
    expect($("[data-sentido='PARA_VEICULO']")!.getAttribute("aria-checked")).toBe("true");
    await clicar($("[data-produto-transferencia] [data-busca-select]"));
    expect(opcoes()).toEqual(["pGas", "pCap", "pFiltro"]);
    await clicar($("[data-opcao-produto-transferencia='pGas']"));
    expect($("[data-saldos-transferencia]")!.textContent).toBe("No veículo: 6 kg · Saldo da empresa: 20 kg");
    await digitar("[data-quantidade-transferencia]", "2,5");
    await digitar("[data-observacao-transferencia]", " Semana do hospital ");
    await enviar();
    expect(chamadas).toEqual([{ url: "/api/estoque/veiculos/v1/transferencias", corpo: { produtoId: "pGas", quantidade: 2.5, sentido: "PARA_VEICULO", observacao: "Semana do hospital" } }]);
    expect(toast).toHaveBeenCalledWith("Transferido para o veículo");
    expect(refresh).toHaveBeenCalled();
    expect($("[data-form-transferencia]")).toBeNull();
  });

  it("volta: a lista é a do veículo, o produto sem contagem mostra 'sem contagem' e a volta acima do saldo não sai", async () => {
    await clicar($("[data-transferir]"));
    await clicar($("[data-sentido='PARA_ALMOXARIFADO']"));
    await clicar($("[data-produto-transferencia] [data-busca-select]"));
    expect(opcoes()).toEqual(["pGas", "pCap"]);
    await clicar($("[data-opcao-produto-transferencia='pCap']"));
    expect($("[data-saldos-transferencia]")!.textContent).toContain("No veículo: sem contagem");
    await escolher("pGas");
    await digitar("[data-quantidade-transferencia]", "7");
    await enviar();
    expect($("[data-erro-transferencia]")!.textContent).toBe("O veículo tem 6 kg deste produto.");
    expect(chamadas).toHaveLength(0);
    await digitar("[data-quantidade-transferencia]", "6");
    await enviar();
    expect(chamadas[0].corpo).toMatchObject({ produtoId: "pGas", quantidade: 6, sentido: "PARA_ALMOXARIFADO", observacao: null });
    expect(toast).toHaveBeenCalledWith("Devolvido ao almoxarifado");
  });

  it("sem produto ou sem quantidade avisa; o erro da API aparece e a janela fica aberta", async () => {
    await clicar($("[data-transferir]"));
    await enviar();
    expect($("[data-erro-transferencia]")!.textContent).toBe("Escolha o produto.");
    await escolher("pCap");
    await enviar();
    expect($("[data-erro-transferencia]")!.textContent).toBe("Informe a quantidade (maior que zero).");
    expect(chamadas).toHaveLength(0);
    resposta = { status: 409, corpo: { erro: "O estoque do veículo está desligado (Configurações › Preferências)." } };
    await digitar("[data-quantidade-transferencia]", "1");
    await enviar();
    expect($("[data-erro-transferencia]")!.textContent).toBe("O estoque do veículo está desligado (Configurações › Preferências).");
    expect($("[data-form-transferencia]")).toBeTruthy();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("trocar o sentido limpa o produto escolhido", async () => {
    await clicar($("[data-transferir]"));
    await escolher("pFiltro");
    expect($("[data-saldos-transferencia]")).toBeTruthy();
    await clicar($("[data-sentido='PARA_ALMOXARIFADO']"));
    expect($("[data-saldos-transferencia]")).toBeNull();
  });
});
