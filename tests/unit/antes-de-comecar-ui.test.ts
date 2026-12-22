// @vitest-environment happy-dom
/**
 * Frivo IA no app: o "Antes de começar" na tela da OS, com o banco do aparelho e o motor reais (sem sinal):
 *  - recolhido, entre o "O que fazer" e os "Detalhes da OS"; o toque abre as linhas (rótulo em negrito);
 *  - a linha da última visita igual ao "Atendimento anterior" abre o detalhe daquele cartão (não repete o resumo);
 *  - sem linhas, retrato antigo (sem o campo), OS concluída ou visita não concluída: o bloco não aparece;
 *  - sem ícone de enfeite, sem emoji, sem exclamação.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MotorSync } from "@/lib/tecnico/offline/motor";
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";
import type { RetratoAtividade } from "@/lib/tecnico/offline/tipos";
import { marcaDasLinhas, type AntesDeComecarRetrato } from "@/lib/tecnico/antes-de-comecar";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/os/scanner-qr", () => ({ ScannerQR: () => null }));

const AGORA = Date.parse("2026-12-07T15:00:00.000Z");
const HOJE = "2026-12-07";
const ITENS = [{ id: "i1", texto: "Limpeza dos filtros", tipoResposta: "OK_ATENCAO_NA", unidade: null, ordem: 1, pedirFoto: false, pedirObservacao: false, ativo: true, grandeza: null, valorMin: null, valorMax: null }];
const vazio = { semResposta: [], semFoto: [], semObservacao: [], formulario: null };
const equip = (id: string, titulo: string, local: string) => ({ id, titulo, descricao: "Split", fabricante: "Marca", tag: id.toUpperCase(), numeroSerie: null, local, unidade: "Matriz", ativo: true, tipo: { id: "te1", nome: "Split" }, garantiaAte: null });
const ANTERIOR = {
  id: "aZ", titulo: "Preventiva de novembro", concluidaEm: "2026-12-05T18:00:00.000Z", executores: "Equipe B",
  resumo: "Limpeza de 3 splits; o da Copa ficou sem acesso.", recado: null, recadoPor: null, recadoEm: null,
};
const LINHAS: AntesDeComecarRetrato = { linhas: [
  { assunto: "cliente", texto: "Reclamação aberta em 04/12: Ar da recepção não gela" },
  { assunto: "medicao", texto: "Split Recepção, 05/12: Pressão de sucção 45 psi fora da faixa" },
  { assunto: "visita", texto: "Última visita em 05/12: Preventiva de novembro", atividadeId: "aZ" },
] };
/** PR2: a reclamação cortada (com o texto inteiro em `longo`) e o que a rota devolve encurtado */
const LONGO = "O cassete do showroom voltou a pingar em cima do balcão de vendas, molhou os folhetos e o gerente pediu urgência";
const LONGAS: AntesDeComecarRetrato = { linhas: [
  { assunto: "cliente", texto: "Reclamação aberta em 04/12: O cassete do showroom voltou a pingar em cima do balcão de vendas, molhou os… (mais 1)",
    longo: { rotulo: "Reclamação aberta em 04/12", texto: LONGO, sufixo: " (mais 1)" } },
  { assunto: "visita", texto: "Última visita em 05/12: Preventiva de novembro", atividadeId: "aZ" },
] };
const CURTAS = [
  { assunto: "cliente", texto: "Reclamação aberta em 04/12: Cassete do showroom pingando no balcão de vendas (mais 1)", curtoIa: true },
  LONGAS.linhas[1],
];
/** Com sinal (ou sem), a rota do curto respondendo `resposta`; o resto do app sem rede. Devolve os pedidos feitos à rota */
function comSinal(resposta: () => Promise<Response>, online = true) {
  const urls: string[] = [];
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => online });
  vi.stubGlobal("fetch", vi.fn(async (u: RequestInfo | URL) => {
    const url = String(u);
    if (url.includes("/antes-de-comecar")) { urls.push(url); return resposta(); }
    throw new TypeError("Failed to fetch");
  }));
  return () => urls;
}
let antes: AntesDeComecarRetrato | null | undefined;
let status = "EM_ANDAMENTO";
let naoConcluida: { motivo: string; em: string } | null = null;
const retrato = (): RetratoAtividade => {
  const eqs = [equip("eq1", "Split Recepção", "Recepção")];
  return {
    cartao: {
      atividadeId: "aA", osId: "osA", osNumero: "OS-1", titulo: "Corretiva", tipoOs: null, status, prioridade: "NORMAL", dataAgendada: null, dia: HOJE, hora: "09:00",
      duracaoMin: 60, cliente: "Cliente Exemplo", telefone: null, unidade: "Matriz", endereco: "Rua Exemplo, 1", rota: null, descricao: "Split da recepção sem gelar", equipamentos: 1, atendidos: 0, adicionais: 0,
      avisos: {}, materiais: [],
    },
    execucao: {
      atividade: { id: "aA", titulo: "Corretiva", status, tipoOs: null }, os: { id: "osA", numero: "OS-1", status: "ABERTA", clienteId: "c1", unidadeId: "un1" },
      bloqueada: false, adicionais: [], avisos: {}, materiais: [], comentarios: [], fotosServico: [], naoConcluida,
      equipamentos: eqs.map((e) => ({ vinculoId: `v-${e.id}`, feito: false, observacao: null, equipamento: e, itens: ITENS, respostas: {}, fotos: [], formulario: null, faltas: vazio, completo: false })),
      conclusao: { ok: false, semEquipamento: false, pendencias: [], atendidos: 0, naoAtendidos: 0, mensagem: null, dispensa: null },
    },
    equipamentosUnidade: eqs.map((e) => ({ ...e, tipoEquipamentoId: "te1", qr: null })),
    checklistsPorTipo: { te1: ITENS },
    cadastro: { unidadeId: "un1", tipos: [], setores: [], ambientes: [] },
    avisoCliente: null, geradoEm: new Date().toISOString(),
    continuidade: { anterior: ANTERIOR, recado: { recado: null, recadoPor: null, recadoEm: null }, conversaOs: null, feitos: [] },
    ...(antes !== undefined && { antes }),
  } as unknown as RetratoAtividade;
};
const fetchApp = vi.fn(async () => { throw new TypeError("Failed to fetch"); });

let root: Root | null = null; let caixa: HTMLDivElement; let banco: BancoTecnico; let motor: MotorSync;
beforeAll(async () => { await Promise.all([import("@/components/tecnico/contexto"), import("@/components/tecnico/execucao")]); }, 120_000);
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(AGORA);
  (globalThis as any).indexedDB = new IDBFactory();
  sessionStorage.clear(); localStorage.clear();
  antes = LINHAS; status = "EM_ANDAMENTO"; naoConcluida = null;
  vi.stubGlobal("fetch", fetchApp);
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => false });
  (Element.prototype as any).scrollIntoView = function () {};
  banco = await BancoTecnico.abrir("uT");
  motor = new MotorSync(banco, { fetch: fetchApp as unknown as typeof fetch, online: () => false, agora: () => Date.now() });
  vi.spyOn(await import("@/components/ui/avisos"), "toast").mockImplementation(() => {});
});
afterEach(() => {
  if (root) act(() => root!.unmount());
  caixa?.remove(); document.body.innerHTML = ""; root = null;
  banco.fechar(); vi.unstubAllGlobals(); vi.useRealTimers(); vi.restoreAllMocks();
});

const esperar = async (k = 8) => { for (let i = 0; i < k; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
async function esperarAte(cond: () => boolean, msg = "condição") { for (let i = 0; i < 150; i++) { if (cond()) return; await esperar(1); } throw new Error(`não aconteceu: ${msg}`); }
const $ = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.body.querySelectorAll<HTMLElement>(sel)];
const texto = (el: Element | null = document.body) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const USUARIO = { id: "uT", nome: "Técnico", email: "t@x.com", empresaNome: "Empresa", podeGravar: true };

async function abrir() {
  await banco.guardarRetrato(retrato(), Date.now());
  const { ProvedorTecnico, useVista } = await import("@/components/tecnico/contexto");
  const { VistaOs } = await import("@/components/tecnico/execucao");
  function Vistas() {
    const v = useVista();
    return v?.ver === "os" ? createElement(VistaOs, { key: `${v.a}:${v.e ?? ""}`, atividadeId: v.a, equipamentoId: v.e, incluir: null }) : null;
  }
  window.history.replaceState(null, "", "/tecnico?ver=os&a=aA");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(ProvedorTecnico, { usuario: USUARIO, config: CONFIG_APP_PADRAO, motorPronto: motor, children: createElement(Vistas) })); });
  await esperarAte(() => !!$("[data-vista]"), "tela carregada");
  await esperar();
}

describe("Antes de começar na tela da OS", () => {
  it("recolhido entre o 'O que fazer' e os 'Detalhes da OS'; o toque mostra as linhas com o rótulo em negrito", async () => {
    await abrir();
    const bloco = $("[data-antes-de-comecar]")!;
    expect(bloco).toBeTruthy();
    expect(bloco.getAttribute("data-antes-de-comecar")).toBe("3");
    // a ordem no topo: O que fazer > Antes de começar > Detalhes da OS
    const topo = $("[data-topo-os]")!;
    const ordem = [...topo.querySelectorAll("[data-problema], [data-antes-de-comecar], [data-abrir-detalhes]")]
      .map((el) => (el.hasAttribute("data-problema") ? "fazer" : el.hasAttribute("data-antes-de-comecar") ? "antes" : "detalhes"));
    expect(ordem).toEqual(["fazer", "antes", "detalhes"]);
    // recolhido
    const botao = $("[data-abrir-antes]")!;
    expect(texto(botao)).toBe("Antes de começar");
    expect(botao.getAttribute("aria-expanded")).toBe("false");
    expect($$("[data-linha-antes]")).toHaveLength(0);
    await clicar(botao);
    expect(botao.getAttribute("aria-expanded")).toBe("true");
    const linhas = $$("[data-linha-antes]");
    expect(linhas.map((l) => l.getAttribute("data-linha-antes"))).toEqual(["cliente", "medicao", "visita"]);
    expect(texto(linhas[0])).toBe("Reclamação aberta em 04/12: Ar da recepção não gela");
    expect(texto(linhas[0].querySelector(".font-semibold"))).toBe("Reclamação aberta em 04/12");
    // sem enfeite: nenhum ícone além das setas, sem emoji, sem exclamação
    expect(bloco.querySelectorAll("svg")).toHaveLength(2); // a seta do recolher e a da linha que abre o cartão
    expect(texto(bloco)).not.toMatch(/\p{Extended_Pictographic}|!/u);
    await clicar(botao);
    expect($$("[data-linha-antes]")).toHaveLength(0);
  });

  it("a linha da última visita (a mesma do 'Atendimento anterior') abre o detalhe daquele cartão", async () => {
    await abrir();
    await clicar($("[data-abrir-antes]"));
    expect($("[data-detalhe-anterior]")).toBeNull();
    // as outras linhas não são botão
    expect($("[data-linha-antes='cliente'] button")).toBeNull();
    await clicar($("[data-abrir-anterior-pelo-antes]"));
    const d = $("[data-detalhe-anterior]")!;
    expect(d).toBeTruthy();
    expect(texto(d.querySelector("[data-atividade-anterior]"))).toContain("Preventiva de novembro");
    expect(texto(d.querySelector("[data-resumo-anterior]"))).toContain("Limpeza de 3 splits");
  });

  it("a última visita que não é a do cartão fica em texto (sem abrir nada)", async () => {
    antes = { linhas: [{ assunto: "visita", texto: "Última visita em 01/10: Troca do capacitor", atividadeId: "aOutra" }] };
    await abrir();
    await clicar($("[data-abrir-antes]"));
    expect($("[data-abrir-anterior-pelo-antes]")).toBeNull();
    expect(texto($("[data-linha-antes='visita']"))).toBe("Última visita em 01/10: Troca do capacitor");
  });

  it("Fase 4: a linha com o registro de origem mostra 'Onde ver' embaixo (vem no retrato, sem sinal); sem ele, nada", async () => {
    antes = { linhas: [
      { assunto: "cliente", texto: "Reclamação aberta em 04/12: Ar da recepção não gela", conferir: "Ocorrências do local, OS-4401" },
      { assunto: "medicao", texto: "Split Recepção, 05/12: Pressão de sucção 45 psi fora da faixa", conferir: "OS-4390, checklist de 05/12" },
      { assunto: "visita", texto: "Última visita em 05/12: Preventiva de novembro", atividadeId: "aZ", conferir: "OS-4390" },
    ] };
    await abrir();
    await clicar($("[data-abrir-antes]"));
    expect([...document.querySelectorAll("[data-onde-ver]")].map((e) => e.textContent)).toEqual([
      "Onde ver: Ocorrências do local, OS-4401", "Onde ver: OS-4390, checklist de 05/12", "Onde ver: OS-4390",
    ]);
    // a linha da visita continua abrindo o "Atendimento anterior"
    expect($("[data-abrir-anterior-pelo-antes] [data-onde-ver]")).not.toBeNull();
    antes = LINHAS;
    await abrir();
    await clicar($("[data-abrir-antes]"));
    expect(document.querySelectorAll("[data-onde-ver]")).toHaveLength(0);
  });

  it("PR2: com sinal e texto cortado, ao abrir pede o curto UMA vez; entra no lugar e fica guardado no aparelho (vale sem sinal)", async () => {
    antes = LONGAS;
    const marca = marcaDasLinhas(LONGAS.linhas);
    const pedidos = comSinal(async () => new Response(JSON.stringify({ base: marca, linhas: CURTAS }), { status: 200 }));
    await abrir();
    expect(pedidos()).toHaveLength(0); // fechado: nada pedido
    await clicar($("[data-abrir-antes]"));
    await esperarAte(() => texto($("[data-linha-antes='cliente']")).includes("balcão de vendas (mais 1)"), "texto curto");
    expect(texto($("[data-linha-antes='cliente']"))).toBe("Reclamação aberta em 04/12: Cassete do showroom pingando no balcão de vendas (mais 1)");
    expect(pedidos()).toEqual(["/api/tecnico/atividades/aA/antes-de-comecar"]);
    expect(JSON.parse(localStorage.getItem("frivo:antes-ia:aA")!)).toMatchObject({ marca, linhas: CURTAS });
    // fecha e abre: não pede de novo
    await clicar($("[data-abrir-antes]")); await clicar($("[data-abrir-antes]"));
    expect(pedidos()).toHaveLength(1);
    // a OS de novo, sem sinal: o curto guardado aparece, sem pedido
    act(() => root!.unmount()); root = null; caixa.remove();
    Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => false });
    await abrir();
    await clicar($("[data-abrir-antes]"));
    expect(texto($("[data-linha-antes='cliente']"))).toContain("Cassete do showroom pingando no balcão de vendas");
    expect(pedidos()).toHaveLength(1);
  });

  it("PR2: resposta de outras linhas (marca diferente), erro do servidor ou sem sinal: fica o texto da regra, sem aviso", async () => {
    antes = LONGAS;
    const regra = LONGAS.linhas[0].texto;
    for (const caso of ["marca", "erro", "offline"] as const) {
      localStorage.clear();
      const pedidos = comSinal(async () => (caso === "erro"
        ? new Response(JSON.stringify({ erro: "x", fallback: true }), { status: 502 })
        : new Response(JSON.stringify({ base: "outra", linhas: CURTAS }), { status: 200 })), caso !== "offline");
      await abrir();
      await clicar($("[data-abrir-antes]"));
      await esperar(10);
      expect(texto($("[data-linha-antes='cliente']")), caso).toBe(regra);
      expect(pedidos(), caso).toHaveLength(caso === "offline" ? 0 : 1);
      expect(localStorage.getItem("frivo:antes-ia:aA"), caso).toBeNull();
      act(() => root!.unmount()); root = null; caixa.remove();
    }
  });

  it("PR2: sem texto cortado, nada é pedido (sem custo)", async () => {
    const pedidos = comSinal(async () => new Response("{}", { status: 200 }));
    await abrir();
    await clicar($("[data-abrir-antes]"));
    await esperar(10);
    expect(pedidos()).toHaveLength(0);
  });

  it("sem linhas, retrato antigo, OS concluída ou visita não concluída: o bloco não aparece", async () => {
    for (const caso of ["null", "ausente", "vazio", "concluida", "naoConcluida"] as const) {
      antes = caso === "null" ? null : caso === "ausente" ? undefined : caso === "vazio" ? { linhas: [] } : LINHAS;
      status = caso === "concluida" ? "CONCLUIDA" : caso === "naoConcluida" ? "AGENDADA" : "EM_ANDAMENTO";
      naoConcluida = caso === "naoConcluida" ? { motivo: "Cliente ausente", em: "2026-12-06T12:00:00.000Z" } : null;
      await abrir();
      expect($("[data-antes-de-comecar]"), caso).toBeNull();
      expect($("[data-abrir-detalhes]"), caso).toBeTruthy();
      act(() => root!.unmount()); root = null; caixa.remove();
    }
  });
});
