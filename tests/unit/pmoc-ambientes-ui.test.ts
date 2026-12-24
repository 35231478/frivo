// @vitest-environment happy-dom
/**
 * PMOC — AMBIENTES CLIMATIZADOS na tela, num DOM de verdade (o servidor é um substituto que devolve o que o teste
 * manda; as regras estão em pmoc-ambientes e o servidor em pmoc-ambientes-pg):
 *  - a aba "Ambientes" no editor do plano;
 *  - a lista com as TAGs e a capacidade instalada (só leitura) e os totais;
 *  - incluir, editar e excluir (com confirmação) mandam o pedido certo e a lista acompanha;
 *  - as sugestões pelos equipamentos: uma a uma (abre o formulário) ou todas de uma vez;
 *  - quem só visualiza vê a lista sem nenhum botão de mudança.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";
import type { AmbienteDados, EquipamentoDoAmbiente } from "@/lib/pmoc-ambientes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: () => {}, useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }), usePathname: () => "/pmoc/p1", useSearchParams: () => new URLSearchParams() }));

const URL_L = "/api/pmocs/p1/ambientes";
let root: Root; let caixa: HTMLDivElement;
let pedidos: { url: string; metodo: string; corpo: any }[];
let respostas: Record<string, { status: number; corpo: unknown }>;

const amb = (id: string, nome: string, setor = "", extra: Partial<AmbienteDados> = {}): AmbienteDados => ({
  id, nome, setor, areaM2: null, areaEstimada: false, ocupantesFixos: null, ocupantesFlutuantes: null, atividade: null, cargaTermicaBtuh: null, ...extra,
});
const RECEPCAO = amb("a1", "Recepção", "Bloco A", { areaM2: 42.5, ocupantesFixos: 3, ocupantesFlutuantes: 20, cargaTermicaBtuh: 24000 });
const eq = (id: string, patrimonio: string, setor: string | null, localizacao: string | null, capacidade: string | null): EquipamentoDoAmbiente =>
  ({ id, patrimonio, nome: `Split ${patrimonio}`, marca: "LG", modelo: "S4", capacidade, setor, localizacao });
const EQUIPAMENTOS = [eq("q1", "AC-001", "Bloco A", "Recepção", "12000"), eq("q2", "AC-002", "BLOCO A", "recepcao", "2 TR"), eq("q3", "AC-003", null, "Copa", "grande"), eq("q4", "AC-004", "Bloco B", "Sala 2", "9000")];

beforeEach(() => {
  pedidos = []; respostas = { [`GET ${URL_L}`]: { status: 200, corpo: { ambientes: [RECEPCAO] } } };
  vi.stubGlobal("fetch", vi.fn(async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const u = String(entrada); const metodo = init?.method ?? "GET";
    pedidos.push({ url: u, metodo, corpo: init?.body ? JSON.parse(String(init.body)) : undefined });
    const r = respostas[`${metodo} ${u}`] ?? { status: 200, corpo: [] };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "content-type": "application/json" } });
  }));
});
afterEach(() => { if (root) act(() => root.unmount()); caixa?.remove(); root = undefined as unknown as Root; vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const $ = <T extends Element = HTMLElement>(s: string) => (document.body.querySelector(s) as T | null);
const $$ = (s: string) => [...document.body.querySelectorAll(s)] as HTMLElement[];
const texto = (el: Element | null = caixa) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const esperar = async () => { for (let i = 0; i < 6; i++) await act(async () => { await new Promise((r) => setTimeout(r, 2)); }); };
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function digitar(seletor: string, valor: string) {
  const el = $(seletor) as HTMLInputElement; expect(el, seletor).toBeTruthy();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, valor); el.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
}
async function montar(elemento: React.ReactElement) {
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(elemento); });
  await esperar();
}
async function abrir(somenteLeitura = false) {
  const { PmocAmbientes } = await import("@/components/pmoc/pmoc-ambientes");
  await montar(createElement(PmocAmbientes, { pmocId: "p1", equipamentos: EQUIPAMENTOS, somenteLeitura }));
}
const linhas = () => $$("[data-tabela-ambientes] tbody tr").map((tr) => texto(tr));
const escritas = () => pedidos.filter((p) => p.metodo !== "GET" && p.url.startsWith(URL_L));

describe("PMOC › aba Ambientes no editor", () => {
  it("a aba fica entre Equipamentos AVAC e Cronograma e abre a relação", async () => {
    const [{ PmocEditor }, { PermissoesProvider }] = await Promise.all([import("@/components/pmoc/pmoc-editor"), import("@/components/providers/permissoes-provider")]);
    const plano = {
      id: "p1", nome: "PMOC 2027", descricao: null, clienteId: "c1", unidadeId: "u1", dataInicio: "2026-11-01", dataExpiracao: "2027-10-31", status: "PUBLICADO",
      responsavelTecnicoId: null, rtNome: "Eng. Ana", rtCrea: "SP-1", artNumero: null, artArquivoNome: null, artArquivoTipo: null, artArquivoTamanho: null, ativo: true,
      cliente: { id: "c1", nome: "Hospital", nomeFantasia: null }, unidade: { id: "u1", nome: "Matriz", cidade: null, estado: null },
      equipamentos: EQUIPAMENTOS.map((e) => ({ id: `v${e.id}`, equipamento: { ...e, tipo: "AR_CONDICIONADO_SPLIT", ativo: true, unidadeId: "u1", unidade: { nome: "Matriz", clienteId: "c1" } } })),
    };
    await montar(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: createElement(PmocEditor, { inicial: plano as any, abaInicial: "ambientes" }) }));
    expect($$("[role=tablist] > button").map((b) => b.getAttribute("data-aba")).slice(2, 5)).toEqual(["equipamentos", "ambientes", "cronograma"]);
    expect($("[data-aba='ambientes']")!.getAttribute("aria-selected")).toBe("true");
    expect(texto($("[data-titulo-ambientes]"))).toBe("Ambientes climatizados (1)");
  });
});

describe("PMOC › Ambientes", () => {
  it("a lista: TAGs e capacidade instalada pelos equipamentos (só leitura), os totais e as sugestões", async () => {
    await abrir();
    expect(linhas()).toHaveLength(1);
    expect(texto($("[data-tags-ambiente]"))).toBe("AC-001, AC-002");
    expect(texto($("[data-capacidade-ambiente]"))).toBe("36.000");
    expect($$("[data-totais-ambientes] > span").map((s) => texto(s))).toEqual(["Área climatizada: 42,5 m²", "Ocupantes fixos: 3", "Flutuantes: 20", "Capacidade instalada: 36.000 BTU/h"]);
    expect($$("[data-sugestao-ambiente]").map((s) => s.getAttribute("data-sugestao-ambiente"))).toEqual(["Copa", "Bloco B · Sala 2"]);
  });

  it("INCLUIR pelo formulário: manda os números do jeito do servidor e a linha entra na lista", async () => {
    await abrir();
    await clicar($("[data-novo-ambiente]"));
    await clicar($("[data-salvar-ambiente]"));
    expect(texto($("[data-erro-formulario-ambiente]"))).toBe("Informe o nome do ambiente.");
    await digitar("[data-campo-nome-ambiente]", "Copa");
    await digitar("[data-campo-area-ambiente]", "12,5");
    await clicar($("[data-campo-area-estimada]"));
    await digitar("[data-campo-fixos-ambiente]", "2,5");
    await clicar($("[data-salvar-ambiente]"));
    expect(texto($("[data-erro-formulario-ambiente]"))).toBe("Ocupantes fixos: informe um número inteiro.");
    expect(escritas()).toEqual([]);
    await digitar("[data-campo-fixos-ambiente]", "2");
    respostas[`POST ${URL_L}`] = { status: 201, corpo: amb("a2", "Copa", "", { areaM2: 12.5, areaEstimada: true, ocupantesFixos: 2 }) };
    await clicar($("[data-salvar-ambiente]"));
    expect(escritas()).toEqual([{ url: URL_L, metodo: "POST", corpo: {
      nome: "Copa", setor: "", atividade: "", areaEstimada: true, areaM2: 12.5, ocupantesFixos: 2, ocupantesFlutuantes: null, cargaTermicaBtuh: null,
    } }]);
    expect($("[data-modal-ambiente]")).toBeNull();
    expect(linhas()).toHaveLength(2);
    expect(texto($("[data-ambiente='a2']"))).toContain("12,5 (estimada)");
    expect($$("[data-sugestao-ambiente]").map((s) => s.getAttribute("data-sugestao-ambiente"))).toEqual(["Bloco B · Sala 2"]);
  });

  it("o erro do servidor fica no formulário (ex.: repetido)", async () => {
    await abrir();
    await clicar($("[data-novo-ambiente]"));
    await digitar("[data-campo-nome-ambiente]", "recepcao");
    await digitar("[data-campo-setor-ambiente]", "bloco a");
    respostas[`POST ${URL_L}`] = { status: 409, corpo: { erro: "Este ambiente já está no plano." } };
    await clicar($("[data-salvar-ambiente]"));
    expect(texto($("[data-erro-formulario-ambiente]"))).toBe("Este ambiente já está no plano.");
    expect(linhas()).toHaveLength(1);
  });

  it("EDITAR abre com os dados e manda o PUT; a linha muda", async () => {
    await abrir();
    await clicar($("[data-editar-ambiente='a1']"));
    expect(($("[data-campo-nome-ambiente]") as HTMLInputElement).value).toBe("Recepção");
    expect(($("[data-campo-area-ambiente]") as HTMLInputElement).value).toBe("42,5");
    expect(($("[data-campo-carga-ambiente]") as HTMLInputElement).value).toBe("24000");
    await digitar("[data-campo-flutuantes-ambiente]", "35");
    respostas[`PUT ${URL_L}/a1`] = { status: 200, corpo: { ...RECEPCAO, ocupantesFlutuantes: 35 } };
    await clicar($("[data-salvar-ambiente]"));
    expect(escritas()[0]).toMatchObject({ url: `${URL_L}/a1`, metodo: "PUT", corpo: { nome: "Recepção", setor: "Bloco A", ocupantesFlutuantes: 35, areaM2: 42.5, cargaTermicaBtuh: 24000 } });
    expect(texto($("[data-totais-ambientes]"))).toContain("Flutuantes: 35");
  });

  it("EXCLUIR pede confirmação; cancelar não manda nada; confirmar manda o DELETE e a linha sai", async () => {
    await abrir();
    const pergunta = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    await clicar($("[data-excluir-ambiente='a1']"));
    expect(pergunta).toHaveBeenCalledWith("Bloco A · Recepção sai da relação de ambientes do plano. Os equipamentos não mudam.");
    expect(escritas()).toEqual([]);
    respostas[`DELETE ${URL_L}/a1`] = { status: 200, corpo: { ok: true } };
    await clicar($("[data-excluir-ambiente='a1']"));
    expect(escritas()).toEqual([{ url: `${URL_L}/a1`, metodo: "DELETE", corpo: undefined }]);
    expect($("[data-sem-ambientes]")).not.toBeNull();
  });

  it("as sugestões: uma abre o formulário já com setor e nome; 'Incluir todos' manda o pedido e recebe a lista", async () => {
    await abrir();
    await clicar($("[data-sugestao-ambiente='Bloco B · Sala 2'] [data-adicionar-sugestao]"));
    expect([($("[data-campo-nome-ambiente]") as HTMLInputElement).value, ($("[data-campo-setor-ambiente]") as HTMLInputElement).value]).toEqual(["Sala 2", "Bloco B"]);
    await clicar($$("[data-modal-ambiente] button").find((b) => texto(b) === "Cancelar"));
    expect($("[data-modal-ambiente]")).toBeNull();
    respostas[`POST ${URL_L}`] = { status: 200, corpo: { incluidos: 2, ambientes: [RECEPCAO, amb("a3", "Copa"), amb("a4", "Sala 2", "Bloco B")] } };
    await clicar($("[data-incluir-sugeridos]"));
    expect(escritas()).toEqual([{ url: URL_L, metodo: "POST", corpo: { sugeridos: true } }]);
    expect(linhas()).toHaveLength(3);
    expect($("[data-sugestoes-ambientes]")).toBeNull();
    // A Copa tem um equipamento com capacidade ilegível: fica fora da soma e a linha avisa
    expect($("[data-ambiente='a3'] [data-nao-somados]")!.getAttribute("data-nao-somados")).toBe("1");
  });

  it("quem só visualiza vê a lista sem nenhum botão de mudança", async () => {
    await abrir(true);
    expect(linhas()).toHaveLength(1);
    expect($$("[data-novo-ambiente], [data-editar-ambiente], [data-excluir-ambiente], [data-sugestoes-ambientes]")).toEqual([]);
  });
});
