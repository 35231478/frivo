/**
 * Configurações numa página só: 5 grupos com cartões e a busca (D12); cada cartão abre a tela COMPLETA do item numa
 * gaveta (?aba=…&secao=…). O menu lateral tem só "Configurações" (sem submenu) e todas as rotas
 * antigas continuam levando ao lugar certo (redirecionam para a gaveta do item).
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { createElement, isValidElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PRESETS, montarPermissoes, permissoesTotais, permissoesVazias, type Permissoes } from "@/lib/permissoes";
import {
  ITENS_CONFIGURACOES, SECOES_CONFIGURACOES, grupoDaUrl, hrefAbaConfig, hrefSecaoConfig, itemConfig, secoesVisiveis,
} from "@/lib/navegacao/configuracoes";
import { buscarNoItem } from "@/lib/navegacao/busca-config";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next-auth/react", () => ({ signOut: () => {} }));
const rota = vi.hoisted(() => ({ atual: "/dashboard" }));
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<typeof import("next/navigation")>()),
  useRouter: () => ({ replace: () => {}, push: () => {}, refresh: () => {} }),
  usePathname: () => rota.atual, useSearchParams: () => new URLSearchParams(),
}));
const logar = (permissoes: Permissoes = permissoesTotais(), role = "OPERADOR") => {
  sessao.atual = { user: { id: "u1", name: "Ana", email: "a@x.com", empresaId: "e1", role, permissoes } };
};
beforeEach(() => logar());

const raiz = path.join(__dirname, "../../app/(dashboard)");
const arquivoDaRota = (href: string) => path.join(raiz, href.split("#")[0], "page.tsx");
const cartoes = SECOES_CONFIGURACOES.flatMap((s) => s.subgrupos.flatMap((g) => g.itens));

/** Os itens que Configurações já tinha (nenhum pode sumir; Termos de referência saiu por decisão de 07/12) */
const ANTES = [
  "/configuracoes/tipos-os", "/configuracoes/tipos-equipamento", "/configuracoes/formularios", "/configuracoes/servicos",
  "/configuracoes/produtos", "/configuracoes/tabelas-preco", "/configuracoes/prazos",
  "/configuracoes/financeiro/categorias", "/configuracoes/perfis", "/configuracoes/usuarios",
  "/configuracoes/cargos", "/configuracoes/email", "/configuracoes/portal", "/configuracoes/qr-code",
  "/configuracoes/impressao-os", "/configuracoes/financeiro/centros-custo", "/configuracoes/categorias-produto", "/configuracoes/kits-material",
];

/** O redirect do Next lança um erro com o destino no digest */
async function destinoDoRedirect(href: string) {
  const mod = await import(/* @vite-ignore */ arquivoDaRota(href));
  try { await mod.default(); } catch (e: any) {
    const partes = String(e?.digest ?? "").split(";");
    if (partes[0] === "NEXT_REDIRECT") return partes[2];
    throw e;
  }
  return null;
}

describe("estrutura: 6 grupos com cartões; cada item tem id, tela e a rota antiga", () => {
  it("16/12: na ordem de uso; Usuários e acesso separado da Equipe de campo (colaboradores)", () => {
    expect(SECOES_CONFIGURACOES.map((s) => s.label)).toEqual(["Empresa", "Usuários e acesso", "Equipe de campo", "Operação", "Comercial e financeiro", "Clientes e comunicação"]);
    // O cartão "NF-e de produto" tem o teste próprio logo abaixo
    const sub = (id: string) => SECOES_CONFIGURACOES.find((s) => s.id === id)!.subgrupos.map((g) => [g.titulo, !!g.avancado, g.itens.filter((i) => i.id !== "nfe-produto").map((i) => i.label)]);
    expect(sub("empresa")).toEqual([
      ["", false, ["Dados da empresa", "Documentos da empresa", "Horário comercial", "Feriados", "Módulos", "Frivo IA", "Memória da empresa", "Tela inicial", "Plano e faturamento", "Implantação", "Importar dados", "Conferência da mudança"]],
      // O que quase ninguém muda fica atrás de "Mostrar avançado"
      // A Padronização de digitação saiu (08/12): a correção é na hora, ligada em Preferências
      ["Avançado", true, ["Numeração de documentos", "Exportar dados", "Encerrar conta"]],
    ]);
    // Usuário é quem administra o sistema; a equipe de campo (colaborador) tem a configuração dela
    // Acesso e contador, PR 4: o convite do contador fica junto de Usuários e Perfis
    // Histórico (22/12): quem mudou usuário, perfil e cadastro; só para o administrador
    expect(sub("pessoas")).toEqual([["", false, ["Usuários", "Perfis de acesso", "Contador", "Histórico"]]]);
    expect(sub("equipe")).toEqual([["", false, ["App do colaborador", "Cargos", "Admissão digital", "Modelos de documento"]]]);
    expect(sub("operacao")).toEqual([
      ["Ordens de serviço", false, ["Tipos de OS", "Formulários", "Regras da OS", "Conferência e estoque", "Impressão da OS", "Envio do relatório", "Pendências técnicas", "Retorno programado"]],
      ["Catálogo", false, ["Serviços", "Produtos", "Tabelas de preços", "Unidades de medida", "Locais de estoque"]],
      ["Equipamentos e frota", false, ["Tipos de equipamento", "Conferir cadastro", "Checklists de veículo"]],
      ["Avançado", true, ["Marcadores", "Classificações da atividade", "Motivos de pausa", "Etapas com prazo", "Kits de produtos", "Categorias de produto", "Marcas"]],
    ]);
    expect(sub("comercial")).toEqual([
      ["Comercial", false, ["Orçamentos e propostas", "Comissões"]], // Termos de referência saiu do menu (07/12)
      ["Financeiro", false, ["Categorias financeiras", "Centros de custo", "Faturar o mês", "Aprovar pagamento", "Multa e juros", "Régua de cobrança", "Integrações bancárias", "Dados fiscais (NFS-e)", "Despesas de campo e reembolso"]], // C2: Régua de cobrança
    ]);
    expect(sub("clientes")).toEqual([["", false, ["Cadastro de clientes", "Portal do cliente", "E-mails automáticos", "Modelos de e-mail", "WhatsApp", "QR Code"]]]);
  });

  it("NF-e de produto: no Financeiro, logo depois de Dados fiscais (NFS-e), com a permissão Fiscal", () => {
    const fin = SECOES_CONFIGURACOES.find((s) => s.id === "comercial")!.subgrupos.find((g) => g.titulo === "Financeiro")!.itens;
    const i = fin.findIndex((it) => it.id === "nfe-produto");
    expect(i).toBeGreaterThan(0);
    expect(fin[i - 1].id).toBe("dados-fiscais");
    expect(fin[i]).toMatchObject({ label: "NF-e de produto", modulo: "financeiro", acao: "fiscal" });
  });

  it("busca: acha o cartão pelo rótulo, pela linha de ajuda e pelas opções de dentro, sem acento e sem caixa", () => {
    const achar = (q: string) => ITENS_CONFIGURACOES.filter((i) => buscarNoItem(i, q)).map((i) => i.id);
    // CF-07: o ISS do orçamento saiu das Preferências e foi para o cartão Orçamentos
    expect(achar("ISS")).toEqual(expect.arrayContaining(["orcamento", "dados-fiscais"]));
    expect(achar("ISS")).not.toContain("preferencias");
    expect(achar("marca d'agua")).toEqual(["app-colaborador"]);
    expect(achar("RAIO")).toEqual(["app-colaborador"]);
    expect(achar("tipos de os")).toContain("tipos-os");
    expect(achar("")).toEqual([]);
    expect(achar("xyzzy")).toEqual([]);
  });

  it("busca (CF-05): cada opção acha o cartão onde ela se configura", () => {
    const achar = (q: string) => ITENS_CONFIGURACOES.filter((i) => buscarNoItem(i, q)).map((i) => i.id);
    // A comissão por indicação do técnico é uma chave de Pendências técnicas, não de Comissões
    expect(achar("indicação")).toEqual(["ocorrencias"]);
    expect(achar("indicacao")).toEqual(["ocorrencias"]);
    // As opções do portal (atenção e reclamação) ficam em Pendências técnicas: "portal" acha os dois cartões
    expect(achar("portal")).toEqual(expect.arrayContaining(["portal", "ocorrencias"]));
    expect(achar("atenção")).toContain("ocorrencias");
    expect(achar("reclamacao")).toContain("ocorrencias");
    expect(achar("comissão")).toEqual(expect.arrayContaining(["comissoes", "ocorrencias"]));
  });

  it("nenhum item de antes sumiu; ids únicos; cada um tem a tela completa para a gaveta", async () => {
    const { temTelaConfig } = await import("@/components/config/telas");
    for (const h of ANTES) expect(cartoes.some((i) => i.href === h), h).toBe(true);
    const ids = ITENS_CONFIGURACOES.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
    // As telas que vieram do menu lateral (16/12) abrem a própria página, não a gaveta
    for (const i of ITENS_CONFIGURACOES) expect(temTelaConfig(i.id), i.id).toBe(!i.pagina);
    expect(itemConfig("email-templates")).toMatchObject({ aba: "clientes", label: "Modelos de e-mail" }); // no cartão de E-mails automáticos
  }, 60_000);

  it("deeplinks: o grupo e a gaveta do item ficam na URL; as abas de antes viram o grupo novo", () => {
    expect(hrefAbaConfig("comercial")).toBe("/configuracoes?aba=comercial");
    expect(hrefSecaoConfig("tipos-os")).toBe("/configuracoes?aba=operacao&secao=tipos-os");
    expect(hrefSecaoConfig("usuarios")).toBe("/configuracoes?aba=pessoas&secao=usuarios");
    expect(hrefSecaoConfig("app-colaborador")).toBe("/configuracoes?aba=equipe&secao=app-colaborador");
    expect([grupoDaUrl("operacionais"), grupoDaUrl("financeiras"), grupoDaUrl("conta"), grupoDaUrl("clientes"), grupoDaUrl("xyz")])
      .toEqual(["operacao", "comercial", "empresa", "clientes", null]);
    expect(hrefSecaoConfig("nao-existe")).toBe("/configuracoes");
  });
});

describe("links antigos continuam levando ao lugar certo", () => {
  it("cada rota antiga de item abre a mesma tela na gaveta", async () => {
    const rotas = ITENS_CONFIGURACOES.filter((i) => i.href !== "/configuracoes" && !i.pagina);
    for (const i of rotas) {
      expect(existsSync(arquivoDaRota(i.href)), i.href).toBe(true);
      expect(await destinoDoRedirect(i.href), i.href).toBe(hrefSecaoConfig(i.id));
    }
  }, 60_000);

  it("rotas antigas das abas e o antigo 'Formulários por tipo'", async () => {
    expect(await destinoDoRedirect("/configuracoes/operacionais")).toBe("/configuracoes?aba=operacao");
    expect(await destinoDoRedirect("/configuracoes/financeiras")).toBe("/configuracoes?aba=comercial");
    expect(await destinoDoRedirect("/configuracoes/conta")).toBe("/configuracoes?aba=empresa");
    expect(await destinoDoRedirect("/configuracoes/formularios-por-tipo")).toBe(hrefSecaoConfig("tipos-equipamento"));
    // Termos de referência saiu do menu (07/12): o link antigo leva à aba onde ficava
    expect(await destinoDoRedirect("/configuracoes/termos")).toBe("/configuracoes?aba=comercial");
  });

  it("nenhuma rota antiga ficou com tela própria (só redireciona — a tela mora em components/config/telas)", () => {
    for (const i of ITENS_CONFIGURACOES.filter((x) => x.href !== "/configuracoes" && !x.pagina)) {
      const src = readFileSync(arquivoDaRota(i.href), "utf8");
      expect(src, i.href).toContain(`redirect(hrefSecaoConfig("${i.id}"))`);
    }
  });
});

describe("página /configuracoes: aba, gaveta e permissão conferida no servidor", () => {
  const pagina = async (q: Record<string, string>) => {
    const { default: P } = await import("@/app/(dashboard)/configuracoes/page");
    return (await P({ searchParams: Promise.resolve(q) })) as any;
  };

  it("sem nada na URL: só os cartões (sem gaveta)", async () => {
    const el = await pagina({});
    expect(el.props).toMatchObject({ abaInicial: null, secaoAberta: null, secaoNegada: null });
    expect(el.props.children).toBeNull();
    // O operador com TODAS as permissões vê tudo, menos o que é só do administrador (Exportar dados)
    // O WhatsApp fica de fora: o módulo dele nasce desligado (e é o estado padrão também sem banco)
    // Documentos da empresa tem módulo próprio, que também nasce desligado
    // O Frivo IA (19/12) também: o uso do mês só aparece com o módulo ligado. A memória da empresa (26/12) é do mesmo módulo
    const semModuloDesligado = ITENS_CONFIGURACOES.filter((i) => i.id !== "whatsapp" && i.id !== "documentos-empresa" && i.id !== "frivo-ia" && i.id !== "memoria-da-empresa");
    expect(el.props.visiveis).toEqual(semModuloDesligado.filter((i) => !i.soAdmin).map((i) => i.id));
    logar(permissoesTotais(), "ADMIN");
    // Plano e faturamento: só para a empresa cuja cobrança o Frivo ligou (aqui, sem linha de assinatura: não aparece)
    expect((await pagina({})).props.visiveis).toEqual(semModuloDesligado.filter((i) => i.id !== "assinatura").map((i) => i.id));
  }, 60_000);

  it("?secao=… abre a tela daquele item na gaveta, na aba dele (refresh reabre)", async () => {
    const el = await pagina({ aba: "conta", secao: "tipos-os" });
    expect(el.props).toMatchObject({ abaInicial: "operacao", secaoAberta: "tipos-os", secaoNegada: null });
    expect(isValidElement(el.props.children)).toBe(true);
    expect(el.props.children.props).toEqual({ id: "tipos-os" });
  });

  it("?aba=… só escolhe a aba; aba inválida cai na primeira", async () => {
    expect((await pagina({ aba: "comercial" })).props.abaInicial).toBe("comercial");
    // Link antigo (antes do D12): a aba vira o grupo novo
    expect((await pagina({ aba: "financeiras" })).props.abaInicial).toBe("comercial");
    expect((await pagina({ aba: "xyz" })).props.abaInicial).toBeNull();
  });

  // Mudou de propósito (acabamento do RBAC): o perfil que não pode abrir NENHUM item chegava a esta
  // página só pelo portão do middleware ("Configurações › Visualizar") — agora a página se guarda
  // sozinha, para quem tem só a permissão de um item (fiscal, admissão, modelos) chegar ao item dele.
  // Sem nenhum cartão, vai para /sem-permissao; com algum, o item que não é dele continua recusado.
  it("item que o perfil não pode ver (ou que não existe) NÃO monta a tela e avisa", async () => {
    logar(montarPermissoes({ ordens: ["visualizar"] }));
    await expect(pagina({ secao: "usuarios" }), "nenhum cartão é dele: sem permissão").rejects.toMatchObject({ digest: expect.stringContaining("/sem-permissao") });

    logar(montarPermissoes({ admissao: ["gerenciar"] }));
    const el = await pagina({ secao: "usuarios" });
    expect(el.props).toMatchObject({ secaoAberta: null, secaoNegada: "usuarios", visiveis: ["admissao"] });
    expect(el.props.children).toBeNull();
    logar();
    expect((await pagina({ secao: "inventado" })).props).toMatchObject({ secaoAberta: null, secaoNegada: "inventado" });
  });
});

describe("permissão (quem não pode não vê o item nem a aba)", () => {
  it("administrador vê os 6 grupos", () => {
    expect(secoesVisiveis(permissoesTotais(), "ADMIN").map((s) => s.id)).toEqual(["empresa", "pessoas", "equipe", "operacao", "comercial", "clientes"]);
  });
  it("sem 'Configurações › visualizar' (ex.: técnico) não vê nenhuma", () => {
    // 16/12: as telas que vieram do menu lateral seguem a permissão própria (a mesma do menu de antes)
    const doMenu = (p: Parameters<typeof secoesVisiveis>[0], r?: string) =>
      secoesVisiveis(p, r).flatMap((s) => s.subgrupos.flatMap((g) => g.itens)).filter((i) => !i.pagina);
    expect(doMenu(PRESETS.TECNICO, "TECNICO")).toEqual([]);
    expect(secoesVisiveis(montarPermissoes({ financeiro: ["visualizar"] }))).toEqual([]);
  });
  it("com 'Configurações › visualizar' vê os 6 (mesma regra das rotas de antes)", () => {
    expect(secoesVisiveis(montarPermissoes({ configuracoes: ["visualizar"] })).map((x) => x.id)).toEqual(["empresa", "pessoas", "equipe", "operacao", "comercial", "clientes"]);
  });
});

describe("menu lateral: Configurações é um item único, sem submenu", () => {
  const menu = async (permissoes: Permissoes, role = "OPERADOR", pathname = "/dashboard") => {
    rota.atual = pathname;
    const { Sidebar } = await import("@/components/layout/sidebar");
    return renderToStaticMarkup(createElement(Sidebar, { session: { user: { id: "u1", name: "Ana", email: "a@x.com", empresaId: "e1", role, permissoes } } as any }));
  };
  const links = (h: string) => [...h.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);

  it("um link só para /configuracoes no rodapé; nenhum dos itens antigos no menu (nem dentro de Configurações)", async () => {
    for (const p of ["/dashboard", "/configuracoes", "/configuracoes/tipos-os"]) {
      const h = await menu(permissoesTotais(), "ADMIN", p);
      const config = links(h).filter((l) => l.startsWith("/configuracoes"));
      // Rodapé + atalho do menu do usuário apontam para a mesma página; os checklists da frota são do grupo Frota
      expect(config.filter((l) => l === "/configuracoes").length, p).toBeGreaterThanOrEqual(1);
      expect(config.filter((l) => l !== "/configuracoes" && l !== "/configuracoes/checklists-veiculo"), p).toEqual([]);
      expect(h, p).not.toContain("Visão geral");
      expect(h, p).not.toContain("Tabelas de preços");
    }
  });

  it("em Configurações o item fica ativo e o menu continua no módulo (sem trocar para outro 'mundo')", async () => {
    const h = await menu(permissoesTotais(), "ADMIN", "/configuracoes");
    expect(h).toMatch(/aria-current="page"[^>]*data-acao="rodape-configuracoes"|data-acao="rodape-configuracoes"[^>]*aria-current="page"/);
    expect(h).toContain(">Início<"); // o menu do módulo continua (não vira um menu de configurações)
  });

  it("quem não pode ver nenhuma configuração não vê o item", async () => {
    const h = await menu({ ...permissoesVazias(), ordens: { visualizar: true } });
    expect(h).not.toContain('data-acao="rodape-configuracoes"');
    expect(links(h)).not.toContain("/configuracoes");
  });
});
