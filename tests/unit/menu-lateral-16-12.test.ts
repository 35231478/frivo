// @vitest-environment happy-dom
/**
 * Menu lateral aprovado pelo Edione em 16/12/2026 (docs/menu-lateral-16-12.md), PR 1: o Operacional.
 * Nenhuma tela saiu: o que deixou o menu virou cartão em Configurações. Cada item abre uma página que existe.
 */
import { describe, expect, it, vi } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock("next-auth/react", () => ({ signOut: vi.fn() }));

import { VISTAS } from "@/components/layout/sidebar";
import { ITENS_CONFIGURACOES, ROTAS_PAGINA_CONFIG } from "@/lib/navegacao/configuracoes";

type Entrada = (typeof VISTAS)["operacional"][number]["entries"][number];
const itensDe = (e: Entrada) => ("tipo" in e ? e.itens : [e]);
const grupos = (vista: "operacional" | "financeiro") =>
  VISTAS[vista].flatMap((s) => s.entries).map((e) => ("tipo" in e ? [e.label, e.itens.filter((i) => !i.daOutraVista).map((i) => i.label)] : [null, [e.label]]));

/** A página de uma rota do painel: app/(dashboard)/<rota>/page.tsx (sem query nem âncora) */
const temPagina = (href: string) => existsSync(join(process.cwd(), "app/(dashboard)", href.split(/[?#]/)[0], "page.tsx"));

describe("menu lateral de 16/12: Operacional", () => {
  it("a estrutura aprovada (Pendências técnicas, Conversas, A separar e A devolver ficam até os PRs das junções)", () => {
    expect(grupos("operacional")).toEqual([
      [null, ["Início"]],
      [null, ["Pendências"]],
      [null, ["Atendimento"]],
      // Comparação com o Field (23/12): Clientes com Localizações; Atividades do dia; Histórico de viagens
      ["Clientes", ["Clientes e fornecedores", "Localizações"]],
      ["Operações", ["Ordens de serviço", "Atividades", "Atividades do dia", "Agenda", "Linha do tempo", "Mapa", "Solicitações", "Obras"]],
      ["Equipamentos", ["Equipamentos", "PMOC", "ARTs", "QR Codes"]],
      ["Estoque", ["Situação de estoque", "Produtos", "Tabelas de preços", "Categorias de produto", "Marcas", "Unidades de medida", "Locais de estoque", "Notas de compras", "Separar e devolver", "Movimentações manuais", "Inventários", "Pedidos de compra", "Fornecedores", "Configurar estoque"]],
      ["Comercial", ["Orçamentos", "Serviços", "Contratos", "Reajustes", "Leads do site", "Licitações"]],
      ["Equipes", ["Colaboradores", "Equipes", "Admissões", "Documentos em lote", "Documentação da equipe", "Desempenho"]],
      ["Frota", ["Veículos", "Histórico de viagens"]],
      // OP M2 (18/12): Conferir materiais saiu; a conferência é feita dentro da OS
      // Relatórios da operação, como no Field (23/12): o Cumprimento de prazos é a aba Prazos
      [null, ["Relatórios"]],
    ]);
  });

  it("24/12: fora da estrutura, só Despesas de campo, para quem as aprova sem ver o financeiro", () => {
    const atalhos = [...VISTAS.operacional, ...VISTAS.financeiro].flatMap((s) => s.entries).flatMap(itensDe).filter((i) => i.daOutraVista);
    expect(atalhos.map((i) => [i.label, i.qualquer, i.exceto])).toEqual([["Despesas de campo", [["equipes", "aprovarDespesas"]], ["financeiro", "visualizar"]]]);
  });

  it("cada item do menu (Operacional e Financeiro) abre uma página que existe", () => {
    for (const vista of ["operacional", "financeiro"] as const) {
      for (const s of VISTAS[vista]) for (const e of s.entries) for (const i of itensDe(e)) expect(temPagina(i.href), i.href).toBe(true);
    }
  });

  it("o que saiu do menu virou cartão em Configurações, com a mesma permissão de antes, e a página continua", () => {
    const cartao = (href: string) => ITENS_CONFIGURACOES.find((i) => i.href === href && i.pagina);
    expect(cartao("/documentos-empresa")).toMatchObject({ label: "Documentos da empresa", aba: "empresa" });
    expect(cartao("/equipamentos/conferir")).toMatchObject({ label: "Conferir cadastro", modulo: "equipamentos", acao: "editar" });
    expect(cartao("/configuracoes/checklists-veiculo")).toMatchObject({ label: "Checklists de veículo" });
    // Perfis de acesso já tinha cartão (abre na gaveta); a página inteira continua e acende Configurações
    expect(ITENS_CONFIGURACOES.find((i) => i.id === "perfis")?.pagina).toBeFalsy();
    for (const r of ["/documentos-empresa", "/equipamentos/conferir", "/configuracoes/checklists-veiculo", "/perfis-acesso"]) {
      expect(ROTAS_PAGINA_CONFIG, r).toContain(r);
      expect(temPagina(r), r).toBe(true);
    }
  });

  it("nenhuma tela do menu de antes ficou sem caminho", () => {
    const ANTES = [
      "/dashboard", "/pendencias", "/atendimento", "/clientes", "/ordens", "/atividades", "/conversas", "/calendario", "/linha-do-tempo",
      "/projetos", "/ordens/cumprimento", "/ordens/conferir-materiais", "/ocorrencias", "/mapa", "/equipamentos", "/equipamentos/conferir",
      "/qrcodes", "/pmoc", "/arts", "/estoque", "/estoque/notas", "/estoque/separacao", "/estoque/devolucao", "/estoque/contagens",
      "/compras/pedidos", "/orcamentos", "/contratos", "/contratos/reajustes", "/leads-site", "/documentos-empresa", "/licitacoes",
      "/colaboradores", "/perfis-acesso", "/admissoes", "/documentacao-equipe", "/desempenho", "/veiculos", "/configuracoes/checklists-veiculo",
    ];
    const noMenu = new Set(VISTAS.operacional.flatMap((s) => s.entries.flatMap((e) => itensDe(e).flatMap((i) => [i.href, ...(i.abas ?? []).map((a) => a.href)]))));
    // OP M2 (18/12): o endereço da antiga fila redireciona para a lista de OS filtrada "OS a conferir"
    const REDIRECIONAM: Record<string, string> = { "/ordens/conferir-materiais": "URL_MATERIAIS_A_CONFERIR" };
    for (const h of ANTES) {
      if (REDIRECIONAM[h]) {
        const fonte = readFileSync(join(process.cwd(), "app/(dashboard)", h, "page.tsx"), "utf8");
        expect(fonte, h).toContain(`redirect(${REDIRECIONAM[h]})`);
        continue;
      }
      expect(noMenu.has(h) || ROTAS_PAGINA_CONFIG.includes(h), h).toBe(true);
    }
  });
});
