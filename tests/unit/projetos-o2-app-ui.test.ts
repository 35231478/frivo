// @vitest-environment happy-dom
/**
 * Projetos / obras (O-2, PR A) — a quantidade executada da etapa informada pelo TÉCNICO no app, ao concluir a atividade da
 * OS de obra. Na TELA, num DOM de verdade, com o banco do aparelho e o motor reais (sem sinal também):
 *  - só a OS de obra com quantidade prevista na etapa mostra o campo, com a unidade da etapa e o previsto;
 *  - um campo só, opcional: vazio conclui sem quantidade; "12,5" vai na operação de concluir (quantidadeObra: 12.5);
 *  - número inválido: erro no campo e o botão travado;
 *  - o que já foi informado vem preenchido.
 * Dados fictícios.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MotorSync } from "@/lib/tecnico/offline/motor";
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";
import { JORNADA_PADRAO } from "@/lib/atendimento/prazo";
import type { CartaoTela, RetratoAtividade } from "@/lib/tecnico/offline/tipos";

/** PR4 (tela Concluir): o resumo que o app escreve com o que foi registrado (1 equipamento atendido, nada fora do normal) */
// O resumo do relatório escrito em linhas (lib/relatorio-os/resumo-equipamentos): os totais e uma linha por equipamento
// (a sala, a identificação do relatório — descrição · fabricante — e a situação)
// G1: o resumo para o cliente (lib/relatorio-os/resumo-cliente)
const RESUMO_AUTOMATICO = "Manutenção preventiva de 1 equipamento no local Sala 1.\nNenhum problema registrado.";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null, update: vi.fn() }) }));
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh, replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/os/scanner-qr", () => ({ ScannerQR: () => null }));

/** Brasília (UTC−3) */
const br = (s: string) => Date.parse(`${s.replace(" ", "T")}:00-03:00`);
const HOJE = "2026-11-12"; // quinta-feira
const H = 3_600_000;
let online = true;
let enviadas: any[] = [];
let status: Record<string, string> = {};
let iniciadas: Record<string, string | null> = {};
let ultimaGravacao: string | null = null;
let limite = 4;
let contatos = true;
let chamado = true;
let obra: Record<string, CartaoTela["obra"]> = {};
const OBRA = { numero: "OBR-1", titulo: "Sede (fictícia)", etapa: "Instalação dos aparelhos", quantidadePrevista: 50, unidade: "aparelhos", quantidadeExecutada: null };

const vazio = { semResposta: [], semFoto: [], semObservacao: [], formulario: null };
const info = { id: "eqA", titulo: "Split Sala 1", descricao: "Split Sala 1", fabricante: "Daikin", tag: null, numeroSerie: null, local: "Sala 1", unidade: "Matriz", ativo: true, tipo: { id: "te1", nome: "Split" } };
function cartao(id: string): CartaoTela {
  return {
    atividadeId: id, osId: `os-${id}`, osNumero: `OS-${id}`, titulo: "Preventiva", tipoOs: { nome: "Manutenção preventiva", cor: "#000" }, status: status[id], prioridade: id === "aA" ? "URGENTE" : "NORMAL",
    dataAgendada: null, dia: HOJE, hora: "09:00", duracaoMin: 60, cliente: "Condomínio Aurora (fictício)", telefone: contatos ? "(11) 3333-0000" : null, unidade: "Matriz",
    endereco: "Rua das Acácias, 100 — Cidade Exemplo/GO", rota: "https://www.google.com/maps/dir/?api=1&destination=x", descricao: "Ar da recepção pingando no balcão.", chamado,
    orientacao: "Levar bomba de dreno.", equipamentos: 1, atendidos: 1, adicionais: 0, avisos: {}, iniciadaEm: iniciadas[id] ?? null, criadoPor: "Ana Escritório", origem: chamado ? "PORTAL_CLIENTE" : "MANUAL", obra: obra[id] ?? null,
  } as CartaoTela;
}
function retrato(id: string): RetratoAtividade {
  return {
    cartao: cartao(id),
    execucao: {
      atividade: { id, titulo: "Preventiva", status: status[id], tipoOs: { id: "t", nome: "Manutenção preventiva", cor: "#000" } },
      os: { id: `os-${id}`, numero: `OS-${id}`, status: "ABERTA", clienteId: "c1", unidadeId: "un1" },
      bloqueada: status[id] === "CONCLUIDA", adicionais: [], avisos: {}, materiais: [],
      equipamentos: [{ vinculoId: "v1", feito: true, observacao: null, equipamento: info, itens: [], respostas: {}, fotos: [], formulario: null, faltas: vazio, completo: true }],
      conclusao: { ok: true, semEquipamento: false, pendencias: [], atendidos: 1, naoAtendidos: 0, mensagem: null, dispensa: null },
    },
    equipamentosUnidade: [{ ...info, tipoEquipamentoId: "te1", qr: null }], checklistsPorTipo: {}, cadastro: null, avisoCliente: null,
    andamento: { limiteHoras: limite, jornada: JORNADA_PADRAO, ultimaGravacaoEm: ultimaGravacao },
    whatsapp: contatos ? "(11) 96666-5555" : null,
    geradoEm: new Date().toISOString(),
  } as unknown as RetratoAtividade;
}
const json = (c: unknown, s = 200) => new Response(JSON.stringify(c), { status: s, headers: { "content-type": "application/json" } });
const fetchFalso = vi.fn(async (url: string, init?: RequestInit) => {
  if (!online) throw new TypeError("Failed to fetch");
  if (url === "/api/tecnico/meu-dia") return json({ tecnico: { id: "t1", nome: "João Silva" }, dia: HOJE, atividades: ["aA", "aB"].map(cartao), anteriores: [], andamento: { limiteHoras: limite, jornada: JORNADA_PADRAO } });
  if (url === "/api/tecnico/catalogo") return json({ produtos: [] });
  if (url.startsWith("/api/tecnico/atividades/")) return json(retrato(decodeURIComponent(url.split("/").pop()!)));
  if (url === "/api/tecnico/sync") {
    const corpo = JSON.parse(String(init!.body));
    enviadas.push(...corpo.operacoes);
    for (const o of corpo.operacoes) if (o.tipo === "concluir") status[o.atividadeId] = "CONCLUIDA";
    return json({ resultados: corpo.operacoes.map((o: any) => ({ id: o.id, ok: true, status: 200, dados: {} })) });
  }
  if (url === "/api/configuracoes") { enviadas.push({ tipo: "PUT /api/configuracoes", corpo: JSON.parse(String(init!.body)) }); return json({}); }
  return json({}, 404);
});

let root: Root; let caixa: HTMLDivElement; let banco: BancoTecnico; let motor: MotorSync;
beforeAll(async () => {
  await Promise.all([import("@/components/tecnico/contexto"), import("@/components/tecnico/meu-dia"), import("@/components/tecnico/execucao"), import("@/components/ui/avisos"), import("@/components/equipes/app-colaborador-client")]);
}, 120_000);
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(br(`${HOJE} 15:00`));
  (globalThis as any).indexedDB = new IDBFactory();
  online = true; enviadas = []; status = { aA: "EM_ANDAMENTO", aB: "AGENDADA" }; iniciadas = { aA: new Date(br(`${HOJE} 09:30`)).toISOString(), aB: null };
  ultimaGravacao = null; limite = 12; contatos = true; chamado = false; obra = { aA: OBRA };
  vi.stubGlobal("fetch", fetchFalso);
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => online });
  banco = await BancoTecnico.abrir("uT");
  motor = new MotorSync(banco, { fetch: fetchFalso as unknown as typeof fetch, online: () => online, agora: () => Date.now() });
  window.history.replaceState(null, "", "/tecnico");
  vi.spyOn(await import("@/components/ui/avisos"), "toast").mockImplementation(() => {});
});
afterEach(() => {
  if (root) act(() => root.unmount());
  caixa?.remove(); document.body.innerHTML = "";
  root = undefined as unknown as Root;
  banco.fechar(); vi.unstubAllGlobals(); vi.useRealTimers(); vi.restoreAllMocks();
});

const USUARIO = { id: "uT", nome: "João Silva", email: "joao@clima.com", empresaNome: "Clima Total", podeGravar: true };
const esperar = async (n = 8) => { for (let i = 0; i < n; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
async function esperarAte(cond: () => boolean, msg = "condição") {
  for (let i = 0; i < 150; i++) { if (cond()) return; await esperar(1); }
  throw new Error(`não aconteceu: ${msg}`);
}
const $ = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.body.querySelectorAll(sel)] as HTMLElement[];
const texto = (el: Element | null = document.body) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const digitar = async (el: HTMLInputElement | null, valor: string) => {
  expect(el).toBeTruthy();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, valor); el!.dispatchEvent(new Event("input", { bubbles: true })); el!.dispatchEvent(new Event("change", { bubbles: true })); });
  await esperar();
};
const gravadas = async (tipo: string) => {
  const todas = [...(await banco.fila()).filter((o) => o.tipo === tipo), ...enviadas.filter((o) => o.tipo === tipo)];
  return todas.filter((o, i) => todas.findIndex((x) => x.id === o.id) === i) as any[];
};

async function abrirApp(endereco = "/tecnico", config: Record<string, unknown> = {}) {
  const { ProvedorTecnico, useVista } = await import("@/components/tecnico/contexto");
  const { MeuDia } = await import("@/components/tecnico/meu-dia");
  const { VistaOs } = await import("@/components/tecnico/execucao");
  const { Avisos } = await import("@/components/ui/avisos");
  function Vistas() {
    const v = useVista();
    if (!v) return null;
    if (v.ver === "os") return createElement(VistaOs, { key: v.a, atividadeId: v.a, equipamentoId: v.e });
    return createElement(MeuDia);
  }
  window.history.replaceState(null, "", endereco);
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(ProvedorTecnico, { usuario: USUARIO, config: { ...CONFIG_APP_PADRAO, ...config } as never, motorPronto: motor, children: [createElement(Avisos, { key: "a" }), createElement(Vistas, { key: "v" })] })); });
  await esperarAte(() => !!$("[data-vista]") && !$("[data-carregando]") && !$(".animate-spin"), "tela carregada");
  await esperar();
}
const abrirOs = async (config: Record<string, unknown> = {}) => { await abrirApp("/tecnico?ver=os&a=aA", config); await esperarAte(() => !!$("[data-topo-os]"), "topo da OS"); };

const concluirComQuantidade = async (valor?: string) => {
  await abrirOs();
  await clicar($("[data-concluir-atividade]"));
  await esperarAte(() => !!$("[data-confirmar-conclusao]"), "confirmação aberta");
  if (valor !== undefined) await digitar($("[data-quantidade-obra] input") as HTMLInputElement, valor);
};

describe("O-2: a quantidade executada ao concluir a OS de obra", () => {
  it("o campo traz a unidade e o previsto da etapa; '12,5' vai na operação de concluir, sem sinal também", async () => {
    await concluirComQuantidade();
    online = false; // perdeu o sinal com a OS aberta
    expect(texto($("[data-quantidade-obra] label"))).toBe("Quantidade executada (aparelhos, opcional)");
    expect(texto($("#quantidade-obra-dica"))).toBe("Previsto na etapa: 50 aparelhos");
    expect(($("[data-quantidade-obra] input") as HTMLInputElement).getAttribute("inputmode")).toBe("decimal");
    await digitar($("[data-quantidade-obra] input") as HTMLInputElement, "12,5");
    await clicar($("[data-confirmar-conclusao]"));
    const [c] = await gravadas("concluir");
    expect(c.dados).toEqual({ quantidadeObra: 12.5, resumo: RESUMO_AUTOMATICO });
    expect((await banco.fila()).some((o) => o.tipo === "concluir")).toBe(true); // na fila do aparelho, sobe quando voltar o sinal
  });
  it("opcional: vazio conclui sem quantidade", async () => {
    await concluirComQuantidade();
    expect(($("[data-confirmar-conclusao]") as HTMLButtonElement).disabled).toBe(false);
    await clicar($("[data-confirmar-conclusao]"));
    expect((await gravadas("concluir"))[0].dados).toEqual({ resumo: RESUMO_AUTOMATICO }); // PR4: o resumo que o app escreveu
  });
  it("número inválido: erro no campo e o botão travado; corrigido, libera", async () => {
    await concluirComQuantidade("doze");
    const campo = $("[data-quantidade-obra] input") as HTMLInputElement;
    expect(campo.getAttribute("aria-invalid")).toBe("true");
    expect(campo.getAttribute("aria-describedby")).toBe("quantidade-obra-erro");
    expect(texto($("[data-erro-quantidade-obra]"))).toBe("Informe um número, como 12 ou 12,5.");
    expect(($("[data-confirmar-conclusao]") as HTMLButtonElement).disabled).toBe(true);
    await digitar(campo, "1.5.2");
    expect(($("[data-confirmar-conclusao]") as HTMLButtonElement).disabled).toBe(true);
    await digitar(campo, "12");
    expect($("[data-erro-quantidade-obra]")).toBeNull();
    await clicar($("[data-confirmar-conclusao]"));
    expect((await gravadas("concluir"))[0].dados).toEqual({ quantidadeObra: 12, resumo: RESUMO_AUTOMATICO });
  });
  it("o que já foi informado vem preenchido", async () => {
    obra = { aA: { ...OBRA, quantidadeExecutada: 7.5 } };
    await concluirComQuantidade();
    expect(($("[data-quantidade-obra] input") as HTMLInputElement).value).toBe("7,5");
  });
  it("sem o campo: OS fora de obra, etapa sem quantidade prevista e lista antiga (sem os dados da etapa)", async () => {
    for (const o of [null, { ...OBRA, quantidadePrevista: null, unidade: null }, { numero: "OBR-1", titulo: "Sede (fictícia)", etapa: "Instalação dos aparelhos" }]) {
      obra = { aA: o as CartaoTela["obra"] };
      await concluirComQuantidade();
      expect($("[data-quantidade-obra]")).toBeNull();
      act(() => root.unmount()); caixa.remove(); document.body.innerHTML = ""; root = undefined as unknown as Root;
    }
  });
});

describe("lerQuantidadeObra (puro)", () => {
  it("vírgula ou ponto, até 2 casas; vazio é null; o resto é inválido", async () => {
    const { lerQuantidadeObra } = await import("@/components/tecnico/execucao");
    expect([lerQuantidadeObra(""), lerQuantidadeObra("  "), lerQuantidadeObra("12"), lerQuantidadeObra("12,5"), lerQuantidadeObra("0.25"), lerQuantidadeObra(" 3 ")]).toEqual([null, null, 12, 12.5, 0.25, 3]);
    for (const t of ["doze", "-1", "1,234", "1.5.2", "12a", "99999999"]) expect(lerQuantidadeObra(t), t).toBeNaN();
  });
});
