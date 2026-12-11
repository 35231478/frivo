// @vitest-environment happy-dom
/**
 * A32 — Equipamentos › Visão geral num DOM de verdade: as seções da ficha do app (foto, selos, pendências,
 * atendimentos, medições, peças, unidade externa, dados técnicos com "falta") mais os valores; desde a paridade com o
 * Field a ficha abre na Geral e a Visão geral vem depois das abas do Field; sem os valores (sem Financeiro ›
 * Visualizar), a seção nem aparece.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ModulosProvider } from "@/components/providers/modulos-provider";
import { permissoesTotais } from "@/lib/permissoes";
import type { VisaoGeralEquipamento } from "@/lib/equipamento/visao-geral";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: () => {}, useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/equipamentos/eqA", useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<object>()), toast: vi.fn(), confirmar: vi.fn(async () => true) }));

let raiz: Root;
let caixa: HTMLDivElement;
afterEach(() => { act(() => raiz?.unmount()); caixa?.remove(); document.body.innerHTML = ""; });

const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.querySelectorAll<HTMLElement>(sel)];
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();

async function montar(el: ReactElement) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div"); document.body.appendChild(caixa); raiz = createRoot(caixa);
  await act(async () => {
    raiz.render(createElement(PermissoesProvider, { role: "ADMIN", permissoes: permissoesTotais(), children: createElement(ModulosProvider as any, { desligados: [] }, el) }));
  });
}

const DADOS: VisaoGeralEquipamento = {
  info: {
    id: "eqA", titulo: "Sala 1", descricao: "Split", fabricante: "Marca Fria MF-12", tag: "T-1", numeroSerie: null, local: "Sala 1", unidade: "Matriz",
    ativo: true, tipo: { id: "te1", nome: "Split Hi-Wall" }, garantiaAte: "2030-01-01T00:00:00.000Z", marca: "Marca Fria", modelo: "MF-12", capacidade: null,
    setor: null, ambiente: "Sala 1", tipoChave: "AR_CONDICIONADO_SPLIT", externa: null, ligadaAId: "eqCond",
  },
  conhecidos: [{
    id: "eqCond", titulo: "Condensadora 1", descricao: "Condensadora", fabricante: "Marca Fria", tag: null, numeroSerie: "C-1", local: "Telhado", unidade: "Matriz",
    ativo: true, tipo: null, marca: "Marca Fria", modelo: null, tipoChave: "CONDENSADORA", externa: null, ligadaAId: null,
  }],
  qr: "QR-0001",
  ficha: {
    foto: "/api/equipamentos/eqA/foto?i=0&v=abcdef123456",
    tecnicos: { fluido: "R-410A", tensao: null, potencia: null, fase: null, corrente: null, anoFabricacao: "2017", dataFabricacao: null, dataInstalacao: null },
    historico: true,
    pmoc: { nome: "Plano exemplo", ate: "2030-12-31T00:00:00.000Z" },
    pendencias: [{ id: "oc1", tipo: "PARADO", descricao: "Compressor não parte", data: "2026-11-20T12:00:00.000Z", gravidade: "ALTA" }],
    atendimentos: [{
      chave: "at-v1", data: "2026-10-10T13:00:00.000Z", titulo: "Preventiva mensal", tipoServico: "Preventiva", tecnico: "Técnico Exemplo", status: "CONCLUIDA",
      checklist: { ok: 8, atencao: 1, naoSeAplica: 0, itensAtencao: ["Dreno"] }, medicoes: [], observacao: "Filtro trocado", resumo: null, adicionais: [], fotos: 3, osNumero: "OS-0042",
    }],
    medicoes: [{ itemId: "it1", texto: "Pressão de sucção", valor: 132.5, unidade: "psi", data: "2026-10-10T13:00:00.000Z" }],
    pecas: [{ chave: "m1", descricao: "Capacitor 35 uF", quantidade: 1, unidade: "un", data: "2026-10-10T13:00:00.000Z", osNumero: "OS-0042", valor: 85 }],
  },
  valores: { pecas: { total: 140, quantidade: 3 }, adicionais: { total: 120, quantidade: 1 }, aAvaliar: { total: 50, quantidade: 2 }, total: 260, recentes: 220 },
};

const EQUIPAMENTO = {
  id: "eqA", nome: "Sala 1", marca: "Marca Fria", modelo: "MF-12", numeroSerie: null, tipo: "AR_CONDICIONADO_SPLIT", ativo: true, fotos: [], garantiaAte: null,
  setor: null, localizacao: "Sala 1", capacidade: null, fluido: "R-410A", tensao: null, potencia: null, fase: null, correnteNominal: null, patrimonio: "T-1",
  anoFabricacao: "2017", dataInstalacao: null, dataFabricacao: null, garantiaInicio: null, observacoes: null, observacoesTecnicas: null, unidadeId: "un1",
  qrcode: { id: "qr1", codigo: "QR-0001", ativo: true }, unidade: { id: "un1", nome: "Matriz", cliente: { id: "c1", nome: "Cliente Exemplo", nomeFantasia: null } },
};
const perfil = (extra: Record<string, unknown> = {}) => ({
  equipamento: EQUIPAMENTO, tipoNome: "Split Hi-Wall", historico: [], linhaDoTempo: [], indicadores: { ultimoAtendimento: null, proxima: null, totalAtendimentos: 1 }, ...extra,
});

describe("A32: a aba Visão geral", () => {
  it("as seções da ficha do app, na ordem dela no celular, mais os valores", async () => {
    const { VisaoGeralEquipamento } = await import("@/components/equipamentos/visao-geral-equipamento");
    await montar(createElement(VisaoGeralEquipamento, { dados: DADOS }));
    expect($<HTMLImageElement>("[data-visao-foto]")?.getAttribute("src")).toBe("/api/equipamentos/eqA/foto?i=0&v=abcdef123456");
    expect(txt($("[data-visao-selos]"))).toContain("PMOC até 31/12/2030");
    expect($("[data-selo='idade']")?.getAttribute("title")).toBe("Fabricado em 2017");
    expect(txt($("[data-visao-pendencias]"))).toContain("Parado");
    expect(txt($("[data-visao-pendencias] [data-contagem]"))).toBe("1");
    // Com o que mostrar, a frase de vazio não aparece
    expect($("[data-visao-pendencias] [data-vazio]")).toBeNull();
    expect($("[data-visao-atendimentos] [data-vazio]")).toBeNull();
    expect(txt($("[data-atendimento='at-v1']"))).toContain("Preventiva: Preventiva mensal");
    expect(txt($("[data-atendimento='at-v1']"))).toContain("Atenção");
    expect(txt($("[data-medicao='it1']"))).toContain("132,5 psi");
    expect(txt($("[data-peca]"))).toContain("Capacitor 35 uF");
    expect(txt($("[data-peca-valor]"))).toMatch(/85,00/);
    // A unidade externa: a condensadora conhecida e o que falta nela
    expect(txt($("[data-visao-externa] [data-linha='ligadaA']"))).toContain("Condensadora 1");
    expect($("[data-visao-externa] [data-linha='ligada-modelo']")?.hasAttribute("data-falta")).toBe(true);
    // Dados técnicos: o vazio aparece como "falta"
    expect(txt($("[data-visao-tecnicos] [data-linha='serie']"))).toContain("falta");
    expect($("[data-visao-tecnicos] [data-linha='fluido']")?.hasAttribute("data-falta")).toBe(false);
    expect($("[data-visao-faltam]")).not.toBeNull();
    // A ordem no celular (o `order` das seções) segue a ficha do app; os valores entram antes da unidade externa
    const ordem = (sel: string) => Number(/order-(\d)/.exec($(sel)?.className ?? "")?.[1]);
    expect(["[data-visao-resumo]", "[data-visao-pendencias]", "[data-visao-atendimentos]", "[data-visao-medicoes]", "[data-visao-pecas]", "[data-visao-valores]", "[data-visao-externa]", "[data-visao-tecnicos]"].map(ordem))
      .toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    // Os valores
    expect(txt($("[data-valor='total']"))).toMatch(/Total cobrado.*260,00/);
    expect(txt($("[data-valor='recentes']"))).toMatch(/Últimos 12 meses.*220,00/);
    expect(txt($("[data-valor='a-avaliar']"))).toMatch(/Adicionais a avaliar \(2\).*50,00/);
  });

  it("sem valores (sem Financeiro › Visualizar): a seção nem aparece; sem histórico: só o cadastro", async () => {
    const { VisaoGeralEquipamento } = await import("@/components/equipamentos/visao-geral-equipamento");
    await montar(createElement(VisaoGeralEquipamento, { dados: { ...DADOS, valores: null, ficha: { ...DADOS.ficha, historico: false, foto: null } } }));
    expect($("[data-visao-valores]")).toBeNull();
    expect($("[data-visao-pendencias]")).toBeNull();
    expect($("[data-visao-atendimentos]")).toBeNull();
    expect($("[data-visao-sem-foto]")).not.toBeNull();
    expect($("[data-visao-tecnicos]")).not.toBeNull();
  });

  it("nada cobrado e nada pendente: as frases de vazio", async () => {
    const { VisaoGeralEquipamento } = await import("@/components/equipamentos/visao-geral-equipamento");
    const zero = { total: 0, quantidade: 0 };
    await montar(createElement(VisaoGeralEquipamento, { dados: {
      ...DADOS, conhecidos: [], info: { ...DADOS.info, ligadaAId: null },
      ficha: { ...DADOS.ficha, pendencias: [], atendimentos: [], medicoes: [], pecas: [] },
      valores: { pecas: zero, adicionais: zero, aAvaliar: zero, total: 0, recentes: 0 },
    } }));
    expect(txt($("[data-visao-pendencias]"))).toContain("Nenhuma pendência aberta.");
    expect(txt($("[data-visao-atendimentos]"))).toContain("Nenhum atendimento concluído.");
    expect($("[data-visao-medicoes]")).toBeNull();
    expect($("[data-visao-pecas]")).toBeNull();
    expect(txt($("[data-visao-valores]"))).toContain("Nada cobrado neste equipamento.");
    expect(txt($("[data-visao-externa]"))).toContain("Sem unidade externa no cadastro.");
  });

  it("no perfil: as abas do Field primeiro, abre na Geral; ?aba=visao abre a Visão geral; 'Ver todos' vai para Atendimento", async () => {
    const { EquipamentoPerfil } = await import("@/components/equipamentos/equipamento-perfil");
    await montar(createElement(EquipamentoPerfil as any, perfil({ visaoGeral: DADOS })));
    expect($$("[data-aba]").map((b) => b.getAttribute("data-aba"))).toEqual(["dados", "anexos", "atendimentos", "historico", "visao", "formularios"]);
    expect($("[data-aba='dados']")?.getAttribute("aria-pressed")).toBe("true");
    expect($("[data-geral-field]")).not.toBeNull();
    act(() => raiz.unmount()); caixa.remove();
    await montar(createElement(EquipamentoPerfil as any, perfil({ visaoGeral: DADOS, abaInicial: "visao" })));
    expect($("[data-aba='visao']")?.getAttribute("aria-pressed")).toBe("true");
    expect($("[data-visao-geral='eqA']")).not.toBeNull();
    await act(async () => { $<HTMLButtonElement>("[data-ver-atendimentos]")!.click(); });
    expect($("[data-aba='atendimentos']")?.getAttribute("aria-pressed")).toBe("true");
    expect($("[data-visao-geral]")).toBeNull();
    act(() => raiz.unmount()); caixa.remove();
    await montar(createElement(EquipamentoPerfil as any, perfil({ visaoGeral: DADOS, abaInicial: "dados" })));
    expect($("[data-aba='dados']")?.getAttribute("aria-pressed")).toBe("true");
    expect(txt(document.body)).toContain("Especificações técnicas");
  });

  it("sem os dados da Visão geral: a aba não aparece, abre na Geral", async () => {
    const { EquipamentoPerfil } = await import("@/components/equipamentos/equipamento-perfil");
    await montar(createElement(EquipamentoPerfil as any, perfil()));
    expect($("[data-aba='visao']")).toBeNull();
    expect($("[data-aba='dados']")?.getAttribute("aria-pressed")).toBe("true");
  });
});
