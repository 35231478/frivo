// @vitest-environment happy-dom
/**
 * Pontas soltas do escritório, PR 3: quem abre um cadastro a partir de uma lista volta para ela como estava.
 *  - E12: "Nova equipe" e o cartão da equipe em /equipes levam ?de= com a lista, a busca e os filtros;
 *  - O11: editar o equipamento (lápis e QR) a partir da lista leva ?de= com os filtros; o "Cadastrar equipamento"
 *    do PMOC leva ?de= com o endereço do plano;
 *  - um nome só para a origem (?de=), nas equipes e nos equipamentos.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import path from "node:path";
import { ModulosProvider } from "@/components/providers/modulos-provider";
import { permissoesTotais, rotaInternaSegura } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ caminho: "/equipes", busca: "q=ana&inativas=1" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => nav.caminho,
  useSearchParams: () => new URLSearchParams(nav.busca),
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

async function montar(el: ReactElement) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  raiz = createRoot(caixa);
  await act(async () => {
    raiz!.render(createElement(PermissoesProvider, { role: "ADMIN", permissoes: permissoesTotais(),
      children: createElement(ModulosProvider as any, { desligados: [] }, el) }));
  });
}
const href = (sel: string) => caixa!.querySelector(sel)?.getAttribute("href") ?? null;
/** O ?de= do link, já lido como a página de destino lê (searchParams + rotaInternaSegura) */
const origem = (h: string | null) => rotaInternaSegura(new URL(h!, "http://x").searchParams.get("de"));

describe("E12: a lista de equipes manda a origem", () => {
  const GRUPO = { id: "g1", nome: "Equipe Fictícia", cor: "#0ea5e9", status: "ATIVA", lider: null, membros: [], veiculos: [] };

  it("Nova equipe e o cartão: ?de= com a lista, a busca e os filtros", async () => {
    nav.caminho = "/equipes"; nav.busca = "q=ana&inativas=1";
    const { EquipesView } = await import("@/components/equipes/equipes-view");
    await montar(createElement(EquipesView as any, {
      aba: "grupos", q: "ana", grupos: [GRUPO], colaboradores: [], perfis: [],
      contagens: { grupos: 1, campo: 0, administrativa: 0 }, total: 1, pagina: 1, porPagina: 30,
    }));
    const nova = href("[data-nova-equipe]");
    expect(nova?.startsWith("/equipes/novo?de=")).toBe(true);
    expect(origem(nova)).toBe("/equipes?q=ana&inativas=1");
    const cartao = href('[data-card-id="g1"] a');
    expect(cartao?.startsWith("/equipes/g1/editar?de=")).toBe(true);
    expect(origem(cartao)).toBe("/equipes?q=ana&inativas=1");
  });
});

describe("O11: a lista de equipamentos manda a origem", () => {
  const linha = {
    id: "eq1", nome: "Split Fictício", temNome: true, marca: "Marca Fictícia", modelo: "MF-12",
    numeroSerie: "SN-001", patrimonio: null, tipo: "AR_CONDICIONADO_SPLIT", tipoLabel: "Split",
    capacidade: null, setor: "Recepção", ambiente: "Térreo", garantiaAte: null, ativo: true,
    qrcodeId: null, foto: null, clienteId: "c1", cliente: "Clínica Fictícia Ltda",
    unidadeId: "u1", unidade: "Matriz", ultimoAtendimento: null,
  };
  const props = {
    itens: [linha], total: 1,
    filtros: { q: "", cliente: "c1", unidade: "", setor: "", tipos: [], status: "ativo", garantia: "", qr: "", fluido: "", ordem: "nome", dir: "asc", pagina: 1, porPagina: 50 },
    opcoes: { clientes: [], unidades: [], setores: [], fluidos: [], tipos: [] },
    resumo: { ativos: 1, vencendo: 0, vencidas: 0, semQr: 0 },
  };

  it("lápis e QR da linha: ?de= com a lista e os filtros", async () => {
    nav.caminho = "/equipamentos"; nav.busca = "cliente=c1&pagina=2";
    const { SelecaoMassaProvider } = await import("@/components/acoes-massa/selecao");
    const { EquipamentosListaClient } = await import("@/app/(dashboard)/equipamentos/equipamentos-lista-client");
    await montar(createElement(SelecaoMassaProvider as any, { entidade: "equipamentos", idsPagina: ["eq1"], total: 1 },
      createElement(EquipamentosListaClient as any, props)));
    const editar = href("[data-editar-equipamento]");
    expect(editar?.startsWith("/equipamentos/eq1/editar?de=")).toBe(true);
    expect(origem(editar)).toBe("/equipamentos?cliente=c1&pagina=2");
    const qr = href("[data-qr-equipamento]");
    expect(new URL(qr!, "http://x").searchParams.get("aba")).toBe("qrcode");
    expect(origem(qr)).toBe("/equipamentos?cliente=c1&pagina=2");
  });
});

describe("O11 e um nome só para a origem", () => {
  const RAIZ = path.resolve(__dirname, "../..");
  const fonte = (rel: string) => readFileSync(path.join(RAIZ, rel), "utf8");

  it("o PMOC manda o endereço do plano no Cadastrar equipamento", () => {
    const editor = fonte("components/pmoc/pmoc-editor.tsx");
    expect(editor).toContain("const caminho = usePathname();");
    expect(editor).toContain("/equipamentos/novo?unidadeId=${pmoc.unidadeId}&de=${encodeURIComponent(caminho)}");
  });

  it("as páginas de equipamento e de equipe leem ?de=, não outro nome", () => {
    for (const rel of [
      "app/(dashboard)/equipamentos/novo/page.tsx",
      "app/(dashboard)/equipamentos/[id]/editar/page.tsx",
      "app/(dashboard)/equipes/novo/page.tsx",
      "app/(dashboard)/equipes/[id]/editar/page.tsx",
    ]) {
      const src = fonte(rel);
      expect(src, rel).toMatch(/\bde\?: string/);
      expect(src, rel).not.toMatch(/voltar\?: string/);
    }
  });
});
