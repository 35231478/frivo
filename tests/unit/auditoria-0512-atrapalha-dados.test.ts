// @vitest-environment happy-dom
/**
 * Auditoria 05/12 (pontas soltas do app do técnico), PR 2 "atrapalha" — o que o técnico vê quando o sinal é ruim:
 *  - A13: as buscas das telas têm prazo (30 s, o mesmo do motor) e, falhando, "Tentar de novo" (Desempenho, Dados de
 *    pagamento, QR do equipamento, Minhas comissões);
 *  - A12: Minhas comissões (detalhe) com "Tentar de novo";
 *  - A21: o QR lido na OS, com sinal, diz o que o servidor respondeu (vinculado, recusado com o motivo, ou a enviar);
 *  - A22: a trava "sem equipamento" dita para o técnico (sem "tipo de OS", sem QR com o módulo desligado, e o que
 *    precisa de sinal).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { PRAZO_BUSCA_MS, PrazoEsgotado, buscarComPrazo } from "@/lib/tecnico/buscar-com-prazo";
import { PRAZO_LEITURA_MS } from "@/lib/tecnico/offline/motor";
import { MSG_SCAN_ENVIAR, respostaDoScan, textoDoScan } from "@/lib/tecnico/resposta-scan";
import { MSG_JUSTIFICAR_SEM_SINAL, textoSemEquipamentoNoApp } from "@/lib/tecnico/sem-equipamento-app";
import type { OperacaoFila } from "@/lib/tecnico/offline/tipos";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));

let root: Root | undefined;
let caixa: HTMLDivElement | undefined;
afterEach(() => {
  if (root) act(() => root!.unmount());
  caixa?.remove(); root = undefined; caixa = undefined;
  vi.unstubAllGlobals(); vi.useRealTimers();
});
const esperar = async (n = 6) => { for (let i = 0; i < n; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
async function esperarAte(cond: () => boolean, msg: string) { for (let i = 0; i < 100; i++) { if (cond()) return; await esperar(1); } throw new Error(`não aconteceu: ${msg}`); }
const $ = (sel: string) => caixa!.querySelector(sel) as HTMLElement | null;
async function montar(el: any) {
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(el); });
  await esperar();
}
const clicar = async (el: Element | null) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const json = (c: unknown, s = 200) => new Response(JSON.stringify(c), { status: s, headers: { "content-type": "application/json" } });

describe("A13 — buscas com prazo", () => {
  it("o prazo é o mesmo das leituras do motor offline", () => {
    expect(PRAZO_BUSCA_MS).toBe(PRAZO_LEITURA_MS);
  });

  it("conexão pendurada: depois do prazo, aborta o pedido e falha (o spinner não roda minutos)", async () => {
    vi.useFakeTimers();
    let sinal: AbortSignal | undefined;
    const pendurado = vi.fn((_u: string, init?: RequestInit) => { sinal = init?.signal ?? undefined; return new Promise<Response>(() => {}); });
    const p = buscarComPrazo("/api/tecnico/pagamento", {}, PRAZO_BUSCA_MS, pendurado as unknown as typeof fetch);
    const resultado = p.then(() => "ok", (e) => e);
    await vi.advanceTimersByTimeAsync(PRAZO_BUSCA_MS - 1);
    expect(sinal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await resultado).toBeInstanceOf(PrazoEsgotado);
    expect(sinal?.aborted).toBe(true);
  });

  it("resposta a tempo: devolve a resposta (e não deixa relógio correndo)", async () => {
    vi.useFakeTimers();
    const r = await buscarComPrazo("/x", {}, 1000, (async () => json({ ok: 1 })) as unknown as typeof fetch);
    expect(r.status).toBe(200);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("Dados de pagamento: sem conexão mostra o aviso com 'Tentar de novo'; tocando, busca de novo e mostra os dados", async () => {
    let falhar = true;
    const f = vi.fn(async () => { if (falhar) throw new TypeError("Failed to fetch"); return json({ destino: { tipo: "PIX" }, resumo: "PIX · e-mail j***@x.test" }); });
    vi.stubGlobal("fetch", f);
    const { DadosPagamentoApp } = await import("@/components/tecnico/dados-pagamento-app");
    await montar(createElement(DadosPagamentoApp));
    await esperarAte(() => !!$("[data-dados-pagamento-erro]"), "erro");
    falhar = false;
    await clicar($("[data-tentar-de-novo]"));
    await esperarAte(() => !!$("[data-dados-pagamento-resumo]"), "dados depois de tentar de novo");
    expect(f).toHaveBeenCalledTimes(2);
    expect((f.mock.calls[0] as unknown[])[1]).toHaveProperty("signal"); // com prazo
  });

  it("Desempenho: erro com 'Tentar de novo' (antes, só a frase, e a tela parava ali)", async () => {
    let falhar = true;
    const f = vi.fn(async () => { if (falhar) throw new TypeError("Failed to fetch"); return json({ participa: false, ficha: null }); });
    vi.stubGlobal("fetch", f);
    const { DesempenhoTecnico } = await import("@/components/tecnico/desempenho");
    await montar(createElement(DesempenhoTecnico));
    await esperarAte(() => !!$("[data-erro-desempenho]"), "erro");
    expect($("[data-erro-desempenho]")!.textContent).toBe("Não foi possível carregar o desempenho.Sem sinal. O desempenho aparece quando o sinal voltar. Tentar de novo");
    falhar = false;
    await clicar($("[data-tentar-de-novo]"));
    await esperarAte(() => !!$("[data-nao-participa]"), "desempenho depois de tentar de novo");
  });

  it("QR do equipamento (ficha): sem conexão ou servidor fora, 'Tentar de novo'; QR desconhecido (recusa) não oferece repetir", async () => {
    let resposta: () => Promise<Response> = async () => { throw new TypeError("Failed to fetch"); };
    vi.stubGlobal("fetch", vi.fn(() => resposta()));
    const { VistaFichaEquipamento } = await import("@/components/tecnico/qr-equipamento");
    await montar(createElement(VistaFichaEquipamento, { valor: "QR-1" }));
    await esperarAte(() => $("[data-ficha-erro]")?.getAttribute("data-ficha-erro") === "sem-sinal", "sem sinal");
    resposta = async () => json({ erro: "Instabilidade" }, 503);
    await clicar($("[data-tentar-de-novo]"));
    await esperarAte(() => $("[data-ficha-erro]")?.getAttribute("data-ficha-erro") === "erro", "erro do servidor");
    expect($("[data-ficha-erro] [data-tentar-de-novo]")).toBeTruthy();
    resposta = async () => json({ erro: "QR não reconhecido" }, 404);
    await clicar($("[data-ficha-erro] [data-tentar-de-novo]"));
    await esperarAte(() => !!$("[data-ficha-erro]") && $("[data-ficha-erro]")!.textContent!.includes("QR não reconhecido"), "recusa");
    expect($("[data-ficha-erro] [data-tentar-de-novo]")).toBeNull();
  });
});

describe("A12 — Minhas comissões (detalhe)", () => {
  it("não carregou: diz o que fazer e tem 'Tentar de novo'; tocando, o extrato aparece", async () => {
    let falhar = true;
    const f = vi.fn(async () => (falhar ? json({}, 500) : json({ vendas: [], totais: { prevista: 10, liberada: 0, paga: 0 }, papeis: null })));
    vi.stubGlobal("fetch", f);
    const { MinhasComissoes } = await import("@/components/perfil/minhas-comissoes");
    await montar(createElement(MinhasComissoes));
    await esperarAte(() => !!$("[data-erro-comissoes]"), "erro");
    falhar = false;
    await clicar($("[data-erro-comissoes] [data-tentar-de-novo]"));
    await esperarAte(() => !!$("[data-minhas-comissoes]"), "extrato");
    expect($("[data-total='prevista']")!.textContent).toContain("10,00");
  });

  it("recarregar (um envio confirmado no app): pede o extrato de novo sem apagar o que está na tela", async () => {
    let prevista = 10;
    const f = vi.fn(async () => json({ vendas: [], totais: { prevista, liberada: 0, paga: 0 }, papeis: null }));
    vi.stubGlobal("fetch", f);
    const { MinhasComissoes } = await import("@/components/perfil/minhas-comissoes");
    await montar(createElement(MinhasComissoes, { recarregar: 0 }));
    await esperarAte(() => !!$("[data-minhas-comissoes]"), "extrato");
    prevista = 22.5;
    await act(async () => { root!.render(createElement(MinhasComissoes, { recarregar: 1 })); });
    await esperarAte(() => $("[data-total='prevista']")!.textContent!.includes("22,50"), "extrato novo");
    expect(f).toHaveBeenCalledTimes(2);
  });
});

describe("A21 — o QR lido na OS, com sinal, espera a resposta do servidor", () => {
  const op = (o: Partial<OperacaoFila>): OperacaoFila => ({ id: "x", tipo: "scan", atividadeId: "a1", valor: "QR-9", em: "", criadoEm: "", estado: "pendente", tentativas: 0, ...o } as unknown as OperacaoFila);
  const motorCom = (fila: OperacaoFila[]) => ({ sincronizar: vi.fn(async () => {}), banco: { fila: async () => fila } });

  it("o servidor recusou: o motivo aparece na hora (não mais 'QR enviado')", async () => {
    const m = motorCom([op({ seq: 1, estado: "erro", erro: "Equipamento de outro cliente." })]);
    const r = await respostaDoScan(m, "a1", "QR-9");
    expect(m.sincronizar).toHaveBeenCalledWith(true);
    expect(r).toMatchObject({ estado: "recusado", motivo: "Equipamento de outro cliente." });
    const [texto, tipo] = textoDoScan(r);
    expect(tipo).toBe("erro");
    expect(texto).toContain("QR não vinculado: Equipamento de outro cliente");
    expect(texto).toContain("Sincronização");
    expect(texto).not.toContain("QR enviado");
  });

  it("aceito (enviada ou já fora da fila): vinculado; a leitura mais nova do mesmo QR é a que vale", async () => {
    expect(await respostaDoScan(motorCom([]), "a1", "QR-9")).toEqual({ estado: "ok" });
    const r = await respostaDoScan(motorCom([op({ seq: 1, estado: "erro", erro: "antiga" }), op({ seq: 2, estado: "enviada" })]), "a1", "QR-9");
    expect(r).toEqual({ estado: "ok" });
    expect(textoDoScan(r)[1]).toBe("sucesso");
  });

  it("a rede caiu no meio: fica a enviar (o aviso de antes, que agora é verdade)", async () => {
    const r = await respostaDoScan(motorCom([op({ seq: 3, estado: "pendente" })]), "a1", "QR-9");
    expect(r).toEqual({ estado: "aEnviar" });
    expect(textoDoScan(r)).toEqual([MSG_SCAN_ENVIAR, "info"]);
  });
});

describe("A22 — a trava sem equipamento, dita para o técnico", () => {
  const base = { naoAtendidos: 0, temEquipamentos: true, temQr: true, podeJustificar: true };

  it("nunca manda 'usar um tipo de OS' (é do escritório)", () => {
    for (const s of [base, { ...base, podeJustificar: false }, { ...base, temQr: false }, { ...base, naoAtendidos: 2 }]) {
      const t = textoSemEquipamentoNoApp(s);
      expect(`${t.oQueFazer} ${t.saida}`).not.toContain("tipo de OS");
    }
  });

  it("com o módulo QR desligado, não oferece ler o QR", () => {
    expect(textoSemEquipamentoNoApp(base).oQueFazer).toContain("leia o QR Code ou escolha na lista");
    const semQr = textoSemEquipamentoNoApp({ ...base, temQr: false }).oQueFazer;
    expect(semQr).not.toContain("QR");
    expect(semQr).toContain("escolha na lista");
  });

  // Ajustado pela decisão N13: antes dizia que justificar "precisa de sinal" (o motivo ia fora da fila); agora o motivo
  // vai NA FILA, junto do "Concluir" — o texto diz que dá para justificar também sem sinal (e não depende mais do sinal)
  it("N13: diz que dá para justificar mesmo sem sinal (vai na fila); antes, sem sinal, o botão sumia calado", () => {
    expect(textoSemEquipamentoNoApp(base).saida).toBe(MSG_JUSTIFICAR_SEM_SINAL);
    expect(MSG_JUSTIFICAR_SEM_SINAL).toContain("Conclua justificando o motivo");
    expect(MSG_JUSTIFICAR_SEM_SINAL).toContain("mesmo sem sinal");
    expect(MSG_JUSTIFICAR_SEM_SINAL).not.toContain("precisa de sinal");
  });

  it("sem permissão de concluir OS: o caminho é o escritório; com vinculados por fazer: abrir e responder", () => {
    expect(textoSemEquipamentoNoApp({ ...base, podeJustificar: false }).saida).toContain("Fale com o escritório");
    expect(textoSemEquipamentoNoApp({ ...base, naoAtendidos: 1 }).oQueFazer).toBe("O equipamento desta OS ainda não foi atendido: abra o equipamento e preencha o que falta.");
    expect(textoSemEquipamentoNoApp({ ...base, naoAtendidos: 3 }).oQueFazer).toContain("Os 3 equipamentos desta OS");
  });
});
