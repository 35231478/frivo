// @vitest-environment happy-dom
/**
 * Anotação do Edione (varredura operacional, PR 3): filtro de situação Parado e Atenção na lista de equipamentos.
 * A tela: os contadores Parados e Em atenção, a opção "Situação" no painel Filtros e o selo na linha; tudo some quando a
 * empresa desligou a situação no app e não tem nenhuma gravada (`usaSituacao` falso).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ModulosProvider } from "@/components/providers/modulos-provider";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/equipamentos",
  useSearchParams: () => new URLSearchParams(""),
}));
vi.mock("next-auth/react", () => ({ signOut: () => {}, useSession: () => ({ data: null, update: vi.fn() }) }));

let raiz: Root | undefined;
let caixa: HTMLDivElement | undefined;
afterEach(async () => {
  const r = raiz;
  raiz = undefined;
  if (r) await act(async () => r.unmount());
  caixa?.remove();
});

const linha = (id: string, situacao: "PARADO" | "COM_RESTRICAO" | null) => ({
  id, nome: `Split ${id}`, temNome: true, marca: "Marca Fictícia", modelo: "MF-12", numeroSerie: null, patrimonio: null,
  tipo: "AR_CONDICIONADO_SPLIT", tipoLabel: "Split", capacidade: null, setor: null, ambiente: "Recepção", garantiaAte: null,
  ativo: true, qrcodeId: null, foto: null, clienteId: "c1", cliente: "Clínica Fictícia", unidadeId: "u1", unidade: "Matriz",
  ultimoAtendimento: null, situacao,
});

async function abrir(usaSituacao: boolean) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const { SelecaoMassaProvider } = await import("@/components/acoes-massa/selecao");
  const { EquipamentosListaClient } = await import("@/app/(dashboard)/equipamentos/equipamentos-lista-client");
  const { lerFiltros } = await import("@/lib/equipamento-listagem");
  const itens = [linha("a", "PARADO"), linha("b", "COM_RESTRICAO"), linha("c", null)];
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  raiz = createRoot(caixa);
  await act(async () => {
    raiz!.render(createElement(PermissoesProvider, { role: "ADMIN", permissoes: permissoesTotais(),
      children: createElement(ModulosProvider as any, { desligados: [] },
        createElement(SelecaoMassaProvider as any, { entidade: "equipamentos", idsPagina: itens.map((i) => i.id), total: 3 },
          createElement(EquipamentosListaClient, {
            itens: usaSituacao ? itens : itens.map((i) => ({ ...i, situacao: null })), total: 3, filtros: lerFiltros({}),
            opcoes: { clientes: [], unidades: [], setores: [], fluidos: [], tipos: [] },
            resumo: { ativos: 3, vencendo: 0, vencidas: 0, semQr: 0, parados: 1, emAtencao: 1 }, usaSituacao,
          }))) }));
  });
  // O filtro mora no painel Filtros (a gaveta, em portal no body)
  await act(async () => { (caixa!.querySelector("[data-abrir-filtros]") as HTMLElement).click(); });
  return caixa!;
}
const opcoesNaTela = () => [...document.querySelectorAll("option")].map((o) => o.textContent);
const texto = (c: HTMLElement) => c.textContent ?? "";

describe("lista de equipamentos: filtro de situação", () => {
  it("com a situação em uso: atalhos Parados e Em atenção, a opção nos filtros e o selo na linha", async () => {
    const c = await abrir(true);
    expect(texto(c)).toContain("Parados");
    expect(texto(c)).toContain("Em atenção");
    const opcoes = opcoesNaTela();
    expect(opcoes).toEqual(expect.arrayContaining(["Situação: todas", "Parado", "Atenção", "Parado ou Atenção"]));
    const selos = [...c.querySelectorAll("[data-situacao-equipamento]")].map((s) => s.getAttribute("data-situacao-equipamento"));
    expect(selos).toContain("PARADO");
    expect(selos).toContain("COM_RESTRICAO");
  });

  it("empresa que não usa a situação: sem atalhos, sem a opção e sem selo", async () => {
    const c = await abrir(false);
    expect(texto(c)).not.toContain("Parados");
    expect(texto(c)).not.toContain("Em atenção");
    expect(opcoesNaTela()).not.toContain("Situação: todas");
    expect(c.querySelector("[data-situacao-equipamento]")).toBeNull();
  });

  it("a coluna Tipo (menu Colunas) mostra o nome do tipo, não o código gravado", async () => {
    const { readFileSync } = await import("node:fs");
    const tela = readFileSync("app/(dashboard)/equipamentos/equipamentos-lista-client.tsx", "utf8");
    expect(tela).toContain("tipo: e.tipoLabel ||");
    expect(tela).not.toMatch(/\btipo: e\.tipo \|\|/);
  });
});
