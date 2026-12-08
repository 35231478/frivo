// @vitest-environment happy-dom
/**
 * P-13 (varredura g1-15): a Agenda do app com "Ver mais 14 dias" e "Dias anteriores" no fim da lista — as telas num DOM
 * de verdade (happy-dom), com o banco do aparelho de verdade (fake-indexeddb) e o motor real contra um "servidor"
 * simulado que responde pelo período pedido (`desde`, `dias`).
 *  - "Ver mais 14 dias" pede o trecho seguinte, junta os dias na lista e o cabeçalho conta "28 dias"; some no horizonte;
 *  - "Dias anteriores" traz os 7 dias de antes, do mais recente para trás, no mesmo desenho (sem "Cheguei");
 *  - sem sinal: o que já desceu abre do aparelho; o que nunca desceu mostra o aviso de sempre de sem sinal;
 *  - os limites do período (lib/tecnico/agenda) e a junção dos dias.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MotorSync } from "@/lib/tecnico/offline/motor";
import { chaveDiaBR, inicioHojeBR } from "@/lib/fuso";
import {
  AGENDA_HORIZONTE, DESDES_FRENTE, chaveDoTrecho, diasAnteriores, diasDaAgenda, juntarDiasAgenda, periodoDaAgenda, proximoDesde, urlDoTrecho,
} from "@/lib/tecnico/agenda";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

// Meio-dia em Brasília: os dias do teste ("hoje", "ontem") não viram no meio da rodada
vi.hoisted(() => {
  const noBrasil = new Date(Date.now() - 3 * 3_600_000);
  vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true });
  vi.setSystemTime(new Date(Date.UTC(noBrasil.getUTCFullYear(), noBrasil.getUTCMonth(), noBrasil.getUTCDate(), 15)));
});

vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));

/* ───────── dados ───────── */
/** A chave do dia `k` dias a partir de hoje (Brasília) */
const dia = (k: number) => chaveDiaBR(inicioHojeBR(new Date(), k));
const cartao = (atividadeId: string, k: number, status = "AGENDADA") => ({
  atividadeId, osId: `os-${atividadeId}`, osNumero: `OS-${atividadeId}`, titulo: "Preventiva", tipoOs: { nome: "Preventiva", cor: "#0EA5E9" }, status, prioridade: "NORMAL",
  dataAgendada: new Date(inicioHojeBR(new Date(), k).getTime() + 11 * 3_600_000).toISOString(), dia: dia(k), hora: "08:00", duracaoMin: 60,
  cliente: `Cliente ${atividadeId}`, telefone: null, unidade: "Matriz", endereco: "Av. Paulista, 1000 — São Paulo/SP", rota: null, descricao: "Preventiva mensal",
  equipamentos: 1, atendidos: 0, adicionais: 0, iniciadaEm: null, pausa: null, obra: null, prazo: null, orientacao: "", chamado: false, criadoPor: null, origem: "ESCRITORIO",
  local: { chave: "u1", nome: "Matriz" }, localSemPosicao: false,
});
const TECNICO = { id: "t1", nome: "João Silva" };
/** As OS do "servidor", pelo dia (deslocamento a partir de hoje) */
let osPorDia: Record<number, string[]> = {};
const grupos = (desde: number, n: number) => {
  const dias: { dia: string; atividades: ReturnType<typeof cartao>[] }[] = [];
  for (let k = desde; k < desde + n; k++) if (osPorDia[k]?.length) dias.push({ dia: dia(k), atividades: osPorDia[k].map((id) => cartao(id, k, k < 0 ? "CONCLUIDA" : "AGENDADA")) });
  return dias;
};

/* ───────── servidor simulado + aparelho ───────── */
let online = true;
const pedidos: string[] = [];
const fetchFalso = vi.fn(async (url: string) => {
  if (!online) throw new TypeError("Failed to fetch");
  const json = (c: unknown, status = 200) => new Response(JSON.stringify(c), { status, headers: { "content-type": "application/json" } });
  if (url.startsWith("/api/tecnico/agenda")) {
    pedidos.push(url);
    const { desde, dias } = periodoDaAgenda(new URL(url, "http://x").searchParams);
    return json({ tecnico: TECNICO, periodo: { desde, dias, de: dia(desde), ate: dia(desde + dias - 1) }, anteriores: [], dias: grupos(desde, dias) });
  }
  return json({}, 404);
});

let root: Root;
let caixa: HTMLDivElement;
let banco: BancoTecnico;
let motor: MotorSync;

beforeAll(async () => {
  await Promise.all([import("@/components/tecnico/contexto"), import("@/components/tecnico/meu-dia")]);
}, 120_000);

beforeEach(async () => {
  (globalThis as any).indexedDB = new IDBFactory();
  online = true; pedidos.length = 0; fetchFalso.mockClear();
  osPorDia = { 0: ["aHoje"], 3: ["aD3"], 15: ["aD15"], 30: ["aD30"], [-1]: ["aOntem"], [-3]: ["aMenos3a", "aMenos3b"], [-9]: ["aVelha"] };
  window.localStorage.clear();
  banco = await BancoTecnico.abrir("uT");
  motor = new MotorSync(banco, { fetch: fetchFalso as unknown as typeof fetch, online: () => online });
  window.history.replaceState(null, "", "/tecnico");
});
afterEach(() => {
  desmontar();
  banco.fechar();
});
function desmontar() {
  if (root) act(() => root.unmount());
  caixa?.remove();
  root = undefined as unknown as Root; caixa = undefined as unknown as HTMLDivElement;
}

const USUARIO = { id: "uT", nome: "João Silva", email: "joao@clima.com", empresaNome: "Clima Total", podeGravar: true };
async function abrirAgenda() {
  const { ProvedorTecnico } = await import("@/components/tecnico/contexto");
  const { Agenda } = await import("@/components/tecnico/meu-dia");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root.render(createElement(ProvedorTecnico, { usuario: USUARIO, motorPronto: motor, children: createElement(Agenda) })); });
  await esperarAte(() => !caixa.querySelector("[data-carregando]"), "agenda carregada");
}
const esperar = async (n = 8) => { for (let i = 0; i < n; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
async function esperarAte(cond: () => boolean, msg = "condição") {
  for (let i = 0; i < 80; i++) { if (cond()) return; await esperar(1); }
  throw new Error(`não aconteceu: ${msg}`);
}
const $ = <T extends Element = HTMLElement>(sel: string) => caixa.querySelector(sel) as T | null;
const $$ = (sel: string) => [...caixa.querySelectorAll(sel)] as HTMLElement[];
const clicar = async (el: Element | null) => { expect(el).not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const diasNaTela = () => $$("[data-dia-agenda]").map((h) => h.getAttribute("data-dia-agenda"));
const cartoesEm = (sel: string) => [...(caixa.querySelector(sel)?.querySelectorAll("[data-cartao]") ?? [])].map((c) => c.getAttribute("data-cartao"));

/* ═════════════════════════ regras puras ═════════════════════════ */
describe("P-13: o período da Agenda (limites no servidor) e os trechos do aparelho", () => {
  const p = (q: string) => periodoDaAgenda(new URLSearchParams(q));

  it("sem parâmetros, a lista de sempre: hoje e 14 dias", () => {
    expect(p("")).toEqual({ desde: 0, dias: 14 });
    expect(p("dias=3")).toEqual({ desde: 0, dias: 3 });
    // o que já valia antes: zero ou inválido = 14; acima de 31 = 31; negativo = 1
    expect(p("dias=0")).toEqual({ desde: 0, dias: 14 });
    expect(p("dias=abc")).toEqual({ desde: 0, dias: 14 });
    expect(p("dias=40")).toEqual({ desde: 0, dias: 31 });
    expect(p("dias=-5")).toEqual({ desde: 0, dias: 1 });
  });

  it("os trechos pedidos pelo app passam como vieram", () => {
    expect(p("desde=14&dias=14")).toEqual({ desde: 14, dias: 14 });
    expect(p("desde=70&dias=14")).toEqual({ desde: 70, dias: 14 });
    expect(p("desde=-7&dias=7")).toEqual({ desde: -7, dias: 7 });
  });

  it("nunca um período sem fim: até 7 dias antes, até 12 semanas para a frente e 31 dias por pedido", () => {
    expect(p("desde=-400&dias=7")).toEqual({ desde: -7, dias: 7 });
    expect(p("desde=5000&dias=14")).toEqual({ desde: 83, dias: 1 });
    expect(p("desde=80&dias=31")).toEqual({ desde: 80, dias: 4 });
    expect(p("desde=0&dias=99999")).toEqual({ desde: 0, dias: 31 });
    expect(p("desde=-7&dias=99999")).toEqual({ desde: -7, dias: 31 });
    expect(p("desde=1.9&dias=2.7")).toEqual({ desde: 1, dias: 2 });
    expect(p("desde=&dias=")).toEqual({ desde: 0, dias: 14 });
    expect(AGENDA_HORIZONTE).toBe(84);
    // para qualquer pedido, o fim nunca passa do horizonte e o começo nunca antes dos 7 dias
    for (const desde of [-1000, -8, -7, -1, 0, 13, 14, 83, 84, 1000]) for (const dias of [-1, 0, 1, 14, 31, 32, 1000]) {
      const r = p(`desde=${desde}&dias=${dias}`);
      expect(r.desde).toBeGreaterThanOrEqual(-7);
      expect(r.desde + r.dias).toBeLessThanOrEqual(AGENDA_HORIZONTE);
      expect(r.dias).toBeGreaterThanOrEqual(1);
      expect(r.dias).toBeLessThanOrEqual(31);
    }
  });

  it("os trechos: 14, 28 … 70 para a frente; a chave e a URL de cada um; o cabeçalho conta os dias", () => {
    expect(DESDES_FRENTE).toEqual([14, 28, 42, 56, 70]);
    expect([0, 1, 4, 5].map(proximoDesde)).toEqual([14, 28, 70, null]);
    expect(chaveDoTrecho({ tipo: "frente", desde: 28 })).toBe("agenda:+28");
    expect(chaveDoTrecho({ tipo: "antes" })).toBe("agenda:-7");
    expect(urlDoTrecho({ tipo: "frente", desde: 28 })).toBe("/api/tecnico/agenda?desde=28&dias=14");
    expect(urlDoTrecho({ tipo: "antes" })).toBe("/api/tecnico/agenda?desde=-7&dias=7");
    expect([0, 1, 5].map(diasDaAgenda)).toEqual([14, 28, 84]);
  });

  it("juntar os dias: em ordem, sem repetir o dia (vale o da lista de 14); os anteriores só antes de hoje, de ontem para trás", () => {
    const g = (d: string, ids: string[]) => ({ dia: d, atividades: ids });
    expect(juntarDiasAgenda([g("2026-12-08", ["a"]), g("2026-12-21", ["b"])], [[g("2026-12-21", ["velho"]), g("2026-12-23", ["c"])], [g("2027-01-05", ["d"])]]))
      .toEqual([g("2026-12-08", ["a"]), g("2026-12-21", ["b"]), g("2026-12-23", ["c"]), g("2027-01-05", ["d"])]);
    expect(diasAnteriores([g("2026-12-01", ["x"]), g("2026-12-07", ["y"]), g("2026-12-08", ["hoje"]), g("2026-12-04", ["z"])], "2026-12-08").map((x) => x.dia))
      .toEqual(["2026-12-07", "2026-12-04", "2026-12-01"]);
  });
});

/* ═════════════════════════ a tela ═════════════════════════ */
describe("P-13: Agenda com 'Ver mais 14 dias' e 'Dias anteriores'", () => {
  it("abre como antes (14 dias, um pedido só) e, no fim, os dois botões numa caixa", async () => {
    await abrirAgenda();
    expect(pedidos).toEqual(["/api/tecnico/agenda?dias=14"]);
    expect($("[data-periodo-agenda]")!.textContent).toBe("14 dias");
    expect(diasNaTela()).toEqual([dia(0), dia(3)]);
    const caixaMais = $("[data-agenda-mais]")!;
    expect([...caixaMais.querySelectorAll("button")].map((b) => b.textContent!.trim())).toEqual(["Ver mais 14 dias", "Dias anteriores"]);
    // a caixa fica no fim da lista (depois do último dia)
    const ultimoDia = $$("[data-grupo-dia]").pop()!;
    expect(ultimoDia.compareDocumentPosition(caixaMais) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    for (const b of caixaMais.querySelectorAll("button")) expect(b.className).toContain("touch-target");
  });

  it("'Ver mais 14 dias' estende a lista para a frente, até 12 semanas (o botão some no fim)", async () => {
    await abrirAgenda();
    await clicar($("[data-ver-mais-dias]"));
    expect(pedidos.at(-1)).toBe("/api/tecnico/agenda?desde=14&dias=14");
    expect($("[data-periodo-agenda]")!.textContent).toBe("28 dias");
    expect(diasNaTela()).toEqual([dia(0), dia(3), dia(15)]);
    expect(cartoesEm(`[data-grupo-dia="${dia(15)}"]`)).toEqual(["aD15"]);
    await clicar($("[data-ver-mais-dias]"));
    expect(pedidos.at(-1)).toBe("/api/tecnico/agenda?desde=28&dias=14");
    expect(diasNaTela()).toEqual([dia(0), dia(3), dia(15), dia(30)]);
    // trecho sem OS: diz o período (o toque não parece "não ter feito nada")
    await clicar($("[data-ver-mais-dias]"));
    expect(pedidos.at(-1)).toBe("/api/tecnico/agenda?desde=42&dias=14");
    const de = new Date(`${dia(42)}T12:00:00Z`), ate = new Date(`${dia(55)}T12:00:00Z`);
    const curta = (d: Date) => `${d.getUTCDate()} ${["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"][d.getUTCMonth()]}`;
    expect($("[data-mais-vazio]")!.textContent).toBe(`Nenhuma OS de ${curta(de)} a ${curta(ate)}`);
    await clicar($("[data-ver-mais-dias]"));
    await clicar($("[data-ver-mais-dias]"));
    expect(pedidos.at(-1)).toBe("/api/tecnico/agenda?desde=70&dias=14");
    expect($("[data-periodo-agenda]")!.textContent).toBe("84 dias");
    // no horizonte, só "Dias anteriores" fica na caixa
    expect($("[data-ver-mais-dias]")).toBeNull();
    expect($("[data-ver-dias-anteriores]")).not.toBeNull();
  });

  it("'Dias anteriores': os 7 dias de antes, de ontem para trás, no mesmo desenho e sem 'Cheguei'; o botão some", async () => {
    await abrirAgenda();
    await clicar($("[data-ver-dias-anteriores]"));
    expect(pedidos.at(-1)).toBe("/api/tecnico/agenda?desde=-7&dias=7");
    const secao = $("[data-agenda-dias-anteriores]")!;
    expect(secao.querySelector("h2")!.textContent).toBe("Dias anteriores");
    const dias = [...secao.querySelectorAll("[data-dia-agenda]")].map((h) => h.getAttribute("data-dia-agenda"));
    // o de 9 dias atrás fica fora (só os 7 de antes)
    expect(dias).toEqual([dia(-1), dia(-3)]);
    const ontem = secao.querySelector(`[data-dia-agenda="${dia(-1)}"]`)!;
    expect(ontem.textContent!.startsWith("Ontem")).toBe(true);
    expect(secao.querySelector(`[data-dia-agenda="${dia(-3)}"] [data-contador-dia]`)!.textContent).toBe("2 OS");
    expect(cartoesEm("[data-agenda-dias-anteriores]")).toEqual(["aOntem", "aMenos3a", "aMenos3b"]);
    // a mesma linha da Agenda, sem a "próxima" (nem "Cheguei") e sem "O que levar"
    expect(secao.querySelector("[data-cheguei]")).toBeNull();
    expect(secao.querySelector("[data-proxima]")).toBeNull();
    expect(secao.querySelector("[data-abrir-o-que-levar]")).toBeNull();
    // fica depois da caixa (no fim da lista) e o botão sai; o "Ver mais" continua
    expect($("[data-ver-dias-anteriores]")).toBeNull();
    expect($("[data-ver-mais-dias]")).not.toBeNull();
    expect($("[data-agenda-mais]")!.compareDocumentPosition(secao) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // os dias da lista de 14 não mudam
    expect(diasNaTela().slice(0, 2)).toEqual([dia(0), dia(3)]);
  });

  it("sem OS nos 7 dias de antes: 'Nenhuma OS nos 7 dias anteriores'", async () => {
    osPorDia = { 0: ["aHoje"] };
    await abrirAgenda();
    await clicar($("[data-ver-dias-anteriores]"));
    expect($("[data-anteriores-vazio]")!.textContent).toBe("Nenhuma OS nos 7 dias anteriores");
  });

  it("sem sinal e nada guardado: 'Ver mais' e 'Dias anteriores' mostram o aviso de sempre; com sinal, 'Tentar de novo' traz", async () => {
    await abrirAgenda();
    online = false;
    await clicar($("[data-ver-mais-dias]"));
    expect($("[data-sem-dados]")!.getAttribute("data-sem-dados")).toBe("sem-sinal");
    expect($("[data-sem-dados]")!.textContent).toContain("Sem sinal e nada guardado ainda");
    expect($("[data-sem-dados]")!.textContent).toContain("Abra o app com internet uma vez para baixar mais 14 dias.");
    expect($("[data-periodo-agenda]")!.textContent).toBe("14 dias");
    await clicar($("[data-ver-dias-anteriores]"));
    expect($("[data-sem-dados]")!.textContent).toContain("Abra o app com internet uma vez para baixar os dias anteriores.");
    expect($("[data-agenda-dias-anteriores]")).toBeNull();
    // a lista que já estava na tela continua
    expect(diasNaTela()).toEqual([dia(0), dia(3)]);
    online = true;
    await clicar($("[data-sem-dados] button"));
    await esperarAte(() => !!$("[data-agenda-dias-anteriores]"), "dias anteriores depois do sinal");
    expect($("[data-sem-dados]")).toBeNull();
  });

  it("o que já desceu abre sem sinal (do aparelho, com a hora); o que nunca desceu, o aviso", async () => {
    await abrirAgenda();
    await clicar($("[data-ver-mais-dias]"));
    await clicar($("[data-ver-dias-anteriores]"));
    expect(await banco.ler("agenda:+14")).not.toBeNull();
    expect(await banco.ler("agenda:-7")).not.toBeNull();
    desmontar();
    // sem sinal, a Agenda abre de novo (nos 14 dias, do aparelho)
    online = false;
    await abrirAgenda();
    expect($("[data-origem='aparelho']")).not.toBeNull();
    expect(diasNaTela()).toEqual([dia(0), dia(3)]);
    await clicar($("[data-ver-mais-dias]"));
    expect(diasNaTela()).toEqual([dia(0), dia(3), dia(15)]);
    expect($("[data-origem-mais]")!.textContent).toMatch(/^Guardado no aparelho, atualizado às \d{2}:\d{2}$/);
    expect($("[data-sem-dados]")).toBeNull();
    await clicar($("[data-ver-dias-anteriores]"));
    expect(cartoesEm("[data-agenda-dias-anteriores]")).toEqual(["aOntem", "aMenos3a", "aMenos3b"]);
    expect($("[data-origem-anteriores]")!.textContent).toMatch(/^Guardado no aparelho, atualizado às \d{2}:\d{2}$/);
    // o trecho seguinte (28) nunca desceu: o aviso de sem sinal
    await clicar($("[data-ver-mais-dias]"));
    expect($("[data-sem-dados]")!.getAttribute("data-sem-dados")).toBe("sem-sinal");
    expect($("[data-periodo-agenda]")!.textContent).toBe("28 dias");
  });

  it("'Atualizar' atualiza também os trechos já abertos (a OS nova aparece neles)", async () => {
    await abrirAgenda();
    await clicar($("[data-ver-mais-dias]"));
    await clicar($("[data-ver-dias-anteriores]"));
    osPorDia[16] = ["aNova16"];
    osPorDia[-2] = ["aNovaMenos2"];
    pedidos.length = 0;
    await clicar([...caixa.querySelectorAll("header button")].find((b) => b.textContent!.includes("Atualizar"))!);
    await esperarAte(() => pedidos.length === 3, "três pedidos");
    expect([...pedidos].sort()).toEqual(["/api/tecnico/agenda?desde=-7&dias=7", "/api/tecnico/agenda?desde=14&dias=14", "/api/tecnico/agenda?dias=14"]);
    await esperarAte(() => diasNaTela().includes(dia(16)), "o dia novo do trecho");
    expect(cartoesEm("[data-agenda-dias-anteriores]")).toEqual(["aOntem", "aNovaMenos2", "aMenos3a", "aMenos3b"]);
  });
});
