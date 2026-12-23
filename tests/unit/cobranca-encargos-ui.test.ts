// @vitest-environment happy-dom
/**
 * Cobrança C1, na tela:
 *  - Configurar cobranças: os dois meios, o texto dos limites e o aviso aparece ao digitar acima do limite;
 *  - Informar recebimento atrasado por Pix: mostra a multa e os juros do padrão; "Aplicar" preenche os campos e o total;
 *    outra forma (dinheiro) ou no prazo: nada.
 */
import { formatarData } from "@/lib/utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";
import { chaveHojeBR } from "@/lib/fuso";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));

let root: Root;
let caixa: HTMLDivElement;
let respostas: Record<string, unknown>;

beforeEach(() => {
  respostas = {};
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const r = Object.entries(respostas).find(([k]) => url.startsWith(k))?.[1] ?? [];
    return new Response(JSON.stringify(r), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); });

async function montar(el: ReturnType<typeof createElement>) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: el })); });
  await act(async () => {});
}
const doc = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/[\u00a0\u202f]/g, " ").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { await act(async () => { (el as HTMLElement).click(); }); };
async function digitar(el: HTMLInputElement | HTMLSelectElement | null, valor: string) {
  await act(async () => {
    const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, valor);
    el!.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
  });
}

const PADRAO = { BOLETO: { multaPercentual: 2, jurosPercentualMes: 1 }, PIX: { multaPercentual: 2, jurosPercentualMes: 3 } };

describe("Configurar cobranças", () => {
  it("os dois meios, o texto dos limites e o aviso ao passar de 2% de multa", async () => {
    respostas["/api/configuracoes/cobrancas"] = PADRAO;
    const { CobrancasConfig } = await import("@/components/config/cobrancas-config");
    await montar(createElement(CobrancasConfig));
    expect([...document.querySelectorAll("[data-meio]")].map((e) => e.getAttribute("data-meio"))).toEqual(["BOLETO", "PIX"]);
    expect(txt(doc("[data-limites-legais]"))).toContain("Código de Defesa do Consumidor, art. 52, § 1º");
    // juros do Pix em 3%: já avisa
    expect(txt(doc("[data-avisos-legais=PIX]"))).toBe("Juros de 3% ao mês: acima de 1% ao mês, confira com o contador se o contrato prevê essa taxa.");
    expect(doc("[data-avisos-legais=BOLETO]")).toBeNull();
    await digitar(doc<HTMLInputElement>("[data-multa-meio=BOLETO]"), "5");
    expect(txt(doc("[data-avisos-legais=BOLETO]"))).toBe("Multa de 5%: acima de 2% não vale para cliente consumidor (CDC, art. 52, § 1º).");
  });
});

describe("Informar recebimento atrasado", () => {
  async function abrir(o: { forma: string; vencimento: string; encargosPadrao?: typeof PADRAO | null }) {
    const { PainelInformar } = await import("@/components/financeiro/detalhe/painel-informar");
    await montar(createElement(PainelInformar, {
      aberto: true, tipo: "receita", numero: "CR-953", valorParcela: 2815.5, saldo: 2815.5,
      inicial: { formaPagamento: o.forma, contaBancariaId: "cb1" }, motivoValor: () => null,
      vencimento: o.vencimento, encargosPadrao: o.encargosPadrao === undefined ? PADRAO : o.encargosPadrao,
      onCancelar: () => {}, onConfirmar: async () => null,
    }));
    // A data abre no vencimento (como no Conta Azul): o cliente pagou hoje
    const data = doc<HTMLInputElement>('[aria-label="Data do recebimento"]');
    expect(data!.value).toBe(formatarData(o.vencimento));
    await digitar(data, formatarData(chaveHojeBR()));
  }

  it("Pix 13 dias depois: mostra o padrão; Aplicar preenche multa, juros e o total", async () => {
    await abrir({ forma: "PIX", vencimento: chaveHojeBR(-13) });
    expect(txt(doc("[data-sugestao-encargos] p"))).toBe("13 dias depois do vencimento. Pelo padrão do Pix: multa R$ 56,31 e juros R$ 36,60.");
    expect(txt(doc("[data-aplicar-encargos]"))).toBe("Aplicar multa e juros");
    await clicar(doc("[data-aplicar-encargos]"));
    expect(doc("[data-aplicar-encargos]")).toBeNull();
    expect(txt(doc("[data-encargos-aplicados]"))).toBe("Aplicados");
    expect(txt(doc("[data-total-informar]"))).toBe("Total RecebidoR$ 2.908,41");
  });

  it("trocar para dinheiro tira a sugestão; no prazo ou sem padrão, nada aparece", async () => {
    await abrir({ forma: "PIX", vencimento: chaveHojeBR(-3) });
    expect(doc("[data-sugestao-encargos]")).not.toBeNull();
    await digitar(doc<HTMLSelectElement>("[data-forma-informar]"), "DINHEIRO");
    expect(doc("[data-sugestao-encargos]")).toBeNull();
    act(() => root.unmount()); caixa.remove();
    await abrir({ forma: "PIX", vencimento: chaveHojeBR() });
    expect(doc("[data-sugestao-encargos]")).toBeNull();
    act(() => root.unmount()); caixa.remove();
    await abrir({ forma: "BOLETO", vencimento: chaveHojeBR(-30), encargosPadrao: null });
    expect(doc("[data-sugestao-encargos]")).toBeNull();
  });
});
