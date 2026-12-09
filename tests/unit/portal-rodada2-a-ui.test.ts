// @vitest-environment happy-dom
/**
 * PORTAL – RODADA 2, PR A (dados fictícios):
 *  - a área de conteúdo usa a largura toda (sem coluna central limitada);
 *  - o menu lateral recolhe/expande (só ícones recolhido) e lembra a escolha no navegador;
 *  - a tabela de Equipamentos: o nome quebra em até 2 linhas; local e tipo abreviados com critério e o texto inteiro no
 *    tooltip; a Marca escondida por padrão quando a maioria não tem marca ("Não informada" conta como sem marca);
 *  - "Sem programação" sai (resumo e pílula); sem programação nenhuma no cliente, Situação e Próxima saem e a última
 *    manutenção fica à vista.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  abreviarRotulo, marcaEscondidaPorPadrao, marcaInformada, temProgramacao, type EquipamentoPortal,
} from "@/lib/portal/equipamentos";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/portal/equipamentos",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/app/(portal)/portal/actions", () => ({ portalLogout: vi.fn() }));

const RAIZ = path.resolve(__dirname, "../..");
let root: Root | undefined; let caixa: HTMLDivElement;
const esperar = async (n = 4) => { for (let i = 0; i < n; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
const $ = <T extends Element = HTMLElement>(sel: string) => caixa.querySelector(sel) as T | null;
const $$ = (sel: string) => [...caixa.querySelectorAll(sel)] as HTMLElement[];
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function montar(el: any) {
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root!.render(el); });
  await esperar();
}
const larguraDaTela = (px: number) => Object.defineProperty(window, "innerWidth", { configurable: true, value: px });
afterEach(async () => { await act(async () => root?.unmount()); root = undefined; caixa?.remove(); try { localStorage.clear(); } catch { /* sem storage */ } });

const equip = (over: Partial<EquipamentoPortal>): EquipamentoPortal => ({
  id: "e", nome: "Equipamento", modelo: null, marca: null, tipo: "Split", capacidade: null, numeroSerie: null, tag: null,
  localId: "u1", local: "Sede", setor: null, etiqueta: null, foto: null, ultima: null, proxima: null, ocorrenciasAbertas: 0, situacao: "EM_DIA", pmoc: null,
  ...over,
});

describe("regras puras", () => {
  it("marca: 'Não informada', 'N/I', '-' e afins viram sem marca", () => {
    for (const v of ["Não informada", "nao informado", "N/I", "NI", "-", "—", "Sem marca", "  ", null, undefined]) expect(marcaInformada(v), String(v)).toBeNull();
    expect(marcaInformada(" Frescor ")).toBe("Frescor");
    expect(marcaInformada("Informática Fria")).toBe("Informática Fria");
  });
  it("a coluna Marca começa escondida quando a MAIORIA não tem marca (metade não basta)", () => {
    expect(marcaEscondidaPorPadrao([equip({}), equip({}), equip({ marca: "Frescor" })])).toBe(true);
    expect(marcaEscondidaPorPadrao([equip({}), equip({ marca: "Frescor" })])).toBe(false);
    expect(marcaEscondidaPorPadrao([])).toBe(false);
  });
  it("programação: alguma próxima prevista ou ocorrência aberta no cliente", () => {
    expect(temProgramacao([equip({ ultima: "2027-01-01" }), equip({})])).toBe(false);
    expect(temProgramacao([equip({ proxima: "2027-04-01" })])).toBe(true);
    expect(temProgramacao([equip({ ocorrenciasAbertas: 1 })])).toBe(true);
  });
  it("abreviar com critério: só o que passa do limite; primeiro os parênteses, depois as palavras longas; nunca corta palavra", () => {
    expect(abreviarRotulo("Sede")).toBe("Sede");
    expect(abreviarRotulo("Split Hi-Wall (parede)", 18)).toBe("Split Hi-Wall");
    expect(abreviarRotulo("Ic - Instituto de Criminalística")).toBe("Ic - Inst. de Criminalística");
    expect(abreviarRotulo("Departamento de Administração Central")).toBe("Depto. de Adm. Central"); // parou de abreviar quando coube
    // o que ainda passa fica inteiro (a tela quebra em 2 linhas), sem reticências
    expect(abreviarRotulo("Almoxarifado Regional Metropolitano")).toBe("Almoxarifado Regional Metropolitano");
    expect(abreviarRotulo("Almoxarifado Regional Metropolitano")).not.toContain("…");
  });
});

describe("tabela de equipamentos (rodada 2)", () => {
  const LISTA = [
    equip({ id: "a", nome: "Split Hi-Wall Sala de Perícias Papiloscópicas 2º andar", local: "Ic - Instituto de Criminalística", tipo: "Split Hi-Wall (parede)",
      ultima: "2027-01-10", proxima: "2027-02-01", situacao: "A_AGENDAR" }),
    equip({ id: "b", nome: "Cassete Auditório", tipo: "Cassete", ultima: "2026-11-03", situacao: "EM_DIA" }),
    equip({ id: "c", nome: "Bebedouro Copa", tipo: "Bebedouro", marca: "Frescor", situacao: "SEM_PROGRAMACAO" }),
  ];

  it("o nome quebra em 2 linhas; local e tipo abreviados, inteiros no tooltip; Marca escondida (a maioria sem marca)", async () => {
    const { EquipamentosPortal } = await import("@/components/portal/equipamentos-portal");
    await montar(createElement(EquipamentosPortal, { equipamentos: LISTA, empresaNome: "Clima Fictício" }));
    const a = $("[data-tabela-equipamentos-portal] [data-equipamento-portal='a']")!;
    expect(a.querySelector("[data-nome-equipamento]")!.className).toContain("line-clamp-2");
    expect(a.querySelector("[data-nome-equipamento]")!.className).not.toContain("truncate");
    expect(txt(a.querySelector("[data-local-equipamento]"))).toBe("Ic - Inst. de Criminalística");
    expect(a.querySelector("[data-celula='local']")!.getAttribute("title")).toBe("Ic - Instituto de Criminalística");
    expect(txt(a.querySelector("[data-tipo-equipamento]"))).toBe("Split Hi-Wall");
    expect(a.querySelector("[data-celula='tipo']")!.getAttribute("title")).toBe("Split Hi-Wall (parede)");
    const cab = $$("[data-tabela-equipamentos-portal] th").map(txt).join("|");
    expect(cab).not.toContain("Marca");
    expect(cab).toContain("Situação");
    // "Sem programação": nem no resumo nem como pílula
    expect($("[data-chip='SEM_PROGRAMACAO']")).toBeNull();
    expect(caixa.textContent).not.toContain("Sem programação");
    expect($("[data-tabela-equipamentos-portal] [data-equipamento-portal='c'] [data-situacao-equipamento]")).toBeNull();
    expect($("[data-chip='A_AGENDAR']")).toBeTruthy();
  });

  it("sem programação nenhuma no cliente: sem Situação, sem Próxima, sem resumo; a última manutenção à vista", async () => {
    const { EquipamentosPortal } = await import("@/components/portal/equipamentos-portal");
    const semPlano = [equip({ id: "a", ultima: "2027-01-10", marca: "Frescor" }), equip({ id: "b", situacao: "SEM_PROGRAMACAO", marca: "Ventis" })];
    await montar(createElement(EquipamentosPortal, { equipamentos: semPlano, empresaNome: "Clima Fictício" }));
    const cab = $$("[data-tabela-equipamentos-portal] th").map(txt).join("|");
    expect(cab).toContain("Última");
    expect(cab).toContain("Marca");
    expect(cab).not.toContain("Situação");
    expect(cab).not.toContain("Próxima");
    expect($$("[data-resumo-situacao] [data-chip]")).toHaveLength(0);
    expect(txt($("[data-cartoes-equipamentos] [data-equipamento-portal='a'] [data-ultima-cartao]"))).toBe("Última manutenção 10/01/2027");
    // Rodada 3 (PR 3): sem data, a linha não aparece (nada de "Última manutenção —")
    const b = $("[data-cartoes-equipamentos] [data-equipamento-portal='b']")!;
    expect(b.querySelector("[data-ultima-cartao]")).toBeNull();
    expect(b.textContent).not.toMatch(/Última manutenção|—/);
  });

  it("rodada 3 (PR 3): no cartão, o local e o tipo sem '·' (o tipo em cinza); os chips quebram linha em vez de rolar", async () => {
    const { EquipamentosPortal } = await import("@/components/portal/equipamentos-portal");
    await montar(createElement(EquipamentosPortal, { equipamentos: LISTA, empresaNome: "Clima Fictício" }));
    const lt = $("[data-cartoes-equipamentos] [data-equipamento-portal='a'] [data-local-tipo-cartao]")!;
    expect(lt.textContent).not.toContain("·");
    expect(lt.querySelector(".text-ink-subtle")!.textContent).toBe("Split Hi-Wall (parede)");
    const chips = $("[data-resumo-situacao]")!;
    expect(chips.className).toContain("flex-wrap");
    expect(chips.className).not.toContain("overflow-x-auto");
  });
});

describe("PR Equipamentos da varredura do portal (PC-11 a PC-13, PC-26)", () => {
  it("PC-13: todos na mesma situação, o atalho único (igual ao total) não aparece; com duas, aparecem", async () => {
    const { EquipamentosPortal } = await import("@/components/portal/equipamentos-portal");
    const emDia = [equip({ id: "a", proxima: "2027-02-01" }), equip({ id: "b", proxima: "2027-03-01" })];
    await montar(createElement(EquipamentosPortal, { equipamentos: emDia, empresaNome: "Clima Fictício" }));
    expect($("[data-resumo-situacao]")).toBeNull();
    await montar(createElement(EquipamentosPortal, { equipamentos: [...emDia, equip({ id: "c", situacao: "A_AGENDAR" })], empresaNome: "Clima Fictício" }));
    expect($$("[data-resumo-situacao] [data-chip]")).toHaveLength(2);
  });

  it("PC-11/PC-26: contador sem '(s)' e o filtro vindo da URL já filtra a lista", async () => {
    const { textoDoContador } = await import("@/lib/portal/equipamentos");
    expect(textoDoContador(1, 1)).toBe("1 equipamento");
    expect(textoDoContador(13, 13)).toBe("13 equipamentos");
    expect(textoDoContador(4, 13)).toBe("4 de 13 equipamentos");
    const { EquipamentosPortal } = await import("@/components/portal/equipamentos-portal");
    const lista = [equip({ id: "a", nome: "Split Sala" }), equip({ id: "b", nome: "Cassete Hall" })];
    await montar(createElement(EquipamentosPortal, { equipamentos: lista, empresaNome: "Clima Fictício", inicial: { q: "Cassete" } }));
    expect($$("[data-cartoes-equipamentos] [data-equipamento-portal]").map((e) => e.getAttribute("data-equipamento-portal"))).toEqual(["b"]);
    expect(txt($("[data-contador-equipamentos]"))).toBe("1 de 2 equipamentos");
  });
});

describe("esqueleto: largura toda e menu recolhível", () => {
  const props = { contatoNome: "Paula Exemplo", clienteNome: "Hospital Fictício", branding: { empresaNome: "Clima Fictício", logo: null, cor: "" },
    permissoes: { verOS: true, verEquipamentos: true }, children: createElement("p") } as any;

  it("sem coluna central limitada (nenhum max-w-7xl no cabeçalho nem no conteúdo)", () => {
    expect(readFileSync(path.join(RAIZ, "components/portal/portal-shell.tsx"), "utf8")).not.toMatch(/max-w-(7xl|6xl|5xl|screen)/);
  });

  it("recolher deixa só os ícones (o nome no tooltip) e fica lembrado; expandir volta", async () => {
    larguraDaTela(1366);
    const { PortalShell, CHAVE_MENU_PORTAL } = await import("@/components/portal/portal-shell");
    await montar(createElement(PortalShell, props));
    expect($("[data-nav-lateral]")!.getAttribute("data-menu-portal")).toBe("aberto");
    expect($$("[data-nav-lateral] a").map(txt)).toEqual(["Início", "Chamados", "Equipamentos", "Agenda"]);
    await clicar($("[data-alternar-menu-portal]"));
    expect($("[data-nav-lateral]")!.getAttribute("data-menu-portal")).toBe("recolhido");
    // só o ícone à vista: o nome fica para o leitor de tela e no tooltip
    expect($$("[data-nav-lateral] a span").map((s) => s.className)).toEqual(["sr-only", "sr-only", "sr-only", "sr-only"]);
    expect($$("[data-nav-lateral] a").map((a) => a.getAttribute("title"))).toEqual(["Início", "Chamados", "Equipamentos", "Agenda"]);
    expect(localStorage.getItem(CHAVE_MENU_PORTAL)).toBe("fechado");

    // outra visita: o navegador lembra
    await act(async () => root!.unmount()); caixa.remove();
    await montar(createElement(PortalShell, props));
    expect($("[data-nav-lateral]")!.getAttribute("data-menu-portal")).toBe("recolhido");
    await clicar($("[data-alternar-menu-portal]"));
    expect($("[data-nav-lateral]")!.getAttribute("data-menu-portal")).toBe("aberto");
    expect(localStorage.getItem(CHAVE_MENU_PORTAL)).toBe("aberto");
  });

  it("sem escolha feita: notebook estreito (< 1280 px) começa recolhido, como o menu do painel", async () => {
    larguraDaTela(1200);
    const { PortalShell } = await import("@/components/portal/portal-shell");
    await montar(createElement(PortalShell, props));
    expect($("[data-nav-lateral]")!.getAttribute("data-menu-portal")).toBe("recolhido");
  });
});
