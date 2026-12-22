// @vitest-environment happy-dom
/**
 * Conciliação bancária, PR2 — a janela Desfazer conciliação (3 opções do Conta Azul) num DOM de verdade, e as regras
 * puras (lib/financeiro/conciliacao-desfazer):
 *  - abre com a prévia: a linha do banco, o lançamento ligado; "Apenas desfazer" já vem escolhido;
 *  - a opção que não serve fica desabilitada com o motivo; o motivo é pedido para voltar para em aberto e excluir;
 *  - o botão diz o que vai acontecer e manda o modo; a recusa do servidor aparece na janela;
 *  - os textos: recebido/pago e a transferência; o primeiro impedimento leva o número quando são vários.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  bloqueiosDoDesfazer, lerModoDesfazer, msgOrigemProtegida, MSG_DESFAZER, opcoesDoDesfazer, origemProtegidaDespesa, origemProtegidaReceita,
  type LancamentoDesfazer, type PreviaDesfazer,
} from "@/lib/financeiro/conciliacao-desfazer";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const avisos = vi.hoisted(() => ({ toast: vi.fn(), confirmar: vi.fn(async (_o: unknown) => true) }));
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<object>()), toast: avisos.toast, confirmar: avisos.confirmar }));

const lanc = (x: Partial<LancamentoDesfazer> = {}): LancamentoDesfazer => ({
  tipo: "RECEITA", id: "cr3", baixaId: "rc3", numero: "R-3", descricao: "Serviço R-3", valor: 400, estornar: null, excluir: null, ...x,
});
const PREVIA: PreviaDesfazer = {
  linha: { itemId: "i5", dia: "2026-12-05", valor: 400, descricao: "TED FATURA", conta: "Itaú" },
  lancamentos: [lanc({ excluir: msgOrigemProtegida("fatura") })],
  bloqueio: { ESTORNAR: null, EXCLUIR: msgOrigemProtegida("fatura") },
  outrasLinhas: 0,
};

let root: Root;
let caixa: HTMLDivElement;
let respostas: Record<string, { status: number; corpo: unknown }>;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];
let DesfazerConciliacao: typeof import("@/components/financeiro/conciliacao/desfazer-conciliacao").DesfazerConciliacao;

beforeAll(async () => {
  await import("@/components/ui/avisos");
  ({ DesfazerConciliacao } = await import("@/components/financeiro/conciliacao/desfazer-conciliacao"));
}, 120_000);
beforeEach(() => {
  chamadas.length = 0;
  avisos.toast.mockClear();
  respostas = {
    "GET /api/financeiro/conciliacao/desfazer": { status: 200, corpo: PREVIA },
    "POST /api/financeiro/conciliacao/desfazer": { status: 200, corpo: { ok: true } },
  };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    chamadas.push({ url, metodo, corpo: init.body ? JSON.parse(String(init.body)) : null });
    const chave = Object.keys(respostas).find((k) => { const [m, u] = k.split(" "); return m === metodo && url.startsWith(u); });
    const r = chave ? respostas[chave] : { status: 404, corpo: {} };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); });

const esperar = async () => { for (let i = 0; i < 5; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
async function abrir(onFechar = vi.fn()) {
  await act(async () => { root.render(createElement(DesfazerConciliacao, { movimento: "r-rc3", onFechar })); });
  await esperar();
  return onFechar;
}
const opcao = (m: string) => caixa.querySelector<HTMLElement>(`[data-modo-desfazer="${m}"]`)!;
const radio = (m: string) => opcao(m).querySelector<HTMLInputElement>("input[type=radio]")!;
const botao = () => caixa.querySelector<HTMLButtonElement>("[data-confirmar-desfazer]")!;
const clicar = async (el: HTMLElement) => { await act(async () => { el.click(); }); await esperar(); };
const digitar = async (el: HTMLTextAreaElement, v: string) => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
};

describe("janela Desfazer conciliação", () => {
  it("abre com a linha do banco, o lançamento e as 3 opções; Apenas desfazer já escolhido; excluir apagado com o porquê", async () => {
    await abrir();
    expect(chamadas[0]).toMatchObject({ metodo: "GET", url: "/api/financeiro/conciliacao/desfazer?movimento=r-rc3" });
    const linha = caixa.querySelector("[data-linha-banco]")!.textContent!;
    expect(linha).toContain("Itaú");
    expect(linha).toContain("05/12/2026");
    expect(linha).toContain("TED FATURA");
    expect(caixa.querySelector("[data-lancamento-ligado=RECEITA]")!.textContent).toContain("R-3");
    expect(radio("MANTER").checked).toBe(true);
    expect(opcao("MANTER").textContent).toContain("O lançamento continua recebido no Frivo.");
    expect(radio("ESTORNAR").disabled).toBe(false);
    expect(radio("EXCLUIR").disabled).toBe(true);
    expect(opcao("EXCLUIR").querySelector("[data-motivo-bloqueio]")!.textContent).toBe("Lançamento de fatura não se exclui pela conciliação: escolha voltar para em aberto.");
    expect(caixa.querySelector("[data-motivo-desfazer]")).toBeNull();
    expect(botao().textContent).toBe("Desfazer conciliação");
  });

  it("Apenas desfazer: manda MANTER, sem motivo; avisa e fecha", async () => {
    const onFechar = await abrir();
    await clicar(botao());
    expect(chamadas.at(-1)).toMatchObject({ metodo: "POST", corpo: { movimento: "r-rc3", modo: "MANTER" } });
    expect(chamadas.at(-1)!.corpo.motivo).toBeUndefined();
    expect(avisos.toast).toHaveBeenCalledWith("Conciliação desfeita.");
    expect(onFechar).toHaveBeenCalledWith(true);
  });

  it("voltar para em aberto: pede o motivo, o botão muda, e manda ESTORNAR com o motivo", async () => {
    const onFechar = await abrir();
    await clicar(radio("ESTORNAR"));
    expect(botao().textContent).toBe("Desfazer e voltar para em aberto");
    await clicar(botao());
    expect(caixa.querySelector("[data-erro-desfazer]")!.textContent).toBe("Informe o motivo.");
    expect(chamadas.filter((c) => c.metodo === "POST")).toHaveLength(0);
    await digitar(caixa.querySelector<HTMLTextAreaElement>("[data-motivo-desfazer]")!, "Conciliei no lançamento errado");
    await clicar(botao());
    expect(chamadas.at(-1)).toMatchObject({ metodo: "POST", corpo: { movimento: "r-rc3", modo: "ESTORNAR", motivo: "Conciliei no lançamento errado" } });
    expect(avisos.toast).toHaveBeenCalledWith("Conciliação desfeita e lançamento de volta em aberto.");
    expect(onFechar).toHaveBeenCalledWith(true);
  });

  it("a recusa do servidor aparece na janela, que fica aberta", async () => {
    respostas["POST /api/financeiro/conciliacao/desfazer"] = { status: 409, corpo: { erro: "Conta em perda: reverta a perda antes de estornar." } };
    const onFechar = await abrir();
    await clicar(radio("ESTORNAR"));
    await digitar(caixa.querySelector<HTMLTextAreaElement>("[data-motivo-desfazer]")!, "Baixa errada");
    await clicar(botao());
    expect(caixa.querySelector("[data-erro-desfazer]")!.textContent).toBe("Conta em perda: reverta a perda antes de estornar.");
    expect(onFechar).not.toHaveBeenCalled();
  });

  it("transferência conciliada nas duas contas: excluir avisa que a outra linha também volta", async () => {
    respostas["GET /api/financeiro/conciliacao/desfazer"] = { status: 200, corpo: {
      ...PREVIA, lancamentos: [lanc({ tipo: "TRANSFERENCIA", id: "t1", baixaId: null, numero: "", descricao: "Depósito do caixa", estornar: MSG_DESFAZER.transferenciaSemBaixa })],
      bloqueio: { ESTORNAR: MSG_DESFAZER.transferenciaSemBaixa, EXCLUIR: null }, outrasLinhas: 1,
    } };
    await abrir();
    expect(radio("ESTORNAR").disabled).toBe(true);
    expect(opcao("EXCLUIR").textContent).toContain("Desfazer e excluir a transferência");
    await clicar(radio("EXCLUIR"));
    expect(caixa.querySelector("[data-aviso-outra-conta]")).not.toBeNull();
    expect(botao().textContent).toBe("Desfazer e excluir a transferência");
  });

  it("a linha que já não está conciliada: o porquê e Voltar", async () => {
    respostas["GET /api/financeiro/conciliacao/desfazer"] = { status: 409, corpo: { erro: "Este lançamento não está conciliado." } };
    const onFechar = await abrir();
    expect(caixa.querySelector("[data-desfazer-conciliacao-erro]")!.textContent).toContain("Este lançamento não está conciliado.");
    await clicar([...caixa.querySelectorAll("button")].find((b) => b.textContent === "Voltar")!);
    expect(onFechar).toHaveBeenCalledWith(false);
  });
});

describe("regras do desfazer", () => {
  it("origens protegidas da receita e da despesa", () => {
    expect(origemProtegidaReceita({ medicaoId: "m" })).toBe("fatura");
    expect(origemProtegidaReceita({ orcamentoId: "o" })).toBe("orçamento ou OS");
    expect(origemProtegidaReceita({ contratoId: "c" })).toBe("contrato");
    expect(origemProtegidaReceita({})).toBeNull();
    expect(origemProtegidaDespesa({ notaCompraId: "n" })).toBe("NF de compra");
    expect(origemProtegidaDespesa({ despesaCampo: true })).toBe("despesa de campo");
    expect(origemProtegidaDespesa({ reembolsoDeCampo: true })).toBe("despesa de campo");
    expect(origemProtegidaDespesa({})).toBeNull();
  });

  it("o primeiro impedimento trava a opção; com vários lançamentos, leva o número", () => {
    expect(bloqueiosDoDesfazer([lanc()])).toEqual({ ESTORNAR: null, EXCLUIR: null });
    expect(bloqueiosDoDesfazer([lanc({ numero: "R-8" }), lanc({ numero: "R-9", excluir: "Cancele o boleto antes de excluir." })]))
      .toEqual({ ESTORNAR: null, EXCLUIR: "R-9: Cancele o boleto antes de excluir." });
    expect(bloqueiosDoDesfazer([])).toEqual({ ESTORNAR: MSG_DESFAZER.semLancamento, EXCLUIR: MSG_DESFAZER.semLancamento });
  });

  it("os textos: recebido ou pago, e a transferência", () => {
    expect(opcoesDoDesfazer([{ tipo: "DESPESA" }]).MANTER.texto).toBe("O lançamento continua pago no Frivo.");
    expect(opcoesDoDesfazer([{ tipo: "RECEITA" }]).MANTER.texto).toBe("O lançamento continua recebido no Frivo.");
    expect(opcoesDoDesfazer([{ tipo: "TRANSFERENCIA" }]).EXCLUIR.titulo).toBe("Desfazer e excluir a transferência");
    expect(lerModoDesfazer("ESTORNAR")).toBe("ESTORNAR");
    expect(lerModoDesfazer("APAGAR")).toBeNull();
  });
});
