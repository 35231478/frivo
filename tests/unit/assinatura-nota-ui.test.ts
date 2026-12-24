// @vitest-environment happy-dom
/**
 * Nota fiscal da mensalidade, as telas num DOM de verdade (API simulada):
 *  - painel do dono: em branco, diz o que falta e a chave não liga; sem a chave do Asaas, também não; completa, liga com
 *    confirmação; a recusada mostra o motivo e Tentar de novo;
 *  - empresa: a nota na linha do pagamento (número com o PDF, em emissão ou nada).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { CONFIG_NOTA_VAZIA, faltasDaNota } from "@/lib/assinatura/nota-regras";
import { NotaDono } from "@/components/assinatura/nota-dono";
import { HistoricoPagamento } from "@/components/assinatura/historico-pagamento";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const avisos = vi.hoisted(() => ({ toast: vi.fn(), confirmar: vi.fn(async () => true) }));
vi.mock("@/components/ui/avisos", async (orig) => ({ ...(await orig<object>()), toast: avisos.toast, confirmar: avisos.confirmar }));

let root: Root | undefined;
let resposta: { status: number; corpo: unknown };
let chamadas: { url: string; metodo: string; corpo: any }[] = [];
beforeEach(() => {
  chamadas = [];
  avisos.toast.mockClear(); avisos.confirmar.mockClear();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    chamadas.push({ url: String(url), metodo: String(init.method ?? "GET"), corpo: init.body ? JSON.parse(String(init.body)) : undefined });
    return new Response(JSON.stringify(resposta.corpo), { status: resposta.status });
  }));
});
afterEach(() => { act(() => root?.unmount()); root = undefined; document.body.innerHTML = ""; vi.unstubAllGlobals(); });
async function montar(el: any) {
  const div = document.createElement("div");
  document.body.appendChild(div);
  root = createRoot(div);
  await act(async () => { root!.render(el); });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  return div;
}
async function clicar(el: Element | null) {
  expect(el).not.toBeNull();
  await act(async () => { (el as HTMLElement).click(); });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}

const CHEIA = { ...CONFIG_NOTA_VAZIA, servicoNome: "Serviço fictício", servicoCodigo: "99.99", regime: "SIMPLES" as const, aliquotaIss: 2.5, issRetido: false, retencaoPis: 0, retencaoCofins: 0, retencaoCsll: 0, retencaoInss: 0, retencaoIr: 0 };
const painel = (o: object = {}, config: any = CONFIG_NOTA_VAZIA): any => ({
  modo: "real", faltaSql: false, ligada: false, config, faltas: faltasDaNota(config), atualizadoEm: null, atualizadoPor: null, pendentes: [], assinaturasComErro: [], emitidas: 0, ...o,
});
const chave = (d: Element) => d.querySelector('[role="switch"]') as HTMLButtonElement;

describe("painel do dono: Nota fiscal", () => {
  it("em branco: nenhum campo vem preenchido, diz o que falta e não liga", async () => {
    const d = await montar(createElement(NotaDono, { inicial: painel() }));
    expect([...d.querySelectorAll("[data-nota-campo]")].map((x) => (x as HTMLInputElement).value).every((v) => v === "")).toBe(true);
    expect(d.querySelector("[data-nota-faltas]")?.textContent).toMatch(/^Falta preencher: nome do serviço, código do serviço, regime tributário, alíquota do ISS, ISS retido/);
    expect(chave(d).disabled).toBe(true);
  });
  it("completa e sem a chave do Asaas: não liga; a busca também não", async () => {
    const d = await montar(createElement(NotaDono, { inicial: painel({ modo: "desligado" }, CHEIA) }));
    expect(d.querySelector("[data-nota-faltas]")?.textContent).toBe("Falta a chave do Asaas.");
    expect(chave(d).disabled).toBe(true);
    expect((d.querySelector("[data-nota-buscar]") as HTMLButtonElement).disabled).toBe(true);
    expect(chamadas).toEqual([]);
  });
  it("completa: liga com confirmação", async () => {
    const d = await montar(createElement(NotaDono, { inicial: painel({}, CHEIA) }));
    expect(d.querySelector("[data-nota-faltas]")).toBeNull();
    resposta = { status: 200, corpo: painel({ ligada: true }, CHEIA) };
    await clicar(chave(d));
    expect(avisos.confirmar).toHaveBeenCalledWith(expect.objectContaining({ titulo: "Ligar a nota fiscal automática?" }));
    expect(chamadas).toEqual([{ url: "/api/admin/assinaturas/nota", metodo: "POST", corpo: { acao: "ligar" } }]);
    expect(chave(d).getAttribute("aria-checked")).toBe("true");
  });
  it("recusada: empresa, fatura, motivo e Tentar de novo; a estornada não tem o botão", async () => {
    const p = { cobrancaId: "c1", empresaNome: "Clima Fictícia", vencimento: "2027-03-05", valorCentavos: 39700, tipo: "RECUSADA", motivo: "Código do serviço inválido.", tentativas: 1 };
    const mudou = vi.fn();
    const d = await montar(createElement(NotaDono, { inicial: painel({ ligada: true, pendentes: [p, { ...p, cobrancaId: "c2", tipo: "ESTORNADA" }] }, CHEIA), aoMudar: mudou }));
    const linhas = d.querySelectorAll("[data-nota-pendente]");
    expect(linhas[0].textContent?.replace(/\u00a0/g, " ")).toBe("Clima FictíciaRecusadaFatura de 05/03/2027 · R$ 397,00 · 1 nova tentativaCódigo do serviço inválido.Tentar de novo");
    expect(linhas[1].querySelector("button")).toBeNull();
    resposta = { status: 200, corpo: painel({ ligada: true }, CHEIA) };
    await clicar(linhas[0].querySelector("[data-nota-tentar]"));
    expect(chamadas).toEqual([{ url: "/api/admin/assinaturas/nota", metodo: "POST", corpo: { acao: "tentar", cobrancaId: "c1" } }]);
    expect(d.querySelector("[data-sem-problema]")).not.toBeNull();
    expect(mudou).toHaveBeenCalledWith(0);
  });
});

describe("empresa: a nota na linha do pagamento", () => {
  it("emitida com o número e o PDF; em emissão; sem nota", async () => {
    const f = { valorCentavos: 39700, vencimento: "2027-03-05", situacao: "PAGA", forma: "PIX", link: null, pagaEm: "2027-03-05T00:00:00.000Z", periodo: { de: "2027-03-05", ate: "2027-04-04" }, planoNome: "Essencial", valorCheioCentavos: 39700, cartao: null };
    resposta = { status: 200, corpo: { notas: { c1: "https://asaas.exemplo/1.pdf" }, numeros: { c1: "41" }, emEmissao: ["c2"] } };
    const d = await montar(createElement(HistoricoPagamento, { cobrancas: [{ id: "c1", ...f }, { id: "c2", ...f }, { id: "c3", ...f }] as any }));
    const linhas = [...d.querySelectorAll("tr[data-fatura]")].map((l) => l.querySelector("[data-nota-fatura]")!);
    expect(linhas.map((x) => [x.getAttribute("data-nota-fatura"), x.textContent])).toEqual([["emitida", "Nº 41"], ["em-emissao", "Em emissão"], ["sem", "–"]]);
    expect(linhas[0].getAttribute("href")).toBe("https://asaas.exemplo/1.pdf");
    expect([...d.querySelectorAll("[data-fatura-cartao]")].map((x) => x.querySelector("[data-nota-fatura]")?.textContent ?? null)).toEqual(["Nº 41", "Em emissão", null]);
    await clicar(d.querySelectorAll("tr[data-fatura]")[1].querySelector("[data-acao=menu]"));
    expect(document.querySelector('[data-menu-acoes] [data-item="baixar-nota"]')?.getAttribute("title")).toBe("Nota em emissão.");
  });
});
