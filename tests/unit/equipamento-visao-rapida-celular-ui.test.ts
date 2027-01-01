// @vitest-environment happy-dom
/**
 * Ficha do equipamento no celular: a visão rápida mostra o texto inteiro da próxima manutenção. Com três colunas em
 * 390 px, "em 6 dias · Manutenção corretiva" virava "Manutenção...", e no celular não há dica do mouse para ler o resto.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: () => {}, useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/equipamentos/eq1", useSearchParams: () => new URLSearchParams(),
}));

let raiz: Root;
afterEach(() => { act(() => raiz?.unmount()); document.body.innerHTML = ""; });

const equipamento = {
  id: "eq1", nome: "Cassete do hall", marca: "Marca Fria", modelo: "K4", numeroSerie: "SN-1", tipo: "AR_CONDICIONADO_SPLIT", ativo: true,
  fotos: [], garantiaAte: null, setor: "Térreo", localizacao: null, capacidade: null, fluido: null, tensao: null, potencia: null, fase: null,
  correnteNominal: null, patrimonio: null, anoFabricacao: null, dataInstalacao: null, dataFabricacao: null, garantiaInicio: null,
  observacoes: null, observacoesTecnicas: null, atualizadoEm: "2026-11-01T12:00:00.000Z", qrcode: null,
  unidade: { id: "u1", nome: "Matriz", cidade: "Goiânia", cliente: { id: "c1", nome: "Edifício Fictício", nomeFantasia: null } },
};

describe("visão rápida da ficha do equipamento", () => {
  it("o detalhe só é encurtado da tela média para cima, e as três colunas começam na mesma altura", async () => {
    const { EquipamentoPerfil } = await import("@/components/equipamentos/equipamento-perfil");
    const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
    const { ModulosProvider } = await import("@/components/providers/modulos-provider");
    const caixa = document.body.appendChild(document.createElement("div")); raiz = createRoot(caixa);
    const ficha = createElement(EquipamentoPerfil as any, {
      equipamento, tipoNome: "Cassete", historico: [], linhaDoTempo: [],
      indicadores: { ultimoAtendimento: null, totalAtendimentos: 4, proxima: { data: "2026-12-30T12:00:00.000Z", origem: "Manutenção corretiva", osId: "os1" } },
    });
    await act(async () => {
      raiz.render(createElement(PermissoesProvider, { role: "ADMIN", permissoes: permissoesTotais(), children: createElement(ModulosProvider as any, { desligados: [] }, ficha) }));
    });
    const colunas = [...document.querySelector("[data-visao-rapida]")!.children] as HTMLElement[];
    expect(colunas).toHaveLength(3);
    const ultimo = (c: HTMLElement) => c.lastElementChild!.lastElementChild as HTMLElement; // o valor e o detalhe ficam juntos
    const detalhe = ultimo(colunas[1]);
    expect(detalhe.textContent).toContain("Manutenção corretiva");
    for (const c of colunas) {
      expect(ultimo(c).className.split(/\s+/).filter((x) => /^(line-clamp|truncate)/.test(x))).toEqual([]);
      expect(c.className).toMatch(/\bflex-col\b/); // o botão centraliza o conteúdo na vertical; em coluna, não
    }
    // As ações dividem a linha do nome no computador e descem no celular, todas no mesmo lugar
    const acoes = document.querySelector("[data-acoes-equipamento]")!;
    expect(acoes.parentElement!.contains(document.querySelector("h1"))).toBe(true);
    expect([...acoes.querySelectorAll("a, button")].map((a) => a.textContent!.trim()).filter(Boolean)).toEqual(expect.arrayContaining(["Abrir OS", "Editar", "Trocar por outro"]));
  });

  it("quem não abre OS (o vendedor) vê a próxima manutenção sem link; quem abre continua com ele", async () => {
    const { EquipamentoPerfil } = await import("@/components/equipamentos/equipamento-perfil");
    const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
    const { ModulosProvider } = await import("@/components/providers/modulos-provider");
    const caixa = document.body.appendChild(document.createElement("div")); raiz = createRoot(caixa);
    const abrir = async (permissoes: Permissoes) => {
      const ficha = createElement(EquipamentoPerfil as any, {
        equipamento, tipoNome: "Cassete", historico: [], linhaDoTempo: [],
        indicadores: { ultimoAtendimento: null, totalAtendimentos: 4, proxima: { data: "2026-12-30T12:00:00.000Z", origem: "Manutenção corretiva", osId: "os1" } },
      });
      await act(async () => {
        raiz.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: createElement(ModulosProvider as any, { desligados: [] }, ficha) }));
      });
      const visao = document.querySelector("[data-visao-rapida]")!;
      expect(visao.children).toHaveLength(3);
      expect(visao.textContent).toContain("Manutenção corretiva");
      return visao.querySelectorAll('a[href="/ordens/os1"]').length;
    };
    expect(await abrir(montarPermissoes({ clientes: ["visualizar"], equipamentos: ["visualizar"], orcamentos: ["visualizar", "criar"] }))).toBe(0);
    expect(await abrir(permissoesTotais())).toBe(1);
  });
});
