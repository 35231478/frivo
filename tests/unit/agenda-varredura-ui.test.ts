// @vitest-environment happy-dom
/**
 * VARREDURA OPERACIONAL, grupo 5: a Agenda (rota /calendario).
 *
 *  - CAL-02: a página não manda todos os clientes ao navegador; os filtros usam os das OS do período. As leituras da página saem numa rodada só.
 *  - CAL-03: Nova OS e Aceitar usam os tipos de OS que a página já leu (sem /api/tipos-os).
 *  - CAL-04: o número da OS sem "OS #" na frente.
 *  - CAL-05: o modal do dia é o Modal comum (role="dialog", Esc).
 *  - CAL-08: um texto só para abrir a Nova OS ("Nova OS neste dia").
 *  - OP M12 (18/12, Edione): uma tela só de Nova OS. O "+ no dia" abre a Nova OS completa (/ordens/nova) com o dia
 *    e a hora padrão da agenda em "Agendar para"; o modal curto da Agenda saiu (CAL-06 e CAL-07 iam com ele).
 *  - CAL-10: o selo "responsável" é neutro (o amarelo é de atenção).
 *  - CAL-12 e CAL-13: textos curtos na gaveta da OS e no cartão do WhatsApp.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: () => {}, back: () => {} }),
  usePathname: () => "/calendario", useSearchParams: () => new URLSearchParams(),
}));

const fonte = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

let root: Root, caixa: HTMLDivElement;
let respostas: Record<string, { status: number; corpo: unknown }>;
const chamadas: { url: string; metodo: string }[] = [];

const esperar = () => act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); });
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const $ = <T extends Element = HTMLElement>(sel: string, dentro: ParentNode = document) => dentro.querySelector(sel) as T | null;
const $$ = (sel: string, dentro: ParentNode = document) => [...dentro.querySelectorAll(sel)] as HTMLElement[];
const clicar = async (el: Element | null | undefined) => { expect(el, "elemento a clicar").toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const botao = (t: string | RegExp, dentro: ParentNode = document) =>
  [...dentro.querySelectorAll("button")].filter((b) => (typeof t === "string" ? txt(b) === t : t.test(txt(b)))).at(-1) ?? null;
const esc = async () => { await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); }); await esperar(); };

async function montar(el: ReactElement) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const { Avisos } = await import("@/components/ui/avisos");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => {
    root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: [createElement(Avisos, { key: "avisos" }), createElement("div", { key: "tela" }, el)] }));
  });
  await esperar();
}

beforeAll(async () => {
  await import("@/components/ui/avisos");
  await import("@/components/providers/permissoes-provider");
  await import("@/components/calendario/calendario-grid");
}, 180_000);

beforeEach(() => {
  chamadas.length = 0; nav.refresh.mockClear(); nav.push.mockClear();
  respostas = {
    "GET /api/clientes": { status: 200, corpo: [{ id: "c1", nome: "Hospital Santa Clara", nomeFantasia: null }, { id: "c9", nome: "Clínica Fora do Período", nomeFantasia: "Clínica Nove" }] },
  };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    chamadas.push({ url, metodo });
    const r = respostas[`${metodo} ${url}`] ?? respostas[`${metodo} ${url.split("?")[0]}`] ?? { status: 200, corpo: [] };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const CELULAS = Array.from({ length: 7 }, (_, i) => ({ dateKey: `2026-11-${15 + i}`, dayNum: 15 + i, inMonth: true, isToday: false, rowIndex: 0 }));
const OPCOES = {
  clientes: [{ value: "c1", label: "Hospital Santa Clara" }],
  tiposOs: [{ value: "tp1", label: "Preventiva" }],
  tecnicos: [{ value: "t1", label: "João Silva" }],
  tiposCadastro: [{ id: "tp1", nome: "Preventiva", ativo: true, descricao: null, cor: null }],
};
const CARD = (n: number) => ({
  chave: `os${n}:2026-11-17`, id: `os${n}`, numero: `OS-10${n}`, origem: "MANUAL", atividadeId: `a${n}`, clienteId: "c1",
  tecnicoId: "t1", tipoOsId: "tp1", clienteCurto: `Cliente ${n}`, clienteCompleto: `Cliente ${n} Ltda`, unidadeId: null,
  unidade: "Matriz", tipoOs: "Preventiva", hora: `0${n}:00`, dataFmt: "17/11/2026", tecnicoNome: "João Silva",
  tecnicoAvatar: null, equipeNome: "Alfa", membros: [{ nome: "Maria", avatar: null }], status: "AGENDADA", prioridade: "NORMAL", atrasada: false,
});
/** Duas semanas: visão de mês (3 cartões por dia; o resto no "+N mais") */
const CELULAS_MES = Array.from({ length: 14 }, (_, i) => ({ dateKey: `2026-11-${String(15 + i).padStart(2, "0")}`, dayNum: 15 + i, inMonth: true, isToday: false, rowIndex: i < 7 ? 0 : 1 }));
async function abrirAgenda(eventosPorDia: Record<string, unknown[]> = {}, celulas = CELULAS) {
  const { CalendarioGrid } = await import("@/components/calendario/calendario-grid");
  await montar(createElement(CalendarioGrid, { celulas, eventosPorDia, opcoes: OPCOES } as any));
}

describe("CAL-02 e CAL-03: o que a página lê e manda", () => {
  const pagina = fonte("app/(dashboard)/calendario/page.tsx");
  it("sem a lista inteira de clientes: só os das OS do período e o do filtro; uma rodada de leituras", () => {
    expect(pagina).not.toMatch(/prisma\.cliente\.findMany\(\{\s*where:\s*\{\s*empresaId,\s*ativo/);
    expect(pagina).toMatch(/clienteFiltro \? prisma\.cliente\.findMany\(\{ where: \{ empresaId, id: clienteFiltro \}/);
    expect(pagina).toMatch(/const \[ordens, tecnicos, tiposOs, filtradosFora, solicitacoesPendentes, whatsappAbertas, equipes\] = await Promise\.all\(\[/);
    expect(pagina).toContain("tiposCadastro: tiposOs.map(");
    expect(pagina).toMatch(/<SolicitacoesGaveta [^>]*tiposOs=\{/);
  });

  it("Nova OS e Aceitar não buscam /api/tipos-os", () => {
    expect(fonte("components/calendario/calendario-grid.tsx")).not.toContain("/api/tipos-os");
    expect(fonte("components/calendario/aceitar-na-gaveta.tsx")).not.toContain("/api/tipos-os");
  });
});

describe("CAL-04, 05, 08, 10 e OP M12: modais e textos", () => {
  it("o modal do dia é o Modal comum: role=dialog, título do dia, Esc fecha, e o botão diz \"Nova OS neste dia\"", async () => {
    // Tela baixa: a grade fica na altura padrão (3 cartões por dia) e o 4º vai para o "+N mais".
    // Numa tela alta a grade cresce e mostra mais cartões (calendario-filtros-sem-recarga).
    const alturaAntes = window.innerHeight;
    Object.defineProperty(window, "innerHeight", { value: 0, configurable: true, writable: true });
    try {
      await abrirAgenda({ "2026-11-17": [CARD(1), CARD(2), CARD(3), CARD(4)] }, CELULAS_MES);
      await clicar($("[data-ver-mais-dia]"));
      const dialogo = $('[role="dialog"]')!;
      expect(dialogo.hasAttribute("data-modal")).toBe(true);
      expect(txt($("h3", dialogo))).toBe("Terça-feira, 17 de Novembro de 2026");
      expect(txt($("[data-total-dia]"))).toBe("4 ordens de serviço");
      expect(txt($("[data-criar-no-dia]", dialogo))).toBe("Nova OS neste dia");
      await esc();
      expect($('[role="dialog"]')).toBeNull();
    } finally {
      Object.defineProperty(window, "innerHeight", { value: alturaAntes, configurable: true, writable: true });
    }
  });

  it("um texto só para abrir: o + do dia e o botão do modal dizem \"Nova OS neste dia\"", async () => {
    await abrirAgenda();
    const mais = $$("[data-criar-no-dia]");
    expect(mais.length).toBeGreaterThan(0);
    expect(new Set(mais.map((b) => b.getAttribute("aria-label")))).toEqual(new Set(["Nova OS neste dia"]));
    const g = fonte("components/calendario/calendario-grid.tsx");
    expect(g).not.toMatch(/Criar OS neste dia|"Criar OS"|Criar e abrir/);
  });

  it("OP M12: o + do dia abre a Nova OS completa com o dia e a hora padrão em \"Agendar para\"", async () => {
    await abrirAgenda();
    await clicar($('[data-dia="2026-11-17"]'));
    expect($('[role="dialog"]'), "sem modal curto na Agenda").toBeNull();
    expect(nav.push).toHaveBeenCalledTimes(1);
    const url = new URL(String(nav.push.mock.calls[0][0]), "http://x");
    expect(url.pathname).toBe("/ordens/nova");
    const { paraLocalBR } = await import("@/lib/fuso");
    const { HORA_PADRAO_AGENDA_FABRICA } = await import("@/lib/calendario/hora-padrao");
    expect(paraLocalBR(url.searchParams.get("agendarPara"))).toBe(`2026-11-17T${HORA_PADRAO_AGENDA_FABRICA}`);
    const g = fonte("components/calendario/calendario-grid.tsx");
    expect(g).not.toMatch(/function CriarOsModal|data-nova-os-dia/);
  });

  it("OP M12: o botão \"Nova OS neste dia\" do modal do dia também leva à Nova OS completa", async () => {
    const alturaAntes = window.innerHeight;
    Object.defineProperty(window, "innerHeight", { value: 0, configurable: true, writable: true });
    try {
      await abrirAgenda({ "2026-11-17": [CARD(1), CARD(2), CARD(3), CARD(4)] }, CELULAS_MES);
      await clicar($("[data-ver-mais-dia]"));
      await clicar($('[role="dialog"] [data-criar-no-dia]'));
      expect($('[role="dialog"]')).toBeNull();
      expect(String(nav.push.mock.calls.at(-1)?.[0])).toMatch(/^\/ordens\/nova\?agendarPara=2026-11-1[78]T/);
    } finally {
      Object.defineProperty(window, "innerHeight", { value: alturaAntes, configurable: true, writable: true });
    }
  });

  it("OP M12 (prints do Field): a Nova OS também fica no topo da Agenda, para quem pode criar OS", () => {
    const p = fonte("app/(dashboard)/calendario/page.tsx");
    expect(p).toContain('const podeCriarOs = pode(permissoes, "ordens", "criar", role);');
    expect(p).toContain('{podeCriarOs && <BotaoNovo rotulo="Nova OS" href="/ordens/nova" dados={{ "data-agenda-nova-os": "" }} />}');
    // na barra, depois de Mês/Semana (como no Field: a ação primária fica na ponta direita)
    expect(p.indexOf("data-agenda-nova-os")).toBeGreaterThan(p.indexOf(">Semana</Link>"));
  });

  it("o número da OS no balão, sem \"OS #\"; o selo \"responsável\" neutro", () => {
    const g = fonte("components/calendario/calendario-grid.tsx");
    expect(g).not.toContain("OS #{");
    expect(g).toMatch(/data-numero-tooltip>\{rotuloDaOs\(card\.numero\)\}/);
    expect(g).toMatch(/text-ink-muted bg-surface-alt px-1\.5 rounded" data-selo-responsavel>responsável/);
    expect(g).not.toMatch(/atencao[^"]*">responsável/);
  });
});

describe("CAL-12 e CAL-13: textos curtos", () => {
  it("gaveta da OS: os motivos de só leitura cabem numa linha", async () => {
    const { MSG_OS_INATIVADA, MSG_SEM_PERMISSAO_EDITAR } = await import("@/components/calendario/gaveta-os");
    expect(MSG_SEM_PERMISSAO_EDITAR).toBe("Só leitura: sem permissão para editar OS.");
    expect(MSG_OS_INATIVADA).toBe("OS cancelada. Para editar, use “Reabrir” na página da OS.");
    for (const m of [MSG_OS_INATIVADA, MSG_SEM_PERMISSAO_EDITAR]) expect(m.length).toBeLessThan(70);
  });

  it("cartão do WhatsApp: \"Sem atendente\", \"Comigo\" e \"Com <nome>\"", () => {
    const g = fonte("components/calendario/solicitacoes-gaveta.tsx");
    expect(g).toContain('c.minha ? "Comigo" : `Com ${c.atendenteNome}`) : "Sem atendente"');
    expect(g).not.toMatch(/Sem dono|é sua|Com você/);
  });
});
