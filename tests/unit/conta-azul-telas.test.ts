/**
 * @vitest-environment happy-dom
 *
 * Notas fiscais, Contratos e Clientes e fornecedores ponto a ponto com o Conta Azul (pedido do Edione, 23/12): as
 * regras puras e as peças novas (faixa com quantidade, barra da seleção, Outras ações e Atualizar contratos).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { STATUS_EM_ABERTO, faturasParaEmitir, lerFiltros } from "@/lib/nfse/central";
import { MOTIVO_SEM_REAJUSTE, separarParaAtualizar, textoResultadoAtualizar, type ReajusteAberto } from "@/lib/contratos/atualizar";
import { situacaoDoCadastro, whereFornecedoresAvulsos } from "@/lib/listas/filtros";
import { chaveDoAvulso, idDoAvulso, situacaoDaLista } from "@/lib/clientes/perfis";
import { FaixaQuantidade } from "@/components/listagem/faixa-quantidade";
import { AcaoSelecao, BarraSelecao, rotuloSelecionados } from "@/components/listagem/barra-selecao";
import { OutrasAcoesContrato } from "@/components/contratos/outras-acoes-contrato";
import { PermissoesProvider } from "@/components/providers/permissoes-provider";
import { montarPermissoes } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const nav = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => nav, usePathname: () => "/contratos/ct1", useSearchParams: () => new URLSearchParams() }));
const avisos = vi.hoisted(() => ({ toasts: [] as string[] }));
vi.mock("@/components/ui/avisos", () => ({ toast: (m: string) => { avisos.toasts.push(m); }, confirmar: async () => true }));

let root: Root, caixa: HTMLDivElement;
const montar = async (no: React.ReactElement) => {
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(no); });
};
const esperar = () => act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); });
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const botao = (t: string) => [...document.querySelectorAll("button")].find((b) => txt(b) === t);
beforeEach(() => { avisos.toasts = []; nav.refresh.mockReset(); });
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); });

describe("Notas fiscais: regras", () => {
  it("Emitir notas fiscais da seleção: as em aberto e as com falha, uma vez por fatura; sem fatura fica de fora", () => {
    expect(faturasParaEmitir([
      { status: "CONCLUIDO", medicaoId: "m1" }, { status: "REJEITADO", medicaoId: "m2" }, { status: "INTERROMPIDO", medicaoId: "m2" },
      { status: "INTERROMPIDO", medicaoId: "m3" }, { status: "REJEITADO", medicaoId: null }, { status: STATUS_EM_ABERTO, medicaoId: "m6" }, { status: "PROCESSANDO", medicaoId: "m4" }, { status: "CANCELADO", medicaoId: "m5" },
    ])).toEqual(["m2", "m3", "m6"]);
  });
  it("ordem na URL: Data da mais nova para a mais antiga por padrão; valor inválido volta ao padrão", () => {
    const o = (sp: Record<string, string>) => { const f = lerFiltros(sp); return [f.ordem, f.dir]; };
    expect(o({})).toEqual(["data", "desc"]);
    expect(o({ ordem: "valor", dir: "asc" })).toEqual(["valor", "asc"]);
    expect(o({ ordem: "senha", dir: "x" })).toEqual(["data", "desc"]);
  });
});

describe("Clientes e fornecedores: situação e só fornecedor", () => {
  it("Ativo é o padrão; Inativo e Todos pela URL de sempre (?inativos=)", () => {
    expect([undefined, "1", "todos", "x"].map(situacaoDoCadastro)).toEqual([{ ativo: true }, { ativo: false }, {}, { ativo: true }]);
    expect([undefined, "1", "todos"].map((v) => situacaoDaLista(v))).toEqual(["ativo", "inativo", "todos"]);
  });
  it("só fornecedor: a mesma situação e busca, sempre da empresa; filtro que só existe no cliente deixa de fora", () => {
    expect(whereFornecedoresAvulsos("e1", { inativos: "1" })).toEqual({ empresaId: "e1", clienteId: null, perfilFornecedor: true, ativo: false });
    expect(whereFornecedoresAvulsos("e1", { inativos: "todos" })).not.toHaveProperty("ativo");
    expect(JSON.stringify(whereFornecedoresAvulsos("e1", { busca: "11.222" }))).toContain('"documento":{"contains":"11222"}');
    expect(whereFornecedoresAvulsos("e1", { segmento: "SAUDE" })).toBeNull();
  });
  it("a chave do só fornecedor na seleção vai e volta; a do cliente não é confundida", () => {
    expect(idDoAvulso(chaveDoAvulso("abc"))).toBe("abc");
    expect(idDoAvulso("abc")).toBeNull();
  });
});

describe("Atualizar contratos: quais têm reajuste", () => {
  const r = (contratoId: string, situacao: string) => ({ contratoId, situacao, aniversario: { ano: 2027, mes: 3 }, numero: "CT-9", cliente: "Hotel Exemplo" }) as unknown as ReajusteAberto;
  it("pendente e adiado entram; o que ainda vai chegar e o sem reajuste ficam, com o motivo", () => {
    const { atualizar, fora } = separarParaAtualizar(
      [{ id: "a", numero: "CT-1", cliente: "A" }, { id: "b", numero: "CT-2", cliente: "B" }, { id: "c", numero: "CT-3", cliente: "C" }, { id: "d", numero: "", cliente: "" }],
      [r("a", "PENDENTE"), r("b", "EM_BREVE"), r("d", "ADIADO"), r("naoMarcado", "PENDENTE")],
    );
    expect(atualizar.map((l) => [l.contrato.id, l.contrato.numero])).toEqual([["a", "CT-1"], ["d", "CT-9"]]); // o de outra página ganha o número do reajuste
    expect(fora.map((l) => l.contrato.id)).toEqual(["b", "c"]);
    expect(fora[0].motivo).toBe("O reajuste vale a partir de mar/2027");
    expect(fora[1].motivo).toBe(MOTIVO_SEM_REAJUSTE);
  });
  it("o resultado diz quantos mudaram e quantos não", () => {
    expect([textoResultadoAtualizar(1, 0), textoResultadoAtualizar(3, 1), textoResultadoAtualizar(0, 2)])
      .toEqual(["1 contrato atualizado.", "3 contratos atualizados. 1 não mudou.", "0 contratos atualizados. 2 não mudaram."]);
  });
});

describe("faixa e barra", () => {
  it("faixa: clicar escolhe a parte; a escolhida fica marcada", async () => {
    const escolher = vi.fn();
    await montar(createElement(FaixaQuantidade, { rotuloAcessivel: "Situação", ativa: "ativo", onEscolher: escolher, partes: [
      { id: "ativo", rotulo: "Ativo", q: 14, cor: "text-ink" }, { id: "inativo", rotulo: "Inativo", q: 1, cor: "text-ink" },
    ] }));
    expect([...caixa.querySelectorAll("[aria-pressed]")].map((b) => b.getAttribute("aria-pressed"))).toEqual(["true", "false"]);
    await clicar(caixa.querySelectorAll("[aria-pressed]")[1]);
    expect(escolher).toHaveBeenCalledWith("inativo");
  });
  it("barra: 0 registros selecionados, sem Limpar e com a ação apagada pelo motivo; com seleção, ativa", async () => {
    expect([0, 1, 1500].map(rotuloSelecionados)).toEqual(["0 registros selecionados", "1 registro selecionado", "1.500 registros selecionados"]);
    const acao = vi.fn();
    await montar(createElement(BarraSelecao, { n: 0, onLimpar: () => {}, children: createElement(AcaoSelecao, { onClick: acao, motivo: "Selecione ao menos um.", children: "Inativar" }) }));
    expect(caixa.querySelector("[data-limpar-escolha]")).toBeNull();
    expect([(botao("Inativar") as HTMLButtonElement).disabled, botao("Inativar")!.title]).toEqual([true, "Selecione ao menos um."]);
    await act(async () => { root.render(createElement(BarraSelecao, { n: 2, onLimpar: () => {}, children: createElement(AcaoSelecao, { onClick: acao, children: "Inativar" }) })); });
    await clicar(botao("Inativar"));
    expect(acao).toHaveBeenCalledTimes(1);
    expect(caixa.querySelector("[data-limpar-escolha]")).toBeTruthy();
  });
});

describe("Outras ações do contrato aberto", () => {
  const contrato = (status = "ATIVO") => ({ id: "ct1", numero: "CT-1", status, cliente: "Hotel Exemplo", clienteId: "c1" });
  const tela = (p: { status?: string; podeEditar?: boolean; podeCancelar?: boolean } = {}) => montar(createElement(PermissoesProvider, {
    role: "OPERADOR", permissoes: montarPermissoes({ contratos: ["visualizar"] }),
    children: createElement(OutrasAcoesContrato, { contrato: contrato(p.status), podeEditar: p.podeEditar ?? true, podeCancelar: p.podeCancelar ?? true, duplicarHref: p.podeEditar === false ? null : "/contratos/novo?duplicar=ct1" }),
  }));
  const abrir = async () => { await clicar(document.querySelector("[data-outras-acoes-contrato]")); return [...document.querySelectorAll("[data-menu-acoes] [data-item]")].map((i) => [i.getAttribute("data-item"), i.hasAttribute("data-desabilitado")]); };

  it("quem edita: Desconto por alguns meses, Atualizar, Encerrar, Cancelar, Duplicar e Imprimir; nenhum Excluir (contrato não se apaga)", async () => {
    await tela();
    expect(await abrir()).toEqual([["desconto-meses", false], ["atualizar", false], ["encerrar", false], ["cancelar", false], ["duplicar", false], ["imprimir", false]]);
    expect(document.querySelector("[data-item=duplicar]")!.getAttribute("href")).toBe("/contratos/novo?duplicar=ct1");
  });
  it("só leitura: só Imprimir; encerrado: Atualizar e Encerrar apagados", async () => {
    await tela({ podeEditar: false, podeCancelar: false });
    expect(await abrir()).toEqual([["imprimir", false]]);
    await act(async () => root.unmount()); caixa.remove();
    await tela({ status: "ENCERRADO" });
    expect((await abrir()).slice(0, 3)).toEqual([["atualizar", true], ["encerrar", true], ["cancelar", false]]);
  });
  it("Atualizar contrato: busca os reajustes, mostra o de/para e só aplica com o clique", async () => {
    const chamadas: [string, string, any][] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      chamadas.push([init?.method ?? "GET", String(url), init?.body ? JSON.parse(String(init.body)) : null]);
      const corpo = String(url) === "/api/contratos/reajustes"
        ? [{ contratoId: "ct1", situacao: "PENDENTE", aniversario: { ano: 2026, mes: 11 }, valorAtual: 2100, valorNovo: 2205, percentual: 5 }]
        : String(url).startsWith("/api/contratos/renovacao") ? [{ contratoId: "ct1", numero: "CT-1", cliente: "Hotel Exemplo", fim: "2027-01-31", renovavel: true }] : { ok: true };
      return new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });
    }));
    await tela();
    await abrir();
    await clicar(document.querySelector("[data-item=atualizar]"));
    const janela = document.querySelector("[role=dialog]")!;
    expect(txt(janela)).toContain("CT-1");
    expect(txt(janela)).toMatch(/2\.100,00.*2\.205,00/);
    expect(chamadas.map((c) => c.slice(0, 2))).toEqual([["GET", "/api/contratos/reajustes"], ["GET", "/api/contratos/renovacao?ids=ct1"]]);
    await clicar([...janela.querySelectorAll("button")].find((b) => txt(b) === "Atualizar contrato"));
    expect(chamadas.filter((c) => c[0] !== "GET").map((c) => c.slice(0, 2))).toEqual([["POST", "/api/contratos/ct1/reajuste"]]);
    expect(avisos.toasts).toContain("1 contrato atualizado.");
  });
});
