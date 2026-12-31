/**
 * PONTAS SOLTAS DO ESCRITÓRIO, PR 3 (estoque, compras e equipes): as páginas do servidor com as dependências fingidas
 * (dados fictícios):
 *  - E9: o status do pedido no masculino ("Concluído", "Cancelado"), também na mensagem de pedido já cancelado;
 *  - E10: a ajuda do pedido com o ciclo atual, lido da própria lista de status;
 *  - E11: nota lançada com o Financeiro desligado: sem "0 contas a pagar" e sem o cartão de contas;
 *  - E12: editar/nova equipe voltam para a tela de origem (`?de=`), nunca para fora do sistema;
 *  - E13: estoque vazio com link para o cadastro de produtos, só para quem abre o cadastro;
 *  - E14: o novo envio de documentação só oferece equipes ativas.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { isValidElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { montarPermissoes } from "@/lib/permissoes";
import { CICLO_PEDIDO, LABEL_STATUS_PEDIDO } from "@/lib/compras/pedido";

const est = vi.hoisted(() => ({
  sessao: null as any,
  modulos: {} as Record<string, boolean>,
  pedido: null as any,
  nota: null as any,
  equipe: null as any,
  vinculos: [] as any[],
  chamadas: [] as { tabela: string; args: any }[],
}));

vi.mock("@/lib/auth", () => ({ auth: async () => est.sessao }));
vi.mock("next/navigation", () => ({ redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); }, notFound: () => { throw new Error("404"); },
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }), usePathname: () => "/estoque", useSearchParams: () => new URLSearchParams() }));
vi.mock("next/link", async () => {
  const React = await import("react");
  return { default: ({ href, children, ...resto }: any) => React.createElement("a", { href, ...resto }, children) };
});
vi.mock("@/lib/modulos/pagina", () => ({ exigirModuloNaPagina: async () => est.sessao }));
vi.mock("@/lib/modulos/servidor", () => ({ temModulo: async (_e: string, m: string) => est.modulos[m] ?? false }));
vi.mock("@/lib/permissoes-server", () => ({ exigirModuloNaApi: async () => null }));
vi.mock("@/lib/prisma", () => {
  const tabela = (nome: string, resposta: () => unknown) => ({
    findMany: async (args: any) => { est.chamadas.push({ tabela: nome, args }); return resposta(); },
    findFirst: async (args: any) => { est.chamadas.push({ tabela: nome, args }); return resposta(); },
  });
  return {
    prisma: {
      equipe: tabela("equipe", () => est.equipe ?? [{ id: "eq1", nome: "Equipe Norte" }]),
      tecnico: tabela("tecnico", () => [{ id: "t1", nome: "Ana Lima" }]),
      cliente: tabela("cliente", () => null),
      contrato: tabela("contrato", () => null),
      fornecedor: tabela("fornecedor", () => []),
      categoriaProduto: tabela("categoriaProduto", () => []),
      empresa: { findUnique: async () => ({ nome: "Empresa", nomeFantasia: null }) },
      movimentacaoEstoque: tabela("movimentacaoEstoque", () => [{ id: "m1", quantidade: 2, custoUnitario: 10, saldoApos: 5, produto: { id: "p1", nome: "Filtro secador", unidade: "un" } }]),
      // Estoque › Veículos (Frente F, item 2): a tela do estoque lê se o estoque do veículo está ligado (aqui, não)
      configuracao: { findUnique: async () => null },
      // a edição da equipe lê se ela tem foto (lib/equipes/foto.ts): aqui, nenhuma
      $queryRaw: async () => [],
    },
  };
});
vi.mock("@/lib/compras/pedido-server", () => ({
  carregarPedido: async () => est.pedido,
  pedidoParaTela: (p: any) => p,
  pedidoNoEscopo: async (_u: any, p: any) => p,
  registrarEventoPedido: async () => {},
}));
// Frente F, item 3: as cotações na tela do pedido (aqui, nenhuma)
vi.mock("@/lib/compras/cotacao-server", () => ({ cotacoesDoPedido: async () => ({ itens: [], cotacoes: [], menorPorItem: {}, melhor: null }) }));
vi.mock("@/components/compras/cotacoes-pedido", () => ({ CotacoesPedido: () => null }));
vi.mock("@/lib/compras/conciliacao-server", () => ({ marcarNfVista: async () => {}, sugestoesDaNota: async () => null, vinculosDaNota: async () => est.vinculos }));
vi.mock("@/lib/compras/notas", () => ({ carregarNota: async () => est.nota, ErroNota: class extends Error {}, parcelasDoRascunho: () => null }));
vi.mock("@/lib/estoque/custo", async (original) => ({ ...(await original<object>()), custosMedios: async () => new Map() }));
vi.mock("@/lib/projetos/materiais-server", () => ({ obraDosItensDaNota: async () => [], obrasParaLigar: async () => [] }));
vi.mock("@/lib/estoque/servidor", () => ({
  listarEstoque: async () => ({ itens: [], total: 0, pagina: 1, porPagina: 25, busca: "", contagemSituacao: { semEstoque: 0, abaixo: 0, negativo: 0 }, contagemAbas: { disponivel: 0, reservado: 0, esgotado: 0, todos: 0 }, abaPadrao: "disponivel", totais: { disponivel: 0, custo: null }, locais: [], local: null }),
  FILTROS_SITUACAO: { zerado: "Sem estoque" },
  SEM_CATEGORIA: "sem",
}));
vi.mock("@/lib/estoque/custo-acesso", () => ({ usuarioVeCustoDeCompra: () => false }));

// Componentes de tela: marcadores (o teste lê as props que a página passa)
vi.mock("@/components/ui/page-header", () => ({ PageHeader: Object.assign(() => null, { displayName: "PageHeader" }) }));
vi.mock("@/components/ui/proteger-saida", () => ({ ProtegerSaida: ({ children }: any) => children, useAvisoSairSemSalvar: () => {} }));
vi.mock("@/components/ui/inativar-registro", () => ({ InativarRegistro: () => null }));
vi.mock("@/components/forms/equipe-form", () => ({ EquipeForm: Object.assign(() => null, { displayName: "EquipeForm" }) }));
vi.mock("@/components/compras/pedido-painel", () => ({ PedidoPainel: () => null }));
vi.mock("@/components/compras/chave-copiavel", () => ({ ChaveCopiavel: () => null }));
vi.mock("@/components/ui/dica", () => ({ Dica: () => null }));
vi.mock("@/components/compras/conciliacao-nota", () => ({ ConciliacaoNota: () => null }));
vi.mock("@/components/compras/pedido-da-nota", () => ({ PedidoDaNota: () => null }));
vi.mock("@/components/compras/descartar-nota", () => ({ DescartarNota: () => null }));
vi.mock("@/components/projetos/obra-da-nota", () => ({ ObraDaNota: () => null }));
vi.mock("@/components/estoque/estoque-barra", () => ({ TopoListaEstoque: ({ children }: any) => children ?? null, ContadoresEstoque: () => null, AbasEstoque: () => null }));
vi.mock("@/components/estoque/situacao", () => ({ SaldoQtd: () => null, SeloSituacao: () => null }));
vi.mock("@/components/importacao/importar-planilha", () => ({ ImportarPlanilha: () => null }));
vi.mock("@/components/listagem/lista-url", async () => {
  const React = await import("react");
  const filhos = ({ children }: any) => React.createElement(React.Fragment, null, children);
  return { useListaUrl: () => ({ navegar: () => {}, pendente: false }), ConteudoUrl: filhos, ListaUrl: filhos, LimparBuscaUrl: () => null, PaginacaoUrl: () => null, TabelaProUrl: () => null };
});
vi.mock("@/components/documentacao/novo-envio", () => ({ NovoEnvio: Object.assign(() => null, { displayName: "NovoEnvio" }) }));

/** Os elementos de um componente (pelo nome) na árvore que a página devolve, sem renderizar */
function achar(no: unknown, nome: string, achados: any[] = []): any[] {
  if (Array.isArray(no)) { for (const n of no) achar(n, nome, achados); return achados; }
  if (!isValidElement(no)) return achados;
  const t = no.type as any;
  if (t && (t.displayName === nome || t.name === nome)) achados.push(no.props);
  achar((no.props as any)?.children, nome, achados);
  return achados;
}

const como = (permissoes: any, role = "OPERADOR") => { est.sessao = { user: { id: "u1", empresaId: "e1", role, permissoes } }; };

beforeEach(() => { est.modulos = {}; est.chamadas = []; est.equipe = null; est.pedido = null; est.nota = null; });

describe("E9: status do pedido no masculino", () => {
  it("os rótulos do ciclo", () => {
    expect(LABEL_STATUS_PEDIDO.CONCLUIDO).toBe("Concluído");
    expect(LABEL_STATUS_PEDIDO.CANCELADO).toBe("Cancelado");
    expect(Object.values(LABEL_STATUS_PEDIDO).some((r) => /a$/.test(r) && r !== "Entregue")).toBe(false);
  });
  it("cancelar pedido já cancelado: \"Pedido já cancelado.\"", async () => {
    como(montarPermissoes({ compras: ["visualizar", "gerenciar"] }));
    est.pedido = { id: "pc1", status: "CANCELADO", compradorId: null, solicitanteId: null };
    const { POST } = await import("@/app/api/pedidos-compra/[id]/cancelar/route");
    const r = await POST(new Request("http://x/api/pedidos-compra/pc1/cancelar", { method: "POST" }) as any, { params: Promise.resolve({ id: "pc1" }) });
    expect(r.status).toBe(409);
    expect((await r.json()).erro).toBe("Pedido já cancelado.");
  });
});

describe("E10: a ajuda do pedido com o ciclo atual", () => {
  it("lista os status do ciclo (da lista de status) e não fala de passos que não existem", async () => {
    como(montarPermissoes({ compras: ["visualizar", "gerenciar"] }));
    est.pedido = { id: "pc1", numero: "PCI-2026-0001", status: "SOLICITADO", solicitante: { nome: "Ana Lima" }, compradorId: null, solicitanteId: "u1" };
    const { default: Pagina } = await import("@/app/(dashboard)/compras/pedidos/[id]/page");
    const [header] = achar(await Pagina({ params: Promise.resolve({ id: "pc1" }) }), "TelaCheia");
    const dica: string = header.dica;
    expect(dica).toContain("O ciclo do pedido: Solicitado, Em cotação, Parcial e Concluído, ou Cancelado.");
    for (const s of CICLO_PEDIDO) expect(dica).toContain(LABEL_STATUS_PEDIDO[s]);
    expect(dica).not.toMatch(/Cotando|Comprado/);
    expect(dica).not.toContain("—");
  });
});

describe("E11: nota lançada com o Financeiro desligado", () => {
  const NOTA = {
    id: "n1", numero: "4610", serie: "1", status: "LANCADA", fornecedor: { nome: "Frigelar" }, emitenteCnpj: "12345678000190",
    dataEmissao: new Date("2026-11-20T12:00:00Z"), valorTotal: 20, chaveAcesso: "3526".padEnd(44, "0"),
    criadoEm: new Date("2026-11-21T12:00:00Z"), usuario: { nome: "Ana Lima" }, lancadaEm: new Date("2026-11-21T13:00:00Z"),
    itens: [], contasPagar: [], notasRecebidas: [], categoria: null, centroCusto: null, formaPagamento: null, pedidoCompra: { id: "pc1", numero: "PCI-2026-0001" },
  };
  const abrir = async () => {
    como(montarPermissoes({ estoque: ["visualizar", "gerenciar"] }));
    est.nota = NOTA;
    const { default: Pagina } = await import("@/app/(dashboard)/estoque/notas/[id]/page");
    return renderToStaticMarkup(await Pagina({ params: Promise.resolve({ id: "n1" }) }) as any);
  };
  it("desligado: só as entradas no estoque, sem contas a pagar; o pedido continua com link", async () => {
    est.modulos = { financeiro: false };
    const html = await abrir();
    expect(html).toContain("Nota lançada: 1 entrada no estoque.</p>");
    expect(html).not.toContain("contas a pagar");
    expect(html).not.toContain("Contas a pagar");
    expect(html).not.toContain("data-contas-da-nota");
    expect(html).toMatch(/data-pedido-da-conta[^>]*>Pedido de compra <a href="\/compras\/pedidos\/pc1"/);
  });
  it("ligado: a frase e o cartão de contas como antes", async () => {
    est.modulos = { financeiro: true };
    const html = await abrir();
    expect(html).toContain("Nota lançada: 1 entrada no estoque, sem conta a pagar.");
    expect(html).toMatch(/Contas a pagar · R\$\s0,00/);
    expect(html).toContain("data-contas-da-nota");
    expect(html.match(/data-pedido-da-conta/g)).toHaveLength(1);
  });
  it("ES-13: o pedido já vinculado item a item (cartão Pedido de compra) não se repete no cartão de contas", async () => {
    est.modulos = { financeiro: true };
    est.vinculos = [{ pedidoId: "pc1", numero: "PCI-2026-0001", status: "CONCLUIDO", automatico: false, itens: [] }];
    try {
      const html = await abrir();
      expect(html).toContain("data-contas-da-nota");
      expect(html).not.toContain("data-pedido-da-conta");
      // vinculado a OUTRO pedido: o da nota (o escolhido que não casou) continua com a linha
      est.vinculos = [{ pedidoId: "pc9", numero: "PCI-2026-0009", status: "PARCIAL", automatico: true, itens: [] }];
      expect((await abrir()).match(/data-pedido-da-conta/g)).toHaveLength(1);
    } finally { est.vinculos = []; }
  });
});

describe("E12: a ficha da equipe volta para a origem", () => {
  beforeEach(() => { como(montarPermissoes({ equipes: ["visualizar", "gerenciar"] })); });
  const editar = async (de?: string) => {
    est.equipe = { id: "eq1", nome: "Equipe Norte", status: "ATIVA", membros: [], veiculos: [] };
    const { default: Pagina } = await import("@/app/(dashboard)/equipes/[id]/editar/page");
    const arv = await Pagina({ params: Promise.resolve({ id: "eq1" }), searchParams: Promise.resolve(de === undefined ? {} : { de }) });
    return { header: achar(arv, "PageHeader")[0], form: achar(arv, "EquipeForm")[0] };
  };
  it("vindo da lista /equipes: voltar e salvar levam para a lista, com os filtros", async () => {
    const { header, form } = await editar("/equipes?inativas=1&pagina=2");
    expect(header.backHref).toBe("/equipes?inativas=1&pagina=2");
    expect(form.voltarPara).toBe("/equipes?inativas=1&pagina=2");
  });
  it("sem origem: Colaboradores com a gaveta de equipes, como antes", async () => {
    const { header, form } = await editar();
    expect([header.backHref, form.voltarPara]).toEqual(["/equipes", "/equipes"]);
  });
  it("endereço de fora do sistema não é aceito", async () => {
    for (const de of ["https://golpe.example.com", "//golpe.example.com", "/\\golpe.example.com", "javascript:alert(1)"]) {
      const { header, form } = await editar(de);
      expect([header.backHref, form.voltarPara], de).toEqual(["/equipes", "/equipes"]);
    }
  });
  it("EQ-07: Nova equipe é só no montador; o endereço antigo abre a gaveta", async () => {
    const { default: Pagina } = await import("@/app/(dashboard)/equipes/novo/page");
    expect(() => Pagina()).toThrow("REDIRECT /colaboradores?equipes=1");
  });
});

describe("E13: estoque vazio com o caminho do cadastro", () => {
  const abrir = async () => {
    const { default: Pagina } = await import("@/app/(dashboard)/estoque/page");
    return renderToStaticMarkup(await Pagina({ searchParams: Promise.resolve({}) }) as any);
  };
  it("quem abre o cadastro de produtos: link para Estoque › Produtos", async () => {
    como(montarPermissoes({ estoque: ["visualizar"], configuracoes: ["visualizar"] }));
    const html = await abrir();
    expect(html).toMatch(/<a href="\/estoque\/produtos"[^>]*data-link-cadastro-produtos[^>]*>Estoque › Produtos<\/a>/);
  });
  it("sem acesso ao cadastro: diz quem cadastra, sem mandar a uma tela que responde Sem permissão", async () => {
    como(montarPermissoes({ estoque: ["visualizar"] }));
    const html = await abrir();
    expect(html).toContain("O cadastro de produtos é de quem tem acesso a Configurações.");
    expect(html).not.toContain("data-link-cadastro-produtos");
  });
});

describe("E14: novo envio de documentação só com equipes ativas", () => {
  it("a lista de equipes vem filtrada por status ATIVA", async () => {
    como(montarPermissoes({ documentos: ["visualizar", "enviar"] }));
    const { default: Pagina } = await import("@/app/(dashboard)/documentacao-equipe/novo/page");
    await Pagina({ searchParams: Promise.resolve({}) });
    const consulta = est.chamadas.find((c) => c.tabela === "equipe");
    expect(consulta?.args.where).toEqual({ empresaId: "e1", status: "ATIVA" });
  });
});
