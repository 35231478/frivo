// @vitest-environment happy-dom
/**
 * Cobrança C3 — a régua por WhatsApp: as regras puras (lib/financeiro/regua-cobranca) e a seção da tela (DOM):
 *  - o modelo da etapa, os valores das variáveis na ordem da régua (cortados ao tanto do modelo, sem quebra de linha);
 *  - o que não salva: ligar sem modelo, modelo que não existe/inativo, modelo com variáveis demais;
 *  - a tela: lê o que está gravado, mostra o exemplo do modelo escolhido, troca o modelo e salva junto com a régua;
 *    os avisos de sem módulo / sem número / sem modelos (e o interruptor travado); a prévia com o canal.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  detalheDoLembrete, modeloWhatsappDaEtapa, motivoNaoSalvarWhatsapp, MSG_REGUA_WHATSAPP, semModelosSumidos, valoresWhatsapp, VARIAVEIS_WHATSAPP, WHATSAPP_DESLIGADO,
} from "@/lib/financeiro/regua-cobranca";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

describe("regras puras do WhatsApp na régua", () => {
  const w = { ativo: true, modeloAntesId: "mA", modeloAtrasoId: "mB" };

  it("o modelo da etapa: até o vencimento (D-x, D0) e do atraso (D+x)", () => {
    expect([-3, 0, 1, 7].map((e) => modeloWhatsappDaEtapa(e, w))).toEqual(["mA", "mA", "mB", "mB"]);
    expect(modeloWhatsappDaEtapa(3, { ...w, modeloAtrasoId: null })).toBeNull();
  });

  it("os valores das variáveis: na ordem da régua, cortados ao tanto do modelo, sem quebra de linha nem vazio", () => {
    expect(VARIAVEIS_WHATSAPP).toHaveLength(4);
    const d = { cliente: "Alfa", valor: "R$ 10,00", vencimento: "10/02/2027", descricao: "Linha 1\n\tLinha 2" };
    expect(valoresWhatsapp(d, 4)).toEqual(["Alfa", "R$ 10,00", "10/02/2027", "Linha 1 Linha 2"]);
    expect(valoresWhatsapp(d, 2)).toEqual(["Alfa", "R$ 10,00"]);
    expect(valoresWhatsapp(d, 0)).toEqual([]);
    expect(valoresWhatsapp({ ...d, cliente: "  " }, 1)).toEqual(["-"]);
    expect(valoresWhatsapp({ ...d, descricao: "x".repeat(300) }, 4)[3]).toHaveLength(200);
  });

  it("o que não salva: ligar sem modelo; modelo que não está entre os ativos; mais de 4 variáveis. Desligado sem modelo salva", () => {
    const modelos = [{ id: "mA", variaveis: 4 }, { id: "mB", variaveis: 0 }, { id: "m5", variaveis: 5 }];
    expect(motivoNaoSalvarWhatsapp(w, modelos)).toBeNull();
    expect(motivoNaoSalvarWhatsapp(WHATSAPP_DESLIGADO, [])).toBeNull();
    expect(motivoNaoSalvarWhatsapp({ ativo: true, modeloAntesId: null, modeloAtrasoId: null }, modelos)).toBe(MSG_REGUA_WHATSAPP.escolhaModelo);
    expect(motivoNaoSalvarWhatsapp({ ...w, modeloAtrasoId: "sumiu" }, modelos)).toBe(MSG_REGUA_WHATSAPP.modeloInvalido);
    expect(motivoNaoSalvarWhatsapp({ ...w, modeloAntesId: "m5" }, modelos)).toBe(MSG_REGUA_WHATSAPP.muitasVariaveis);
    expect(motivoNaoSalvarWhatsapp({ ativo: false, modeloAntesId: "sumiu", modeloAtrasoId: null }, modelos)).toBe(MSG_REGUA_WHATSAPP.modeloInvalido);
  });

  it("VF-32: desligado, o modelo que sumiu vira Não mandar ao salvar (não trava a tela); ligado, segue recusado", () => {
    const modelos = [{ id: "mA", variaveis: 4 }];
    const desligado = semModelosSumidos({ ativo: false, modeloAntesId: "sumiu", modeloAtrasoId: "mA" }, modelos);
    expect(desligado).toEqual({ ativo: false, modeloAntesId: null, modeloAtrasoId: "mA" });
    expect(motivoNaoSalvarWhatsapp(desligado, modelos)).toBeNull();
    expect(semModelosSumidos({ ativo: false, modeloAntesId: "mA", modeloAtrasoId: null }, [])).toEqual(WHATSAPP_DESLIGADO);
    const ligado = { ativo: true, modeloAntesId: "sumiu", modeloAtrasoId: null };
    expect(semModelosSumidos(ligado, modelos)).toBe(ligado);
    expect(motivoNaoSalvarWhatsapp(semModelosSumidos(ligado, modelos), modelos)).toBe(MSG_REGUA_WHATSAPP.modeloInvalido);
  });

  it("o histórico da parcela diz o canal", () => {
    expect(detalheDoLembrete(3, "WHATSAPP", "+55 62 99999-0001")).toBe("Lembrete automático D+3 (3 dias depois do vencimento) por WhatsApp para +55 62 99999-0001");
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
const chamadas: { url: string; metodo: string; corpo: any }[] = [];
let ReguaCobrancaConfig: typeof import("@/components/config/regua-cobranca-config").ReguaCobrancaConfig;
let PermissoesProvider: typeof import("@/components/providers/permissoes-provider").PermissoesProvider;

const MODELOS = [
  { id: "mA", nome: "lembrete_vencimento", idioma: "pt_BR", corpo: "Olá, {{1}}. A parcela de {{2}} vence em {{3}} ({{4}}).", variaveis: 4 },
  { id: "mB", nome: "cobranca_atraso", idioma: "pt_BR", corpo: "{{1}}, a parcela de {{2}} venceu em {{3}}.", variaveis: 3 },
];

beforeAll(async () => {
  await import("@/components/ui/avisos");
  ({ ReguaCobrancaConfig } = await import("@/components/config/regua-cobranca-config"));
  ({ PermissoesProvider } = await import("@/components/providers/permissoes-provider"));
}, 120_000);
beforeEach(() => {
  chamadas.length = 0;
  avisos.toast.mockClear();
  leitura = {
    ativa: true, dias: [-3, 0, 3, 7], maxEnvios: 4, emailAtivo: true, clientesFora: [],
    whatsapp: { ativo: true, modeloAntesId: "mA", modeloAtrasoId: null },
    situacaoWhatsapp: { modulo: true, conectado: true, modelos: MODELOS },
  };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    const corpo = init.body ? JSON.parse(String(init.body)) : null;
    chamadas.push({ url, metodo, corpo });
    const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { "Content-Type": "application/json" } });
    if (url === "/api/clientes") return json([]);
    if (url.endsWith("/previa")) {
      return json({ itens: [
        { contaId: "cr1", numero: "R-10", descricao: "Manutenção", cliente: "Condomínio Alfa", vencimento: "2026-12-24", saldo: 350, etapa: -3, canal: "EMAIL", para: ["fin@alfa.com"], motivo: null },
        { contaId: "cr1", numero: "R-10", descricao: "Manutenção", cliente: "Condomínio Alfa", vencimento: "2026-12-24", saldo: 350, etapa: -3, canal: "WHATSAPP", para: ["+55 62 99999-0001"], motivo: null },
      ] });
    }
    if (metodo === "PUT") return json({ ativa: corpo.ativa, dias: corpo.dias, maxEnvios: corpo.maxEnvios, whatsapp: corpo.whatsapp });
    return json(leitura);
  }));
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); });

const esperar = async () => { for (let i = 0; i < 5; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel);
const clicar = async (el: HTMLElement) => { await act(async () => { el.click(); }); await esperar(); };
const escolher = async (el: HTMLSelectElement, v: string) => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(el, v);
    el.dispatchEvent(new Event("change", { bubbles: true }));
  });
};
async function montar(gerenciar = true) {
  const permissoes = permissoesTotais();
  permissoes.configuracoes.gerenciar = gerenciar;
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: createElement(ReguaCobrancaConfig) })); });
  await esperar();
}

describe("tela Régua de cobrança: WhatsApp", () => {
  it("lê o que está gravado, mostra o exemplo do modelo, escolhe o do atraso e salva junto com a régua", async () => {
    await montar();
    expect($("[data-regua-whatsapp-ativo] [role=switch]")!.getAttribute("aria-checked")).toBe("true");
    expect($<HTMLSelectElement>('[data-regua-modelo="modeloAntesId"]')!.value).toBe("mA");
    expect($('[data-regua-modelo-exemplo="modeloAntesId"]')!.textContent).toBe("Olá, Clima Total. A parcela de R$ 1.250,00 vence em 10/02/2027 (Manutenção mensal (1/12)).");
    expect($('[data-regua-modelo-exemplo="modeloAtrasoId"]')).toBeNull();
    expect($("[data-regua-whatsapp-variaveis]")!.textContent).toContain("{{1}} o nome do cliente");
    await escolher($<HTMLSelectElement>('[data-regua-modelo="modeloAtrasoId"]')!, "mB");
    expect($('[data-regua-modelo-exemplo="modeloAtrasoId"]')!.textContent).toBe("Clima Total, a parcela de R$ 1.250,00 venceu em 10/02/2027.");
    await clicar($("[data-salvar-regua]")!);
    expect(chamadas.find((c) => c.metodo === "PUT")!.corpo).toEqual({
      ativa: true, dias: [-3, 0, 3, 7], maxEnvios: 4, whatsapp: { ativo: true, modeloAntesId: "mA", modeloAtrasoId: "mB" },
      antes: { ativa: true, dias: [-3, 0, 3, 7], maxEnvios: 4, whatsapp: { ativo: true, modeloAntesId: "mA", modeloAtrasoId: null } },
    });
  });

  it("ligado sem modelo: a explicação, sem gravar", async () => {
    await montar();
    await escolher($<HTMLSelectElement>('[data-regua-modelo="modeloAntesId"]')!, "");
    await clicar($("[data-salvar-regua]")!);
    expect($("[data-campo-nome=modeloAntesId] [data-erro-campo]")!.textContent).toBe(MSG_REGUA_WHATSAPP.escolhaModelo);
    expect(chamadas.some((c) => c.metodo === "PUT")).toBe(false);
  });

  it.each([
    ["sem o módulo", { modulo: false, conectado: false, modelos: [] }, MSG_REGUA_WHATSAPP.semModulo, false],
    ["sem número", { modulo: true, conectado: false, modelos: [] }, MSG_REGUA_WHATSAPP.semNumero, true],
    ["sem modelos", { modulo: true, conectado: true, modelos: [] }, MSG_REGUA_WHATSAPP.semModelos, true],
  ])("%s: o aviso, o interruptor travado e sem escolha de modelo", async (_n, situacao, aviso, link) => {
    leitura.situacaoWhatsapp = situacao;
    leitura.whatsapp = WHATSAPP_DESLIGADO;
    await montar();
    expect($("[data-regua-whatsapp-aviso]")!.textContent).toContain(aviso);
    expect(!!$('[data-regua-whatsapp-aviso] a[href="/configuracoes/whatsapp"]')).toBe(link);
    expect($<HTMLButtonElement>("[data-regua-whatsapp-ativo] [role=switch]")!.disabled).toBe(true);
    expect($("[data-regua-modelo]")).toBeNull();
  });

  it("sem Configurações › gerenciar: vê, mas não muda o modelo", async () => {
    await montar(false);
    expect($<HTMLSelectElement>('[data-regua-modelo="modeloAntesId"]')!.closest("fieldset")!.disabled).toBe(true);
    expect($("[data-salvar-regua]")).toBeNull();
  });

  it("a prévia mostra o canal de cada lembrete", async () => {
    await montar();
    expect([...document.querySelectorAll<HTMLElement>('tr[data-previa-item="cr1"]')].map((l) => l.dataset.previaCanal)).toEqual(["EMAIL", "WHATSAPP"]);
    const wa = $('tr[data-previa-canal="WHATSAPP"]')!;
    expect(wa.textContent).toContain("WhatsApp");
    expect(wa.textContent).toContain("+55 62 99999-0001");
  });
});
