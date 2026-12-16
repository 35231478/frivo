// @vitest-environment happy-dom
/**
 * SEGUNDA RODADA, ITEM 8 (A19 NO ESCRITÓRIO): "Em andamento" com o ponto vivo e o tempo decorrido ("há 1h12"), com o
 * MESMO componente de estado do app (components/tecnico/estado-linha › PontoEstado):
 *  - a regra: só a atividade em andamento e sem pausa; a que começou primeiro; o início é o do app (iniciada_em, ou a
 *    hora agendada nas antigas); o texto do tempo é o do app (duracaoCurta);
 *  - o componente: rótulo, ponto que pulsa, tempo que anda sozinho;
 *  - a lista de OS, o cabeçalho da OS, o painel (OS do dia por técnico) e o mapa;
 *  - a chave em Configurações › Preferências › Ordens de serviço (padrão ligada; no ⓘ a explicação) e na API.
 */
process.env.TZ = "America/Sao_Paulo";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import fs from "node:fs";
import path from "node:path";
import { permissoesTotais } from "@/lib/permissoes";
import { periodoOrdens } from "@/lib/listas/filtros";
import { inicioAoVivo, textoDecorrido, TIQUE_AO_VIVO_MS } from "@/lib/os/andamento-ao-vivo";
import { mapaSemAoVivo } from "@/lib/os/andamento-ao-vivo-server";
import { duracaoCurta } from "@/lib/tecnico/conclusao-os";
import type { OsNoMapa, RespostaMapa } from "@/lib/tecnico/posicao";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/ordens", useSearchParams: () => new URLSearchParams(),
}));

const RAIZ = path.resolve(__dirname, "../..");
const MIN = 60_000;
const AGORA = new Date("2026-12-07T14:00:00.000Z"); // 11h em Brasília
const ha = (min: number) => new Date(AGORA.getTime() - min * MIN).toISOString();

let root: Root | null = null;
let caixa: HTMLDivElement;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval", "setTimeout", "clearTimeout"] }); vi.setSystemTime(AGORA);
  // as telas pedem dados auxiliares ao montar: nenhuma ida à rede no teste
  vi.stubGlobal("fetch", vi.fn(async () => new Response("[]", { status: 200, headers: { "Content-Type": "application/json" } })));
});
afterEach(() => { if (root) act(() => root!.unmount()); root = null; caixa?.remove(); vi.useRealTimers(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

async function montar(el: ReactElement) {
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(el); });
  await act(async () => { await Promise.resolve(); });
}
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();

describe("a regra (lib/os/andamento-ao-vivo)", () => {
  it("só corre a atividade em andamento e sem pausa; vale a que começou primeiro; nada correndo = null", () => {
    expect(inicioAoVivo([])).toBeNull();
    expect(inicioAoVivo([{ status: "AGENDADA", iniciadaEm: ha(10) }, { status: "CONCLUIDA", iniciadaEm: ha(90) }])).toBeNull();
    expect(inicioAoVivo([{ status: "EM_ANDAMENTO", iniciadaEm: ha(72), pausada: true }])).toBeNull(); // pausada: fica com o selo da pausa
    expect(inicioAoVivo([{ status: "EM_ANDAMENTO", iniciadaEm: ha(30) }, { status: "EM_ANDAMENTO", iniciadaEm: ha(72) }, { status: "EM_ANDAMENTO", iniciadaEm: ha(200), pausada: true }])).toBe(ha(72));
  });
  it("o início é o do app: iniciada_em; na atividade antiga sem ela, a hora agendada; sem nenhum dos dois, nada", () => {
    expect(inicioAoVivo([{ status: "EM_ANDAMENTO", iniciadaEm: null, dataAgendada: ha(45) }])).toBe(ha(45));
    expect(inicioAoVivo([{ status: "EM_ANDAMENTO", iniciadaEm: ha(10), dataAgendada: ha(45) }])).toBe(ha(10));
    expect(inicioAoVivo([{ status: "EM_ANDAMENTO", iniciadaEm: null, dataAgendada: null }])).toBeNull();
    expect(inicioAoVivo([{ status: "EM_ANDAMENTO", iniciadaEm: "data ruim" }])).toBeNull();
  });
  it("o texto do tempo é o do app (\"há 1h12\", \"há 45 min\"); antes de um minuto ou com relógio adiantado, sem número inventado", () => {
    expect(textoDecorrido(ha(72), AGORA)).toBe("há 1h12");
    expect(textoDecorrido(ha(45), AGORA)).toBe("há 45 min");
    expect(textoDecorrido(ha(120), AGORA)).toBe("há 2h");
    expect(textoDecorrido(ha(72), AGORA)).toBe(`há ${duracaoCurta(72 * MIN)}`); // a mesma conta da tela do app
    expect(textoDecorrido(ha(0), AGORA)).toBe("há menos de 1 min");
    expect(textoDecorrido(new Date(AGORA.getTime() + 5 * MIN), AGORA)).toBe("há menos de 1 min");
  });
  it("mapa com a chave desligada: a OS de cada técnico sem o início (o \"Executando\" de sempre)", () => {
    const os: OsNoMapa = { osId: "os1", numero: "OS-0101", atividadeId: "a1", titulo: "Preventiva", cliente: "Hospital", situacao: "EM_ANDAMENTO", aoVivoDesde: ha(72) };
    const r: RespostaMapa = { rastreio: true, geradoEm: AGORA.toISOString(), tecnicos: [{ id: "t1", nome: "João", os, posicao: null }, { id: "t2", nome: "Bia", os: null, posicao: null }] };
    const sem = mapaSemAoVivo(r);
    expect(sem.tecnicos.map((t) => t.os?.aoVivoDesde ?? null)).toEqual([null, null]);
    expect(sem.tecnicos[0].os).toMatchObject({ numero: "OS-0101", situacao: "EM_ANDAMENTO" });
    expect(r.tecnicos[0].os!.aoVivoDesde).toBe(ha(72)); // não altera o original
  });
});

describe("o componente: o PontoEstado do app", () => {
  it("\"Em andamento\" com o ponto verde que pulsa e o tempo ao lado; o tempo anda sozinho", async () => {
    const { AndamentoAoVivo } = await import("@/components/os/andamento-ao-vivo");
    await montar(createElement(AndamentoAoVivo, { desde: ha(72), "data-teste": "x" }));
    const el = $("[data-andamento-ao-vivo]")!;
    expect(txt(el)).toBe("Em andamento há 1h12");
    expect(el.getAttribute("data-teste")).toBe("x");
    const ponto = el.querySelector("[data-ponto-estado]")!;
    expect(ponto.getAttribute("data-pulsa")).toBe("true");
    expect(ponto.className).toContain("ponto-pulsando");
    expect(ponto.className).toContain("bg-success-600"); // o verde do "em curso" do app
    expect(el.className).toContain("text-success-700");
    await act(async () => { vi.advanceTimersByTime(TIQUE_AO_VIVO_MS * 2); });
    expect(txt(el)).toBe("Em andamento há 1h13");
  });
});

describe("lista de OS", () => {
  const LINHA = { id: "os1", numero: "OS-2026-0001", chamadoNumero: null, origem: "INTERNA", cliente: "Hospital Santa Clara", clienteLogo: null, unidade: "Matriz", responsavel: "Ana", atividades: 1, tecnicos: [], status: "EM_ANDAMENTO", estagio: "EM_ANDAMENTO", prioridade: "NORMAL", criadoEm: "2026-12-01T12:00:00.000Z", previsaoConclusao: null, prazo: null, prazoProprio: false, prazoSituacao: "SEM_PRAZO", prazoTexto: "Sem prazo", atrasoJustificado: null };
  async function lista(ordens: unknown[]) {
    const [{ OrdensListaClient }, { PermissoesProvider }, { periodoTela }, { SelecaoMassaProvider }] = await Promise.all([
      import("@/components/ordens/ordens-lista-client"), import("@/components/providers/permissoes-provider"), import("@/lib/periodo"), import("@/components/acoes-massa/selecao"),
    ]);
    await montar(createElement(PermissoesProvider, { role: "ADMIN", permissoes: permissoesTotais(), children:
      createElement(SelecaoMassaProvider as any, { entidade: "ordens", idsPagina: (ordens as { id: string }[]).map((o) => o.id), total: ordens.length, children:
        createElement(OrdensListaClient as any, { ordens, total: ordens.length, pagina: 1, porPagina: 50, periodo: periodoTela(periodoOrdens({}, AGORA)), opcoes: { clientes: [], usuarios: [], tiposOs: [], contratos: [] } }),
      }),
    }));
  }
  const status = (id: string) => $(`tr[data-linha="${id}"] [data-status-lista]`);

  it("com atividade correndo: o estado do app no lugar do selo \"Em execução\"; sem nada correndo, o selo de sempre", async () => {
    await lista([{ ...LINHA, aoVivoDesde: ha(72) }, { ...LINHA, id: "os2", numero: "OS-2026-0002", aoVivoDesde: null }]);
    expect(txt(status("os1")!.querySelector("[data-andamento-ao-vivo]"))).toBe("Em andamento há 1h12");
    expect(status("os1")!.querySelector("[data-andamento-ao-vivo]")!.getAttribute("data-estagio")).toBe("EM_ANDAMENTO");
    expect(txt(status("os1"))).not.toContain("Em execução");
    expect(status("os2")!.querySelector("[data-andamento-ao-vivo]")).toBeNull();
    expect(txt(status("os2")!.querySelector("[data-estagio]"))).toBe("Em execução");
  });
  it("pausada continua com o selo da pausa (o servidor não manda o início); estágio que não é Em execução nunca mostra", async () => {
    await lista([
      { ...LINHA, aoVivoDesde: null, pausa: { motivo: "Falta de peça/material", inicio: ha(30), impedimento: true } },
      { ...LINHA, id: "os3", numero: "OS-2026-0003", estagio: "CONCLUIDA", status: "CONCLUIDA", aoVivoDesde: ha(72) },
    ]);
    expect(txt(status("os1"))).toContain("Pausada — Falta de peça/material — há 30 min");
    expect(status("os1")!.querySelector("[data-andamento-ao-vivo]")).toBeNull();
    expect(status("os3")!.querySelector("[data-andamento-ao-vivo]")).toBeNull();
  });
});

describe("cabeçalho da OS", () => {
  const tec = { id: "t1", nome: "João Silva" };
  const atividade = (id: string, extra: Record<string, unknown> = {}) => ({
    id, titulo: `Atividade ${id}`, status: "EM_ANDAMENTO", dataAgendada: null, prazo: null, duracaoMin: null, observacao: null, resumo: null,
    tipoOs: null, tipoOsId: null, tecnicoId: "t1", tecnico: tec, equipe: null, tecnicosEquipe: [{ tecnico: tec }], veiculo: null, equipamentos: [], respostas: [], ...extra,
  });
  const fixture = (extra: Record<string, unknown> = {}) => ({
    id: "os1", numero: "OS-2026-0301", chamadoNumero: null, origem: "INTERNA", status: "EM_ANDAMENTO", statusManual: false, prioridade: "NORMAL",
    cliente: { id: "c1", nome: "Hospital Santa Clara Ltda", nomeFantasia: "Hospital Santa Clara" }, unidade: null, unidadeId: null, contrato: null,
    responsavel: { id: "u1", nome: "Ana Gestora" }, criadoPor: { id: "u1", nome: "Ana Gestora" },
    criadoEm: "2026-12-01T13:00:00.000Z", previsaoConclusao: null, dataInicio: null, dataConclusao: null, descricao: "Limpeza dos splits", observacoes: null,
    atividades: [atividade("a1")], itensOrcamento: [], orcamentos: [], medicoes: [], anexos: [], servicosAdicionais: [], prazos: [], historico: [],
    ...extra,
  });
  async function detalhe(os: any) {
    (HTMLElement.prototype as any).scrollIntoView = () => {};
    const [{ OsDetalhe }, { PermissoesProvider }] = await Promise.all([import("@/components/os/os-detalhe"), import("@/components/providers/permissoes-provider")]);
    await montar(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: createElement(OsDetalhe, { os }) }));
  }

  it("com atividade correndo (na faixa da situação, que saiu do topo como no Field): a frase \"Em execução há 1h12 · quem\" com o ponto que pulsa; a trilha continua", async () => {
    await detalhe(fixture({ aoVivoDesde: ha(72) }));
    const vivo = $("[data-faixa-situacao] [data-andamento-ao-vivo]")!;
    expect(txt(vivo)).toBe("Em execução há 1h12 · João Silva");
    expect(vivo.getAttribute("data-status-os")).toBe("EM_ANDAMENTO");
    expect($("[data-faixa-situacao] [data-andamento-ao-vivo] [data-ponto-estado]")!.getAttribute("data-pulsa")).toBe("true");
    expect($("[data-faixa-situacao] [data-trilha-os]")).not.toBeNull();
  }, 60_000);
  it("sem nada correndo (pausada, ou a chave desligada): \"Em execução\", sem o ponto que pulsa", async () => {
    await detalhe(fixture({ aoVivoDesde: null }));
    expect($("[data-faixa-situacao] [data-andamento-ao-vivo]")).toBeNull();
    expect(txt($("[data-faixa-situacao] [data-status-os]"))).toBe("Em execução");
  }, 60_000);
  it("ajuste manual vale mais que o ao vivo: o selo do status escolhido à mão", async () => {
    await detalhe(fixture({ aoVivoDesde: ha(72), statusManual: true, status: "AGUARDANDO_PECA" }));
    expect($("[data-faixa-situacao] [data-andamento-ao-vivo]")).toBeNull();
    expect($("[data-status-manual]")).not.toBeNull();
  }, 60_000);
});

describe("painel: OS do dia por técnico", () => {
  it("o técnico com atividade correndo mostra o estado do app; o outro, a conta de sempre", async () => {
    const { BlocoOsDoDia } = await import("@/components/dashboard/blocos");
    await montar(createElement(BlocoOsDoDia, { d: { total: 5, outros: 0, linhas: [
      { chave: "t1", nome: "João Silva", equipe: "Alfa", total: 3, concluidas: 1, emAndamento: 1, aoVivoDesde: ha(72) },
      { chave: "t2", nome: "Bia Reis", equipe: null, total: 2, concluidas: 0, emAndamento: 1, aoVivoDesde: null },
    ] } } as any));
    const linhas = [...document.querySelectorAll("li")];
    expect(txt(linhas[0])).toContain("Equipe Alfa · 1 concluída · Em andamento há 1h12");
    expect(linhas[0].querySelector("[data-andamento-ao-vivo] [data-ponto-estado]")!.getAttribute("data-pulsa")).toBe("true");
    expect(txt(linhas[1])).toContain("0 concluídas · 1 em andamento");
    expect(linhas[1].querySelector("[data-andamento-ao-vivo]")).toBeNull();
  });
});

describe("mapa", () => {
  const OS: OsNoMapa = { osId: "os1", numero: "OS-0101", atividadeId: "a1", titulo: "Preventiva", cliente: "Hospital Santa Luzia", situacao: "EM_ANDAMENTO", aoVivoDesde: ha(72) };
  const POS = { lat: -23.55, lng: -46.63, precisaoM: 12, bateria: 82, carregando: false, registradoEm: ha(2), motivo: "ABRIU_APP", origem: "PWA" };
  it("o cartão do marcador: \"Executando OS-0101\" e, abaixo, \"Em andamento há 1h12\"", async () => {
    const { CartaoPosicao } = await import("@/components/mapa/cartao-posicao");
    await montar(createElement(CartaoPosicao, { nome: "João", os: OS, posicao: POS, agora: AGORA.getTime() }));
    expect(txt($("[data-os-do-tecnico]"))).toBe("Executando OS-0101 · Hospital Santa Luzia");
    expect(txt($("[data-cartao-posicao] [data-andamento-ao-vivo]"))).toBe("Em andamento há 1h12");
  });
  it("parada (pausa), no local ou a chave desligada: sem o tempo", async () => {
    const { CartaoPosicao } = await import("@/components/mapa/cartao-posicao");
    await montar(createElement(CartaoPosicao, { nome: "João", os: { ...OS, aoVivoDesde: null }, posicao: POS, agora: AGORA.getTime() }));
    expect(txt($("[data-os-do-tecnico]"))).toBe("Executando OS-0101 · Hospital Santa Luzia");
    expect($("[data-andamento-ao-vivo]")).toBeNull();
  });
});

describe("Configurações › Ordens de serviço", () => {
  it("a chave do andamento ao vivo está no grupo da OS, com a explicação no (i); a API aceita a chave", () => {
    const tela = fs.readFileSync(path.join(RAIZ, "components/forms/configuracoes-client.tsx"), "utf8");
    const inicio = tela.indexOf('<ToggleGroup title="Ordens de serviço">');
    const grupo = tela.slice(inicio, tela.indexOf("</ToggleGroup>", inicio));
    expect(grupo).toContain('label="Mostrar o andamento ao vivo" dica={DICA_ANDAMENTO_AO_VIVO}');
    expect(grupo).toContain('checked={cfg.osAndamentoAoVivo} onChange={() => toggleCfg("osAndamentoAoVivo")}');
    expect(fs.readFileSync(path.join(RAIZ, "app/api/configuracoes/route.ts"), "utf8")).toContain("osAndamentoAoVivo: z.boolean().optional(),");
  });
});
