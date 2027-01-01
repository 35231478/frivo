// @vitest-environment happy-dom
/**
 * Decisões do Edione no COMERCIAL, as telas reais num DOM de verdade (happy-dom), API simulada:
 *  - CO-05 (Licitações): clicar na licitação abre em LEITURA (para quem só vê também); o Editar (com a permissão de
 *    editar) é o único caminho para o formulário;
 *  - CO-09 (Licitações): um jeito só de mudar de etapa, o "Mover", que já vem com a etapa seguinte escolhida;
 *  - CO-08 (Contrato): um Renovar só na visualização (o da faixa quando ela aparece, senão o das ações);
 *  - CO-06 (Reajustes): o "Desfazer" no reajuste aplicado (só o que o servidor liberou) e o desfeito no histórico.
 * As rotas (Desfazer no banco, 409/404/403) estão em tests/unit/contrato-reajuste-desfazer-pg.test.ts.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });
const nav = vi.hoisted(() => ({ refresh: 0 }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => { nav.refresh++; }, replace: () => {}, back: () => {} }),
  usePathname: () => "/", useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/hooks/use-auto-geocode", () => ({ useAutoGeocode: () => ({ problema: null, conhecer: () => {} }) }));

const LIC = (id: string, numero: string, etapa: string, extra: Record<string, unknown> = {}) => ({
  id, numero, orgao: "Prefeitura de Anápolis", objeto: "Manutenção predial", etapa, modalidade: "PREGAO_ELETRONICO", regulamento: "LEI_14133",
  portal: "Compras.gov", linkEdital: "https://compras.exemplo.gov.br/1", valorEstimado: 120000, valorProposta: null,
  sessaoEm: "2027-03-10T13:00:00.000Z", responsavelId: "p1", responsavelNome: "Ana Souza", observacao: "Visita técnica obrigatória",
  arquivo: null, posicao: null, valorVencedor: null, vencedor: null, motivo: null, resultadoObs: null, encerradaEm: null,
  criadoEm: "2027-01-01T12:00:00.000Z", proxima: null, ...extra,
});
const ABERTAS = { licitacoes: [LIC("l1", "PE 10/2026", "TRIAGEM"), LIC("l2", "PE 22/2026", "RECURSO")], pessoas: [{ id: "p1", nome: "Ana Souza" }] };
const ENCERRADAS = {
  licitacoes: [LIC("l9", "PE 01/2026", "PERDIDA", { encerradaEm: "2027-02-01T12:00:00.000Z", posicao: 2, vencedor: "Empresa X", valorVencedor: 99000, motivo: "PRECO" })],
  resumo: { total: 1, ganhas: 0, perdidas: 1, desistidas: 0, valorGanho: 0 }, pessoas: [],
};

const chamadas: { url: string; metodo: string; corpo: any }[] = [];
let resposta: (url: string, metodo: string) => { status: number; corpo: unknown };
let root: Root | null = null;
let caixa: HTMLDivElement | null = null;

beforeAll(async () => {
  await Promise.all([import("@/components/licitacoes/licitacoes-tela"), import("@/components/contratos/contrato-visualizacao")]);
}, 180_000);

beforeEach(() => {
  chamadas.length = 0;
  nav.refresh = 0;
  resposta = (url) => ({ status: 200, corpo: url.startsWith("/api/licitacoes/datas") ? { itens: [], pessoas: [], cartoes: [] } : url.includes("encerradas=1") ? ENCERRADAS : ABERTAS });
  vi.stubGlobal("fetch", vi.fn(async (u: string, init: RequestInit = {}) => {
    const url = String(u);
    const metodo = String(init.method ?? "GET").toUpperCase();
    chamadas.push({ url, metodo, corpo: typeof init.body === "string" ? JSON.parse(init.body) : null });
    const r = resposta(url, metodo);
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
  vi.stubGlobal("confirm", vi.fn(() => true));
});
afterEach(async () => {
  await act(async () => root?.unmount());
  caixa?.remove();
  root = null; caixa = null;
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

const esperar = () => act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = (sel: string) => document.querySelector(sel) as HTMLElement | null;
const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => {
  expect(el).toBeTruthy();
  await act(async () => { (el as HTMLElement).click(); });
  await esperar();
};

async function montar(el: ReactElement) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const { ModulosProvider } = await import("@/components/providers/modulos-provider");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => {
    root!.render(createElement(ModulosProvider as any, { desligados: [] },
      createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: el })));
  });
  await esperar();
}
async function licitacoes(props: { podeCriar?: boolean; podeEditar?: boolean; podeExcluir?: boolean } = {}) {
  const { LicitacoesTela } = await import("@/components/licitacoes/licitacoes-tela");
  await montar(createElement(LicitacoesTela, { podeCriar: true, podeEditar: true, podeExcluir: true, ...props }));
}
const abrirMenu = async (numero: string) => clicar($(`[aria-label="Ações de ${numero}"]`));

// ═════════════════════════ CO-05 ═════════════════════════
describe("CO-05: a licitação abre em leitura", () => {
  it("clicar no cartão abre a leitura com os dados (sem campos de edição); o Editar dela abre o formulário", async () => {
    await licitacoes();
    await clicar($('[data-abrir-licitacao="l1"]'));
    const leitura = $('[data-leitura-licitacao="l1"]')!;
    expect(leitura, "abriu em leitura").toBeTruthy();
    expect(txt($("[data-modal] h3"))).toBe("Licitação PE 10/2026");
    const t = txt(leitura);
    for (const v of ["PE 10/2026", "Triagem", "Prefeitura de Anápolis", "Manutenção predial", "Pregão eletrônico", "Lei 14.133", "Ana Souza", "Compras.gov", "Visita técnica obrigatória", "Abrir o link"]) {
      expect(t, v).toContain(v);
    }
    expect(t).toContain("10/03/2027 às 10:00");
    expect(leitura.querySelectorAll("input, select, textarea").length, "nada editável na leitura").toBe(0);
    expect($("[data-campo-modalidade]"), "o formulário não abriu").toBeNull();

    await clicar($("[data-editar-da-leitura]"));
    expect($("[data-leitura-licitacao]")).toBeNull();
    expect(txt($("[data-modal] h3"))).toBe("Editar licitação");
    expect($("[data-campo-modalidade]"), "o formulário abriu").toBeTruthy();
  });

  it("quem só vê Licitações também abre em leitura, mas sem Editar (nem na leitura, nem no menu)", async () => {
    await licitacoes({ podeCriar: false, podeEditar: false, podeExcluir: false });
    const cartao = $('[data-abrir-licitacao="l1"]') as HTMLButtonElement;
    expect(cartao.disabled).toBe(false);
    await clicar(cartao);
    expect($('[data-leitura-licitacao="l1"]')).toBeTruthy();
    expect($("[data-editar-da-leitura]")).toBeNull();
    expect($$("button").find((b) => txt(b) === "Fechar")).toBeTruthy();
    await clicar($$("button").find((b) => txt(b) === "Fechar"));
    expect($("[data-leitura-licitacao]")).toBeNull();
    await abrirMenu("PE 10/2026");
    expect($('[data-item="editar"]')).toBeNull();
  });

  it("encerradas: o número abre a leitura com o resultado", async () => {
    await licitacoes();
    await clicar($('[data-aba="encerradas"]'));
    await clicar($('[data-abrir-licitacao="l9"]'));
    const t = txt($('[data-leitura-licitacao="l9"]'));
    for (const v of ["Perdida", "01/02/2027", "2º lugar", "Empresa X", "R$ 99.000,00", "Preço"]) expect(t, v).toContain(v);
  });
});

// ═════════════════════════ CO-09 ═════════════════════════
describe("CO-09: Avançar e Mover viram um só (Mover)", () => {
  it("o menu tem só o Mover; ele já vem com a etapa seguinte e grava pela rota de mover", async () => {
    await licitacoes();
    await abrirMenu("PE 10/2026");
    expect($('[data-item="avancar"]')).toBeNull();
    expect($$("[role=menuitem]").map(txt).filter((t) => /Avançar|Mover/.test(t))).toEqual(["Mover"]);
    await clicar($('[data-item="mover"]'));
    const destino = $("[data-campo-etapa-destino]") as HTMLSelectElement;
    expect(destino.value).toBe("ANALISE");
    await clicar($("[data-salvar-etapa]"));
    const patch = chamadas.find((c) => c.metodo === "PATCH");
    expect(patch?.url).toBe("/api/licitacoes/l1");
    expect(patch?.corpo).toEqual({ acao: "mover", etapa: "ANALISE" });
  });

  it("na última etapa aberta (sem seguinte) o Mover vem com a etapa atual", async () => {
    await licitacoes();
    await abrirMenu("PE 22/2026");
    await clicar($('[data-item="mover"]'));
    expect(($("[data-campo-etapa-destino]") as HTMLSelectElement).value).toBe("RECURSO");
  });
});

// ═════════════════════════ CO-08 e CO-06: contrato ═════════════════════════
const RENOVACAO = { contratoId: "ct1", numero: "CT-15", fimAtual: "2027-08-31", fimSugerido: "2028-08-31", situacao: null, dias: 200, reajuste: null };
const REAJ = (id: string, extra: Record<string, unknown> = {}) => ({
  id, data: "2026-12-01T12:00:00.000Z", indice: "IPCA", percentual: 5, valorAnterior: 900, valorNovo: 945, anoReferencia: 2026,
  situacao: "APLICADO", motivo: null, usuario: { nome: "Ana Souza" }, ...extra,
});

async function contrato(props: Record<string, unknown> = {}, reajustes: unknown[] = []) {
  const { ContratoVisualizacao } = await import("@/components/contratos/contrato-visualizacao");
  const c = {
    id: "ct1", clienteId: "c1", numero: "CT-15", tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", periodicidade: "MENSAL",
    dataInicio: new Date("2025-09-01T12:00:00Z"), dataFim: new Date("2027-08-31T12:00:00Z"), valorMensal: 945,
    unidades: [], anexos: [], reajustes, historicoStatus: [], recorrenciasLocais: [],
    valorTotal: 10800, criadoEm: "2025-09-01T12:00:00Z",
    cliente: { id: "c1", nome: "Hotel Fictício", nomeFantasia: null, cpfCnpj: null }, origemOrcamento: null,
    descricaoServicos: null, observacoes: null, diaFaturamento: 5, tipoVencimento: null, diasAposVencimento: null, diaFixoMes: null,
    ajusteFinsDeSemana: null, nfseReferencia: "CORRENTE", servico: null, faturamentoAdicionais: "JUNTO", materiaisCampo: null,
    faturamentoAutomatico: false, aprovacaoAutomatica: false, emitirNfseAuto: false, emitirBoletoAuto: false, reembolsaDespesas: false,
    reajusteAtivo: false, reajusteIndice: null, reajustePercentual: null, reajusteMesAniversario: null, reajusteAdiadoAte: null,
    reajusteNotificar: false, reajusteNotificarDias: null, exibirRTPDF: false,
    responsavelTecnico: null, artNumero: null, artVencimento: null, prazosAtendimento: [],
  };
  await montar(createElement(ContratoVisualizacao, {
    contrato: c, podeEditar: true, podeCancelar: true, veClientes: true, art: null, locais: [], limiteEquipamentos: 20,
    cobrancas: null, podeAbrirConta: false, veFaturamento: false, planos: null, vendedor: null, horarioComercial: "comercial",
    diasAviso: 60, renovacao: RENOVACAO, os: null, cronogramas: null, duplicarHref: null, ...props,
  } as any));
}
const renovares = () => $$("button").filter((b) => txt(b) === "Renovar contrato");

describe("plano de manutenção que termina antes do contrato: a faixa do topo, fora do Atendimento recolhido", () => {
  const faixa = () => txt($("[data-visitas-paradas]")!);
  it("vai parar: diz o dia", async () => {
    await contrato({ visitasParadas: { locais: 1, desde: "2999-01-02" } });
    expect(faixa()).toContain("1 local sem visita programada depois de 02/01/2999.O plano de manutenção termina antes do contrato. Renove o plano.");
  });
  it("já parou: diz desde quando, e leva aos planos", async () => {
    await contrato({ visitasParadas: { locais: 2, desde: "2020-01-02" } });
    expect(faixa()).toContain("2 locais sem visita programada desde 02/01/2020.O plano de manutenção venceu e não gera mais OS. Renove o plano.");
    expect($("[data-visitas-paradas] a")!.getAttribute("href")).toBe("/contratos/ct1?aba=planos");
  });
});

describe("CO-08: um Renovar só na visualização do contrato", () => {
  it("fora dos dias de aviso: só o Renovar do rodapé, e ele abre a gaveta", async () => {
    await contrato();
    expect($("[data-faixa-renovacao]")).toBeNull();
    expect(renovares()).toHaveLength(1);
    expect(renovares()[0].hasAttribute("data-renovar-contrato")).toBe(true);
    await clicar(renovares()[0]);
    expect(txt($("[data-gaveta]"))).toContain("CT-15");
  });

  it("vencendo ou vencido: a faixa avisa e o Renovar continua um só, no rodapé", async () => {
    for (const situacao of ["vencendo", "vencido"] as const) {
      await contrato({ renovacao: { ...RENOVACAO, situacao, dias: situacao === "vencido" ? -3 : 20 } });
      expect($(`[data-faixa-renovacao="${situacao}"]`)).toBeTruthy();
      expect(renovares(), situacao).toHaveLength(1);
      expect(renovares()[0].closest("[data-rodape-tela-cheia]")).toBeTruthy();
      await clicar(renovares()[0]);
      expect(txt($("[data-gaveta]"))).toContain("CT-15");
      await act(async () => root?.unmount());
      caixa?.remove();
      document.body.innerHTML = "";
    }
  });

  it("sem Contratos › Editar (renovacao null): nenhum Renovar", async () => {
    await contrato({ renovacao: null, podeEditar: false });
    expect(renovares()).toHaveLength(0);
  });
});

describe("CO-06: Desfazer o reajuste aplicado", () => {
  it("com o reajuste liberado pelo servidor: o Desfazer na linha dele; confirma, manda DESFAZER e recarrega", async () => {
    resposta = (url, metodo) => (metodo === "POST" && url === "/api/contratos/ct1/reajuste"
      ? { status: 200, corpo: { ok: true, situacao: "DESFEITO", texto: "Reajuste de 2026 desfeito: o contrato volta a R$ 900,00." } }
      : { status: 200, corpo: [] });
    await contrato({ reajusteDesfazivel: { id: "r2", ano: 2026 } }, [REAJ("r2"), REAJ("r1", { data: "2025-12-01T12:00:00.000Z", anoReferencia: 2025, valorAnterior: 850, valorNovo: 900 })]);
    const botoes = $$("[data-desfazer-reajuste]");
    expect(botoes).toHaveLength(1);
    expect(botoes[0].closest("tr")!.textContent).toContain("945,00");
    await clicar(botoes[0]);
    const post = chamadas.find((c) => c.metodo === "POST");
    expect(post?.url).toBe("/api/contratos/ct1/reajuste");
    expect(post?.corpo).toEqual({ acao: "DESFAZER", ano: 2026 });
    expect(nav.refresh).toBe(1);
  });

  it("recusa do servidor (já saiu cobrança): a mensagem vira aviso e nada recarrega", async () => {
    resposta = (url, metodo) => (metodo === "POST"
      ? { status: 409, corpo: { erro: "Já saiu cobrança com o valor reajustado: o reajuste não se desfaz mais." } }
      : { status: 200, corpo: [] });
    await contrato({ reajusteDesfazivel: { id: "r2", ano: 2026 } }, [REAJ("r2")]);
    await clicar($("[data-desfazer-reajuste]"));
    expect(chamadas.filter((c) => c.metodo === "POST")).toHaveLength(1);
    expect(nav.refresh).toBe(0);
  });

  it("sem o reajuste liberado (já cobrado) ou sem Contratos › Editar: nenhum Desfazer", async () => {
    await contrato({ reajusteDesfazivel: null }, [REAJ("r2")]);
    expect($("[data-desfazer-reajuste]")).toBeNull();
    await act(async () => root?.unmount());
    caixa?.remove();
    document.body.innerHTML = "";
    await contrato({ reajusteDesfazivel: { id: "r2", ano: 2026 }, podeEditar: false, renovacao: null }, [REAJ("r2")]);
    expect($("[data-desfazer-reajuste]")).toBeNull();
  });

  it("o desfeito fica no histórico: o ano, quando e quem desfez", async () => {
    await contrato({}, [REAJ("r2", { anoReferencia: null, anoDesfeito: 2026, desfeitoEm: "2026-12-10T15:00:00.000Z", desfeitoPorNome: "Beto Lima" })]);
    const linha = $('[data-reajuste-historico="DESFEITO"]')!;
    expect(linha).toBeTruthy();
    expect(txt(linha)).toContain("2026");
    expect(txt(linha)).toContain("desfeito em 10/12/2026 por Beto Lima");
    expect($("[data-desfazer-reajuste]")).toBeNull();
  });
});
