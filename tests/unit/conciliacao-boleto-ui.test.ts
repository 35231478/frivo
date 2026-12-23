// @vitest-environment happy-dom
/**
 * Aviso do boleto ao conciliar (DOM de verdade):
 *  - o par com conta a receber de boleto emitido mostra o aviso com Conferir no banco e Cancelar boleto;
 *  - Conferir chama a conferência que já existe; Cancelar pede confirmação e chama o cancelamento que já existe
 *    (DELETE do boleto da conta); Voltar na confirmação não chama nada; o banco dizendo "já pago" vira aviso de erro;
 *  - sem Contas a receber, os dois ficam apagados com a explicação e não chamam nada;
 *  - o par sem boleto não mostra nada; conciliar o par com boleto avisa que o boleto continua valendo;
 *  - na busca de lançamento, o selo "Boleto emitido";
 *  - a regra pura: só recebimento e conta a receber em aberto.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { MSG_BOLETO_AO_CONCILIAR as MSG, temBoletoEmitido, type CandidatoFrivo } from "@/lib/financeiro/conciliacao";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: () => {} }),
  usePathname: () => "/financeiro/contas-financeiras/c1", useSearchParams: () => new URLSearchParams(""),
}));
const avisos = vi.hoisted(() => ({ toast: vi.fn(), confirmar: vi.fn(async (_o: unknown) => true) }));
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<object>()), toast: avisos.toast, confirmar: avisos.confirmar }));

const perms = (contasReceber = true): Permissoes => {
  const p = permissoesTotais();
  p.financeiro.contasReceber = contasReceber;
  return p;
};

const candidato = (o: Partial<CandidatoFrivo>): CandidatoFrivo => ({
  chave: "cr:x", origem: "RECEBER_ABERTA", tipo: "ENTRADA", dia: "2026-12-05", valor: 100, descricao: "Serviço R-1", nome: "João", numero: "R-1", href: "/x", contaBancariaId: "c1", ...o,
});

describe("regra pura", () => {
  it("avisa só no recebimento e na conta a receber em aberto com o id da conta", () => {
    expect(temBoletoEmitido(candidato({ boletoEmitidoContaId: "cr1" }))).toBe(true);
    expect(temBoletoEmitido(candidato({ origem: "RECEBIMENTO", chave: "r:1", boletoEmitidoContaId: "cr1" }))).toBe(true);
    expect(temBoletoEmitido(candidato({ boletoEmitidoContaId: null }))).toBe(false);
    expect(temBoletoEmitido(candidato({}))).toBe(false);
    expect(temBoletoEmitido(candidato({ origem: "PAGAR_ABERTA", tipo: "SAIDA", boletoEmitidoContaId: "cr1" }))).toBe(false);
    expect(temBoletoEmitido(candidato({ origem: "TRANSFERENCIA", boletoEmitidoContaId: "cr1" }))).toBe(false);
  });
});

let root: Root;
let caixa: HTMLDivElement;
const chamadas: { url: string; metodo: string }[] = [];
let resposta: (url: string, metodo: string) => Response;
let AbaPendentes: typeof import("@/components/financeiro/conciliacao/aba-pendentes").AbaPendentes;
let JanelasConciliacao: typeof import("@/components/financeiro/conciliacao/janelas").JanelasConciliacao;
let PermissoesProvider: typeof import("@/components/providers/permissoes-provider").PermissoesProvider;

beforeAll(async () => {
  await import("@/components/ui/avisos");
  ({ AbaPendentes } = await import("@/components/financeiro/conciliacao/aba-pendentes"));
  ({ JanelasConciliacao } = await import("@/components/financeiro/conciliacao/janelas"));
  ({ PermissoesProvider } = await import("@/components/providers/permissoes-provider"));
}, 120_000);
const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { "Content-Type": "application/json" } });
beforeEach(() => {
  chamadas.length = 0;
  avisos.toast.mockClear();
  avisos.confirmar.mockReset();
  avisos.confirmar.mockImplementation(async () => true);
  resposta = (url) => json(url.includes("/api/cadastros/") ? [] : url.includes("/buscar") ? { candidatos: BUSCA } : { ok: true });
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    if (metodo !== "GET" || String(url).includes("/buscar")) chamadas.push({ url: String(url), metodo });
    return resposta(String(url), metodo);
  }));
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); });

const esperar = async () => { for (let i = 0; i < 5; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel);
const CONTA = { id: "c1", nome: "Inter", tipo: "CORRENTE", ativo: true };
const LINHA = { id: "i1", dia: "2026-12-05", valor: 100, descricao: "PIX JOAO", documento: null };
const BUSCA = [candidato({ chave: "cr:crB", boletoEmitidoContaId: "crB" }), candidato({ chave: "cr:crS", descricao: "Sem boleto" })];

async function montar(par: CandidatoFrivo | null, p = perms()) {
  const aba = createElement(AbaPendentes, {
    conta: CONTA, pares: [{ linha: LINHA, par }], resumo: { todos: 1, recebimentos: 1, pagamentos: 0 },
    aviso: null, importou: true, hoje: "2026-12-10", contas: [CONTA],
  });
  const janelas = createElement(JanelasConciliacao, { conta: CONTA, mes: "2026-12", preferencias: { exata: true, aproximada: true, conciliarExata: false, conciliarAproximada: false }, children: aba as ReactNode });
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: p, children: janelas })); });
  await esperar();
}
const clicar = async (sel: string) => { await act(async () => { $<HTMLButtonElement>(sel)!.click(); }); await esperar(); };

describe("o par com boleto emitido", () => {
  it("mostra o aviso com a explicação; Conferir no banco chama a conferência da conta", async () => {
    resposta = (url) => json(url.endsWith("/boleto/situacao") ? { conferencia: "EMITIDO", situacaoBanco: "A_RECEBER", mudou: false } : { ok: true });
    await montar(candidato({ chave: "cr:crB", boletoEmitidoContaId: "crB" }));
    const aviso = $("[data-par=i1] [data-aviso-boleto=crB]")!;
    expect(aviso.textContent).toContain(MSG.aviso);
    expect(aviso.textContent).toContain(MSG.explicacao);
    await clicar("[data-boleto-conferir]");
    expect(chamadas).toEqual([{ url: "/api/contas-receber/crB/boleto/situacao", metodo: "POST" }]);
  });

  it("Cancelar boleto pede confirmação e chama o cancelamento que já existe; Voltar não chama nada", async () => {
    await montar(candidato({ chave: "cr:crB", boletoEmitidoContaId: "crB" }));
    avisos.confirmar.mockImplementationOnce(async () => false);
    await clicar("[data-boleto-cancelar]");
    expect(avisos.confirmar).toHaveBeenCalledTimes(1);
    // A confirmação diz o que acontece: o boleto deixa de valer e a conta continua em aberto
    expect(avisos.confirmar).toHaveBeenCalledWith(expect.objectContaining({
      titulo: MSG.confirmarTitulo, mensagem: MSG.confirmarMensagem, perigo: true, confirmarTexto: "Cancelar boleto", cancelarTexto: "Voltar",
    }));
    expect(chamadas).toEqual([]);
    await clicar("[data-boleto-cancelar]");
    expect(chamadas).toEqual([{ url: "/api/contas-receber/crB/boleto", metodo: "DELETE" }]);
    expect(avisos.toast).toHaveBeenCalledWith("Boleto cancelado.");
  });

  it("o banco diz que o boleto já foi pago: o aviso de erro do servidor", async () => {
    resposta = () => json({ erro: "O banco informa que este boleto já foi pago. A conta foi baixada." }, 409);
    await montar(candidato({ chave: "cr:crB", boletoEmitidoContaId: "crB" }));
    await clicar("[data-boleto-cancelar]");
    expect(avisos.toast).toHaveBeenCalledWith("O banco informa que este boleto já foi pago. A conta foi baixada.", "erro");
  });

  it("sem Contas a receber: os dois apagados com a explicação; clicar não chama nada", async () => {
    await montar(candidato({ chave: "cr:crB", boletoEmitidoContaId: "crB" }), perms(false));
    for (const sel of ["[data-boleto-conferir]", "[data-boleto-cancelar]"]) {
      const b = $<HTMLButtonElement>(sel)!;
      expect(b.disabled).toBe(true);
      expect(b.title).toBe(MSG.semPermissao);
    }
    await clicar("[data-boleto-cancelar]");
    expect(avisos.confirmar).not.toHaveBeenCalled();
    expect(chamadas).toEqual([]);
  });

  it("conciliar o par: o aviso de conciliado lembra que o boleto continua valendo", async () => {
    await montar(candidato({ chave: "cr:crB", boletoEmitidoContaId: "crB" }));
    await clicar("[data-par=i1] [data-conciliar]");
    expect(chamadas).toEqual([{ url: "/api/financeiro/conciliacao/i1/conciliar", metodo: "POST" }]);
    expect(avisos.toast).toHaveBeenCalledWith(`Lançamento conciliado. ${MSG.depois}`, "info");
  });
});

describe("o par sem boleto", () => {
  it("nenhum aviso; conciliar dá o aviso de sempre", async () => {
    await montar(candidato({ chave: "cr:crS", boletoEmitidoContaId: null }));
    expect($("[data-aviso-boleto]")).toBeNull();
    await clicar("[data-par=i1] [data-conciliar]");
    expect(avisos.toast).toHaveBeenCalledWith("Lançamento conciliado.", "sucesso");
  });
});

describe("Pesquisar lançamento", () => {
  it("o selo Boleto emitido só na conta com boleto", async () => {
    await montar(null);
    await clicar("[data-buscar-lancamento]");
    await new Promise((r) => setTimeout(r, 300));
    await esperar();
    const selos = document.querySelectorAll("[data-selo-boleto]");
    expect(selos.length).toBeGreaterThan(0);
    for (const s of Array.from(selos)) expect(s.textContent).toBe("Boleto emitido");
    expect(document.querySelector("[data-candidato='cr:crB'] [data-selo-boleto]")).not.toBeNull();
    expect(document.querySelector("[data-candidato='cr:crS'] [data-selo-boleto]")).toBeNull();
  });
});
