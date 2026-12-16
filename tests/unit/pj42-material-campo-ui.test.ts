// @vitest-environment happy-dom
/**
 * PJ4.2 (item 17) — as telas do material de campo por contrato (componentes reais, num DOM de verdade). Prova:
 *  - o formulário do contrato tem "Materiais usados nas OS deste contrato" com as 3 opções; o contrato NOVO já vem
 *    marcado pelo padrão (empresa "Incluso" → Incluso; empresa "Cobrado à parte" + cliente de fatura única → Junto na
 *    fatura do mês; + outro cliente → Cobrança à parte); trocar à mão vence o padrão;
 *  - o contrato que já existia (sem a opção) mostra "Como antes (regra da empresa)" marcado e salvar sem mexer manda
 *    nulo (não muda nada); escolher uma opção manda a opção;
 *  - na OS: o aviso de cada modo; "Faturar materiais" só na cobrança à parte, com a permissão e com material a faturar;
 *    desabilitado com item a conferir; chama a rota e mostra a fatura;
 *  - a prévia da medição agrupa por OS (com o total) e avisa o que ficou de fora por esperar a conferência;
 *  - alvos de toque ≥ 44px.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";
import { ROTULO_CAMPO_CONTRATO, ROTULO_MODO, ROTULO_SEM_MODO, avisoDoModoNaOs, type MaterialConferido } from "@/lib/contratos/materiais-campo";

const nav = vi.hoisted(() => ({ sp: new URLSearchParams(), refresh: 0 }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => nav.sp,
  usePathname: () => "/contratos/novo",
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => { nav.refresh++; } }),
}));
const avisos = vi.hoisted(() => ({ confirmar: true, toasts: [] as [string, string | undefined][] }));
vi.mock("@/components/ui/avisos", async (orig) => ({
  ...(await orig<typeof import("@/components/ui/avisos")>()),
  confirmar: vi.fn(async () => avisos.confirmar),
  toast: vi.fn((m: string, t?: string) => { avisos.toasts.push([m, t]); }),
}));

type Resp = unknown | ((init?: RequestInit) => unknown);
let rotas: Record<string, Resp> = {};
const chamadas: { url: string; metodo: string; corpo: any }[] = [];
const CLIENTE = { id: "c1", nome: "Hospital (fictício)", endereco: "Rua A", numero: "10", bairro: "Centro", cidade: "Belo Horizonte", estado: "MG", cep: "30140-000" };

let root: Root;
let caixa: HTMLDivElement;
beforeAll(async () => { await import("@/components/forms/contrato-form"); }, 120_000);
const flush = async () => { for (let i = 0; i < 5; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
const $ = <T extends Element = HTMLElement>(sel: string) => caixa.querySelector(sel) as T | null;
const $$ = (sel: string) => [...caixa.querySelectorAll(sel)];
async function render(el: any) {
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root.render(el); });
  await flush();
}
async function clicar(el: Element | null) {
  expect(el).toBeTruthy();
  await act(async () => { (el as HTMLElement).click(); });
  await flush();
}

beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  nav.sp = new URLSearchParams("clienteId=c1");
  nav.refresh = 0;
  avisos.confirmar = true;
  avisos.toasts = [];
  chamadas.length = 0;
  rotas = {
    "GET /api/clientes": [{ id: "c1", nome: "Hospital (fictício)" }],
    "GET /api/clientes/c1": CLIENTE,
    "GET /api/unidades?clienteId=c1": [],
    "GET /api/tecnicos?tipo=RESPONSAVEL_TECNICO": [],
    "GET /api/tipos-os": [],
    "GET /api/tecnicos": [],
    "GET /api/cadastros/servicos?ativo=todos": [],
    "POST /api/unidades": (init?: RequestInit) => ({ id: "u-novo", ...JSON.parse(String(init?.body)) }),
  };
  globalThis.fetch = vi.fn(async (u: any, init?: RequestInit) => {
    const metodo = (init?.method ?? "GET").toUpperCase();
    const url = String(u);
    chamadas.push({ url, metodo, corpo: init?.body ? JSON.parse(String(init.body)) : null });
    const r = rotas[`${metodo} ${url}`];
    if (r === undefined) return new Response("{}", { status: 404 });
    const corpo = typeof r === "function" ? (r as any)(init) : r;
    const status = (corpo as any)?.__status ?? 200;
    return new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });
  }) as any;
});
afterEach(async () => {
  await act(async () => root?.unmount());
  caixa?.remove();
});

/* ═════════════ o formulário do contrato ═════════════ */

describe("formulário do contrato — materiais usados nas OS", () => {
  async function montarForm(regraMateriaisEmpresa: "INCLUSO" | "A_PARTE", initialData?: any) {
    const { ContratoForm } = await import("@/components/forms/contrato-form");
    const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
    await render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: createElement(ContratoForm, { initialData, regraMateriaisEmpresa }) }));
    // Contratos PR2: os materiais na fatura ficam nas Opções avançadas (fechadas, como no CA)
    expect($("[data-materiais-campo-contrato]")).toBeNull();
    await clicar($("[data-mais-opcoes]"));
  }
  const opcoes = () => $$("[data-modo-materiais]").map((l) => l.getAttribute("data-modo-materiais"));
  const marcada = () => $$("[data-modo-materiais]").find((l) => (l.querySelector("input") as HTMLInputElement).checked)?.getAttribute("data-modo-materiais");
  const radio = (modo: string) => $<HTMLInputElement>(`[data-modo-materiais="${modo}"] input`)!;
  const escolher = async (modo: string) => { await act(async () => { radio(modo).click(); }); await flush(); };
  const editar = (extra: Record<string, unknown> = {}) => ({
    id: "ct1", clienteId: "c1", numero: "CT-1", tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", periodicidade: "MENSAL",
    dataInicio: new Date("2026-11-01"), valorMensal: 1000, unidades: [], anexos: [], reajustes: [], historicoStatus: [], recorrenciasLocais: [], ...extra,
  });
  const salvar = async () => {
    rotas["PUT /api/contratos/ct1"] = { id: "ct1" };
    await clicar($$("button").find((b) => b.textContent?.trim() === "Salvar")!);
    return chamadas.find((c) => c.metodo === "PUT" && c.url === "/api/contratos/ct1")!.corpo;
  };

  it("o bloco com o rótulo e as 3 opções (contrato novo), cada uma com a explicação; alvos ≥ 44px", async () => {
    await montarForm("INCLUSO");
    const bloco = $("[data-materiais-campo-contrato]")!;
    expect(bloco.getAttribute("role")).toBe("radiogroup");
    expect(bloco.textContent).toContain(ROTULO_CAMPO_CONTRATO);
    expect(opcoes()).toEqual(["JUNTO_FATURA", "A_PARTE", "INCLUSO"]);
    expect($$("[data-modo-materiais]").map((l) => l.querySelector("span")!.textContent!.trim())).toEqual([ROTULO_MODO.JUNTO_FATURA, ROTULO_MODO.A_PARTE, ROTULO_MODO.INCLUSO]);
    expect(bloco.textContent).toContain("depois de conferido");
    expect(bloco.textContent).not.toContain(ROTULO_SEM_MODO);
    for (const l of $$("[data-modo-materiais]")) expect(l.className).toContain("min-h-[44px]");
    expect(new Set($$('input[name="materiaisCampo"]').map((i) => (i as HTMLInputElement).type))).toEqual(new Set(["radio"]));
  });

  it("novo: a empresa não cobra materiais → já vem “Incluso no contrato”", async () => {
    rotas["GET /api/clientes/c1"] = { ...CLIENTE, tipoFaturamento: "FATURA_UNICA" };
    await montarForm("INCLUSO");
    expect(marcada()).toBe("INCLUSO");
  });

  it("novo: a empresa cobra à parte e o cliente tem fatura única → já vem “Junto na fatura do mês”", async () => {
    rotas["GET /api/clientes/c1"] = { ...CLIENTE, tipoFaturamento: "FATURA_UNICA" };
    await montarForm("A_PARTE");
    expect(marcada()).toBe("JUNTO_FATURA");
  });

  it("novo: a empresa cobra à parte e o cliente fatura de outro jeito → já vem “Cobrança à parte”; a escolha à mão vence", async () => {
    rotas["GET /api/clientes/c1"] = { ...CLIENTE, tipoFaturamento: "COM_APROVACAO" };
    await montarForm("A_PARTE");
    expect(marcada()).toBe("A_PARTE");
    await escolher("INCLUSO");
    expect(marcada()).toBe("INCLUSO");
  });

  it("existente sem a opção: “Como antes (regra da empresa)” marcado; salvar sem mexer manda nulo", async () => {
    nav.sp = new URLSearchParams();
    await montarForm("A_PARTE", editar());
    expect(opcoes()).toEqual(["antes", "JUNTO_FATURA", "A_PARTE", "INCLUSO"]);
    expect(marcada()).toBe("antes");
    expect($('[data-modo-materiais="antes"]')!.textContent).toContain(ROTULO_SEM_MODO);
    const corpo = await salvar();
    expect(corpo).toHaveProperty("materiaisCampo", null);
  });

  it("existente sem a opção: escolher “Junto na fatura do mês” manda a opção", async () => {
    nav.sp = new URLSearchParams();
    await montarForm("INCLUSO", editar());
    await escolher("JUNTO_FATURA");
    expect(marcada()).toBe("JUNTO_FATURA");
    expect((await salvar()).materiaisCampo).toBe("JUNTO_FATURA");
  });

  it("existente com a opção: mostra a gravada (sem “Como antes”) e não troca pelo padrão do cliente", async () => {
    nav.sp = new URLSearchParams();
    rotas["GET /api/clientes/c1"] = { ...CLIENTE, tipoFaturamento: "FATURA_UNICA" };
    await montarForm("A_PARTE", editar({ materiaisCampo: "INCLUSO" }));
    expect(opcoes()).toEqual(["JUNTO_FATURA", "A_PARTE", "INCLUSO"]);
    expect(marcada()).toBe("INCLUSO");
    expect((await salvar()).materiaisCampo).toBe("INCLUSO");
  });
});

/* ═════════════ na OS: onde o material vai ser cobrado ═════════════ */

describe("OS de contrato — MateriaisDoContrato", () => {
  async function montarOs(p: { modo: any; aConferir?: number; aFaturar?: number; podeFaturar?: boolean }) {
    const { MateriaisDoContrato } = await import("@/components/os/materiais-do-contrato");
    await render(createElement(MateriaisDoContrato, { osId: "os1", aConferir: 0, aFaturar: 0, podeFaturar: true, ...p }));
  }
  const botao = () => $<HTMLButtonElement>("[data-faturar-materiais]");

  it("o aviso de cada modo; sem a opção, nada aparece", async () => {
    for (const modo of ["JUNTO_FATURA", "A_PARTE", "INCLUSO"] as const) {
      await montarOs({ modo, aFaturar: 1 });
      expect($("[data-materiais-contrato]")!.textContent).toContain(avisoDoModoNaOs(modo)!);
      expect(!!botao()).toBe(modo === "A_PARTE");
      await act(async () => root.unmount()); caixa.remove();
    }
    await montarOs({ modo: null, aFaturar: 1 });
    expect(caixa.innerHTML).toBe("");
  });

  it("“Faturar materiais”: só com a permissão e com material a faturar", async () => {
    await montarOs({ modo: "A_PARTE", aFaturar: 1, podeFaturar: false });
    expect(botao()).toBeNull();
    await act(async () => root.unmount()); caixa.remove();
    await montarOs({ modo: "A_PARTE", aFaturar: 0 });
    expect(botao()).toBeNull();
  });

  it("com item a conferir: o botão fica desabilitado e o aviso pede a conferência", async () => {
    await montarOs({ modo: "A_PARTE", aFaturar: 2, aConferir: 1 });
    expect(botao()!.disabled).toBe(true);
    expect($("[data-materiais-contrato]")!.textContent).toContain("Confira os itens acima antes de faturar.");
  });

  it("faturar: confirma, chama a rota, avisa e mostra o link da fatura (alvos ≥ 44px)", async () => {
    rotas["POST /api/ordens/os1/materiais-campo/faturar"] = { fatura: { id: "m9", numero: "MED-9" }, total: 180, itens: 1 };
    await montarOs({ modo: "A_PARTE", aFaturar: 1 });
    expect(botao()!.className).toContain("min-h-[44px]");
    expect(botao()!.disabled).toBe(false);
    await clicar(botao());
    expect(chamadas.filter((c) => c.metodo === "POST").map((c) => c.url)).toEqual(["/api/ordens/os1/materiais-campo/faturar"]);
    expect(avisos.toasts).toEqual([["Fatura MED-9 criada com 1 material.", undefined]]);
    expect(nav.refresh).toBe(1);
    const link = $<HTMLAnchorElement>("[data-fatura-materiais]")!;
    expect([link.getAttribute("href"), link.textContent, link.className.includes("min-h-[44px]")]).toEqual(["/financeiro/medicoes/m9", "Abrir a fatura MED-9", true]);
    expect(botao()).toBeNull();
  });

  it("faturar: cancelado no confirmar não chama a rota; erro do servidor vira aviso de erro", async () => {
    avisos.confirmar = false;
    await montarOs({ modo: "A_PARTE", aFaturar: 1 });
    await clicar(botao());
    expect(chamadas.some((c) => c.metodo === "POST")).toBe(false);
    avisos.confirmar = true;
    rotas["POST /api/ordens/os1/materiais-campo/faturar"] = { __status: 400, erro: "Nada a faturar." };
    await clicar(botao());
    expect(avisos.toasts).toEqual([["Nada a faturar.", "erro"]]);
    expect(botao()).toBeTruthy();
  });
});

/* ═════════════ a prévia na medição ═════════════ */

describe("medição — MateriaisCampoMedicao", () => {
  const mat = (osId: string, osNumero: string, itemId: string, descricao: string, quantidade: number, valorUnitario: number): MaterialConferido =>
    ({ itemId, osId, osNumero, descricao, produtoId: "p1", quantidade, valorUnitario, valorTotal: quantidade * valorUnitario });
  async function montarPrevia(materiais: MaterialConferido[], aConferir = 0) {
    const { MateriaisCampoMedicao } = await import("@/components/medicao/materiais-campo-medicao");
    await render(createElement(MateriaisCampoMedicao, { materiais, aConferir }));
  }
  const sp = (t: string | null | undefined) => (t ?? "").replace(/ /g, " ").replace(/\s+/g, " ").trim();

  it("agrupa por OS (na ordem), com o total de cada uma e o total geral", async () => {
    await montarPrevia([mat("o1", "OS-0001", "i1", "Capacitor 35 µF", 2, 60), mat("o2", "OS-0002", "i2", "Gás R410A (kg)", 1.5, 100), mat("o1", "OS-0001", "i3", "Fita", 1, 10)]);
    const grupos = $$("[data-materiais-da-os]");
    expect(grupos.map((g) => g.getAttribute("data-materiais-da-os"))).toEqual(["OS-0001", "OS-0002"]);
    expect(sp(grupos[0].querySelector("div")!.textContent)).toBe("OS-0001R$ 130,00");
    expect(grupos[0].querySelector("a")!.getAttribute("href")).toBe("/ordens/o1");
    expect(grupos[0].querySelectorAll("li").length).toBe(2);
    expect(sp(grupos[1].querySelector("li")!.textContent)).toBe("Gás R410A (kg)1,5 × R$ 100,00 = R$ 150,00");
    expect(sp($("[data-total-materiais]")!.textContent)).toBe("Total dos materiaisR$ 280,00");
    expect($("[data-materiais-a-conferir]")).toBeNull();
  });

  it("avisa o que espera a conferência (e ficou de fora), com o atalho para a lista de OS filtrada", async () => {
    await montarPrevia([mat("o1", "OS-0001", "i1", "Capacitor", 1, 60)], 2);
    const aviso = $("[data-materiais-a-conferir]")!;
    expect(sp(aviso.textContent)).toContain("2 materiais de campo ainda esperam a conferência e não entraram nesta medição.");
    expect(aviso.querySelector("a")!.getAttribute("href")).toBe("/ordens?material=conferir&periodo=todos");
    expect($("[data-total-materiais]")).toBeNull(); // uma OS só: o total dela basta
  });

  it("só a conferir (nada conferido): mostra o aviso no singular; sem nada, não aparece", async () => {
    await montarPrevia([], 1);
    expect(sp($("[data-materiais-a-conferir]")!.textContent)).toContain("1 material de campo ainda espera a conferência e não entrou nesta medição.");
    expect($$("[data-materiais-da-os]")).toHaveLength(0);
    await act(async () => root.unmount()); caixa.remove();
    await montarPrevia([], 0);
    expect(caixa.innerHTML).toBe("");
  });
});
