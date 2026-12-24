// @vitest-environment happy-dom
/**
 * G12 (teste de campo de 19/12, OS-4479): depois de concluída, a tela da atividade no app diz que está concluída. Com o
 * banco do aparelho e o motor reais:
 *  - no topo: "Concluída às 15:47" e o resumo da conclusão (do servidor ou do "concluir" ainda na fila, sem sinal);
 *  - a OS é só leitura: sem adicionar equipamento, serviço extra, câmera nem Concluir; a faixa "só leitura" sai;
 *  - "Reabrir" só com a permissão "Ordens de serviço › Reabrir OS" (o mesmo do escritório, com o motivo) e só depois de a
 *    conclusão subir; reaberta, o app baixa a OS de novo e ela volta a ser editável.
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
import type { Permissoes } from "@/lib/permissoes";
import { textoConcluidaEm } from "@/lib/tecnico/somente-leitura";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));

const br = (s: string) => Date.parse(`${s.replace(" ", "T")}:00-03:00`);
const HOJE = "2026-12-19";
const AGORA = br(`${HOJE} 16:10`);
const ok = (id: string, texto: string, ordem: number) => ({ id, texto, tipoResposta: "OK_ATENCAO_NA", unidade: null, ordem, pedirFoto: false, pedirObservacao: false, ativo: true, grandeza: null, valorMin: null, valorMax: null });
const ITENS = [ok("i1", "Limpeza dos filtros", 1)];
const vazio = { semResposta: [], semFoto: [], semObservacao: [], formulario: null };
const resp = { i1: { status: "OK", observacao: null, valor: null, unidade: null, audio: false, audioId: null } };
const equip = (id: string, setor: string) => ({
  id, titulo: `Split ${id}`, descricao: "Split", fabricante: "Elgin", tag: null, numeroSerie: null, local: setor, unidade: "Escola", ativo: true,
  tipo: { id: "te1", nome: "Split Hi-Wall" }, garantiaAte: null, marca: "Elgin", capacidade: "12000", setor, ambiente: null,
});
const EQS = [["e1", "Bloco 01"], ["e2", "Informatica"]] as const;
const RESUMO = "Higienização química de 2 equipamentos nos locais Bloco 01 e Informatica.\nTodos funcionando normalmente após o serviço.";
type Atividade = { status: string; concluidaEm?: string | null; resumo?: string | null };
const execucao = (a: Atividade) => ({
  atividade: { id: "aA", titulo: "Higienização", tipoOs: { id: "t", nome: "Higienização química", cor: "#000" }, ...a },
  os: { id: "osA", numero: "OS-4479", status: a.status === "CONCLUIDA" ? "CONCLUIDA" : "EM_ANDAMENTO", clienteId: "c1", unidadeId: "un1" },
  bloqueada: a.status === "CONCLUIDA", adicionais: [], avisos: {}, materiais: [], comentarios: [],
  equipamentos: EQS.map(([id, setor]) => ({ vinculoId: `v-${id}`, feito: true, observacao: null, situacao: "FUNCIONANDO", equipamento: equip(id, setor), itens: ITENS, respostas: resp, fotos: [], formulario: null, faltas: vazio, completo: true })),
  conclusao: { ok: true, semEquipamento: false, pendencias: [], atendidos: 2, naoAtendidos: 0, mensagem: null, dispensa: null },
});
const retrato = (a: Atividade): RetratoAtividade => ({
  cartao: {
    atividadeId: "aA", osId: "osA", osNumero: "OS-4479", titulo: "Higienização", tipoOs: null, status: a.status, prioridade: "NORMAL", dataAgendada: null, dia: HOJE, hora: "09:00",
    duracaoMin: 60, iniciadaEm: `${HOJE}T12:00:00.000Z`, cliente: "Escola", telefone: null, unidade: "Escola", endereco: "Rua Exemplo, 1", rota: null, descricao: "Higienização",
    equipamentos: 2, atendidos: 2, adicionais: 0, avisos: {},
  },
  execucao: execucao(a),
  equipamentosUnidade: EQS.map(([id, setor]) => ({ ...equip(id, setor), tipoEquipamentoId: "te1", qr: null })),
  checklistsPorTipo: { te1: ITENS }, cadastro: null, avisoCliente: null, geradoEm: new Date().toISOString(),
} as unknown as RetratoAtividade);
const CONCLUIDA: Atividade = { status: "CONCLUIDA", concluidaEm: new Date(br(`${HOJE} 15:47`)).toISOString(), resumo: RESUMO };

let online = false;
let noServidor: Atividade = CONCLUIDA;
const pedidos: { url: string; metodo: string; corpo: unknown }[] = [];
const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { "Content-Type": "application/json" } });
const fetchApp = vi.fn(async (url: string, init?: RequestInit) => {
  const u = String(url);
  pedidos.push({ url: u, metodo: init?.method ?? "GET", corpo: init?.body ? JSON.parse(String(init.body)) : null });
  if (!online) throw new TypeError("Failed to fetch");
  if (u.startsWith("/api/tecnico/atividades/aA")) return json(retrato(noServidor));
  if (u.startsWith("/api/ordens/osA/reabrir") && (init?.method ?? "GET") === "GET") return json({ os: { id: "osA", numero: "OS-4479", status: "CONCLUIDA" }, atividade: { id: "aA", titulo: "Higienização" }, concluidas: [{ id: "aA", titulo: "Higienização", concluidaEm: CONCLUIDA.concluidaEm }], impedimentos: [] });
  if (u === "/api/ordens/osA/reabrir") { noServidor = { status: "EM_ANDAMENTO" }; return json({ ok: true, status: "EM_ANDAMENTO", descartados: [], atividade: { id: "aA" } }); }
  throw new TypeError("Failed to fetch");
});
let root: Root | null = null; let caixa: HTMLDivElement | null = null; let banco: BancoTecnico; let motor: MotorSync;
beforeAll(async () => { await Promise.all([import("@/components/tecnico/contexto"), import("@/components/tecnico/execucao"), import("@/components/providers/permissoes-provider")]); }, 120_000);
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(AGORA);
  (globalThis as any).indexedDB = new IDBFactory();
  sessionStorage.clear(); localStorage.clear();
  localStorage.setItem("frivo:visualizada:aA", "1");
  online = false; noServidor = CONCLUIDA; pedidos.length = 0;
  vi.stubGlobal("fetch", fetchApp);
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => online });
  (Element.prototype as any).scrollIntoView = function () {};
  banco = await BancoTecnico.abrir("uT");
  motor = new MotorSync(banco, { fetch: fetchApp as unknown as typeof fetch, online: () => online, agora: () => Date.now() });
  vi.spyOn(await import("@/components/ui/avisos"), "toast").mockImplementation(() => {});
});
afterEach(() => { if (root) act(() => root!.unmount()); caixa?.remove(); document.body.innerHTML = ""; root = null; caixa = null; banco.fechar(); vi.unstubAllGlobals(); vi.useRealTimers(); vi.restoreAllMocks(); });

const esperar = async (k = 8) => { for (let i = 0; i < k; i++) await act(async () => { await new Promise((res) => setTimeout(res, 5)); }); };
async function esperarAte(cond: () => boolean, msg = "condição") { for (let i = 0; i < 150; i++) { if (cond()) return; await esperar(1); } throw new Error(`não aconteceu: ${msg} — ${texto().slice(0, 800)}`); }
const $ = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector(sel) as T | null;
const texto = (el: Element | null = document.body) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const USUARIO = { id: "uT", nome: "Técnico", email: "t@x.com", empresaNome: "Empresa", podeGravar: true };
const COM_REABRIR: Permissoes = { ordens: { visualizar: true, editar: true, concluir: true, reabrir: true } };
const SEM_REABRIR: Permissoes = { ordens: { visualizar: true, editar: true, concluir: true } };

async function abrirOs(r: RetratoAtividade, permissoes: Permissoes = SEM_REABRIR, extra: Record<string, unknown> = {}) {
  await banco.guardarRetrato(r, Date.now());
  const { ProvedorTecnico, useVista } = await import("@/components/tecnico/contexto");
  const { VistaOs } = await import("@/components/tecnico/execucao");
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  function Vistas() { const v = useVista(); return v?.ver === "os" ? createElement(VistaOs, { key: v.a, atividadeId: v.a, equipamentoId: v.e, fim: v.fim }) : null; }
  window.history.replaceState(null, "", "/tecnico?ver=os&a=aA");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => {
    root!.render(createElement(PermissoesProvider, { role: "TECNICO", permissoes,
      children: createElement(ProvedorTecnico, { usuario: { ...USUARIO, ...extra }, config: CONFIG_APP_PADRAO, motorPronto: motor, children: createElement(Vistas) }) }));
  });
  await esperarAte(() => $("[data-vista]")?.getAttribute("data-vista") === "os", "OS aberta");
  await esperar();
}

describe("G12: a atividade concluída no app", () => {
  it("texto do topo: no dia, 'Concluída às 15:47'; em outro dia, com a data; sem a hora, só 'Concluída'", () => {
    expect(textoConcluidaEm(`${HOJE}T18:47:00.000Z`, AGORA)).toBe("Concluída às 15:47");
    expect(textoConcluidaEm("2026-12-18T18:47:00.000Z", AGORA)).toBe("Concluída em 18/12 às 15:47");
    expect(textoConcluidaEm(null, AGORA)).toBe("Concluída");
    expect(textoConcluidaEm("x", AGORA)).toBe("Concluída");
  });

  it("concluída no servidor: no topo 'Concluída às 15:47' e o resumo; só leitura, sem a faixa repetida", async () => {
    await abrirOs(retrato(CONCLUIDA));
    const bloco = $("[data-atividade-concluida]")!;
    expect(bloco).toBeTruthy();
    expect(texto($("[data-concluida-em]"))).toBe("Concluída às 15:47");
    expect($("[data-resumo-concluida]")!.textContent).toBe(RESUMO.replace(/\.(?=\n)/g, "")); // recolhido: sem o ponto no fim da linha cortada
    // logo abaixo do topo da OS
    expect($("[data-topo-os]")!.nextElementSibling).toBe(bloco);
    expect($("[data-somente-leitura-faixa]")).toBeNull();
    // só leitura: nada para gravar na OS
    expect($("[data-adicionar-equipamento]")).toBeNull();
    expect($("[data-concluir-atividade]")).toBeNull();
    expect(document.body.querySelector("[data-novo-adicional]")).toBeNull();
    // sem a permissão de reabrir: sem o botão
    expect($("[data-reabrir-no-app]")).toBeNull();
  });

  it("concluída neste celular, sem sinal: o 'concluir' da fila já mostra a hora do término e o resumo, '· A enviar' e sem Reabrir", async () => {
    await banco.guardarRetrato(retrato({ status: "EM_ANDAMENTO" }), Date.now());
    await motor.registrar([{ tipo: "concluir", atividadeId: "aA", dados: { resumo: "Limpeza feita nos dois aparelhos.", terminoEm: new Date(br(`${HOJE} 15:47`)).toISOString() } } as any]);
    await abrirOs(retrato({ status: "EM_ANDAMENTO" }), COM_REABRIR);
    expect(texto($("[data-concluida-em]"))).toBe("Concluída às 15:47 · A enviar");
    expect(texto($("[data-resumo-concluida]"))).toBe("Limpeza feita nos dois aparelhos.");
    expect($("[data-reabrir-no-app]")).toBeNull();
    expect($("[data-somente-leitura-faixa]")).toBeNull();
    expect($("[data-adicionar-equipamento]")).toBeNull();
  });

  it("quem também é do escritório cobra a OS daqui; o técnico não, e a conclusão ainda no aparelho também não", async () => {
    await abrirOs(retrato(CONCLUIDA), SEM_REABRIR, { escritorio: { cobrar: true, ficha: null } });
    expect($("[data-cobrar-no-app]")!.getAttribute("href")).toBe("/ordens/osA?aba=cobranca");
    expect(texto($("[data-cobrar-no-app]"))).toBe("Cobrar a OS");
    for (const escritorio of [null, { cobrar: false, ficha: null }]) {
      act(() => root!.unmount()); caixa!.remove();
      await abrirOs(retrato(CONCLUIDA), SEM_REABRIR, { escritorio });
      expect($("[data-cobrar-no-app]")).toBeNull();
    }
  });

  it("sem término informado, vale a hora do toque de concluir", async () => {
    vi.setSystemTime(br(`${HOJE} 15:52`));
    await banco.guardarRetrato(retrato({ status: "EM_ANDAMENTO" }), Date.now());
    await motor.registrar([{ tipo: "concluir", atividadeId: "aA", dados: { resumo: RESUMO } } as any]);
    vi.setSystemTime(AGORA);
    await abrirOs(retrato({ status: "EM_ANDAMENTO" }));
    expect(texto($("[data-concluida-em]"))).toBe("Concluída às 15:52 · A enviar");
  });

  it("resumo longo (conclusão antiga, com a lista): recolhido, com 'Ver tudo' e 'Recolher'", async () => {
    const longo = Array.from({ length: 12 }, (_, i) => `Sala ${i + 1}: Split · Elgin. Normal.`).join("\n");
    await abrirOs(retrato({ ...CONCLUIDA, resumo: longo }));
    expect($("[data-resumo-concluida]")!.className).toContain("line-clamp-2");
    const ver = $("[data-ver-tudo-concluida]")!;
    expect(texto(ver)).toBe("Ver tudo");
    await clicar(ver);
    expect($("[data-resumo-concluida]")!.className).not.toContain("line-clamp-2");
    expect(texto($("[data-ver-tudo-concluida]"))).toBe("Recolher");
  });

  it("retrato antigo (sem a hora nem o resumo): só 'Concluída'", async () => {
    await abrirOs(retrato({ status: "CONCLUIDA" }));
    expect(texto($("[data-concluida-em]"))).toBe("Concluída");
    expect($("[data-resumo-concluida]")).toBeNull();
  });

  it("com 'Reabrir OS': o Reabrir do escritório (motivo); reaberta, o app baixa a OS de novo e ela volta a ser editável", async () => {
    online = true;
    await abrirOs(retrato(CONCLUIDA), COM_REABRIR);
    await clicar($("[data-reabrir-no-app]"));
    await esperarAte(() => !!$("[data-motivo-reabrir]"), "janela do Reabrir");
    expect(pedidos.some((p) => p.url === "/api/ordens/osA/reabrir?atividadeId=aA" && p.metodo === "GET")).toBe(true);
    const motivo = $<HTMLTextAreaElement>("[data-motivo-reabrir]")!;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(motivo, "Concluída por engano, faltou a sala 06"); motivo.dispatchEvent(new Event("input", { bubbles: true })); });
    await clicar($("[data-confirmar-reabrir]"));
    await esperarAte(() => !$("[data-atividade-concluida]"), "reaberta");
    expect(pedidos.find((p) => p.url === "/api/ordens/osA/reabrir" && p.metodo === "POST")?.corpo).toEqual({ motivo: "Concluída por engano, faltou a sala 06", atividadeId: "aA" });
    await esperarAte(() => !!$("[data-adicionar-equipamento]"), "editável de novo");
  });
});
