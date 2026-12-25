// @vitest-environment happy-dom
/**
 * Checklist de veículo obrigatório — o porteiro no APP do técnico, com o app de verdade (AppTecnico: o banco do
 * aparelho via fake-indexeddb, o motor de sincronização real) e a fila do checklist:
 *  - dia de checklist: a ÚNICA tela é o checklist (sem a navegação); obrigatório faltando avisa; enviado, libera;
 *  - SEM SINAL: o checklist fica no aparelho e libera na hora; quando o sinal volta, sobe sozinho (uma vez só);
 *  - "Hoje não vou usar o veículo": libera; o atalho "Fazer checklist do veículo" no Meu dia reabre e troca;
 *  - recusa do servidor: libera do mesmo jeito e avisa em Perfil › Sincronização; já registrado hoje (servidor), fora
 *    dos dias, ou sem resumo (não obrigado / opção / Frota desligada): sem porteiro; a virada do dia renova;
 *  - PR B: o checklist é SÓ a trava — as OS do dia (Meu dia e Agenda de hoje) não aparecem até responder, também sem
 *    sinal; sem checklist configurado ou já respondido, nada de checklist na tela (nem no Perfil);
 *  - a fila do aparelho (pura): feito vale sobre "não vou usar", o que fazer com cada resposta do servidor.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";
import type { ResumoPorteiro } from "@/lib/checklist-diario/regras";
import { FilaDiario, armazemNaMemoria, comEnvio, destinoDaResposta, GUARDADO_VAZIO, situacaoLocal } from "@/lib/checklist-diario/aparelho";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/os/scanner-qr", () => ({ ScannerQR: () => null }));
vi.mock("@/components/perfil/perfil-client", () => ({ PerfilClient: () => null }));

const MEIO_DIA = Date.parse("2027-01-04T15:00:00.000Z"); // segunda, 12:00 em Brasília
const HOJE = "2027-01-04";
const ONTEM = "2027-01-03";

const RESUMO = (extra: Partial<ResumoPorteiro> = {}): ResumoPorteiro => ({
  dias: [1, 2, 3, 4, 5], diaServidor: HOJE, veiculo: { id: "v1", placa: "ABC1D23", modelo: "Strada" }, registro: null,
  modelo: { id: "tpl", nome: "Diário", itens: [
    { id: "i-pneu", categoria: "Pneus", descricao: "Calibragem", tipo: "OK_NOK", opcoes: ["OK", "NOK"], obrigatorio: true, ordem: 0 },
    { id: "i-oleo", categoria: "Motor", descricao: "Nível do óleo", tipo: "NIVEL", opcoes: ["Normal", "Baixo"], obrigatorio: true, ordem: 1 },
  ] },
  ...extra,
});

let online = true;
let respostaChecklist: { status: number; corpo: unknown } = { status: 200, corpo: { ok: true, acao: "criar" } };
const enviados: any[] = [];
/** A OS de hoje (dados fictícios): a trava do checklist não deixa ver até responder */
let comOs = false;
const OS_HOJE = {
  atividadeId: "aHoje", osId: "osHoje", osNumero: "OS-77", titulo: "Preventiva", tipoOs: null, status: "AGENDADA", prioridade: "NORMAL", dataAgendada: null, dia: HOJE, hora: "09:00",
  duracaoMin: 60, cliente: "Padaria Fictícia", telefone: null, unidade: "Matriz", endereco: "Rua Fictícia, 10", rota: null, descricao: "Preventiva", equipamentos: 1, atendidos: 0, adicionais: 0, avisos: {},
};
const fetchFalso = vi.fn(async (url: string, init?: RequestInit) => {
  if (!online) throw new TypeError("Failed to fetch");
  const json = (c: unknown, status = 200) => new Response(JSON.stringify(c), { status, headers: { "content-type": "application/json" } });
  if (url === "/api/tecnico/checklist-diario") { enviados.push(JSON.parse(String(init!.body))); return json(respostaChecklist.corpo, respostaChecklist.status); }
  if (url === "/api/tecnico/meu-dia") return json({ tecnico: { id: "t1", nome: "Carlos" }, dia: HOJE, atividades: comOs ? [OS_HOJE] : [], anteriores: [] });
  if (url.startsWith("/api/tecnico/agenda")) return json({ tecnico: { id: "t1", nome: "Carlos" }, dias: comOs ? [{ dia: HOJE, atividades: [OS_HOJE] }] : [] });
  return json({}, 404);
});

let root: Root | undefined; let caixa: HTMLDivElement;
beforeAll(async () => { await Promise.all([import("@/components/tecnico/app-tecnico"), import("@/components/ui/avisos")]); }, 120_000);
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(MEIO_DIA);
  (globalThis as any).indexedDB = new IDBFactory();
  online = true; comOs = false; enviados.length = 0; fetchFalso.mockClear();
  respostaChecklist = { status: 200, corpo: { ok: true, acao: "criar" } };
  vi.stubGlobal("fetch", fetchFalso);
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => online });
  window.history.replaceState(null, "", "/tecnico");
});
afterEach(() => {
  if (root) act(() => root!.unmount());
  root = undefined; caixa?.remove(); document.body.innerHTML = "";
  vi.unstubAllGlobals(); vi.useRealTimers();
});

const esperar = async (n = 8) => { for (let i = 0; i < n; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
async function ate(cond: () => boolean, msg = "condição") {
  // Prazo em tempo real, e não em voltas: a máquina lenta da CI leva mais de 1 s para abrir uma tela do app. O Date aqui é falso
  for (const fim = performance.now() + 15_000; performance.now() < fim;) { if (cond()) return; await esperar(1); }
  throw new Error(`não aconteceu: ${msg}`);
}
const $ = (s: string) => document.querySelector(s) as HTMLElement | null;
const clicar = async (el: HTMLElement | null) => { await act(async () => { el!.click(); }); await esperar(3); };
const digitar = async (el: HTMLElement | null, v: string) => {
  await act(async () => { const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!; set.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
};
async function abrirApp(porteiro: ResumoPorteiro | null, usuarioId = "uT") {
  const { AppTecnico } = await import("@/components/tecnico/app-tecnico");
  const { Avisos } = await import("@/components/ui/avisos");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  const usuario = { id: usuarioId, nome: "Carlos", email: "c@x.com", empresaNome: "Clima", podeGravar: true };
  await act(async () => {
    root!.render(createElement("div", null, createElement(Avisos), createElement(AppTecnico, { usuario, config: CONFIG_APP_PADRAO, perfilInicial: {} as any, porteiro })));
  });
  await ate(() => !!$("[data-porteiro]") || !!$("[data-nav='dia']"), "o app abrir");
}
const toasts = () => [...document.querySelectorAll("[data-toast] [data-toast-texto]")].map((t) => (t.textContent ?? "").trim());
async function responderTudo(oleo = "Normal") { await clicar($("[data-item-checklist='i-pneu'] [data-opcao='OK']")); await clicar($(`[data-item-checklist='i-oleo'] [data-opcao='${oleo}']`)); }

describe("o porteiro no app", () => {
  it("dia de checklist: a única tela é o checklist (sem navegação); obrigatório faltando avisa; enviado, libera e grava o FEITO", async () => {
    await abrirApp(RESUMO());
    expect($("[data-porteiro]")).toBeTruthy();
    expect($("[data-porteiro-veiculo]")!.textContent).toContain("ABC1D23");
    // PR D: sem a frase "Antes de começar o dia…"; placa, modelo e data como rótulos (sem "·", sem caixa alta, sem cartão)
    expect($("[data-porteiro-texto]")).toBeNull();
    expect($("[data-porteiro]")!.textContent).not.toContain("Antes de começar o dia");
    expect(Array.from($("[data-porteiro-veiculo]")!.children).map((s) => s.textContent)[0]).toBe("ABC1D23");
    expect($("[data-porteiro-dia]")).toBeTruthy();
    const topo = $("[data-porteiro-topo]")!;
    expect(topo.textContent).not.toContain("·");
    expect(topo.className).not.toMatch(/rounded-card|bg-white/);
    expect(topo.innerHTML).not.toMatch(/uppercase/);
    for (const g of Array.from(document.querySelectorAll("[data-grupo-checklist]"))) expect(g.className).not.toMatch(/uppercase|tracking/);
    // continuam como estão: o "Hoje não vou usar o veículo"
    expect($("[data-porteiro-nao-vou]")!.textContent).toBe("Hoje não vou usar o veículo");
    expect(document.querySelectorAll("[data-nav]")).toHaveLength(0);
    await clicar($("[data-porteiro-enviar]"));
    expect($("[data-erro-porteiro]")!.textContent).toContain("Preencha: Calibragem");
    // Varredura do app (22/12): o aviso do envio fica junto do botão (no topo, o técnico lá embaixo não via nada)
    expect($("[data-porteiro-enviar]")!.previousElementSibling?.hasAttribute("data-erro-porteiro")).toBe(true);
    expect(enviados).toHaveLength(0);
    // 23/12: o item que falta fica marcado (a tela rola até ele); respondeu, a marca sai
    await act(async () => { await new Promise((r) => setTimeout(r, 5)); });
    expect($("[data-item-faltando]")!.textContent).toContain("Calibragem");
    expect($("[data-item-faltando] [data-aviso-item]")!.textContent).toBe("Resposta obrigatória");
    await responderTudo("Baixo");
    expect($("[data-item-faltando]")).toBeNull();
    await clicar($("[data-porteiro-enviar]"));
    await ate(() => !$("[data-porteiro]"), "liberar");
    expect(document.querySelectorAll("[data-nav]").length).toBeGreaterThan(0);
    await ate(() => enviados.length === 1, "subir");
    expect(enviados[0]).toMatchObject({ situacao: "FEITO", dia: HOJE, veiculoId: "v1", templateId: "tpl", itens: [{ itemTemplateId: "i-pneu", valor: "OK" }, { itemTemplateId: "i-oleo", valor: "Baixo" }] });
    expect(enviados[0].clientId).toMatch(/^[0-9a-f-]{36}$/);
    // Varredura g1-39: um toast só, curto (o gestor vê os itens com problema no checklist dele)
    expect(toasts().at(-1)).toBe("Checklist registrado.");
  });

  it("a quilometragem do painel: obrigatória, avisa quando é menor que a anterior e vai no envio; 'Painel sem leitura' libera", async () => {
    const texto = async (v: string) => act(async () => {
      const el = $("[data-hodometro-km]") as HTMLInputElement;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v); el.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await abrirApp(RESUMO({ hodometro: { anterior: 45230 } }));
    expect(($("[data-hodometro-km]") as HTMLInputElement).inputMode).toBe("numeric");
    await responderTudo();
    await clicar($("[data-porteiro-enviar]"));
    expect($("[data-erro-porteiro]")!.textContent).toContain("Informe a quilometragem do painel.");
    await texto("45.000");
    expect($("[data-hodometro-aviso]")!.textContent).toContain("Menor que a leitura anterior: 45.230 km.");
    await texto("45.310");
    expect($("[data-hodometro-aviso]")).toBeNull();
    await clicar($("[data-porteiro-enviar]"));
    await ate(() => enviados.length === 1, "subir");
    expect(enviados[0].hodometro).toEqual({ km: 45310, foto: null });
  });

  it("painel sem leitura: envia sem a quilometragem; sem o hodômetro ligado, o campo não aparece", async () => {
    await abrirApp(RESUMO({ hodometro: { anterior: null } }));
    await responderTudo();
    await clicar($("[data-hodometro-sem-leitura]"));
    await clicar($("[data-porteiro-enviar]"));
    await ate(() => enviados.length === 1, "subir");
    expect(enviados[0]).not.toHaveProperty("hodometro");
    act(() => root!.unmount()); root = undefined; document.body.innerHTML = "";
    (globalThis as any).indexedDB = new IDBFactory();
    await abrirApp(RESUMO());
    expect($("[data-hodometro]")).toBeNull();
  });

  it("SEM SINAL: libera na hora, guarda no aparelho e sobe quando o sinal volta (uma vez só); reabrir o app sem sinal não trava de novo", async () => {
    online = false;
    await abrirApp(RESUMO());
    await responderTudo();
    await clicar($("[data-porteiro-enviar]"));
    await ate(() => !$("[data-porteiro]"), "liberar sem sinal");
    // Varredura g1-39: um toast só (antes, "registrado" e logo depois "Sem sinal agora...")
    expect(toasts().at(-1)).toBe("Checklist guardado. Sobe quando o sinal voltar.");
    expect(toasts().filter((t) => t.startsWith("Sem sinal agora"))).toEqual([]);
    expect(enviados).toHaveLength(0);
    // fecha e reabre o app ainda sem sinal: o registro do aparelho libera o dia
    act(() => root!.unmount()); root = undefined; caixa.remove();
    await abrirApp(RESUMO());
    expect($("[data-porteiro]")).toBeNull();
    // o sinal volta
    online = true;
    await act(async () => { window.dispatchEvent(new Event("online")); });
    await ate(() => enviados.length === 1, "subir quando o sinal volta");
    await act(async () => { window.dispatchEvent(new Event("online")); });
    await esperar(10);
    expect(enviados).toHaveLength(1);
  });

  it("'Hoje não vou usar o veículo': libera e registra; no Meu dia, 'Fazer checklist do veículo' reabre e troca", async () => {
    await abrirApp(RESUMO());
    await clicar($("[data-porteiro-nao-vou]"));
    await digitar($("[data-porteiro-motivo]"), "Serviço a pé");
    await clicar($("[data-porteiro-confirmar-nao-vou]"));
    await ate(() => !$("[data-porteiro]"), "liberar");
    await ate(() => enviados.length === 1, "subir");
    expect(enviados[0]).toMatchObject({ situacao: "NAO_VAI_USAR", motivo: "Serviço a pé", veiculoId: "v1" });
    await ate(() => !!$("[data-atalho-checklist]"), "atalho no Meu dia");
    await clicar($("[data-fazer-checklist]"));
    expect($("[data-porteiro]")!.textContent).toContain("substitui o “não vou usar”");
    await clicar($("[data-porteiro-voltar]"));
    expect($("[data-porteiro]")).toBeNull();
    await clicar($("[data-fazer-checklist]"));
    await responderTudo();
    await clicar($("[data-porteiro-enviar]"));
    await ate(() => enviados.length === 2, "subir o checklist");
    expect(enviados[1].situacao).toBe("FEITO");
    await ate(() => !$("[data-atalho-checklist]"), "atalho some depois do feito");
  });

  // PR B: o checklist saiu do Perfil; o motivo da recusa fica em Perfil › Sincronização, com as outras que não subiram
  it("servidor recusa (ex.: veículo inválido): o técnico segue liberado e o aviso aparece em Perfil › Sincronização", async () => {
    respostaChecklist = { status: 400, corpo: { ok: false, erro: "Veículo não encontrado. Atualize a página." } };
    await abrirApp(RESUMO());
    await responderTudo();
    await clicar($("[data-porteiro-enviar]"));
    await ate(() => enviados.length === 1, "tentar subir");
    expect($("[data-porteiro]")).toBeNull();
    await clicar($("[data-nav='perfil']"));
    await ate(() => !!$("[data-faixa-perfil]"), "Perfil");
    expect($("[data-erro-envio-checklist]")).toBeNull(); // nada de checklist na lista do Perfil
    await clicar($("[data-linha-perfil='sincronizacao']")); // P-24: pela linha Sincronização (a faixa não abre mais)
    await ate(() => !!$("[data-erro-envio-checklist]"), "aviso em Sincronização");
    expect($("[data-erro-envio-checklist]")!.textContent).toContain("Veículo não encontrado. Atualize a página.");
  });

  it("sem porteiro: já feito hoje (servidor), fora dos dias, ou sem resumo (não obrigado / opção / Frota desligada)", async () => {
    await abrirApp(RESUMO({ registro: { dia: HOJE, situacao: "FEITO" } }));
    expect($("[data-porteiro]")).toBeNull();
    act(() => root!.unmount()); root = undefined; caixa.remove();
    await abrirApp(RESUMO({ dias: [6] }), "uT2");
    expect($("[data-porteiro]")).toBeNull();
    act(() => root!.unmount()); root = undefined; caixa.remove();
    await abrirApp(null, "uT3");
    expect($("[data-porteiro]")).toBeNull();
    expect($("[data-atalho-checklist]")).toBeNull();
  });

  it("o registro de ontem não vale hoje: a virada do dia renova o porteiro", async () => {
    await abrirApp(RESUMO({ diaServidor: ONTEM, registro: { dia: ONTEM, situacao: "FEITO" }, dias: [0, 1, 2, 3, 4, 5, 6] }));
    expect($("[data-porteiro]")).toBeTruthy();
  });
});

describe("a troca de veículo no meio do dia", () => {
  it("feito o checklist de um veículo, o do que ele assumiu abre; feito (ou recusado) o segundo, libera", async () => {
    await abrirApp(RESUMO());
    await responderTudo();
    await clicar($("[data-porteiro-enviar]"));
    await ate(() => !$("[data-porteiro]"), "liberar o primeiro");
    await act(async () => root!.unmount()); root = undefined; caixa.remove();
    // A página nova traz o outro veículo; o servidor diz de qual ele trocou
    await abrirApp(RESUMO({ veiculo: { id: "v2", placa: "XYZ9K87", modelo: "Fiorino" }, trocouDe: "ABC1D23" }));
    expect($("[data-porteiro-veiculo]")!.textContent).toContain("XYZ9K87");
    expect($("[data-porteiro-troca]")!.textContent).toBe("Veículo trocado hoje. O checklist do ABC1D23 continua registrado.");
    await responderTudo();
    await clicar($("[data-porteiro-enviar]"));
    await ate(() => !$("[data-porteiro]"), "liberar o segundo");
    expect(enviados.map((e) => [e.situacao, e.veiculoId])).toEqual([["FEITO", "v1"], ["FEITO", "v2"]]);
  });
  it("os registros do aparelho valem por veículo; o 'não vou usar' e o guardado antigo valem para o dia", async () => {
    const { registrosDoVeiculo } = await import("@/lib/checklist-diario/aparelho");
    const r = [{ dia: HOJE, situacao: "FEITO" as const, veiculos: ["v1"] }, { dia: ONTEM, situacao: "FEITO" as const }, { dia: "2027-01-02", situacao: "NAO_VAI_USAR" as const, veiculos: ["v1"] }];
    expect(registrosDoVeiculo(r, "v1")).toEqual(r);
    expect(registrosDoVeiculo(r, "v2").map((x) => x.dia)).toEqual([ONTEM, "2027-01-02"]);
  });
});

describe("a fila do aparelho (pura)", () => {
  const envio = (situacao: "FEITO" | "NAO_VAI_USAR", dia = HOJE, clientId = `c-${Math.random()}`) =>
    (situacao === "FEITO" ? { clientId, dia, feitoEm: "x", veiculoId: "v1", situacao, templateId: "tpl", itens: [] } : { clientId, dia, feitoEm: "x", veiculoId: "v1", situacao }) as any;

  it("o 'feito' vale sobre o 'não vou usar' do mesmo dia; outro 'não vou usar' não rebaixa; guarda 35 dias (FR 4: o mês)", () => {
    let g = comEnvio(GUARDADO_VAZIO, envio("NAO_VAI_USAR"));
    expect(situacaoLocal(g, HOJE)).toBe("NAO_VAI_USAR");
    g = comEnvio(g, envio("FEITO"));
    expect(situacaoLocal(g, HOJE)).toBe("FEITO");
    g = comEnvio(g, envio("NAO_VAI_USAR"));
    expect(situacaoLocal(g, HOJE)).toBe("FEITO");
    expect(g.pendentes).toHaveLength(3);
    expect(situacaoLocal(g, ONTEM)).toBeNull();
    let h = GUARDADO_VAZIO;
    for (let d = 0; d < 40; d++) h = comEnvio(h, envio("FEITO", new Date(Date.UTC(2027, 0, 1 + d)).toISOString().slice(0, 10)));
    expect(h.registros).toHaveLength(35);
    expect(h.registros[0].dia).toBe("2027-02-09");
    // o mesmo envio de novo não entra duas vezes na fila
    const e = envio("FEITO", HOJE, "fixo");
    expect(comEnvio(comEnvio(GUARDADO_VAZIO, e), e).pendentes).toHaveLength(1);
  });

  it("resposta do servidor: 2xx enviado; sem rede, 401, 408, 429 e 5xx tentam depois; 400/403/404/409 descartam", () => {
    expect([200, 201, null, 401, 408, 429, 500, 503, 400, 403, 404, 409].map(destinoDaResposta)).toEqual([
      "enviado", "enviado", "tentarDepois", "tentarDepois", "tentarDepois", "tentarDepois", "tentarDepois", "tentarDepois", "descartar", "descartar", "descartar", "descartar",
    ]);
  });

  it("envia na ordem; para no primeiro 'tente depois'; descarte guarda o erro", async () => {
    const respostas = [500, 200, 400];
    const corpos: string[] = [];
    const f = vi.fn(async (_u: string, init: RequestInit) => { corpos.push(JSON.parse(String(init.body)).clientId); const s = respostas.shift() ?? 200; return new Response(JSON.stringify(s === 400 ? { erro: "Dia do checklist inválido. Confira o campo." } : {}), { status: s }); });
    const fila = new FilaDiario(armazemNaMemoria(), { fetch: f as unknown as typeof fetch });
    await fila.registrar(envio("FEITO", "2027-01-01", "a"));
    await fila.enviar(); // 500: fica
    expect((await fila.ler()).pendentes.map((p) => p.clientId)).toEqual(["a"]);
    await fila.registrar(envio("FEITO", "2027-01-02", "b"));
    await fila.enviar(); // a: 200, b: 400 (descarta com erro)
    const g = await fila.ler();
    expect(g.pendentes).toEqual([]);
    expect(g.erro).toBe("Dia do checklist inválido. Confira o campo.");
    expect(g.registros.map((r) => r.dia)).toEqual(["2027-01-02", "2027-01-01"]); // o registro local fica (libera o dia)
    expect(corpos.slice(-2)).toEqual(["a", "b"]);
  });
});

/* ───────── PR B (Edione, 04/12): o checklist do veículo é SÓ a trava do Meu dia ───────── */
// Aparece apenas no dia em que o técnico tem de responder (configuração de cada técnico) e, quando aparece, é
// obrigatório: as OS do dia só aparecem depois de responder. Respondido, some. Não há entrada permanente em lugar
// nenhum do app (o "Corrigir o checklist de hoje" do Perfil, da D13, saiu junto com a linha do Perfil).

/** O que está na TELA do app (topo, conteúdo e barra) — fora os avisos passageiros (toasts) */
const tela = () => [...document.querySelectorAll("header, main, nav")].map((e) => e.textContent ?? "").join(" ");
const osNaTela = () => !!$("[data-cartao='aHoje']") || (document.body.textContent ?? "").includes("Padaria Fictícia");

describe("a trava do checklist do veículo, sem a entrada do Perfil", () => {
  it("dia devido e não respondido: as OS do dia não aparecem — nem no Meu dia, nem na Agenda de hoje — até responder", async () => {
    comOs = true;
    await abrirApp(RESUMO());
    expect($("[data-porteiro]")).toBeTruthy();
    await esperar(10);
    expect(osNaTela()).toBe(false);
    expect(document.querySelectorAll("[data-nav]")).toHaveLength(0); // sem navegação: não dá para ir à Agenda
    // nem pelo endereço da Agenda (atalho, link guardado): a trava vale para qualquer tela
    act(() => root!.unmount()); root = undefined; caixa.remove();
    window.history.replaceState(null, "", "/tecnico?ver=agenda");
    await abrirApp(RESUMO());
    expect($("[data-porteiro]")).toBeTruthy();
    await esperar(10);
    expect(osNaTela()).toBe(false);
    // respondeu: a trava some e a OS de hoje aparece na Agenda (e no Meu dia)
    await responderTudo();
    await clicar($("[data-porteiro-enviar]"));
    await ate(() => !$("[data-porteiro]"), "liberar");
    await ate(osNaTela, "a OS de hoje na Agenda");
    await clicar($("[data-nav='dia']"));
    await ate(() => !!$("[data-cartao='aHoje']"), "a OS de hoje no Meu dia");
  });

  it("SEM SINAL também: a lista guardada no aparelho não aparece até responder; respondido sem sinal, aparece", async () => {
    comOs = true;
    // o aparelho já tem a lista de hoje guardada (abriu com sinal num dia sem trava)
    await abrirApp(null);
    await ate(() => !!$("[data-cartao='aHoje']"), "lista guardada");
    act(() => root!.unmount()); root = undefined; caixa.remove();
    // sem sinal, dia de checklist: trava, e a lista guardada não aparece
    online = false;
    await abrirApp(RESUMO());
    expect($("[data-porteiro]")).toBeTruthy();
    await esperar(10);
    expect(osNaTela()).toBe(false);
    await responderTudo();
    await clicar($("[data-porteiro-enviar]"));
    await ate(() => !$("[data-porteiro]"), "liberar sem sinal");
    await ate(() => !!$("[data-cartao='aHoje']"), "a lista guardada aparece");
    expect(enviados).toHaveLength(0); // o checklist ficou no aparelho, sobe quando o sinal voltar
  });

  it("técnico sem checklist configurado: Meu dia normal, sem nada de checklist na tela (nem no Perfil)", async () => {
    comOs = true;
    await abrirApp(null);
    await ate(() => !!$("[data-cartao='aHoje']"), "Meu dia");
    expect($("[data-porteiro]")).toBeNull();
    expect($("[data-atalho-checklist]")).toBeNull();
    expect(tela()).not.toMatch(/checklist do veículo/i);
    await clicar($("[data-nav='perfil']"));
    await ate(() => !!$("[data-faixa-perfil]"), "Perfil");
    expect(tela()).not.toMatch(/checklist/i);
  });

  it("já respondido hoje (aqui ou em outro aparelho): Meu dia normal, sem nada de checklist — nada para corrigir, nem no Perfil", async () => {
    comOs = true;
    // feito neste aparelho agora
    await abrirApp(RESUMO());
    await responderTudo();
    await clicar($("[data-porteiro-enviar]"));
    await ate(() => !$("[data-porteiro]") && enviados.length === 1, "feito e enviado");
    await ate(() => !!$("[data-cartao='aHoje']"), "Meu dia");
    expect($("[data-atalho-checklist]")).toBeNull();
    expect($("[data-corrigir-checklist]")).toBeNull();
    expect(tela()).not.toMatch(/checklist do veículo/i);
    await clicar($("[data-nav='perfil']"));
    await ate(() => !!$("[data-faixa-perfil]"), "Perfil");
    expect(tela()).not.toMatch(/checklist/i);
    expect($("[data-corrigir-checklist]")).toBeNull();
    act(() => root!.unmount()); root = undefined; caixa.remove();
    // feito em outro aparelho (o resumo da página traz o de hoje)
    window.history.replaceState(null, "", "/tecnico");
    await abrirApp(RESUMO({ registro: { dia: HOJE, situacao: "FEITO" }, feitoHoje: { itens: [{ itemTemplateId: "i-pneu", valor: "OK", temFoto: false }], observacaoGeral: null } }), "uT2");
    expect($("[data-porteiro]")).toBeNull();
    await ate(() => !!$("[data-cartao='aHoje']"), "Meu dia");
    expect(tela()).not.toMatch(/checklist do veículo/i);
    await clicar($("[data-nav='perfil']"));
    await ate(() => !!$("[data-faixa-perfil]"), "Perfil");
    expect(tela()).not.toMatch(/checklist/i);
  });
});

describe("D13: as respostas que ficam no aparelho (pura)", () => {
  it("o feito guarda as respostas sem a foto; a correção sem foto nova mantém 'tem foto'; 'não vou usar' não mexe", async () => {
    const { feitoDoEnvio, feitoParaCorrigir } = await import("@/lib/checklist-diario/aparelho");
    const base = { clientId: "c", dia: HOJE, feitoEm: "x", veiculoId: "v1", templateId: "tpl" };
    const f1 = feitoDoEnvio(null, { ...base, situacao: "FEITO", itens: [{ itemTemplateId: "a", valor: "OK" }, { itemTemplateId: "f", foto: "data:image/jpeg;base64,AA" }], observacaoGeral: "obs" });
    expect(f1).toEqual({ dia: HOJE, veiculoId: "v1", itens: [{ itemTemplateId: "a", valor: "OK", temFoto: false }, { itemTemplateId: "f", valor: null, temFoto: true }], observacaoGeral: "obs" });
    expect(JSON.stringify(f1)).not.toContain("base64");
    const f2 = feitoDoEnvio(f1, { ...base, situacao: "FEITO", correcao: true, itens: [{ itemTemplateId: "a", valor: "NOK" }, { itemTemplateId: "f" }] });
    expect(f2!.itens).toEqual([{ itemTemplateId: "a", valor: "NOK", temFoto: false }, { itemTemplateId: "f", valor: null, temFoto: true }]);
    // um checklist novo (não correção) de outro dia não herda a foto
    expect(feitoDoEnvio(f1, { ...base, dia: "2027-01-05", situacao: "FEITO", itens: [{ itemTemplateId: "f" }] })!.itens).toEqual([{ itemTemplateId: "f", valor: null, temFoto: false }]);
    expect(feitoDoEnvio(f1, { ...base, situacao: "NAO_VAI_USAR", motivo: null } as any)).toBe(f1);
    // para corrigir: o do aparelho (hoje) vale sobre o da página; de outro dia, nenhum
    const pag = { dia: HOJE, itens: [], observacaoGeral: "página" };
    expect(feitoParaCorrigir({ ...GUARDADO_VAZIO, feito: f1 }, pag, HOJE)).toBe(f1);
    expect(feitoParaCorrigir({ ...GUARDADO_VAZIO, feito: { ...f1!, dia: ONTEM } }, pag, HOJE)).toBe(pag);
    expect(feitoParaCorrigir(null, { ...pag, dia: ONTEM }, HOJE)).toBeNull();
    expect(comEnvio(GUARDADO_VAZIO, { ...base, situacao: "FEITO", itens: [] }).feito).toEqual({ dia: HOJE, veiculoId: "v1", itens: [], observacaoGeral: null });
    // de outro veículo (a troca no meio do dia), nenhum
    expect([feitoParaCorrigir({ ...GUARDADO_VAZIO, feito: f1 }, null, HOJE, "v1"), feitoParaCorrigir({ ...GUARDADO_VAZIO, feito: f1 }, null, HOJE, "v2")]).toEqual([f1, null]);
  });
});
