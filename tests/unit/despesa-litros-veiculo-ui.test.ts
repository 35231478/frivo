// @vitest-environment happy-dom
/**
 * LITROS E VEÍCULO no formulário da despesa do app, com o banco do aparelho e o motor reais:
 *  - litros só em Combustível e opcionais; veículo em Combustível, Pedágio e Estacionamento, já com o do dia;
 *  - trocar o dia troca o veículo; o que a pessoa escolheu fica;
 *  - sem os veículos no aparelho (cópia guardada de antes), o campo não aparece e não vai na fila.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MotorSync } from "@/lib/tecnico/offline/motor";
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";
import { lerLitros, litrosParaCampo, textoLitros, veiculoDoDia, type VeiculosDaDespesa } from "@/lib/execucao/veiculo-despesa";
import { mudancasDaDespesa, resumoDaDespesa, type DespesaTela } from "@/lib/tecnico/despesas";
import { minhasDespesas } from "@/components/tecnico/despesas";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));

const HOJE = "2026-11-12", ONTEM = "2026-11-11";
const VEICULOS: VeiculosDaDespesa = {
  lista: [{ id: "vP", placa: "AAA1A11", modelo: "Fiat Fiorino" }, { id: "vC", placa: "BBB2B22", modelo: "Fiat Strada" }],
  porDia: { [ONTEM]: "vC", "2026-11-10": null }, padrao: "vP",
};
let root: Root; let caixa: HTMLDivElement; let banco: BancoTecnico; let motor: MotorSync;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(Date.parse("2026-11-12T15:00:00.000Z"));
  (globalThis as any).indexedDB = new IDBFactory();
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => false });
  const semSinal = vi.fn(async () => { throw new TypeError("Failed to fetch"); });
  vi.stubGlobal("fetch", semSinal);
  banco = await BancoTecnico.abrir("uT");
  motor = new MotorSync(banco, { fetch: semSinal as unknown as typeof fetch, online: () => false, agora: () => Date.now() });
  vi.spyOn(await import("@/components/ui/avisos"), "toast").mockImplementation(() => {});
});
afterEach(() => {
  if (root) act(() => root.unmount());
  caixa?.remove(); document.body.innerHTML = ""; root = undefined as unknown as Root;
  banco.fechar(); vi.unstubAllGlobals(); vi.useRealTimers(); vi.restoreAllMocks();
});
const esperar = async (n = 8) => { for (let i = 0; i < n; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
const $ = <T extends Element = HTMLElement>(s: string) => document.body.querySelector(s) as T | null;
const clicar = async (s: string) => { await act(async () => { $<HTMLElement>(s)!.click(); }); await esperar(3); };
const por = async (s: string, valor: string) => {
  const el = $<HTMLInputElement | HTMLSelectElement>(s)!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value")!.set!.call(el, valor);
    el.dispatchEvent(new Event(el.tagName === "SELECT" ? "change" : "input", { bubbles: true }));
  });
  await esperar(3);
};
async function abrir(props: Record<string, unknown> = {}, veiculos: VeiculosDaDespesa | null = VEICULOS) {
  await banco.gravar("meuDia", { dados: { atividades: [], ...(veiculos && { veiculosDespesa: veiculos }) }, baixadoEm: Date.now() });
  const { ProvedorTecnico } = await import("@/components/tecnico/contexto");
  const { ModalDespesa } = await import("@/components/tecnico/despesas");
  const config = { ...CONFIG_APP_PADRAO, politicaDespesas: { ...CONFIG_APP_PADRAO.politicaDespesas, exigeFoto: false } };
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(ProvedorTecnico, { usuario: { id: "uT", nome: "João", email: "j@c.test", empresaNome: "C", podeGravar: true }, config, motorPronto: motor, children: createElement(ModalDespesa, { onFechar: () => {}, ...props }) })); });
  await esperar(20);
}
const veiculo = () => $<HTMLSelectElement>("[data-veiculo-despesa]")?.value;
const naFila = async () => ((await banco.fila())[0] as any)?.dados;

describe("o formulário do app", () => {
  it("litros só em Combustível, opcionais; o veículo do dia já escolhido vai na fila", async () => {
    await abrir();
    expect($("[data-campos-veiculo-despesa]")).toBeNull();
    await clicar("[data-categoria=ALIMENTACAO]");
    expect($("[data-campos-veiculo-despesa]")).toBeNull();
    await clicar("[data-categoria=PEDAGIO]");
    expect([$("[data-litros-despesa]"), veiculo()]).toEqual([null, "vP"]);
    await clicar("[data-categoria=COMBUSTIVEL]");
    expect($("[data-litros-despesa]")).toBeTruthy();
    await por("[data-valor-despesa-campo]", "250");
    await clicar("[data-forma-pagamento=PROPRIO]");
    // Sem os litros: pode lançar
    expect($<HTMLButtonElement>("[data-salvar-despesa]")!.disabled).toBe(false);
    await por("[data-litros-despesa]", "4532");
    expect($<HTMLButtonElement>("[data-salvar-despesa]")!.disabled).toBe(true);
    expect(document.body.textContent).toContain("Informe os litros do cupom, até 1.000.");
    await por("[data-litros-despesa]", "45.320");
    await clicar("[data-salvar-despesa]");
    expect(await naFila()).toMatchObject({ categoria: "COMBUSTIVEL", litros: 45.32, veiculoId: "vP" });
  });

  it("o que a pessoa escolheu fica; 'Sem veículo' vai como vazio", async () => {
    await abrir();
    await clicar("[data-categoria=PEDAGIO]");
    await por("[data-veiculo-despesa]", "");
    await por("[data-valor-despesa-campo]", "12,50");
    await clicar("[data-forma-pagamento=PROPRIO]");
    await clicar("[data-salvar-despesa]");
    const d = await naFila();
    expect(d.veiculoId).toBeNull();
    expect("litros" in d).toBe(false);
  });

  it("sem os veículos no aparelho, o campo não aparece nem vai: o servidor põe o do dia", async () => {
    await abrir({}, null);
    await clicar("[data-categoria=COMBUSTIVEL]");
    expect([!!$("[data-litros-despesa]"), $("[data-veiculo-despesa]")]).toEqual([true, null]);
    await por("[data-valor-despesa-campo]", "100");
    await clicar("[data-forma-pagamento=PROPRIO]");
    await clicar("[data-salvar-despesa]");
    expect("veiculoId" in (await naFila())).toBe(false);
  });

  it("na correção, o gravado já vem; mudar só os litros libera o Salvar e o veículo não vai", async () => {
    const corrigir: DespesaTela = { id: "1", clientId: "a", categoria: "COMBUSTIVEL", valor: 200, data: ONTEM, pagamento: "PROPRIO", descricao: null, osNumero: null, situacao: "PENDENTE", motivoRecusa: null, litros: 40, veiculoId: "vI", veiculo: "CCC3C33" };
    await abrir({ corrigir });
    // O veículo inativado depois continua escolhido
    expect([$<HTMLInputElement>("[data-litros-despesa]")!.value, veiculo()]).toEqual(["40", "vI"]);
    expect($<HTMLButtonElement>("[data-salvar-despesa]")!.disabled).toBe(true);
    await por("[data-litros-despesa]", "38,5");
    await clicar("[data-salvar-despesa]");
    const d = await naFila();
    expect([d.litros, "veiculoId" in d]).toEqual([38.5, false]);
  });
});

describe("as regras", () => {
  it("o veículo do dia: checklist, senão o padrão; no 'não vou usar', nenhum", () => {
    expect([HOJE, ONTEM, "2026-11-10"].map((d) => veiculoDoDia(VEICULOS, d))).toEqual(["vP", "vC", ""]);
    expect(veiculoDoDia(null, HOJE)).toBe("");
  });
  it("os litros do cupom: vírgula ou ponto são decimais", () => {
    expect(["45,32", "45.320", "50", " 38,5 L", "", "abc", "1.2.3"].map(lerLitros)).toEqual([45.32, 45.32, 50, 38.5, null, NaN, NaN]);
    expect([litrosParaCampo(45.32), litrosParaCampo(1000), litrosParaCampo(null), textoLitros(45.32)]).toEqual(["45,32", "1000", "", "45,32 L"]);
  });
  it("a trilha e o resumo dizem os litros e a placa", () => {
    const d = { categoria: "COMBUSTIVEL" as const, valor: 200, data: ONTEM, pagamento: "PROPRIO" as const, descricao: null, litros: 40, veiculo: "AAA1A11" };
    expect(mudancasDaDespesa(d, { ...d, litros: null, veiculo: "BBB2B22" })).toEqual(["Litros: 40 L → (sem)", "Veículo: AAA1A11 → BBB2B22"]);
    expect(resumoDaDespesa(d)).toBe("Combustível · R$ 200,00 · 11/11/2026 · Do meu bolso · 40 L · AAA1A11");
  });
  it("a correção que ainda está no aparelho já aparece na lista; mudar a categoria tira os dois campos", () => {
    const s = { id: "1", clientId: "a", categoria: "COMBUSTIVEL", valor: 200, data: ONTEM, pagamento: "PROPRIO", descricao: null, osNumero: null, situacao: "PENDENTE", motivoRecusa: null, litros: 40, veiculoId: "vP", veiculo: "AAA1A11" } as DespesaTela;
    const op = (dados: Record<string, unknown>) => [{ id: "o", seq: 1, tipo: "despesaEditar", estado: "pendente", atividadeId: "sem-os", dados: { clientId: "a", categoria: "COMBUSTIVEL", valor: 200, data: ONTEM, pagamento: "PROPRIO", ...dados } }] as any;
    expect(minhasDespesas(op({}), [s])[0]).toMatchObject({ litros: 40, veiculoId: "vP", veiculo: "AAA1A11" });
    expect(minhasDespesas(op({ litros: 38, veiculoId: "vC" }), [s])[0]).toMatchObject({ litros: 38, veiculoId: "vC", veiculo: null });
    expect(minhasDespesas(op({ categoria: "ALIMENTACAO" }), [s])[0]).toMatchObject({ litros: null, veiculoId: null, veiculo: null });
  });
});
