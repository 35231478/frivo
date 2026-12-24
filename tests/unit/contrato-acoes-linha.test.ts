// @vitest-environment happy-dom
/**
 * Frente F, item 4: Renovar, Atualizar e Encerrar na linha da lista de contratos e o reajuste em lote.
 *  - regra: as ações por status e permissão (sem Contratos › Editar, nenhuma), o `?acao=` da ficha;
 *  - ficha: `?acao=renovar` abre o diálogo da renovação; `?acao=encerrar` abre a confirmação de Encerrado (com o impacto);
 *    `?acao=editar` pergunta antes o que muda (só a próxima cobrança ou todas as próximas);
 *    o `?acao=` sai da barra de endereço (recarregar não abre de novo);
 *  - lote: só o que já fez aniversário, a soma em centavos, os textos de confirmação e de resultado;
 *  - as telas ligadas: a coluna Ações da lista (desktop e celular), a ficha lendo `acao`, o lote em "Reajustes a aplicar".
 */
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais, permissoesVazias } from "@/lib/permissoes";
import { acaoDaFicha, acoesDaLinhaContrato, hrefAcaoDaFicha, limparAcaoDaUrl } from "@/lib/contratos/acoes-linha";
import { aplicavelNoLote, aumentoDoLote, linhasDoLote, textoConfirmacaoLote, textoResultadoLote } from "@/lib/contratos/reajuste-lote";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });

const navegou = vi.hoisted(() => [] as string[]);
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: (u: string) => { navegou.push(u); }, refresh: vi.fn(), replace: vi.fn(), back: () => {} }),
  usePathname: () => "/contratos/ct-1", useSearchParams: () => new URLSearchParams(),
}));

const RAIZ = path.resolve(__dirname, "../..");
const ler = (rel: string) => readFileSync(path.join(RAIZ, rel), "utf8");
const ids = (a: { id: string }[]) => a.map((x) => x.id);

describe("regra: as ações da linha", () => {
  const ativo = { id: "ct-1", status: "ATIVO", dataFim: "2027-01-15" };
  it("ativo com fim: Renovar, Editar, Atualizar e Encerrar, cada uma no seu endereço", () => {
    const a = acoesDaLinhaContrato(ativo, { podeEditar: true });
    expect(ids(a)).toEqual(["renovar", "editar", "atualizar", "encerrar"]);
    expect(a.map((x) => x.href)).toEqual(["/contratos/ct-1?acao=renovar", "/contratos/ct-1?acao=editar", "/contratos/ct-1?acao=atualizar", "/contratos/ct-1?acao=encerrar"]);
    expect(a.map((x) => x.rotulo)).toEqual(["Renovar", "Editar", "Atualizar", "Encerrar"]);
  });
  it("sem fim (indeterminado) não renova; em renovação renova", () => {
    expect(ids(acoesDaLinhaContrato({ ...ativo, dataFim: null }, { podeEditar: true }))).toEqual(["editar", "atualizar", "encerrar"]);
    expect(ids(acoesDaLinhaContrato({ ...ativo, status: "EM_RENOVACAO" }, { podeEditar: true }))).toContain("renovar");
  });
  it("suspenso não renova; encerrado e cancelado só editam", () => {
    expect(ids(acoesDaLinhaContrato({ ...ativo, status: "SUSPENSO" }, { podeEditar: true }))).toEqual(["editar", "atualizar", "encerrar"]);
    expect(ids(acoesDaLinhaContrato({ ...ativo, status: "ENCERRADO" }, { podeEditar: true }))).toEqual(["editar"]);
    expect(ids(acoesDaLinhaContrato({ ...ativo, status: "CANCELADO" }, { podeEditar: true }))).toEqual(["editar"]);
  });
  it("sem Contratos › Editar: nenhuma ação", () => {
    expect(acoesDaLinhaContrato(ativo, { podeEditar: false })).toEqual([]);
  });
  it("o ?acao= da ficha aceita só as ações da linha", () => {
    for (const v of ["renovar", "editar", "atualizar", "encerrar"]) expect(acaoDaFicha(v)).toBe(v);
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
    await montar(createElement(RenovarContrato, { dados, abrirAoCarregar: true }));
    expect($("[data-dialogo-renovacao]")).toBeTruthy();
    expect(window.location.search).toBe("");
  });
  it("sem o acao, o diálogo fica fechado", async () => {
    const { RenovarContrato } = await import("@/components/contratos/renovar-contrato");
    await montar(createElement(RenovarContrato, { dados }));
    expect($("[data-dialogo-renovacao]")).toBeNull();
  });
  const outrasAcoes = async (status: string, podeEditar: boolean) => {
    const { OutrasAcoesContrato } = await import("@/components/contratos/outras-acoes-contrato");
    const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
    return createElement(PermissoesProvider, {
      role: "OPERADOR", permissoes: permissoesVazias(),
      children: createElement(OutrasAcoesContrato, { contrato: { id: "ct-1", numero: "CT-1", status, cliente: "Hotel Mirante", clienteId: "c1" }, podeEditar, podeCancelar: false, duplicarHref: null, abrir: "encerrar" }),
    });
  };
  it("Outras ações › Cliente recusou a renovação: pede o motivo e manda para o Histórico; sem fim de vigência, o item não aparece", async () => {
    const { OutrasAcoesContrato } = await import("@/components/contratos/outras-acoes-contrato");
    const enviados: { url: string; corpo: unknown }[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, o?: RequestInit) => { enviados.push({ url: String(url), corpo: JSON.parse(String(o?.body ?? "null")) }); return new Response(JSON.stringify({ ok: true }), { status: 200 }); }));
    const menu = (fimParaRenovar: string | null) => createElement(OutrasAcoesContrato, { contrato: { id: "ct-1", numero: "CT-1", status: "ATIVO", cliente: "Hotel Mirante", clienteId: "c1" }, podeEditar: true, podeCancelar: false, duplicarHref: null, fimParaRenovar });
    await montar(menu("2026-12-31"));
    await act(async () => { $("[data-outras-acoes-contrato]")!.click(); });
    const item = [...document.querySelectorAll("[role=menuitem]")].find((e) => e.textContent?.includes("Cliente recusou a renovação")) as HTMLElement;
    await act(async () => { item.click(); });
    const janela = $("[data-dialogo-recusa-renovacao]")!;
    expect(janela.textContent).toContain("O contrato segue até 31/12/2026");
    await act(async () => { $("[data-registrar-recusa]")!.click(); });
    expect(enviados).toEqual([]);
    expect(janela.textContent).toContain("Informe o motivo da recusa.");
    const campo = $("[data-motivo-recusa]") as HTMLTextAreaElement;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(campo, "Achou caro"); campo.dispatchEvent(new Event("input", { bubbles: true })); });
    await act(async () => { $("[data-registrar-recusa]")!.click(); });
    await esperar();
    expect(enviados).toEqual([{ url: "/api/contratos/ct-1/renovacao/recusa", corpo: { motivo: "Achou caro", fimEsperado: "2026-12-31" } }]);
    expect($("[data-dialogo-recusa-renovacao]")).toBeNull();
    act(() => root.unmount()); caixa.remove();
    await montar(menu(null));
    await act(async () => { $("[data-outras-acoes-contrato]")!.click(); });
    expect(document.body.textContent).not.toContain("Cliente recusou a renovação");
  });
  it("editar: pergunta antes, com todas as próximas marcada; a escolha vai no endereço; sem cobrança prevista, abre direto", async () => {
    const { EditarContrato } = await import("@/components/contratos/editar-contrato");
    const proxima = { id: "cr1", refAno: 2027, refMes: 1, vencimento: "2027-01-10", valor: 500, numero: 2, total: 12 };
    window.history.replaceState(null, "", "/contratos/ct-1?acao=editar");
    await montar(createElement(EditarContrato, { contratoId: "ct-1", proxima, repeticao: { periodicidade: "MENSAL" }, abrirAoCarregar: true }));
    expect(window.location.search).toBe("");
    const d = $("[data-dialogo-editar-contrato]")!;
    expect([...d.querySelectorAll("[data-editar-o-que]")].map((e) => e.textContent)).toEqual([
      "Só a próxima cobrança, de 10/01/2027Muda os itens e o valor da parcela 2/12, Ref. 01/2027. O contrato fica como está.",
      "Todas as próximas cobrançasMuda o contrato. As cobranças previstas acompanham.",
    ]);
    expect((d.querySelector("[data-editar-o-que=TODAS] input") as HTMLInputElement).checked).toBe(true);
    await act(async () => { (d.querySelector("[data-editar-o-que=PROXIMA] input") as HTMLInputElement).click(); });
    await act(async () => { (d.querySelector("[data-continuar-edicao]") as HTMLButtonElement).click(); });
    expect(navegou).toEqual(["/contratos/ct-1/editar?aplicar=PROXIMA"]);
    act(() => root.unmount()); caixa.remove(); navegou.length = 0;
    await montar(createElement(EditarContrato, { contratoId: "ct-1", proxima: null }));
    await act(async () => { $("[data-editar-contrato]")!.click(); });
    expect(navegou).toEqual(["/contratos/ct-1/editar"]);
  });
  it("encerrar: a confirmação de Encerrado, com o impacto pedido ao servidor", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => { chamadas.push(String(url)); return new Response(JSON.stringify({ avisos: ["2 OS agendadas serão canceladas."] }), { status: 200 }); }));
    window.history.replaceState(null, "", "/contratos/ct-1?acao=encerrar");
    await montar(await outrasAcoes("ATIVO", true));
    expect($("[data-confirmar-status-contrato='ENCERRADO']")).toBeTruthy();
    expect(chamadas).toEqual(["/api/contratos/ct-1/impacto?status=ENCERRADO"]);
    expect(window.location.search).toBe("");
  });
  it("encerrar num contrato já encerrado, ou sem permissão: nada abre", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => { chamadas.push(String(url)); return new Response("{}", { status: 200 }); }));
    await montar(await outrasAcoes("ENCERRADO", true));
    expect($("[data-confirmar-status-contrato]")).toBeNull();
    act(() => root.unmount()); caixa.remove();
    await montar(await outrasAcoes("ATIVO", false));
    expect($("[data-confirmar-status-contrato]")).toBeNull();
    expect(chamadas).toEqual([]);
  });
});

describe("telas ligadas", () => {
  it("lista: a coluna Ações (só para quem edita) e o menu também no celular", () => {
    const s = ler("components/contratos/contratos-lista-client.tsx");
    expect(s).toContain('const podeEditar = pode("contratos", "editar");');
    expect(s).toContain('...(podeEditar || temReajusteRecente ? [{ id: "acoes", titulo: "Ações"');
    expect(s).toContain("{podeEditar && <AcoesComBotao><AcoesDaLinha ct={ct} podeEditar /></AcoesComBotao>}"); // o botão "Ações" da linha
    expect(s).toContain("<AcoesDaLinha ct={ct} podeEditar={podeEditar} />");
    expect(s).toContain("acoesDaLinhaContrato(ct, { podeEditar })");
  });
  it("ficha: lê o ?acao= e entrega ao Renovar e ao status", () => {
    const pg = ler("app/(dashboard)/contratos/[id]/page.tsx");
    expect(pg).toContain("const { aba, acao } = await searchParams;");
    expect(pg).toContain("acaoInicial={acaoDaFicha(acao)}");
    const v = ler("components/contratos/contrato-visualizacao.tsx");
    expect(v).toContain('abrir={p.acaoInicial === "encerrar" || p.acaoInicial === "atualizar" ? p.acaoInicial : null}');
    expect(v).toContain('abrirAoCarregar={p.acaoInicial === "editar"}');
    expect(v.match(/abrirAoCarregar=\{p\.acaoInicial === "renovar"\}/g)?.length).toBe(1);
  });
  it("reajustes: aplica só o que pode dos marcados, pela mesma rota e com os valores da prévia", () => {
    const s = ler("components/contratos/reajustes-view.tsx");
    expect(s).toContain("const lote = linhasDoLote(mostradas, selecionados);");
    expect(s).toContain('body: JSON.stringify({ ano: l.aniversario.ano, acao: "APLICAR", valorEsperado: l.valorAtual, valorNovoEsperado: l.valorNovo })');
    expect(s).toContain("textoConfirmacaoLote(alvo, marcados.length - alvo.length)");
    expect(s).toContain("data-aplicar-lote");
  });
});
