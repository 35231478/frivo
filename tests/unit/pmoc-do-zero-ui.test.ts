// @vitest-environment happy-dom
/**
 * PMOC do zero (telas): escolher os equipamentos por busca, por local ou todos; cadastrar o levantamento em quantidade
 * sem sair da proposta; publicar todos os planos com a ART informada uma vez; e o link de assinatura.
 */
import { createElement, useState } from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ refresh: vi.fn(), pode: vi.fn(() => true), confirmar: vi.fn(async () => true), toast: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: h.refresh, push: vi.fn() }) }));
vi.mock("@/components/providers/permissoes-provider", () => ({ usePermissoes: () => ({ pode: h.pode }) }));
vi.mock("@/components/ui/avisos", () => ({ confirmar: h.confirmar, toast: h.toast }));
vi.mock("@/components/arts/campo-art", () => ({
  CampoArt: ({ onChange }: any) => createElement("button", { type: "button", "data-escolher-art": true, onClick: () => onChange("art1", "ART-1") }, "ART"),
}));

import { EquipamentosCobertos } from "@/components/orcamento/equipamentos-cobertos";
import { EquipamentosEmQuantidade } from "@/components/orcamento/equipamentos-em-quantidade";
import { PublicarEAssinar } from "@/components/pmoc/publicar-e-assinar";
import { PlanosDaProposta } from "@/components/pmoc/planos-da-proposta";
import type { LocalDoContrato } from "@/lib/pmoc-do-contrato";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let raiz: Root, caixa: HTMLDivElement;
beforeEach(() => { caixa = document.createElement("div"); document.body.appendChild(caixa); raiz = createRoot(caixa); vi.clearAllMocks(); h.pode.mockReturnValue(true); h.confirmar.mockResolvedValue(true); });
afterEach(async () => { await act(async () => raiz.unmount()); caixa.remove(); vi.unstubAllGlobals(); });
const el = (s: string) => document.querySelector(s) as HTMLElement | null;
const clicar = (s: string | Element) => act(async () => { (typeof s === "string" ? el(s)! : (s as HTMLElement)).click(); await new Promise((r) => setTimeout(r, 0)); });
const digitar = (s: string, v: string) => act(async () => {
  const i = el(s) as HTMLInputElement;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(i, v);
  i.dispatchEvent(new Event("input", { bubbles: true }));
});

describe("EquipamentosCobertos", () => {
  const lista = Array.from({ length: 40 }, (_, i) => ({ id: `q${i}`, rotulo: `Split ${i}`, localId: i < 20 ? "u1" : "u2", local: i < 20 ? "Sede" : "Anexo", detalhe: `Sala ${i}` }));
  let ids: string[] = [];
  function Tela({ equipamentos = lista }: { equipamentos?: typeof lista }) {
    const [s, setS] = useState<string[]>([]);
    ids = s;
    return createElement(EquipamentosCobertos, { clienteId: "c1", equipamentos, locais: [{ id: "u1", nome: "Sede" }, { id: "u2", nome: "Anexo" }], selecionados: s, onChange: setS, onCadastrados: vi.fn() });
  }

  it("lista grande abre recolhida por local; marca o local, a busca e todos, com a contagem", async () => {
    await act(async () => raiz.render(createElement(Tela)));
    expect(document.querySelectorAll("label").length).toBe(0);
    await clicar("[data-grupo-local=Anexo] [data-marcar-local]");
    expect(ids).toHaveLength(20);
    expect(el("[data-contagem-cobertos]")!.textContent).toBe("20 de 40");
    await digitar("[data-busca-equipamento]", "sede sala 12");
    expect(document.querySelectorAll("label").length).toBe(1);
    await clicar("[data-marcar-todos]");
    expect(ids).toHaveLength(21);
    await digitar("[data-busca-equipamento]", "");
    await clicar("[data-marcar-todos]");
    expect(ids).toHaveLength(40);
    await clicar("[data-marcar-todos]");
    expect(ids).toHaveLength(0);
  });

  it("sem equipamento, o levantamento entra em quantidade e já fica marcado", async () => {
    const f = vi.fn(async (url: string, o?: any) => (url.includes("em-quantidade")
      ? { ok: true, json: async () => ({ ids: Array.from({ length: JSON.parse(o.body).quantidade }, (_, i) => `n${i}`) }) } : { ok: true, json: async () => [] }));
    vi.stubGlobal("fetch", f);
    await act(async () => raiz.render(createElement(Tela, { equipamentos: [] })));
    await clicar("[data-adicionar-equipamentos]");
    await clicar("[data-lote-adicionar]");
    expect(f.mock.calls.filter(([u]) => u.includes("em-quantidade"))).toHaveLength(0); // faltam local, marca e modelo
    await act(async () => { const s = el("[data-lote-local]") as HTMLSelectElement; s.value = "u1"; s.dispatchEvent(new Event("change", { bubbles: true })); });
    await digitar("[data-lote-marca]", "LG"); await digitar("[data-lote-modelo]", "S4"); await digitar("[data-lote-quantidade]", "20");
    await act(async () => { el("[data-lote-adicionar]")!.click(); el("[data-lote-adicionar]")!.click(); await new Promise((r) => setTimeout(r, 0)); });
    expect(f.mock.calls.filter(([u]) => u.includes("em-quantidade"))).toHaveLength(1); // o duplo clique não duplica
    expect(ids).toHaveLength(20);
    expect(el("[data-equipamentos-em-quantidade]")).toBeNull();
  });

  it("aberto no plano: só o local do plano, sem criar local; o plano que recusa fecha a janela sem dizer que incluiu", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => (url.includes("em-quantidade") ? { ok: true, json: async () => ({ ids: ["n1", "n2"] }) } : { ok: true, json: async () => [] })));
    for (const aceita of [true, false]) {
      const incluir = vi.fn(async () => aceita), fechar = vi.fn(); h.toast.mockClear();
      await act(async () => raiz.render(createElement(EquipamentosEmQuantidade, { key: String(aceita), noPlano: true, clienteId: "c1", locais: [{ id: "u1", nome: "Sede" }], onFechar: fechar, onCadastrados: incluir })));
      expect([...(el("[data-lote-local]") as HTMLSelectElement).options].map((o) => o.value)).not.toContain("__novo__");
      expect((el("[data-lote-local]") as HTMLSelectElement).value).toBe("u1");
      await digitar("[data-lote-marca]", "LG"); await digitar("[data-lote-modelo]", "S4"); await digitar("[data-lote-quantidade]", "2");
      await clicar("[data-lote-adicionar]");
      expect(incluir).toHaveBeenCalledWith(["n1", "n2"]); expect(fechar).toHaveBeenCalledTimes(1);
      expect(h.toast.mock.calls.map((c: any[]) => c[0])).toEqual(aceita ? ["2 equipamentos cadastrados e incluídos no plano."] : []);
    }
  });

  it("sem permissão de cadastrar equipamento, o botão não aparece", async () => {
    h.pode.mockReturnValue(false);
    await act(async () => raiz.render(createElement(Tela)));
    expect(el("[data-adicionar-equipamentos]")).toBeNull();
  });
});

describe("PublicarEAssinar", () => {
  const rascunho = (id: string, falta: string[]): LocalDoContrato => ({ unidadeId: id, nome: id, plano: { id, nome: `PMOC ${id}`, status: "RASCUNHO", falta } });
  const tela = (locais: LocalDoContrato[]) => act(async () => raiz.render(createElement(PublicarEAssinar, { contratoId: "k", clienteId: "c1", locais })));

  it("pede a ART uma vez, publica todos e mostra o motivo do que não passou", async () => {
    const f = vi.fn(async (url: string, o?: any) => (String(o?.body).includes(`"pmocId":"b"`) ? { ok: false, json: async () => ({ erro: "Equipamento em outro plano." }) } : { ok: true, json: async () => ({ osGeradas: 12 }) }));
    vi.stubGlobal("fetch", f);
    await tela([rascunho("a", ["número da ART"]), rascunho("b", ["número da ART"])]);
    expect(el("[data-publicar-todos]")!.textContent).toContain("Publicar os 2 planos");
    await clicar("[data-publicar-todos]");
    expect([el("[data-erro-publicar]")!.textContent, f.mock.calls.length]).toEqual(["Informe a ART para publicar.", 0]);
    await clicar("[data-escolher-art]");
    await clicar("[data-publicar-todos]");
    expect(f.mock.calls.map(([u, o]) => [u, JSON.parse(o.body).pmocId])).toEqual([["/api/pmocs/do-contrato/completar", undefined], ["/api/pmocs/do-contrato/publicar", "a"], ["/api/pmocs/do-contrato/publicar", "b"]]);
    expect(el("[data-falhas-publicar]")!.textContent).toBe("PMOC b: Equipamento em outro plano.");
    expect(h.toast).toHaveBeenCalledWith("1 plano publicado, 12 OS geradas.");
    expect(h.refresh).toHaveBeenCalled();
  });

  it("plano renovado: a ART do contrato sem término pede confirmação; a que acaba antes só avisa", async () => {
    const f = vi.fn(async (_url: string, _o?: any) => ({ ok: true, json: async () => ({ osGeradas: 1 }) }));
    vi.stubGlobal("fetch", f);
    const renovado = (termino: string | null, alcanca = false): LocalDoContrato => ({ unidadeId: "a", nome: "a", plano: { id: "a", nome: "P", status: "RASCUNHO", falta: alcanca ? [] : ["número da ART"], artDoContrato: { id: "art9", numero: "GO-9", termino, alcanca } } });
    await tela([renovado("2028-12-31")]);
    expect([el("[data-confirmar-art]"), el("[data-art-nao-alcanca]")!.textContent]).toEqual([null, "A ART GO-9 do contrato termina em 31/12/2028, antes desta vigência."]);
    await tela([renovado(null)]);
    await clicar("[data-publicar-todos]");
    expect([el("[data-erro-publicar]")!.textContent, f.mock.calls.length]).toEqual(["Informe a ART para publicar.", 0]);
    expect(el("[data-confirmar-art]")!.textContent).toBe("Usar a ART do contrato: GO-9, sem término");
    await clicar("[data-confirmar-art]");
    expect(el("[data-confirmar-art]")).toBeNull();
    await clicar("[data-publicar-todos]");
    expect(h.confirmar).toHaveBeenLastCalledWith(expect.objectContaining({ mensagem: "Publicar o plano com a ART GO-9? As OS do cronograma são geradas na agenda." }));
    expect(JSON.parse(f.mock.calls[0][1].body)).toMatchObject({ artId: "art9" });
  });

  it("a linha do plano para de pedir a ART depois de escolhida, antes de publicar", async () => {
    await act(async () => raiz.render(createElement(PlanosDaProposta, { contratoId: "k", clienteId: "c1", locais: [rascunho("a", ["número da ART", "pelo menos 1 equipamento coberto"])], podeCriar: true, podeEditar: true })));
    expect(el("[data-situacao-do-plano]")!.textContent).toContain("Falta: número da ART, pelo menos 1 equipamento coberto");
    await clicar("[data-escolher-art]");
    expect(el("[data-situacao-do-plano]")!.textContent).toContain("Falta: pelo menos 1 equipamento coberto");
  });

  it("sem responsável técnico cadastrado, o campo oferece cadastrar; quem executa vai uma vez para todos", async () => {
    const f = vi.fn(async (url: string, _o?: any) => ({ ok: true, json: async () => (url.startsWith("/api/tecnicos") ? [{ id: "t1", nome: "Tomás" }] : url.startsWith("/api/arts") || url.startsWith("/api/equipes") ? [] : { osGeradas: 4 }) }));
    vi.stubGlobal("fetch", f);
    const plano = (falta: string[]): LocalDoContrato => ({ unidadeId: "a", nome: "a", plano: { id: "a", nome: "PMOC a", status: "RASCUNHO", falta, semExecutor: true } });
    await tela([plano(["Responsável Técnico"])]);
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(el("[data-rt-dos-planos]")!.textContent).toContain("Cadastrar");
    // Soma do Pacote BK: quem já é colaborador vira responsável técnico ali mesmo (#2564 com #2557)
    await clicar("[data-rt-dos-planos] button");
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(document.querySelector("[role=dialog]")?.textContent).toContain("Tomás");
    await tela([plano([])]);
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    await act(async () => { const s = el("[data-executor-dos-planos] select") as HTMLSelectElement; s.value = "t:t1"; s.dispatchEvent(new Event("change", { bubbles: true })); });
    await clicar("[data-publicar-todos]");
    const completar = f.mock.calls.find(([u]) => u.endsWith("/completar"))!;
    expect(JSON.parse(completar[1].body)).toMatchObject({ contratoId: "k", tecnicoPadraoId: "t1", equipePadraoId: null });
  });

  it("a ART que ficou sem plano vigente aparece depois de publicar, uma vez só, e continua à vista quando o bloco some", async () => {
    const parada = { artId: "a26", itemId: null, numero: "SP-1", clienteNome: "Hotel (fictício)", item: null };
    const f = vi.fn(async (_url: string, _o?: any) => ({ ok: true, json: async () => ({ osGeradas: 1, artsSemUso: [parada] }) }));
    vi.stubGlobal("fetch", f);
    await tela([rascunho("a", []), rascunho("b", [])]);
    expect(el("[data-aviso-art-sem-uso]")).toBeNull();
    await clicar("[data-publicar-todos]");
    expect(document.querySelectorAll("[data-art-sem-uso]")).toHaveLength(1);
    expect(el("[data-aviso-art-sem-uso]")!.textContent).toContain("A ART SP-1 não cobre mais nenhum plano vigente.");
    // Nada foi encerrado sozinho
    expect(f.mock.calls.some(([u]) => String(u).startsWith("/api/arts"))).toBe(false);
    // A tela recarregou com tudo publicado e assinado: o aviso não some antes da resposta
    await tela([{ unidadeId: "u", nome: "U", plano: { id: "a", nome: "P", status: "PUBLICADO", falta: [], assinatura: { situacao: "ASSINADO", nome: "Ana", em: "2026-12-22T15:00:00Z" } } }]);
    expect(el("[data-publicar-e-assinar]")).toBeNull();
    h.confirmar.mockResolvedValueOnce(false);
    await clicar("[data-encerrar-sem-uso]");
    expect(f.mock.calls.some(([u]) => String(u).startsWith("/api/arts"))).toBe(false);
    await clicar("[data-encerrar-sem-uso]");
    expect([f.mock.calls.at(-1)![0], f.mock.calls.at(-1)![1].method]).toEqual(["/api/arts/a26", "PUT"]);
  });

  it("publicados sem assinatura: copia o link do contrato; tudo assinado: o bloco some", async () => {
    const escrever = vi.fn(async () => {});
    vi.stubGlobal("navigator", { clipboard: { writeText: escrever } });
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ url: "https://x/relatorio/pmoc-assinatura/t" }) })));
    const p = (situacao: "SEM" | "ASSINADO"): LocalDoContrato => ({ unidadeId: "u", nome: "U", plano: { id: "p", nome: "P", status: "PUBLICADO", falta: [], assinatura: { situacao, nome: "Ana", em: "2026-12-22T15:00:00Z" } } });
    await tela([p("SEM")]);
    await clicar("[data-assinatura-link]");
    expect(escrever).toHaveBeenCalledWith("https://x/relatorio/pmoc-assinatura/t");
    await tela([p("ASSINADO")]);
    expect(el("[data-publicar-e-assinar]")).toBeNull();
  });
});

describe("PlanosDaProposta: a lista dos planos", () => {
  it("a linha inteira abre o plano; o local aparece uma vez só", async () => {
    const locais = [{ unidadeId: "u1", nome: "Loja 01", plano: { id: "p1", nome: "PMOC 2026 — Loja 01", status: "RASCUNHO", equipamentos: 17 } }] as LocalDoContrato[];
    await act(async () => raiz.render(createElement(PlanosDaProposta, { contratoId: "ct1", locais, podeCriar: true })));
    const linha = document.querySelector("[data-planos-da-proposta] li")!;
    const link = linha.querySelector("a")!;
    expect(linha.children).toHaveLength(1);
    expect(link.getAttribute("href")).toBe("/pmoc/p1");
    expect(link.querySelector("[data-situacao-do-plano]")!.textContent).toBe("PMOC 2026 · 17 equipamentos · Rascunho");
    expect(link.textContent!.match(/Loja 01/g)).toHaveLength(1);
  });
});
