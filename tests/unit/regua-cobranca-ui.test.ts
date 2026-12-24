// @vitest-environment happy-dom
/**
 * Cobrança C2 — a régua de cobrança: as regras puras (lib/financeiro/regua-cobranca) e a tela de Configurações (DOM):
 *  - rótulos e textos das etapas; ler a régua e o limite; o que não salva;
 *  - a etapa de hoje com a janela; já enviada; o limite; o modelo do e-mail; o histórico; a faixa de vencimentos;
 *  - a tela: lê o que está gravado, liga, tira e põe etapa, muda o limite e salva o que está na tela; o aviso do e-mail
 *    desligado; os clientes fora da régua (tirar e pôr de volta); a prévia do dia; sem Configurações › gerenciar, só vê;
 *    a leitura que falha trava o Salvar.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  chaveLembrete, decidirLembrete, detalheDoLembrete, etapaDoDia, lembreteDoVencimento, faixaDeVencimentos, lerMaxEnvios, lerRegua, modeloDaEtapa,
  motivoNaoSalvarRegua, MSG_REGUA, REGUA_PADRAO, rotuloEtapa, textoEtapa,
} from "@/lib/financeiro/regua-cobranca";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

describe("regras puras da régua de cobrança", () => {
  it("rótulos e textos das etapas", () => {
    expect([-3, 0, 1, 7].map(rotuloEtapa)).toEqual(["D-3", "D0", "D+1", "D+7"]);
    expect(textoEtapa(-3)).toBe("3 dias antes do vencimento");
    expect(textoEtapa(-1)).toBe("1 dia antes do vencimento");
    expect(textoEtapa(0)).toBe("no dia do vencimento");
    expect(textoEtapa(7)).toBe("7 dias depois do vencimento");
  });

  it("ler a régua e o limite: em ordem, sem repetir, nos limites; o resto vira o padrão", () => {
    expect(REGUA_PADRAO).toEqual([-3, 0, 3, 7]);
    expect(lerRegua([7, 0, -3, 0, 3.5, 200])).toEqual([-3, 0, 7]);
    expect(lerRegua([])).toEqual([-3, 0, 3, 7]);
    expect(lerRegua(null)).toEqual([-3, 0, 3, 7]);
    expect(lerMaxEnvios(2)).toBe(2);
    expect(lerMaxEnvios(0)).toBe(4);
    expect(lerMaxEnvios(21)).toBe(4);
  });

  it("o que não salva: régua vazia, repetida, fora dos limites, demais etapas; limite fora de 1 a 20", () => {
    expect(motivoNaoSalvarRegua({ dias: [-3, 0], maxEnvios: 2 })).toBeNull();
    expect(motivoNaoSalvarRegua({ dias: [], maxEnvios: 2 })).toBe(MSG_REGUA.diasInvalidos);
    expect(motivoNaoSalvarRegua({ dias: [0, 0], maxEnvios: 2 })).toBe(MSG_REGUA.diasInvalidos);
    expect(motivoNaoSalvarRegua({ dias: [-31], maxEnvios: 2 })).toBe(MSG_REGUA.diasInvalidos);
    expect(motivoNaoSalvarRegua({ dias: [91], maxEnvios: 2 })).toBe(MSG_REGUA.diasInvalidos);
    expect(motivoNaoSalvarRegua({ dias: [1.5], maxEnvios: 2 })).toBe(MSG_REGUA.diasInvalidos);
    expect(motivoNaoSalvarRegua({ dias: [1, 2, 3, 4, 5, 6, 7, 8, 9], maxEnvios: 2 })).toBe(MSG_REGUA.diasInvalidos);
    expect(motivoNaoSalvarRegua({ dias: [0], maxEnvios: 0 })).toBe(MSG_REGUA.maxInvalido);
    expect(motivoNaoSalvarRegua({ dias: [0], maxEnvios: 21 })).toBe(MSG_REGUA.maxInvalido);
  });

  it("a etapa de hoje: a última que chegou, dentro da janela de 3 dias", () => {
    const r = [-3, 0, 3, 7];
    expect(etapaDoDia(r, -5)).toBeNull();
    expect(etapaDoDia(r, -3)).toBe(-3);
    expect(etapaDoDia(r, -1)).toBe(-3);
    expect(etapaDoDia(r, 0)).toBe(0);
    expect(etapaDoDia(r, 2)).toBe(0);
    expect(etapaDoDia(r, 6)).toBe(3);
    expect(etapaDoDia(r, 10)).toBe(7);
    expect(etapaDoDia(r, 11)).toBeNull(); // vencida há muito tempo: nada
    expect(etapaDoDia([30], 33)).toBe(30);
  });

  it("decidir: sai a etapa de hoje; a já enviada não repete; o limite conta só as enviadas", () => {
    const r = [-3, 0, 3, 7];
    expect(decidirLembrete({ regua: r, maxEnvios: 4, atraso: 3, enviadas: [-3, 0] })).toEqual({ etapa: 3 });
    expect(decidirLembrete({ regua: r, maxEnvios: 4, atraso: 4, enviadas: [3] })).toEqual({ motivo: "JA_ENVIADA", etapa: 3 });
    expect(decidirLembrete({ regua: r, maxEnvios: 2, atraso: 7, enviadas: [-3, 0] })).toEqual({ motivo: "LIMITE", etapa: 7 });
    expect(decidirLembrete({ regua: r, maxEnvios: 4, atraso: 20, enviadas: [] })).toEqual({ motivo: "FORA_DA_ETAPA" });
  });

  it("a chave, o modelo do e-mail, o histórico e a faixa de vencimentos", () => {
    expect(chaveLembrete("cr1", "EMAIL", -3, "2026-12-10")).toBe("cr:cr1:EMAIL:-3:2026-12-10");
    // K-6: o lembrete vale para o vencimento dele; a chave antiga (sem a data) conta como do vencimento atual
    expect(lembreteDoVencimento("cr:cr1:EMAIL:-3:2026-12-10", "2026-12-10")).toBe(true);
    expect(lembreteDoVencimento("cr:cr1:EMAIL:-3:2026-12-10", "2027-01-10")).toBe(false);
    expect(lembreteDoVencimento("cr:cr1:EMAIL:-3", "2027-01-10")).toBe(true);
    expect([modeloDaEtapa(-3), modeloDaEtapa(0), modeloDaEtapa(3)]).toEqual(["LEMBRETE_VENCIMENTO", "LEMBRETE_VENCIMENTO", "COBRANCA_ATRASO"]);
    expect(detalheDoLembrete(0, "EMAIL", "a@x.com")).toBe("Lembrete automático D0 (no dia do vencimento) por e-mail para a@x.com");
    // A folga de 7 dias dos dois lados é o feriado emendado (a etapa espera o dia útil)
    expect(faixaDeVencimentos([-3, 0, 3, 7])).toEqual({ de: -17, ate: 7 });
  });
});

const avisos = vi.hoisted(() => ({ toast: vi.fn(), confirmar: vi.fn(async (_o: unknown) => true) }));
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<object>()), toast: avisos.toast, confirmar: avisos.confirmar }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: () => {} }),
  usePathname: () => "/configuracoes", useSearchParams: () => new URLSearchParams(),
}));

let root: Root;
let caixa: HTMLDivElement;
let leitura: any;
let falharLeitura = false;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];
let ReguaCobrancaConfig: typeof import("@/components/config/regua-cobranca-config").ReguaCobrancaConfig;
let PermissoesProvider: typeof import("@/components/providers/permissoes-provider").PermissoesProvider;

beforeAll(async () => {
  await import("@/components/ui/avisos");
  ({ ReguaCobrancaConfig } = await import("@/components/config/regua-cobranca-config"));
  ({ PermissoesProvider } = await import("@/components/providers/permissoes-provider"));
}, 120_000);
beforeEach(() => {
  chamadas.length = 0;
  avisos.toast.mockClear();
  falharLeitura = false;
  leitura = { ativa: false, dias: [-3, 0, 3, 7], maxEnvios: 4, emailAtivo: true, clientesFora: [{ id: "k2", nome: "Padaria Sol", nomeFantasia: null }] };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    const corpo = init.body ? JSON.parse(String(init.body)) : null;
    chamadas.push({ url, metodo, corpo });
    const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { "Content-Type": "application/json" } });
    if (url === "/api/clientes") return json([{ id: "k1", nome: "Condomínio Alfa" }, { id: "k2", nome: "Padaria Sol" }]);
    if (url.endsWith("/previa")) return json({ itens: [{ contaId: "cr1", numero: "R-10", descricao: "Manutenção", cliente: "Condomínio Alfa", vencimento: "2026-12-24", saldo: 350, etapa: -3, para: ["fin@alfa.com"], motivo: null }] });
    if (url.endsWith("/regua-cobranca/clientes")) return json({ clientesFora: corpo.ativa ? [] : [...leitura.clientesFora, { id: corpo.clienteId, nome: "Condomínio Alfa", nomeFantasia: null }] });
    if (metodo === "PUT") return json({ ativa: corpo.ativa, dias: [...corpo.dias].sort((a: number, b: number) => a - b), maxEnvios: corpo.maxEnvios });
    return falharLeitura ? json({ erro: "x" }, 500) : json(leitura);
  }));
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); });

const esperar = async () => { for (let i = 0; i < 5; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel);
const clicar = async (el: HTMLElement) => { await act(async () => { el.click(); }); await esperar(); };
const digitar = async (el: HTMLInputElement | HTMLSelectElement, v: string) => {
  await act(async () => {
    const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, v);
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
  });
};
async function montar(gerenciar = true) {
  const permissoes = permissoesTotais();
  permissoes.configuracoes.gerenciar = gerenciar;
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: createElement(ReguaCobrancaConfig) })); });
  await esperar();
}
const etapas = () => [...document.querySelectorAll<HTMLElement>("[data-regua-dias] [data-etapa]")].map((e) => Number(e.dataset.etapa));

describe("tela Régua de cobrança", () => {
  it("lê o que está gravado, liga, tira o D+7, põe o D+15, muda o limite e salva o que está na tela", async () => {
    await montar();
    expect(etapas()).toEqual([-3, 0, 3, 7]);
    expect($<HTMLInputElement>("[data-regua-max]")!.value).toBe("4");
    expect($("[data-regua-dias]")!.textContent).toContain("3 dias antes do vencimento");
    await clicar($("[data-regua-ativa] [role=switch]")!);
    await clicar($('[data-tirar-etapa="7"]')!);
    await digitar($<HTMLInputElement>("[data-nova-etapa-dias]")!, "15");
    await clicar($("[data-adicionar-etapa]")!);
    expect(etapas()).toEqual([-3, 0, 3, 15]);
    await digitar($<HTMLInputElement>("[data-regua-max]")!, "3");
    expect($("[data-regua-limite-curto]")!.textContent).toBe(MSG_REGUA.limiteMenorQueEtapas);
    await clicar($("[data-salvar-regua]")!);
    expect(chamadas.find((c) => c.metodo === "PUT")).toMatchObject({ url: "/api/configuracoes/regua-cobranca", corpo: { ativa: true, dias: [-3, 0, 3, 15], maxEnvios: 3 } });
    expect(avisos.toast).toHaveBeenCalledWith(MSG_REGUA.salvo);
  });

  it("etapa repetida ou no dia, e limite fora: a explicação, sem gravar", async () => {
    await montar();
    await digitar($<HTMLInputElement>("[data-nova-etapa-dias]")!, "3");
    await clicar($("[data-adicionar-etapa]")!);
    expect($("[data-campo-nome=dias] [data-erro-campo]")!.textContent).toBe(MSG_REGUA.diasInvalidos);
    await digitar($<HTMLSelectElement>("[data-nova-etapa-lado]")!, "antes");
    await digitar($<HTMLInputElement>("[data-nova-etapa-dias]")!, "1");
    await clicar($("[data-adicionar-etapa]")!);
    expect(etapas()).toEqual([-3, -1, 0, 3, 7]);
    await digitar($<HTMLInputElement>("[data-regua-max]")!, "0");
    await clicar($("[data-salvar-regua]")!);
    expect($("[data-campo-nome=maxEnvios] [data-erro-campo]")!.textContent).toBe(MSG_REGUA.maxInvalido);
    expect(chamadas.some((c) => c.metodo === "PUT")).toBe(false);
  });

  it("e-mail transacional desligado: o aviso com o link", async () => {
    leitura.emailAtivo = false;
    await montar();
    expect($("[data-regua-sem-email]")!.textContent).toContain(MSG_REGUA.semEmail);
    expect($<HTMLAnchorElement>("[data-regua-sem-email] a")!.getAttribute("href")).toBe("/configuracoes?secao=email");
  });

  it("clientes fora da régua: pôr de volta", async () => {
    await montar();
    expect($('[data-cliente-fora="k2"]')!.textContent).toContain("Padaria Sol");
    await clicar($('[data-voltar-cliente="k2"]')!);
    expect(chamadas.find((c) => c.url.endsWith("/regua-cobranca/clientes"))).toMatchObject({ metodo: "POST", corpo: { clienteId: "k2", ativa: true } });
    expect($("[data-regua-fora-vazio]")!.textContent).toBe(MSG_REGUA.vazioFora);
    expect(avisos.toast).toHaveBeenCalledWith(MSG_REGUA.clienteVolta);
  });

  it("a prévia do dia: a parcela, a etapa e para quem vai; Atualizar lê de novo", async () => {
    await montar();
    const linha = $('[data-previa-item="cr1"]')!;
    expect(linha.textContent).toContain("Condomínio Alfa");
    expect(linha.textContent).toContain("D-3");
    expect(linha.textContent).toContain("fin@alfa.com");
    expect($<HTMLAnchorElement>('[data-previa-item="cr1"] a')!.getAttribute("href")).toBe("/financeiro/contas-receber?conta=cr1");
    expect($("[data-previa-desligada]")).not.toBeNull();
    const antes = chamadas.filter((c) => c.url.endsWith("/previa")).length;
    await clicar($("[data-atualizar-previa]")!);
    expect(chamadas.filter((c) => c.url.endsWith("/previa")).length).toBe(antes + 1);
  });

  it("sem Configurações › gerenciar: só vê (sem Salvar, sem tirar cliente, campos travados)", async () => {
    await montar(false);
    expect($("[data-salvar-regua]")).toBeNull();
    expect($("[data-tirar-cliente]")).toBeNull();
    expect($('[data-voltar-cliente="k2"]')).toBeNull();
    expect($<HTMLInputElement>("[data-regua-max]")!.closest("fieldset")!.disabled).toBe(true);
  });

  it("a leitura que falha: o aviso e o Salvar travado (não grava a régua vazia)", async () => {
    falharLeitura = true;
    await montar();
    expect($("[data-regua-falha-leitura]")!.textContent).toBe("Não foi possível carregar a régua de cobrança. Tentar de novo");
    expect($<HTMLButtonElement>("[data-salvar-regua]")!.disabled).toBe(true);
  });
});
