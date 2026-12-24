// @vitest-environment happy-dom
/**
 * Comparação com o Field, lote 2, na tela: vagas do plano e e-mail confirmado em Colaboradores, as abas Assinatura e
 * Dados de pagamento do cadastro, a lista de Equipes e o Gerar QR Code dos veículos.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/equipes", useSearchParams: () => new URLSearchParams("q=no"),
}));

let root: Root | null = null, caixa: HTMLDivElement;
const esperar = () => act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); });
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const $ = (sel: string) => document.querySelector(sel) as HTMLElement | null;
const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];
const clicar = async (el: Element | null) => { expect(el, "elemento a clicar").toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function montar(el: ReactElement, permissoes: Permissoes = permissoesTotais()) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: el })); });
  await esperar();
}
const desmontar = async () => { await act(async () => root?.unmount()); caixa?.remove(); root = null; };

beforeAll(async () => { await import("@/components/forms/colaborador-form"); await import("@/app/(dashboard)/veiculos/veiculos-lista-client"); }, 120_000);
beforeEach(() => { vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(String(url).includes("montador") ? JSON.stringify({ equipes: [], colaboradores: [], inativas: [] }) : "[]", { status: 200, headers: { "Content-Type": "application/json" } }))); });
afterEach(async () => { await desmontar(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

describe("Colaboradores (101, 103 e 104)", () => {
  const c = (id: string, extra: object = {}) => ({
    id, nome: `Colab ${id}`, funcao: "TECNICO_CAMPO", funcaoLabel: "Técnico de campo", cargo: null, telefone: "11911111111", email: `${id}@x.test`, ativo: true, status: "ATIVO",
    especialidades: [], foto: null, equipes: [], lider: false, semEquipe: true, atividades: 3, documento: null, ...extra,
  });
  async function abrir(extra: object) {
    const { ColaboradoresListaClient } = await import("@/app/(dashboard)/colaboradores/colaboradores-lista-client");
    const { SelecaoMassaProvider } = await import("@/components/acoes-massa/selecao");
    await montar(createElement(SelecaoMassaProvider, { entidade: "colaboradores", idsPagina: ["a", "b"], total: 2, children: createElement(ColaboradoresListaClient, {
      itens: [c("a", { emailConfirmado: true }), c("b")] as any, total: 2, filtros: { q: "", status: "ativo", funcoes: [], cargo: "", equipe: "", aviso: "", ordem: "nome", dir: "asc", pagina: 1, porPagina: 50 } as any,
      opcoes: { funcoes: [], cargos: [], equipes: [] }, resumo: { ativos: 2, inativos: 0, semEquipe: 0, ausentes: 0, docVencido: 0, docVencendo: 0 }, ...extra,
    }) }));
  }
  it("Telefone e E-mail em colunas próprias; o sinal só no e-mail que já entrou", async () => {
    await abrir({});
    const tabela = $("[data-tabela-colaboradores]")!;
    expect(txt(tabela)).toContain("Telefone");
    expect(txt(tabela)).toContain("E-mail");
    expect(txt(tabela)).not.toContain("Atividades");
    expect($$("[data-email-confirmado]")).toHaveLength(1);
    expect($("[data-email-confirmado]")!.closest("tr")!.getAttribute("data-colaborador-id")).toBe("a");
  });
  it("sem limite no plano, nada; com vaga, só o texto; no limite, a faixa, com o plano para o administrador", async () => {
    await abrir({});
    expect($("[data-vagas-plano]")).toBeNull();
    await desmontar();
    await abrir({ vagas: { usados: 2, limite: 5 } });
    expect(txt($("[data-vagas-plano='livre']"))).toBe("2 de 5 técnicos de campo habilitados");
    await desmontar();
    await abrir({ vagas: { usados: 5, limite: 5 } });
    expect(txt($("[data-vagas-plano='limite']"))).toBe("5 de 5 técnicos de campo habilitados. Limite do plano atingido.");
    expect($("[data-vagas-plano] a")).toBeNull();
    await desmontar();
    await abrir({ vagas: { usados: 6, limite: 5 }, podeVerPlano: true });
    expect($("[data-vagas-plano='limite'] a")!.getAttribute("href")).toBe("/configuracoes/assinatura");
  });
});

describe("cadastro do colaborador (106): um Salvar por vez", () => {
  const visivel = (aba: string) => !$(`[data-aba-painel="${aba}"]`)!.classList.contains("hidden");
  const salvarCadastro = () => $$("button").filter((b) => txt(b) === "Salvar alterações");
  async function abrir(abaInicial?: string) {
    const { ColaboradorForm } = await import("@/components/forms/colaborador-form");
    await montar(createElement(ColaboradorForm, {
      initialData: { id: "t1", nome: "Carlos Oliveira", cpf: "529.982.247-25", ativo: true, statusColaborador: "ATIVO", tipo: "TECNICO_CAMPO", tipoEquipe: "CAMPO", competencias: [], documentos: [], especialidades: [] },
      abaInicial, assinatura: createElement("p", null, "a assinatura"), pagamento: createElement("input", { id: "pix" }),
    } as any));
  }
  it("Assinatura e Dados de pagamento são abas; nelas o Salvar do cadastro sai, e o digitado não se perde", async () => {
    await abrir();
    expect($$("[data-aba]").map((b) => b.getAttribute("data-aba"))).toEqual(expect.arrayContaining(["assinatura", "pagamento"]));
    expect([visivel("assinatura"), visivel("pagamento")]).toEqual([false, false]);
    expect(salvarCadastro()).toHaveLength(1);
    await clicar($('[data-aba="pagamento"]'));
    expect(visivel("pagamento")).toBe(true);
    expect(salvarCadastro()).toHaveLength(0);
    ($("#pix") as HTMLInputElement).value = "chave";
    await clicar($('[data-aba="assinatura"]'));
    expect([visivel("assinatura"), visivel("pagamento")]).toEqual([true, false]);
    expect(($("#pix") as HTMLInputElement).value).toBe("chave");
    await clicar($('[data-aba="pessoais"]'));
    expect(salvarCadastro()).toHaveLength(1);
  });
  it("o aviso de troca de PIX abre direto nos dados de pagamento", async () => {
    await abrir("pagamento");
    expect(visivel("pagamento")).toBe(true);
  });
});

describe("Equipes (107)", () => {
  const e = (id: string, extra: object = {}) => ({ id, nome: `Equipe ${id}`, cor: "#0EA5E9", ativa: true, foto: null, lider: "Leo", membros: ["Bia", "Leo"], veiculos: ["AAA1A11"], criadoEm: "2026-12-01T12:00:00.000Z", ...extra });
  async function abrir(podeGerenciar: boolean, itens = [e("n"), e("s", { ativa: false, lider: null, membros: [], veiculos: [] })]) {
    const { EquipesListaClient } = await import("@/app/(dashboard)/equipes/equipes-lista-client");
    await montar(createElement(EquipesListaClient, { itens, total: itens.length, filtros: { q: "no", status: "todas", ordem: "nome", dir: "asc", pagina: 1, porPagina: 50 }, resumo: { ativas: 1, inativas: 1 }, podeGerenciar }));
  }
  it("quem gerencia abre a ficha, que volta para a lista como estava, e monta pela gaveta", async () => {
    await abrir(true);
    const linha = $('tr[data-equipe-id="n"]')!;
    expect(txt(linha)).toContain("2 · Bia, Leo");
    expect(txt(linha)).toContain("AAA1A11");
    expect(linha.querySelector("[data-editar-equipe]")!.getAttribute("href")).toBe("/equipes/n/editar?de=%2Fequipes%3Fq%3Dno");
    expect(txt($('tr[data-equipe-id="s"]'))).toContain("Inativa");
    await clicar($("[data-montar-equipes]"));
    expect($("[data-gaveta-equipes]")).toBeTruthy();
  });
  it("quem só vê: sem ficha, sem montar e sem Nova equipe", async () => {
    await abrir(false);
    expect($$('a[href^="/equipes/"]')).toEqual([]);
    expect($("[data-montar-equipes]")).toBeNull();
    expect($("[data-nova-equipe]")).toBeNull();
  });
  it("vazia: diz o que aconteceu", async () => {
    await abrir(true, []);
    expect(txt($("[data-listagem-equipes]"))).toContain("Nenhum resultado para “no”.");
  });
});

describe("Veículos (99)", () => {
  it("Gerar QR Code leva a lista filtrada; com marcados, só eles", async () => {
    const { VeiculosListaClient } = await import("@/app/(dashboard)/veiculos/veiculos-lista-client");
    const { SelecaoMassaProvider } = await import("@/components/acoes-massa/selecao");
    const v = { id: "v1", placa: "AAA1A11", modelo: "Saveiro", marca: "VW", ano: "2022", cor: "Branco", tipo: "CARRO", tipoLabel: "Carro", combustivel: null, status: "ATIVO", foto: null, responsavel: null, equipe: null, documentos: [], avarias: [], checklist: { ultimo: null, hoje: null }, km: null, revisao: null, renavam: null, criadoEm: "2026-12-01T12:00:00.000Z" };
    await montar(createElement(SelecaoMassaProvider, { entidade: "veiculos", idsPagina: ["v1"], total: 1, children: createElement(VeiculosListaClient, {
      itens: [v] as any, total: 1, filtros: { q: "", tipos: [], status: "", aviso: "", ordem: "placa", dir: "asc", pagina: 1, porPagina: 50 } as any, tipos: [],
      resumo: { ativos: 1, disponiveis: 1, manutencao: 0, inativos: 0, docVencido: 0, docVencendo: 0, revisaoVencida: 0, revisaoProxima: 0, semChecklist: 0 } as any,
    }) }), montarPermissoes({ veiculos: ["visualizar", "gerenciar", "excluir"] }));
    expect($("[data-qr-veiculos]")!.getAttribute("href")).toBe("/veiculos/qrcode?q=no");
    await clicar($('tr[data-veiculo-id="v1"] input[type="checkbox"]'));
    expect($("[data-qr-veiculos]")!.getAttribute("href")).toBe("/veiculos/qrcode?ids=v1");
  });
});
