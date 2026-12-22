// @vitest-environment happy-dom
/**
 * Cobrança C7 — o "Pagar fatura" na aba Faturas (DOM de verdade):
 *  - aparece na fatura com valor a pagar (também na aberta); some na paga e sem os dados de pagar (cartão inativo);
 *  - a janela abre com a conta de pagamento do cartão, a data de hoje e o que falta; Registrar manda a fatura, a conta,
 *    a data e o valor para a rota do cartão; deu certo: aviso e a tela recarrega;
 *  - o erro do servidor aparece no campo e no aviso; sem conta para pagar, a explicação e o botão apagado.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { faturasDoCartao, MSG_PAGAR_FATURA, type MovimentoCartao } from "@/lib/financeiro/fatura-cartao";
import { formatarMoeda } from "@/lib/utils";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const nav = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: nav.refresh, replace: vi.fn(), prefetch: vi.fn(), back: () => {} }),
  usePathname: () => "/financeiro/contas-financeiras/cartao", useSearchParams: () => new URLSearchParams(),
}));
const avisos = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<object>()), toast: avisos.toast }));

const D = { diaFechamento: 5, diaVencimento: 12 };
const mov = (id: string, dia: string, valor: number, o: Partial<MovimentoCartao> = {}): MovimentoCartao => ({
  id, origem: "PAGAMENTO", tipo: "SAIDA", dia, valor, descricao: `Compra ${id}`, nome: "Posto Sol", numero: id, href: "", categoriaId: null, parcela: null, ...o,
});
// jan/2027: 300,30 com 100 pago (falta 200,30); fev/2027 (aberta): 50; dez/2026: paga
const MOVIMENTOS = [
  mov("z", "2026-11-20", 70), mov("pz", "2026-12-08", 70, { origem: "TRANSFERENCIA", tipo: "ENTRADA", nome: "Inter PJ" }),
  mov("a", "2026-12-20", 100.1), mov("b", "2027-01-04", 200.2), mov("c", "2027-01-05", 50),
  mov("p", "2027-01-10", 100, { origem: "TRANSFERENCIA", tipo: "ENTRADA", nome: "Inter PJ" }),
];
const PAGAR = { cartaoId: "cartao", hoje: "2027-01-20", contaPadraoId: "cc", contas: [{ id: "cx", nome: "Caixa" }, { id: "cc", nome: "Inter PJ" }] };

let FaturasCartao: typeof import("@/components/financeiro/faturas-cartao").FaturasCartao;
let root: Root;
let caixa: HTMLDivElement;
let resposta: () => Response;
const chamadas: { url: string; corpo: any }[] = [];
beforeAll(async () => { ({ FaturasCartao } = await import("@/components/financeiro/faturas-cartao")); }, 120_000);
beforeEach(() => {
  chamadas.length = 0; avisos.toast.mockClear(); nav.refresh.mockClear();
  resposta = () => new Response(JSON.stringify({ id: "t9" }), { status: 201, headers: { "Content-Type": "application/json" } });
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    chamadas.push({ url: String(url), corpo: init.body ? JSON.parse(String(init.body)) : null });
    return resposta();
  }));
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); });

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel);
const esperar = async () => { for (let i = 0; i < 4; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
async function montar(o: { mes?: string | null; pagar?: typeof PAGAR | null } = {}) {
  await act(async () => {
    root.render(createElement(FaturasCartao, {
      faturas: faturasDoCartao(MOVIMENTOS, D, "2027-01-20"), mes: o.mes ?? null, hrefFatura: (m: string) => `?fatura=${m}`, hrefEditar: "/editar",
      pagar: o.pagar === undefined ? PAGAR : o.pagar,
    }));
  });
}
const clicar = async (sel: string) => { await act(async () => { $<HTMLButtonElement>(sel)!.click(); }); await esperar(); };

describe("Pagar fatura", () => {
  it("aparece na fatura a pagar e na aberta; some na paga e sem os dados de pagar", async () => {
    await montar();
    expect($("[data-pagar-fatura]")!.dataset.pagarFatura).toBe("2027-01");
    await montar({ mes: "2027-02" });
    expect($("[data-pagar-fatura]")!.dataset.pagarFatura).toBe("2027-02");
    await montar({ mes: "2026-12" });
    expect($("[data-fatura-situacao]")!.textContent).toBe("Paga");
    expect($("[data-pagar-fatura]")).toBeNull();
    await montar({ pagar: null });
    expect($("[data-pagar-fatura]")).toBeNull();
  });

  it("a janela abre com a conta do cartão, hoje e o que falta; Registrar manda tudo para a rota do cartão", async () => {
    await montar();
    await clicar("[data-pagar-fatura]");
    const janela = $("[data-janela-pagar-fatura]")!;
    expect(janela.textContent).toContain(`Falta pagar ${formatarMoeda(200.3)}`);
    expect($<HTMLSelectElement>('[data-campo-pagar="contaOrigemId"]')!.value).toBe("cc");
    expect($<HTMLInputElement>('[data-campo-pagar="valor"]')!.value).toContain("200,30");
    await clicar("[data-confirmar-pagar-fatura]");
    expect(chamadas).toEqual([{ url: "/api/contas-bancarias/cartao/pagar-fatura", corpo: { mes: "2027-01", contaOrigemId: "cc", data: "2027-01-20", valor: 200.3 } }]);
    expect(avisos.toast).toHaveBeenCalledWith(MSG_PAGAR_FATURA.pago("jan/2027"));
    expect(nav.refresh).toHaveBeenCalled();
    expect($("[data-janela-pagar-fatura]")).toBeNull();
  });

  it("trocar a conta vai no corpo", async () => {
    await montar();
    await clicar("[data-pagar-fatura]");
    const sel = $<HTMLSelectElement>('[data-campo-pagar="contaOrigemId"]')!;
    await act(async () => { sel.value = "cx"; sel.dispatchEvent(new Event("change", { bubbles: true })); });
    await clicar("[data-confirmar-pagar-fatura]");
    expect(chamadas[0].corpo.contaOrigemId).toBe("cx");
  });

  it("o erro do servidor aparece no campo e no aviso; a janela fica aberta", async () => {
    const erro = MSG_PAGAR_FATURA.passaDoValor(formatarMoeda(200.3));
    resposta = () => new Response(JSON.stringify({ erro, campos: { valor: erro } }), { status: 400, headers: { "Content-Type": "application/json" } });
    await montar();
    await clicar("[data-pagar-fatura]");
    await clicar("[data-confirmar-pagar-fatura]");
    expect(avisos.toast).toHaveBeenCalledWith(erro, "erro");
    expect($("[data-janela-pagar-fatura]")!.textContent).toContain(erro);
    expect(nav.refresh).not.toHaveBeenCalled();
  });

  it("sem conta para pagar: a explicação e Registrar apagado", async () => {
    await montar({ pagar: { ...PAGAR, contas: [] } });
    await clicar("[data-pagar-fatura]");
    expect($("[data-sem-contas]")).not.toBeNull();
    expect($<HTMLButtonElement>("[data-confirmar-pagar-fatura]")!.disabled).toBe(true);
  });
});
