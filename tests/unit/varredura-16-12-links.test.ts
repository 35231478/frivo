// @vitest-environment happy-dom
/**
 * Varredura 16/12 (operacional 2): links e números que levam ao lugar certo.
 *  - IN-03: o nº de OS do cliente (lista) conta desde sempre: o link abre a lista em "todos"; o "OS em aberto" da
 *    visualização rápida abre só as em aberto;
 *  - IN-04: "OS abertas" do Painel abre a lista com os mesmos status contados, de qualquer data;
 *  - ES-05: "Compras pendentes" do Painel abre só os pedidos em aberto (como o sino);
 *  - IN-05: "Cliente sem contato para receber relatório" abre a EDIÇÃO do cliente na aba Comunicação;
 *  - CO-03: "Decidir em Contratos › Reajustes" só é link para quem edita contrato;
 *  - ES-06: a conta a pagar da nota e a NF do pedido só são link para quem abre a tela;
 *  - IN-06: com o Financeiro desligado, "Ver contas" e o "Inadimplente" não levam a Contas a receber;
 *  - EQ-04, EQ-19, IN-12: os caminhos de Configurações que existem.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { StatusOS } from "@prisma/client";
import { permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { HREF_OS_ABERTAS, hrefOsDoCliente } from "@/lib/navegacao/links-os";
import { OS_EM_ABERTO } from "@/lib/whatsapp/cliente";
import { periodoOrdens, wherePedidosCompra, whereOrdens } from "@/lib/listas/filtros";
import { BlocoOperacional, BlocoPrazos } from "@/components/dashboard/blocos";
import { itemPendencia, type DadosPendencias } from "@/lib/alertas/pendencias";
import { ProximoReajuste } from "@/components/contratos/historico-contrato";
import { PermissoesProvider } from "@/components/providers/permissoes-provider";
import { ModulosProvider } from "@/components/providers/modulos-provider";
import { AlertaPerdasCliente } from "@/components/financeiro/alerta-perdas-cliente";
import { PedidoPainel } from "@/components/compras/pedido-painel";
import { SECOES_CONFIGURACOES, hrefSecaoConfig } from "@/lib/navegacao/configuracoes";
import type { PedidoTela } from "@/lib/compras/pedido";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/", useSearchParams: () => new URLSearchParams(),
}));

const RAIZ = path.resolve(__dirname, "../..");
const fonte = (rel: string) => readFileSync(path.join(RAIZ, rel), "utf8");
/** O que a lista de OS recebe (searchParams) a partir do link */
const sp = (href: string) => Object.fromEntries(new URL(href, "http://x").searchParams) as Record<string, string>;
const html = (el: ReactElement, permissoes: Permissoes = permissoesTotais(), desligados: string[] = []) =>
  renderToStaticMarkup(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: createElement(ModulosProvider, { desligados, children: el }) }));

describe("IN-03 e IN-04: o link da lista de OS abre o mesmo recorte do número", () => {
  it("em aberto = todo status menos concluída e cancelada (o que o Painel e o resumo do cliente contam)", () => {
    expect([...OS_EM_ABERTO].sort()).toEqual(Object.values(StatusOS).filter((s) => s !== "CONCLUIDA" && s !== "CANCELADA").sort());
    // O Painel conta "status fora de concluída e cancelada"
    expect(fonte("lib/dashboard/dados.ts")).toContain('const OS_FINAIS = ["CONCLUIDA", "CANCELADA"] as const;');
  });

  it("as OS do cliente: de qualquer data; o 'OS em aberto' filtra os status em aberto", () => {
    expect(hrefOsDoCliente("c1")).toBe("/ordens?clienteId=c1&periodo=todos");
    const todas = sp(hrefOsDoCliente("c1"));
    const p = periodoOrdens(todas);
    expect(p.gte ?? null).toBeNull(); expect(p.lt ?? null).toBeNull();
    expect(whereOrdens("e1", todas).clienteId).toBe("c1");

    const abertas = sp(hrefOsDoCliente("c1", { abertas: true }));
    expect(whereOrdens("e1", abertas).status).toEqual({ in: [...OS_EM_ABERTO] });
    expect(periodoOrdens(abertas).gte ?? null).toBeNull();
    // Sem o período no link, a lista abriria no mês
    expect(periodoOrdens({ clienteId: "c1" }).gte).toBeInstanceOf(Date);
  });

  it("a lista de clientes e a visualização rápida usam esses links", () => {
    const pagina = fonte("app/(dashboard)/clientes/page.tsx");
    expect(pagina.match(/href=\{hrefOsDoCliente\(c\.id\)\}/g)?.length).toBe(2);
    expect(pagina).not.toContain("/ordens?clienteId=");
    expect(fonte("components/clientes/visualizacao-rapida.tsx")).toContain("href={hrefOsDoCliente(r.id, { abertas: true })}");
  });

  it("Painel: 'OS abertas' abre os status em aberto em 'todos'", () => {
    const op = renderToStaticMarkup(BlocoOperacional({ d: { abertas: 5, agendadasHoje: 2, atrasadas: 0, concluidasMes: 1, emAndamento: 0 } }));
    expect(op).toContain(`href="${HREF_OS_ABERTAS.replace(/&/g, "&amp;")}"`);
    const q = sp(HREF_OS_ABERTAS);
    expect(whereOrdens("e1", q).status).toEqual({ in: [...OS_EM_ABERTO] });
    expect(periodoOrdens(q).gte ?? null).toBeNull();
  });
});

describe("ES-05: 'Compras pendentes' do Painel abre só os pedidos em aberto", () => {
  it("o link leva ?abertos=1, que filtra os mesmos status que o número conta", () => {
    const h = renderToStaticMarkup(BlocoPrazos({ d: { prazosVencidos: 0, etapasVencendoHoje: 0, pedidosPendentes: 3 } }));
    expect(h).toContain('href="/compras/pedidos?abertos=1"');
    expect(wherePedidosCompra("e1", { abertos: "1" }).status).toEqual({ in: ["SOLICITADO", "COTANDO", "COMPRADO", "PARCIAL"] });
    expect(fonte("lib/prazo-server.ts")).toContain('status: { in: ["SOLICITADO", "COTANDO", "COMPRADO", "PARCIAL"] }');
  });
});

describe("IN-05: cliente sem contato para o relatório abre a edição na aba Comunicação", () => {
  it("a ficha em consulta não tem a aba; a edição tem", () => {
    const d = {
      osSemTecnico: 0, osSemTecnicoId: null, atendimentosAtraso: 0, atividadesEsquecidas: 0, atividadeEsquecidaOsId: null,
      foraDoNumero: { contasPagarHoje: 0, contasReceberHoje: 0, relatoriosSemContato: 1, relatorioSemContatoClienteId: "cli9", relatorioSemContatoCliente: "Padaria Sol" },
    } as unknown as DadosPendencias;
    expect(itemPendencia("relatorioSemContato", d).href).toBe("/clientes/cli9/editar?aba=comunicacao");
    // A ficha em consulta manda "comunicacao" para a Geral; a edição abre a aba pedida
    // (a lista das abas só da edição pode crescer: o que importa é "comunicacao" estar nela)
    const soNaEdicao = fonte("components/forms/cliente-form.tsx").match(/\(isEditing \|\| !\[([^\]]*)\]\.includes\(abaPedida\)\)/);
    expect(soNaEdicao?.[1]).toContain('"comunicacao"');
  });
});

describe("CO-03: 'Decidir em Contratos › Reajustes' só é link para quem edita contrato", () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-12-10T15:00:00.000Z")); });
  afterEach(() => { vi.useRealTimers(); });
  const c = { status: "ATIVO", dataInicio: new Date("2025-11-01T12:00:00Z"), valorMensal: 1000, reajusteIndice: "PERCENTUAL_FIXO", reajustePercentual: 5, reajusteMesAniversario: null };

  it("com Contratos › Editar: link; só visualizar: o mesmo texto, sem link", () => {
    const com = renderToStaticMarkup(createElement(ProximoReajuste, { c, decididos: [], comSugestao: true, podeDecidir: true }));
    expect(com).toContain('data-proximo-reajuste="pendente"');
    expect(com).toContain('href="/contratos/reajustes"');
    const sem = renderToStaticMarkup(createElement(ProximoReajuste, { c, decididos: [], comSugestao: true, podeDecidir: false }));
    expect(sem).toContain("Decidir em Contratos › Reajustes");
    expect(sem).not.toContain("/contratos/reajustes");
  });

  it("a visualização e a edição passam a permissão de editar", () => {
    expect(fonte("components/contratos/contrato-visualizacao.tsx")).toContain("c={c} comSugestao podeDecidir={podeEditar}");
    expect(fonte("components/forms/contrato-form.tsx")).toContain('podeDecidir={podePerm("contratos", "editar")}');
    // A tela exige exatamente isso
    expect(fonte("app/(dashboard)/contratos/reajustes/page.tsx")).toContain('pode(session!.user!.permissoes, "contratos", "editar", session!.user!.role)');
  });
});

describe("ES-06: a NF do pedido e a conta a pagar da nota só são link para quem abre a tela", () => {
  const PEDIDO: PedidoTela = {
    id: "pc1", numero: "PCI-2026-0002", status: "PARCIAL", statusEm: "2026-10-27T12:00:00Z", criadoEm: "2026-10-27T12:00:00Z",
    prazoNecessario: null, observacao: null, motivo: "Reposição", tokenPublico: "tok1",
    solicitante: { id: "u1", nome: "Ana" }, comprador: null, fornecedor: null,
    origem: { tipo: "AVULSO", os: null, orcamento: null },
    itens: [{ id: "i1", produtoId: null, produtoNome: null, descricao: "Filtro", quantidade: 4, unidade: "un", valorEstimado: null, valorReal: null, recebido: 2 }],
    eventos: [],
    notas: [{ notaId: "nf1", numero: "123", emitente: "Frigelar", dataEmissao: "2026-10-28T12:00:00Z", automatico: false, itens: [{ descricao: "Filtro", quantidade: 2, unidade: "un" }] }],
    podeEditar: false, podeEnviar: false, podeDesvincular: false,
  };
  const semEstoque = (): Permissoes => { const p = permissoesTotais(); p.estoque.visualizar = false; return p; };

  it("pedido: com Estoque › Visualizar e o módulo ligado, link; sem um dos dois, o número em texto", () => {
    const el = createElement(PedidoPainel, { inicial: PEDIDO });
    expect(html(el)).toContain('href="/estoque/notas/nf1"');
    for (const h of [html(el, semEstoque()), html(el, permissoesTotais(), ["estoque"])]) {
      expect(h).toContain("NF 123");
      expect(h).not.toContain("/estoque/notas/nf1");
    }
  });

  it("nota lançada: a conta a pagar só vira link com o Financeiro ligado e Financeiro › Visualizar", () => {
    const pagina = fonte("app/(dashboard)/estoque/notas/[id]/page.tsx");
    expect(pagina).toContain('const veContasPagar = financeiroLigado && pode(u.permissoes, "financeiro", "visualizar", u.role);');
    expect(pagina).toMatch(/\{veContasPagar\s*\? <Link href=\{`\/financeiro\/contas-pagar\/\$\{c\.id\}`\}/);
    // A mesma barreira da lista de contas a pagar
    expect(fonte("app/(dashboard)/financeiro/contas-pagar/page.tsx")).toContain('pode(session!.user!.permissoes, "financeiro", "visualizar", session!.user!.role)');
  });
});

describe("IN-06: Financeiro desligado não leva a Contas a receber", () => {
  const perdas = { qtd: 2, valor: 1500, ultimaEm: null };
  it("alerta de perdas: 'Ver contas' só com o módulo ligado (o aviso continua)", () => {
    const el = createElement(AlertaPerdasCliente, { clienteId: "c1", perdas });
    expect(html(el)).toContain("data-ver-perdas-cliente");
    const desligado = html(el, permissoesTotais(), ["financeiro"]);
    expect(desligado).toContain("data-alerta-perdas");
    expect(desligado).not.toContain("data-ver-perdas-cliente");
  });
  it("ficha do cliente: o 'Inadimplente' só é link com o módulo ligado", () => {
    expect(fonte("components/forms/cliente-form.tsx")).toContain('podeVerReceber: pode("financeiro", "contasReceber") && temModulo("financeiro"),');
  });
});

describe("EQ-04, EQ-19 e IN-12: os caminhos de Configurações que existem", () => {
  const caminho = (id: string) => {
    const s = SECOES_CONFIGURACOES.find((x) => x.subgrupos.some((g) => g.itens.some((i) => i.id === id)))!;
    const i = s.subgrupos.flatMap((g) => g.itens).find((x) => x.id === id)!;
    return `Configurações › ${s.label} › ${i.label}`;
  };
  it("a dica da ficha do colaborador aponta o App do colaborador em Configurações", () => {
    // 16/12: o App do colaborador foi para Equipe de campo (usuário x colaborador). A ficha do colaborador é da
    // outra sessão (Op2) neste dia: a dica dela troca "Pessoas e acesso" por "Equipe de campo" lá; aqui, o caminho
    // novo e que a dica continua apontando o App do colaborador em Configurações
    expect(caminho("app-colaborador")).toBe("Configurações › Equipe de campo › App do colaborador");
    const pagina = fonte("app/(dashboard)/colaboradores/[id]/editar/page.tsx");
    expect(pagina).toMatch(/A regra fica em Configurações › (Pessoas e acesso|Equipe de campo) › App do colaborador\./);
    expect(pagina).not.toContain("Equipes › App do colaborador.");
  });
  it("o voltar das Métricas vai direto para o App do colaborador em Configurações", () => {
    expect(hrefSecaoConfig("app-colaborador")).toBe("/configuracoes?aba=equipe&secao=app-colaborador");
    const metricas = fonte("components/equipes/metricas-app.tsx");
    expect(metricas).toContain('backHref={hrefSecaoConfig("app-colaborador")}');
    expect(metricas).not.toContain('backHref="/equipes/app-colaborador"');
  });
  it("o Portal desligado aponta Módulos no grupo Empresa", () => {
    expect(caminho("modulos")).toBe("Configurações › Empresa › Módulos");
    const form = fonte("components/forms/cliente-form.tsx");
    expect(form).toContain(`Portal do cliente desligado em ${caminho("modulos")}.`);
    expect(form).not.toContain("Conta › Módulos");
  });
});
