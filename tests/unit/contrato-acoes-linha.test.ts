// @vitest-environment happy-dom
/**
 * Frente F, item 4: Renovar, Atualizar e Encerrar na linha da lista de contratos e o reajuste em lote.
 *  - regra: as ações por status e permissão (sem Contratos › Editar, nenhuma), o `?acao=` da ficha;
 *  - ficha: `?acao=renovar` abre o diálogo da renovação; `?acao=encerrar` abre a confirmação de Encerrado (com o impacto);
 *    o `?acao=` sai da barra de endereço (recarregar não abre de novo);
 *  - lote: só o que já fez aniversário, a soma em centavos, os textos de confirmação e de resultado;
 *  - as telas ligadas: a coluna Ações da lista (desktop e celular), a ficha lendo `acao`, o lote em "Reajustes a aplicar".
 */
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";
import { acaoDaFicha, acoesDaLinhaContrato, hrefAcaoDaFicha, limparAcaoDaUrl } from "@/lib/contratos/acoes-linha";
import { aplicavelNoLote, aumentoDoLote, linhasDoLote, textoConfirmacaoLote, textoResultadoLote } from "@/lib/contratos/reajuste-lote";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: () => {} }),
  usePathname: () => "/contratos/ct-1", useSearchParams: () => new URLSearchParams(),
}));

const RAIZ = path.resolve(__dirname, "../..");
const ler = (rel: string) => readFileSync(path.join(RAIZ, rel), "utf8");
const ids = (a: { id: string }[]) => a.map((x) => x.id);

describe("regra: as ações da linha", () => {
  const ativo = { id: "ct-1", status: "ATIVO", dataFim: "2027-01-15" };
  it("ativo com fim: Renovar, Atualizar e Encerrar, cada uma no seu endereço", () => {
    const a = acoesDaLinhaContrato(ativo, { podeEditar: true });
    expect(ids(a)).toEqual(["renovar", "atualizar", "encerrar"]);
    expect(a.map((x) => x.href)).toEqual(["/contratos/ct-1?acao=renovar", "/contratos/ct-1/editar", "/contratos/ct-1?acao=encerrar"]);
    expect(a.map((x) => x.rotulo)).toEqual(["Renovar", "Atualizar", "Encerrar"]);
  });
  it("sem fim (indeterminado) não renova; em renovação renova", () => {
    expect(ids(acoesDaLinhaContrato({ ...ativo, dataFim: null }, { podeEditar: true }))).toEqual(["atualizar", "encerrar"]);
    expect(ids(acoesDaLinhaContrato({ ...ativo, status: "EM_RENOVACAO" }, { podeEditar: true }))).toContain("renovar");
  });
  it("suspenso não renova; encerrado e cancelado só atualizam", () => {
    expect(ids(acoesDaLinhaContrato({ ...ativo, status: "SUSPENSO" }, { podeEditar: true }))).toEqual(["atualizar", "encerrar"]);
    expect(ids(acoesDaLinhaContrato({ ...ativo, status: "ENCERRADO" }, { podeEditar: true }))).toEqual(["atualizar"]);
    expect(ids(acoesDaLinhaContrato({ ...ativo, status: "CANCELADO" }, { podeEditar: true }))).toEqual(["atualizar"]);
  });
  it("sem Contratos › Editar: nenhuma ação", () => {
    expect(acoesDaLinhaContrato(ativo, { podeEditar: false })).toEqual([]);
  });
  it("o ?acao= da ficha aceita só renovar e encerrar", () => {
    expect(acaoDaFicha("renovar")).toBe("renovar");
    expect(acaoDaFicha("encerrar")).toBe("encerrar");
    for (const v of ["cancelar", "", null, undefined, "RENOVAR"]) expect(acaoDaFicha(v)).toBeNull();
    expect(hrefAcaoDaFicha("x", "encerrar")).toBe("/contratos/x?acao=encerrar");
  });
  it("limparAcaoDaUrl tira só o acao (a aba e o resto ficam)", () => {
    window.history.replaceState(null, "", "/contratos/ct-1?aba=faturamento&acao=renovar#topo");
    limparAcaoDaUrl();
    expect(window.location.pathname + window.location.search + window.location.hash).toBe("/contratos/ct-1?aba=faturamento#topo");
  });
});

describe("regra: o reajuste em lote", () => {
  const l = (contratoId: string, situacao: "PENDENTE" | "ADIADO" | "EM_BREVE", valorAtual: number, valorNovo: number) => ({ contratoId, situacao, valorAtual, valorNovo });
  const linhas = [l("a", "PENDENTE", 1000, 1045.5), l("b", "ADIADO", 333.33, 348.33), l("c", "EM_BREVE", 500, 520), l("d", "PENDENTE", 0.1, 0.2)];
  it("só o que já fez aniversário entra; a ordem é a da tela", () => {
    expect(aplicavelNoLote({ situacao: "EM_BREVE" })).toBe(false);
    expect(linhasDoLote(linhas, new Set(["d", "c", "a"])).map((x) => x.contratoId)).toEqual(["a", "d"]);
  });
  it("a soma do aumento é exata (centavos)", () => {
    expect(aumentoDoLote([linhas[0], linhas[1], linhas[3]])).toBe(60.6);
    expect(aumentoDoLote([l("x", "PENDENTE", 0.1, 0.3), l("y", "PENDENTE", 0.2, 0.3)])).toBe(0.3);
  });
  it("os textos de confirmação e de resultado", () => {
    expect(textoConfirmacaoLote([linhas[0]])).toMatch(/^Aplicar o reajuste em 1 contrato: R\$\s45,50 a mais por mês/);
    expect(textoConfirmacaoLote([linhas[0], linhas[1]])).toContain("em 2 contratos");
    expect(textoConfirmacaoLote([linhas[0]])).toContain("o já cobrado não muda");
    expect(textoResultadoLote(3, 0)).toBe("3 reajustes aplicados.");
    expect(textoResultadoLote(1, 0)).toBe("1 reajuste aplicado.");
    expect(textoResultadoLote(2, 1)).toBe("2 reajustes aplicados; 1 não foi aplicado.");
    expect(textoResultadoLote(0, 2)).toBe("0 reajustes aplicados; 2 não foram aplicados.");
  });
});

let root: Root, caixa: HTMLDivElement;
const esperar = () => act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = (sel: string) => document.querySelector(sel) as HTMLElement | null;
async function montar(el: ReactElement) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "ADMIN", permissoes: permissoesTotais(), children: el })); });
  await esperar();
}
let chamadas: string[] = [];
beforeAll(async () => {
  await import("@/components/providers/permissoes-provider");
  await import("@/components/contratos/renovar-contrato");
  await import("@/components/contratos/status-contrato");
}, 180_000);
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; chamadas = []; });

describe("ficha: o ?acao= abre o diálogo", () => {
  const dados = { contratoId: "ct-1", numero: "CT-0001", fimAtual: "2026-12-31", fimSugerido: "2027-12-31", situacao: null, dias: 90, reajuste: null };
  it("renovar: o diálogo já aberto, e o acao sai do endereço", async () => {
    window.history.replaceState(null, "", "/contratos/ct-1?acao=renovar");
    const { RenovarContrato } = await import("@/components/contratos/renovar-contrato");
    await montar(createElement(RenovarContrato, { dados, variante: "botao", abrirAoCarregar: true }));
    expect($("[data-dialogo-renovacao]")).toBeTruthy();
    expect(window.location.search).toBe("");
  });
  it("sem o acao, o diálogo fica fechado", async () => {
    const { RenovarContrato } = await import("@/components/contratos/renovar-contrato");
    await montar(createElement(RenovarContrato, { dados, variante: "botao" }));
    expect($("[data-dialogo-renovacao]")).toBeNull();
  });
  it("encerrar: a confirmação de Encerrado, com o impacto pedido ao servidor", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => { chamadas.push(String(url)); return new Response(JSON.stringify({ avisos: ["2 OS agendadas serão canceladas."] }), { status: 200 }); }));
    window.history.replaceState(null, "", "/contratos/ct-1?acao=encerrar");
    const { MudarStatusContrato } = await import("@/components/contratos/status-contrato");
    await montar(createElement(MudarStatusContrato, { contratoId: "ct-1", status: "ATIVO", podeMudar: true, podeCancelar: false, abrirConfirmacaoDe: "ENCERRADO" }));
    expect($("[data-confirmar-status-contrato='ENCERRADO']")).toBeTruthy();
    expect(chamadas).toEqual(["/api/contratos/ct-1/impacto?status=ENCERRADO"]);
    expect(window.location.search).toBe("");
  });
  it("encerrar num contrato já encerrado, ou sem permissão: nada abre", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => { chamadas.push(String(url)); return new Response("{}", { status: 200 }); }));
    const { MudarStatusContrato } = await import("@/components/contratos/status-contrato");
    await montar(createElement(MudarStatusContrato, { contratoId: "ct-1", status: "ENCERRADO", podeMudar: true, podeCancelar: false, abrirConfirmacaoDe: "ENCERRADO" }));
    expect($("[data-confirmar-status-contrato]")).toBeNull();
    act(() => root.unmount()); caixa.remove();
    await montar(createElement(MudarStatusContrato, { contratoId: "ct-1", status: "ATIVO", podeMudar: false, podeCancelar: false, abrirConfirmacaoDe: "ENCERRADO" }));
    expect($("[data-confirmar-status-contrato]")).toBeNull();
    expect(chamadas).toEqual([]);
  });
});

describe("telas ligadas", () => {
  it("lista: a coluna Ações (só para quem edita) e o menu também no celular", () => {
    const s = ler("components/contratos/contratos-lista-client.tsx");
    expect(s).toContain('const podeEditar = pode("contratos", "editar");');
    expect(s).toContain('...(podeEditar ? [{ id: "acoes", titulo: "Ações"');
    expect(s).toContain("acoes: podeEditar ? <AcoesDaLinha ct={ct} podeEditar /> : null");
    expect(s).toContain("<AcoesDaLinha ct={ct} podeEditar={podeEditar} />");
    expect(s).toContain("acoesDaLinhaContrato(ct, { podeEditar })");
  });
  it("ficha: lê o ?acao= e entrega ao Renovar (botão ou faixa) e ao status", () => {
    const pg = ler("app/(dashboard)/contratos/[id]/page.tsx");
    expect(pg).toContain("const { aba, acao } = await searchParams;");
    expect(pg).toContain("acaoInicial={acaoDaFicha(acao)}");
    const v = ler("components/contratos/contrato-visualizacao.tsx");
    expect(v).toContain('abrirConfirmacaoDe={p.acaoInicial === "encerrar" ? "ENCERRADO" : null}');
    expect(v.match(/abrirAoCarregar=\{p\.acaoInicial === "renovar"\}/g)?.length).toBe(2);
  });
  it("reajustes: aplica só o que pode dos marcados, pela mesma rota e com os valores da prévia", () => {
    const s = ler("components/contratos/reajustes-view.tsx");
    expect(s).toContain("const lote = linhasDoLote(mostradas, selecionados);");
    expect(s).toContain('body: JSON.stringify({ ano: l.aniversario.ano, acao: "APLICAR", valorEsperado: l.valorAtual, valorNovoEsperado: l.valorNovo })');
    expect(s).toContain("textoConfirmacaoLote(alvo, marcados.length - alvo.length)");
    expect(s).toContain("data-aplicar-lote");
  });
});
