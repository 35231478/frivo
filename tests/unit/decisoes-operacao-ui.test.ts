// @vitest-environment happy-dom
/**
 * Decisões D15 e D17 (auditoria 05/12, O8 e O10), as telas reais num DOM de verdade (happy-dom), API simulada:
 *  - D15: no contrato, "RT e ART no PDF" fica fora da tela (formulário e visualização) enquanto não faz nada; o ponto
 *    único para religar é `CONTRATO_OPCOES_ATIVAS` (lib/contratos/opcoes-sem-rotina). CT-08 (proposta 5.4): renovação
 *    automática e alertas por contrato não existem; saíram da tela e do formulário, e a gravação não mexe nas colunas;
 *  - D17: "Abrir OS" na ficha do equipamento leva o equipamento na URL; a Nova OS já o traz como atendido
 *    (a mesma lista da gaveta: cliente e endereço da OS) e o POST manda `equipamentoIds`. Equipamento fora
 *    da lista (outra empresa, outro cliente, outro endereço) não entra.
 * As rotas (D16 e o vínculo de D17 no banco) estão em tests/unit/decisoes-operacao-pg.test.ts.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";
import { CONTRATO_OPCOES_ATIVAS } from "@/lib/contratos/opcoes-sem-rotina";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const nav = vi.hoisted(() => ({ push: [] as string[] }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: (u: string) => nav.push.push(u), refresh: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/", useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/hooks/use-auto-geocode", () => ({ useAutoGeocode: () => ({ problema: null, conhecer: () => {} }) }));

type Resp = { status: number; corpo: unknown };
let respostas: Record<string, Resp>;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];
let root: Root | null = null;
let caixa: HTMLDivElement | null = null;

beforeAll(async () => {
  await Promise.all([
    import("@/components/forms/contrato-form"), import("@/components/contratos/contrato-visualizacao"),
    import("@/app/(dashboard)/ordens/nova/page"), import("@/components/equipamentos/equipamento-perfil"),
  ]);
}, 180_000);

beforeEach(() => {
  chamadas.length = 0;
  nav.push = [];
  respostas = {};
  vi.stubGlobal("fetch", vi.fn(async (u: string, init: RequestInit = {}) => {
    const url = String(u);
    const metodo = String(init.method ?? "GET").toUpperCase();
    chamadas.push({ url, metodo, corpo: init.body ? JSON.parse(String(init.body)) : null });
    // a chave mais longa que casa com o começo da URL ("GET /api/x" ou "/api/x")
    const chave = Object.keys(respostas).filter((k) => {
      const [m, p] = k.includes(" ") ? k.split(" ") : ["GET", k];
      return m === metodo && url.startsWith(p);
    }).sort((a, b) => b.length - a.length)[0];
    const r = chave ? respostas[chave] : { status: 200, corpo: [] };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(async () => {
  await act(async () => root?.unmount());
  caixa?.remove();
  root = null; caixa = null;
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

const esperar = () => act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.querySelectorAll(sel)];
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => {
  expect(el).toBeTruthy();
  await act(async () => { (el as HTMLElement).click(); });
  await esperar();
};

async function montar(el: ReactElement, url = "/") {
  window.history.replaceState(null, "", url);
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

// ═════════════════════════ D15 ═════════════════════════
describe("D15 e CT-08: renovação automática e alertas não existem; RT e ART no PDF fora até existir", () => {
  it("o ponto único para religar só tem o RT e ART no PDF (renovação e alertas saíram: proposta 5.4, CT-08)", () => {
    expect(CONTRATO_OPCOES_ATIVAS).toEqual({ rtArtNoPdf: false });
  });

  const gravado = {
    id: "ct1", clienteId: "c1", numero: "CT-15", tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", periodicidade: "MENSAL",
    dataInicio: new Date("2026-09-01T12:00:00Z"), dataFim: new Date("2027-08-31T12:00:00Z"), valorMensal: 900,
    unidades: [], anexos: [], reajustes: [], historicoStatus: [], recorrenciasLocais: [],
    // o que já está gravado e não aparece mais
    renovacaoAutomatica: true, renovacaoMeses: 12, notificarClienteRenovacao: true, notificarClienteDias: 15,
    alertaDias: null, alertaEmailCliente: true, exibirRTPDF: true,
  };

  it("formulário: nenhuma das opções aparece; salvar não manda renovação nem alertas (a rota não mexe nessas colunas)", async () => {
    respostas = {
      "GET /api/clientes": { status: 200, corpo: [{ id: "c1", nome: "Hotel Fictício" }] },
      "PUT /api/contratos/ct1": { status: 200, corpo: { id: "ct1" } },
    };
    const { ContratoForm } = await import("@/components/forms/contrato-form");
    await montar(createElement(ContratoForm, { initialData: gravado } as any));
    const tudo = txt(document.body);
    for (const fora of ["Renovação automática", "Renovar por", "Notificar cliente sobre renovação", "Alertas de vencimento",
      "Alertar antes do vencimento", "alerta de vencimento por e-mail", "PDF/relatório da OS"]) expect(tudo).not.toContain(fora);
    // o resto das abas continua
    expect(tudo).toContain("Reajuste anual");
    expect(tudo).toContain("Do cadastro de ARTs do cliente");

    await clicar($$("button").find((b) => txt(b) === "Salvar"));
    const put = chamadas.find((c) => c.metodo === "PUT" && c.url === "/api/contratos/ct1");
    expect(put, "o PUT saiu").toBeTruthy();
    expect(put!.corpo).toMatchObject({ exibirRTPDF: true });
    for (const campo of ["renovacaoAutomatica", "renovacaoMeses", "notificarClienteRenovacao", "notificarClienteDias", "alertaDias", "alertaEmailCliente"]) {
      expect(put!.corpo, campo).not.toHaveProperty(campo);
    }
  });

  it("contrato novo: o formulário também não mostra", async () => {
    respostas = { "GET /api/clientes": { status: 200, corpo: [] } };
    const { ContratoForm } = await import("@/components/forms/contrato-form");
    await montar(createElement(ContratoForm, {} as any));
    const tudo = txt(document.body);
    for (const fora of ["Renovação automática", "Alertas de vencimento", "PDF/relatório da OS"]) expect(tudo).not.toContain(fora);
  });

  it("visualização: sem a seção de renovação e alertas e sem a linha RT e ART no PDF", async () => {
    const { ContratoVisualizacao } = await import("@/components/contratos/contrato-visualizacao");
    const contrato = {
      ...gravado, valorTotal: 10800, criadoEm: "2026-09-01T12:00:00Z",
      cliente: { id: "c1", nome: "Hotel Fictício", nomeFantasia: null, cpfCnpj: null }, origemOrcamento: null,
      descricaoServicos: null, observacoes: null, diaFaturamento: 5, tipoVencimento: null, diasAposVencimento: null, diaFixoMes: null,
      ajusteFinsDeSemana: null, nfseReferencia: "CORRENTE", servico: null, faturamentoAdicionais: "JUNTO", materiaisCampo: null,
      faturamentoAutomatico: false, aprovacaoAutomatica: false, emitirNfseAuto: false, emitirBoletoAuto: false, reembolsaDespesas: false,
      reajusteAtivo: false, reajusteIndice: null, reajustePercentual: null, reajusteMesAniversario: null, reajusteAdiadoAte: null,
      reajusteNotificar: false, reajusteNotificarDias: null,
      responsavelTecnico: { id: "rt1", nome: "Eng. Fictício", crea: "SP-1" }, artNumero: null, artVencimento: null, prazosAtendimento: [],
    };
    await montar(createElement(ContratoVisualizacao, {
      contrato, podeEditar: true, podeCancelar: true, veClientes: true, art: null, locais: [], limiteEquipamentos: 20,
      cobrancas: null, podeAbrirConta: false, veFaturamento: false, planos: null, vendedor: null, horarioComercial: "comercial",
      diasAviso: 60, renovacao: null,
    } as any));
    expect($('[data-secao-contrato="vigencia"]')).toBeTruthy();
    expect($('[data-secao-contrato="renovacao"]')).toBeNull();
    const rt = txt($('[data-secao-contrato="rt"]'));
    expect(rt).toContain("Eng. Fictício");
    expect(rt).not.toContain("RT e ART no PDF");
    const tudo = txt(document.body);
    for (const fora of ["Renovação automática", "Alerta de vencimento", "Avisar o cliente da renovação"]) expect(tudo).not.toContain(fora);
    expect($("[data-proximo-vencimento]")).toBeNull();
  });

  it("visualização: o próximo vencimento é a cobrança em aberto mais antiga, como na lista (a já faturada conta)", async () => {
    const { ContratoVisualizacao } = await import("@/components/contratos/contrato-visualizacao");
    const contrato = {
      ...gravado, status: "ATIVO", criadoEm: "2026-09-01T12:00:00Z", cliente: { id: "c1", nome: "Hotel Fictício", nomeFantasia: null, cpfCnpj: null }, origemOrcamento: null,
      servico: null, reajusteAtivo: false, reajusteIndice: null, responsavelTecnico: null, prazosAtendimento: [],
    };
    const conta = (id: string, dia: string) => ({ id, numero: id, descricao: "Mensalidade", valor: 900, valorRecebido: null, status: "PREVISTO", dataVencimento: new Date(`${dia}T00:00:00Z`), refAno: null, refMes: null, parcelaNumero: null });
    await montar(createElement(ContratoVisualizacao, {
      contrato, podeEditar: true, podeCancelar: true, veClientes: true, art: null, locais: [], limiteEquipamentos: 20,
      cobrancas: { proximas: [conta("cr1", "2026-12-24"), conta("cr2", "2027-01-31")], ultimas: [], total: 2, porAno: [] },
      proximaParcela: { id: "cr2", vencimento: "2027-01-31", valor: 900, n: 2, total: 12 },
      podeAbrirConta: false, veFaturamento: false, planos: null, vendedor: null, horarioComercial: "comercial", diasAviso: 60, renovacao: null,
    } as any));
    expect(txt($("[data-proximo-vencimento]"))).toBe("24/12/2026");
  });
});

// ═════════════════════════ D17 ═════════════════════════
describe("D17: OS aberta do equipamento já nasce com ele como atendido", () => {
  const EQUIPAMENTOS = [
    { id: "eqA", nome: "Split Recepção", marca: "Daikin", modelo: "FTXS", ativo: true, unidadeId: "un1", unidade: { id: "un1", nome: "Matriz" }, tipoEquipamento: null },
    { id: "eqB", nome: "Split Sala 2", marca: "LG", modelo: "Dual", ativo: true, unidadeId: "un1", unidade: { id: "un1", nome: "Matriz" }, tipoEquipamento: null },
  ];
  const base = () => ({
    "/api/clientes": { status: 200, corpo: [{ id: "c1", nome: "Hospital Fictício" }] },
    "/api/unidades": { status: 200, corpo: [{ id: "un1", nome: "Matriz" }] },
    "/api/equipamentos": { status: 200, corpo: EQUIPAMENTOS },
    "/api/tecnicos": { status: 200, corpo: [{ id: "t1", nome: "João Fictício", competencias: [{ id: "tp1" }] }] },
    "/api/equipes": { status: 200, corpo: [{ id: "eq1", nome: "Alfa", cor: null, liderId: "t1", membroIds: ["t1"] }] },
    "POST /api/ordens": { status: 201, corpo: { id: "osNova" } },
  } as Record<string, Resp>);
  const escolhidos = () => $$("[data-equipamento-escolhido]").map((o) => o.getAttribute("data-equipamento-escolhido"));

  it("ficha do equipamento: o “Abrir OS” leva cliente, endereço e o próprio equipamento", async () => {
    const { EquipamentoPerfil } = await import("@/components/equipamentos/equipamento-perfil");
    const equipamento = {
      id: "eq9", nome: "Split da UTI", marca: "Carrier", modelo: "42XQ", numeroSerie: null, tipo: "AR_CONDICIONADO_SPLIT", ativo: true,
      fotos: [], garantiaAte: null, setor: null, localizacao: null, capacidade: null, fluido: null, tensao: null, potencia: null, fase: null,
      correnteNominal: null, patrimonio: null, anoFabricacao: null, dataInstalacao: null, dataFabricacao: null, garantiaInicio: null,
      observacoes: null, observacoesTecnicas: null, atualizadoEm: "2026-11-01T12:00:00.000Z", qrcode: null, unidadeId: "un1",
      unidade: { id: "un1", nome: "Matriz", cidade: "Recife", cliente: { id: "c1", nome: "Hospital Fictício", nomeFantasia: null } },
    };
    await montar(createElement(EquipamentoPerfil as any, {
      equipamento, tipoNome: "Split", historico: [], linhaDoTempo: [], indicadores: { ultimoAtendimento: null, proxima: null, totalAtendimentos: 0 },
    }));
    const link = $$("a").find((a) => txt(a) === "Abrir OS") as HTMLAnchorElement | undefined;
    expect(link).toBeTruthy();
    const q = new URL(link!.getAttribute("href")!, "http://x").searchParams;
    expect(q.get("clienteId")).toBe("c1");
    expect(q.get("unidadeId")).toBe("un1");
    expect(q.get("equipamentoId")).toBe("eq9");
  });

  it("Nova OS com o equipamento na URL: já vem marcado como atendido e vai no POST", async () => {
    respostas = base();
    const { default: NovaOrdemPage } = await import("@/app/(dashboard)/ordens/nova/page");
    await montar(createElement(NovaOrdemPage), "/ordens/nova?clienteId=c1&unidadeId=un1&equipamentoId=eqA&tipoOsId=tp1&descricao=Atendimento%20ao%20equipamento");
    // a mesma lista da gaveta, do cliente e do endereço da OS
    expect(chamadas.some((c) => c.url === "/api/equipamentos?resumo=1&clienteId=c1&unidadeId=un1")).toBe(true);
    expect(escolhidos()).toEqual(["eqA"]);
    expect(txt($("[data-qtd-atendidos]"))).toBe("1 equipamento selecionado");

    await clicar($("[data-seletor-equipe] button"));
    await clicar($('[data-opcao-equipe="eq1"]'));
    await clicar($$("button").find((b) => txt(b).includes("Abrir ordem de serviço")));
    const post = chamadas.find((c) => c.metodo === "POST" && c.url === "/api/ordens");
    expect(post, "o POST saiu").toBeTruthy();
    expect(post!.corpo).toMatchObject({ clienteId: "c1", unidadeId: "un1", equipamentoIds: ["eqA"] });
  });

  it("equipamento fora da lista do cliente e do endereço (ex.: de outra empresa) não entra", async () => {
    respostas = base();
    const { default: NovaOrdemPage } = await import("@/app/(dashboard)/ordens/nova/page");
    await montar(createElement(NovaOrdemPage), "/ordens/nova?clienteId=c1&unidadeId=un1&equipamentoId=eqDeOutraEmpresa");
    expect(escolhidos()).toEqual([]);
    expect($("[data-qtd-atendidos]")).toBeNull();
  });

  it("sem o equipamento na URL, nada é marcado (a Nova OS de sempre)", async () => {
    respostas = base();
    const { default: NovaOrdemPage } = await import("@/app/(dashboard)/ordens/nova/page");
    await montar(createElement(NovaOrdemPage), "/ordens/nova?clienteId=c1&unidadeId=un1");
    expect(escolhidos()).toEqual([]);
    expect(chamadas.some((c) => c.url.startsWith("/api/equipamentos?resumo=1&clienteId=c1&unidadeId"))).toBe(false);
  });
});
