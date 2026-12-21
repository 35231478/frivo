// @vitest-environment happy-dom
/**
 * App do técnico — "O que levar" e "Como chegar" num DOM de verdade, com o banco do aparelho de
 * verdade (IndexedDB via fake-indexeddb), o motor de sincronização real e as vistas trocando pela URL.
 *
 *  O QUE LEVAR
 *  - no Meu dia: um card com o resumo ("2 materiais · 2 OS" e, à direita, "0 de 2 separados"); um toque abre a TELA do que levar
 *    (PR5), com a soma do dia, de qual OS vem cada material e o "separei" (só no aparelho, por dia);
 *  - cada OS conta uma vez; OS concluída (no servidor ou no aparelho, ainda a enviar) sai da conta;
 *  - por OS: a marca no card e, na prévia da OS (o card abre a OS), a lista daquela OS;
 *  - na Agenda: um card por dia, que abre a tela daquele dia;
 *  - sem sinal: funciona com o que está no aparelho;
 *  - opção da empresa desligada: nada aparece, mesmo com a lista antiga guardada.
 *
 *  COMO CHEGAR
 *  - abre o app de mapas do aparelho (Google Maps, Waze e, no iPhone, Mapas da Apple);
 *  - sem endereço no cadastro: o botão fica apagado, com o porquê; com os dados do cliente ocultos, não aparece.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MotorSync } from "@/lib/tecnico/offline/motor";
import { CONFIG_APP_PADRAO, type ConfigApp } from "@/lib/tecnico/config-app";
import type { MaterialPrevisto } from "@/lib/tecnico/o-que-levar";
import type { CartaoTela, RetratoAtividade } from "@/lib/tecnico/offline/tipos";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/os/scanner-qr", () => ({ ScannerQR: () => null }));

const MEIO_DIA = Date.parse("2026-11-12T15:00:00.000Z"); // 12:00 em Brasília
const HOJE = "2026-11-12";
const AMANHA = "2026-11-13";
const ROTA = "https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=-23.5%2C-46.6";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1";
const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36";

const filtro = (q: number): MaterialPrevisto => ({ chave: "p:pFiltro|un", descricao: "Filtro G4", unidade: "un", quantidade: q });
const gas = (q: number): MaterialPrevisto => ({ chave: "p:pGas|kg", descricao: "Gás R410A", unidade: "kg", quantidade: q });
const fita = (q: number): MaterialPrevisto => ({ chave: "p:pFita|rl", descricao: "Fita isolante", unidade: "rl", quantidade: q });
const dreno = (q: number): MaterialPrevisto => ({ chave: "d:dreno|m", descricao: "Dreno", unidade: "m", quantidade: q });

let online = true;
let comMateriais = true;
let ajustarCartao: (c: any) => any = (c) => c;
const CARTOES: Record<string, Record<string, unknown>> = {
  aC: { hora: "09:00", cliente: "Padaria Pão Quente", status: "CONCLUIDA", materiais: [fita(3)] },                              // concluída: fora da conta
  aA: { hora: "13:00", cliente: "Hospital Santa Luzia", materiais: [filtro(2), gas(1.5)] },
  aB: { hora: "15:00", cliente: "Escola Viva", status: "EM_ANDAMENTO", materiais: [filtro(1)] },
  aS: { hora: "16:00", cliente: "Hospital Santa Luzia", osId: "os-aA", materiais: [filtro(2), gas(1.5)] },                        // a MESMA OS do aA
  aN: { hora: "17:00", cliente: "Cliente sem endereço", unidade: null, endereco: "", rota: null, materiais: [] },                 // sem endereço no cadastro
  aD: { hora: "10:00", cliente: "Mercado Bom Preço", dia: AMANHA, materiais: [dreno(3)] },
};
const DO_DIA = ["aC", "aA", "aB", "aS", "aN"];
function cartao(id: string): CartaoTela {
  const { materiais, ...resto } = CARTOES[id];
  return ajustarCartao({
    atividadeId: id, osId: `os-${id}`, osNumero: `OS-${id}`, titulo: "Atendimento", tipoOs: null, status: "AGENDADA", prioridade: "NORMAL",
    dataAgendada: null, dia: HOJE, duracaoMin: 60, telefone: null, unidade: "Matriz", endereco: "Av. Paulista, 1000 — São Paulo/SP", rota: ROTA,
    descricao: "Preventiva", equipamentos: 1, atendidos: 0, adicionais: 0, chamado: false, orientacao: "", avisos: {}, ...resto, ...(comMateriais && { materiais }),
  }) as CartaoTela;
}
const vazio = { semResposta: [], semFoto: [], semObservacao: [], formulario: null };
const info = { id: "eqA", titulo: "Split Sala 1", descricao: "Split Sala 1", fabricante: "Daikin", tag: null, numeroSerie: null, local: "Sala 1", unidade: "Matriz", ativo: true, tipo: { id: "te1", nome: "Split" } };
function retrato(id: string): RetratoAtividade {
  const c = cartao(id);
  return {
    cartao: c,
    execucao: {
      atividade: { id, titulo: "Atendimento", status: c.status, tipoOs: null }, os: { id: c.osId, numero: c.osNumero, status: "ABERTA", clienteId: "c1", unidadeId: "un1" },
      bloqueada: c.status === "CONCLUIDA", adicionais: [], avisos: {},
      equipamentos: [{ vinculoId: "v1", feito: false, observacao: null, equipamento: info, itens: [], respostas: {}, fotos: [], formulario: null, faltas: vazio, completo: false }],
      conclusao: { ok: false, semEquipamento: true, pendencias: [], atendidos: 0, naoAtendidos: 1, mensagem: null },
    },
    equipamentosUnidade: [{ ...info, tipoEquipamentoId: "te1", qr: null }], checklistsPorTipo: {}, cadastro: null, avisoCliente: null, geradoEm: new Date().toISOString(),
  } as unknown as RetratoAtividade;
}

const fetchFalso = vi.fn(async (url: string, init?: RequestInit) => {
  if (!online) throw new TypeError("Failed to fetch");
  const json = (c: unknown, status = 200) => new Response(JSON.stringify(c), { status, headers: { "content-type": "application/json" } });
  if (url === "/api/tecnico/meu-dia") return json({ tecnico: { id: "t1", nome: "João Silva" }, dia: HOJE, atividades: DO_DIA.map(cartao), anteriores: [] });
  if (url.startsWith("/api/tecnico/agenda")) return json({ tecnico: { id: "t1", nome: "João Silva" }, dias: [{ dia: HOJE, atividades: [cartao("aA")] }, { dia: AMANHA, atividades: [cartao("aD")] }] });
  if (url.startsWith("/api/tecnico/atividades/")) return json(retrato(decodeURIComponent(url.split("/").pop()!)));
  if (url === "/api/tecnico/sync") return json({ resultados: JSON.parse(String(init!.body)).operacoes.map((o: any) => ({ id: o.id, ok: true, status: 200, dados: {} })) });
  return json({}, 404);
});

let root: Root; let caixa: HTMLDivElement; let banco: BancoTecnico; let motor: MotorSync;
const novoMotor = () => { motor = new MotorSync(banco, { fetch: fetchFalso as unknown as typeof fetch, online: () => online, agora: () => Date.now() }); };
const usarAparelho = (ua: string) => Object.defineProperty(window.navigator, "userAgent", { configurable: true, get: () => ua });
/** O teste confere o link, não sai da página: o toque num link de mapa não vira navegação de verdade (sem rede no teste) */
const naoNavegar = (e: Event) => { if ((e.target as Element | null)?.closest?.("a[target='_blank']")) e.preventDefault(); };

beforeAll(async () => {
  await Promise.all([import("@/components/tecnico/contexto"), import("@/components/tecnico/meu-dia"), import("@/components/tecnico/execucao"), import("@/components/tecnico/rota"), import("@/components/ui/avisos")]);
}, 120_000);
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(MEIO_DIA);
  (globalThis as any).indexedDB = new IDBFactory();
  online = true; comMateriais = true; ajustarCartao = (c) => c; fetchFalso.mockClear();
  vi.stubGlobal("fetch", fetchFalso);
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => online });
  usarAparelho(ANDROID);
  window.localStorage.clear();
  banco = await BancoTecnico.abrir("uT");
  novoMotor();
  window.history.replaceState(null, "", "/tecnico");
  window.addEventListener("click", naoNavegar, true);
});
afterEach(() => {
  window.removeEventListener("click", naoNavegar, true);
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
const card = (id: string) => $(`[data-cartao="${id}"]`);
const linhas = (raiz: Element | null) => [...(raiz?.querySelectorAll("[data-material]") ?? [])].map((l) => `${l.getAttribute("data-material")}|${texto(l.querySelector("[data-material-quantidade]"))}`);
/** As ações da linha, na ordem (a ação de ícone vale pelo nome acessível: "Como chegar") */
const acoes = (id: string) => [...(card(id)?.querySelectorAll("[data-acoes-cartao] a, [data-acoes-cartao] button") ?? [])].map((b) => texto(b) || b.getAttribute("aria-label"));
const blocoDoDia = () => $("[data-o-que-levar-dia]");
const vista = () => $("[data-vista]")?.getAttribute("data-vista") ?? null;
/** A tela "O que levar" (PR5): abre pelo card e espera a lista */
async function abrirTelaLevar(bloco: Element | null = blocoDoDia()) {
  await clicar(bloco);
  await esperarAte(() => vista() === "levar" && !!$("[data-lista-materiais], [data-levar-vazio]"), "tela O que levar");
  await esperar();
}
const separei = (material: string) => $<HTMLInputElement>(`[data-material="${material}"] [data-separei]`)!;

async function abrirApp(config: Partial<ConfigApp> = {}, url = "/tecnico") {
  const { ProvedorTecnico, useVista } = await import("@/components/tecnico/contexto");
  const { MeuDia, Agenda } = await import("@/components/tecnico/meu-dia");
  const { VistaOs } = await import("@/components/tecnico/execucao");
  const { VistaOQueLevar } = await import("@/components/tecnico/o-que-levar");
  const { Avisos } = await import("@/components/ui/avisos");
  function Vistas() {
    const v = useVista();
    if (!v) return null;
    if (v.ver === "os") return createElement(VistaOs, { key: v.a, atividadeId: v.a, equipamentoId: v.e, camera: v.cam });
    if (v.ver === "levar") return createElement(VistaOQueLevar, { key: v.dia ?? "hoje", dia: v.dia });
    return createElement(v.ver === "agenda" ? Agenda : MeuDia);
  }
  window.history.replaceState(null, "", url);
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(ProvedorTecnico, { usuario: USUARIO, config: { ...CONFIG_APP_PADRAO, ...config }, motorPronto: motor, children: [createElement(Avisos, { key: "avisos" }), createElement(Vistas, { key: "vistas" })] })); });
  await esperarAte(() => !!$("[data-vista]") && !$("[data-carregando]") && !$(".animate-spin"), "tela carregada");
  await esperar();
}
const abrirMeuDia = async (config: Partial<ConfigApp> = {}) => { await abrirApp(config); await esperarAte(() => $$("[data-cartao]").length === DO_DIA.length, "os cards do dia"); await esperar(); };
async function reabrir(config: Partial<ConfigApp> = {}, url = "/tecnico") {
  act(() => root.unmount()); caixa.remove(); document.body.innerHTML = "";
  novoMotor();
  await abrirApp(config, url);
}

describe("O que levar — Meu dia", () => {
  it("um CARD com o resumo do dia; um toque abre a TELA do que levar — cada OS uma vez, concluída fora", async () => {
    await abrirMeuDia();
    const bloco = blocoDoDia()!;
    expect(bloco).toBeTruthy();
    // O resumo e o "separei" em pedaços separados (sem "·": docs/padrao-visual-app-tecnico.md)
    expect(texto(bloco.querySelector("[data-resumo-o-que-levar]"))).toBe("2 materiais · 2 OS");
    expect(texto(bloco.querySelector("[data-separados-o-que-levar]"))).toBe("0 de 2 separados");
    expect(texto(bloco)).toBe("O que levar hoje2 materiais · 2 OS0 de 2 separados");
    expect(bloco.getAttribute("data-materiais")).toBe("2");
    expect(bloco.getAttribute("data-os")).toBe("2");
    expect(bloco.className).toContain("touch-target");
    expect(bloco.querySelector("[data-lista-materiais]")).toBeNull(); // a lista não polui o Meu dia
    await abrirTelaLevar();
    expect(window.location.search).toBe("?ver=levar");
    // Filtro: 2 (OS do hospital, UMA vez — ela tem duas atividades hoje) + 1 (escola) = 3. A fita da OS concluída não entra
    expect(linhas($("[data-lista-materiais]"))).toEqual(["Filtro G4|3 un", "Gás R410A|1,5 kg"]);
    // de qual OS vem cada material (para carregar na ordem das paradas)
    expect($$("[data-origem-material]").map((o) => texto(o))).toEqual(["OS-aA · OS-aB", "OS-aA"]);
    // Varredura g1-52: o dia e, à direita, a contagem (sem o ícone no título)
    expect(texto($("[data-dia-resumo-levar]"))).toBe("Hoje");
    expect(texto($("[data-contagem-levar]"))).toBe("2 materiais · 2 OS");
    expect($("[data-vista=levar] h1 .lucide-package")).toBeNull();
    // A18: a nota vai para o (i) do título, fora do meio da tela
    const dica = $("h1 [data-nota-previsao] [data-dica]")!;
    expect(texto(document.getElementById(dica.getAttribute("aria-describedby")!))).toBe("Previsão pelo que foi lançado nas OS. O “separei” fica só neste aparelho; o que for usado é registrado na OS.");
  });

  it("SEPAREI: marca por material, fica no aparelho (sem gravar nada na OS), o Meu dia mostra o progresso; 'Desmarcar tudo'", async () => {
    await abrirMeuDia();
    await abrirTelaLevar();
    expect(texto($("[data-separados]"))).toBe("0 de 2 separados");
    await act(async () => { separei("Filtro G4").click(); });
    await esperar();
    expect(separei("Filtro G4").checked).toBe(true);
    expect($("[data-material='Filtro G4']")!.hasAttribute("data-separado")).toBe(true);
    expect(texto($("[data-separados]"))).toBe("1 de 2 separados");
    // nada vai ao servidor nem à fila: é o checklist de quem carrega o veículo
    expect((await banco.fila()).length).toBe(0);
    expect(await banco.ler("levarSeparado")).toEqual({ [HOJE]: ["p:pFiltro|un"] });
    // volta ao Meu dia: o card mostra o progresso; reabrir o app (sem sinal) mantém a marca
    online = false;
    await reabrir();
    await esperarAte(() => !!blocoDoDia(), "card do dia");
    expect(texto(blocoDoDia())).toBe("O que levar hoje2 materiais · 2 OS1 de 2 separados");
    await abrirTelaLevar();
    await act(async () => { separei("Gás R410A").click(); });
    await esperar();
    expect(texto($("[data-separados]"))).toBe("Tudo separado");
    await clicar($("[data-desmarcar-separados]"));
    expect(texto($("[data-separados]"))).toBe("0 de 2 separados");
    expect($("[data-desmarcar-separados]")).toBeNull();
  });

  it("o bloco vem logo depois da OS de agora (e das paradas), antes das que vêm depois, e não mostra valor nenhum", async () => {
    await abrirMeuDia();
    // Nova tela inicial (direção A): o cartão de destaque é a primeira coisa; o "O que levar" vem antes de "Depois"
    const ordem = $$("[data-o-que-levar-dia], [data-destaque], [data-secao-depois]").map((e) => (e.hasAttribute("data-o-que-levar-dia") ? "bloco" : e.hasAttribute("data-destaque") ? "destaque" : "depois"));
    expect(ordem).toEqual(["destaque", "bloco", "depois"]);
    await abrirTelaLevar();
    expect(texto($("[data-vista='levar']"))).not.toMatch(/R\$|valor|custo/i);
  });

  it("POR OS: a marca no card (quantos materiais) e, na prévia da OS (o card abre a OS), a lista daquela OS", async () => {
    await abrirMeuDia();
    expect(card("aA")!.querySelector("[data-materiais-cartao]")?.textContent?.trim()).toBe("2 materiais");
    expect(card("aB")!.querySelector("[data-materiais-cartao]")?.textContent?.trim()).toBe("1 material");
    expect(card("aC")!.querySelector("[data-materiais-cartao]")).toBeNull(); // concluída: não há mais o que levar
    expect(card("aN")!.querySelector("[data-materiais-cartao]")).toBeNull(); // OS sem material previsto
    expect(card("aA")!.querySelector("[data-o-que-levar-os]")).toBeNull();
    await clicar(card("aA")!.querySelector("[data-corpo-cartao]"));
    await esperarAte(() => vista() === "os-antes-de-chegar", "prévia da OS");
    const daOs = $("[data-o-que-levar-os]")!;
    expect(daOs.getAttribute("data-o-que-levar-os")).toBe("os-aA");
    // Varredura g1-53: o título de grupo do app (sem caixa alta), com a contagem à direita
    expect(texto(daOs.querySelector("h4 > span"))).toBe("O que levar");
    expect(texto(daOs.querySelector("h4 [data-contagem-o-que-levar-os]"))).toBe("2 materiais");
    expect(daOs.querySelector("h4")!.className).not.toContain("uppercase");
    expect(linhas(daOs)).toEqual(["Filtro G4|2 un", "Gás R410A|1,5 kg"]);
    // Card sem material previsto: a prévia abre sem a lista
    await reabrir();
    await esperarAte(() => !!card("aN"), "Meu dia");
    await clicar(card("aN")!.querySelector("[data-corpo-cartao]"));
    await esperarAte(() => vista() === "os-antes-de-chegar", "prévia da OS");
    expect($("[data-o-que-levar-os]")).toBeNull();
  });

  it("OS que o técnico já CONCLUIU no aparelho (sem sinal, ainda a enviar) sai da conta do dia", async () => {
    await abrirMeuDia();
    online = false;
    await act(async () => { await motor.registrar([{ tipo: "concluir", atividadeId: "aB", dados: {} } as any]); });
    await esperarAte(() => blocoDoDia()?.getAttribute("data-os") === "1", "a OS concluída no aparelho saiu da conta");
    expect(texto(blocoDoDia())).toBe("O que levar hoje2 materiais · 1 OS0 de 2 separados");
    await abrirTelaLevar();
    expect(linhas($("[data-lista-materiais]"))).toEqual(["Filtro G4|2 un", "Gás R410A|1,5 kg"]);
  });

  it("SEM SINAL: o que levar vem da lista guardada no aparelho", async () => {
    await motor.baixarLista("meuDia", "/api/tecnico/meu-dia");
    online = false;
    await abrirMeuDia();
    expect($("[data-origem='aparelho']")).toBeTruthy();
    expect(texto(blocoDoDia())).toBe("O que levar hoje2 materiais · 2 OS0 de 2 separados");
    await abrirTelaLevar();
    expect(linhas($("[data-lista-materiais]"))).toEqual(["Filtro G4|3 un", "Gás R410A|1,5 kg"]);
  });

  it("OPÇÃO DA EMPRESA DESLIGADA: nada aparece — nem com a lista antiga (com materiais) ainda guardada no aparelho", async () => {
    await motor.baixarLista("meuDia", "/api/tecnico/meu-dia"); // lista baixada quando a opção estava ligada
    await motor.prepararSemSinal(DO_DIA); // e as OS guardadas, para a prévia abrir sem sinal
    online = false;
    await abrirMeuDia({ oQueLevar: false });
    expect(blocoDoDia()).toBeNull();
    expect($$("[data-materiais-cartao]")).toEqual([]);
    await clicar(card("aA")!.querySelector("[data-corpo-cartao]"));
    await esperarAte(() => vista() === "os-antes-de-chegar", "prévia da OS");
    expect($("[data-o-que-levar-os]")).toBeNull();
    expect(texto()).not.toMatch(/O que levar|Filtro G4/);
  });

  it("o servidor não mandou material (opção desligada lá, ou lista de uma versão antiga): a tela segue inteira, sem bloco", async () => {
    comMateriais = false;
    await abrirMeuDia();
    expect($$("[data-cartao]")).toHaveLength(DO_DIA.length);
    expect(blocoDoDia()).toBeNull();
    expect($$("[data-materiais-cartao]")).toEqual([]);
  });

  it("dia sem material previsto (só OS sem composição): o bloco não aparece", async () => {
    ajustarCartao = (c) => ({ ...c, ...(c.materiais && { materiais: [] }) });
    await abrirMeuDia();
    expect(blocoDoDia()).toBeNull();
  });
});

describe("O que levar — Agenda e dentro da OS", () => {
  it("AGENDA: um card por dia, que abre a tela daquele dia (com o 'separei' do dia, separado do de hoje)", async () => {
    await abrirApp({}, "/tecnico?ver=agenda");
    await esperarAte(() => $$("[data-cartao]").length === 2, "agenda");
    const blocos = $$("[data-o-que-levar-dia]");
    expect(blocos.map((b) => texto(b))).toEqual(["O que levar neste dia2 materiais · 1 OS0 de 2 separados", "O que levar neste dia1 material · 1 OS0 de 1 separado"]);
    await abrirTelaLevar(blocos[1]);
    expect(window.location.search).toBe(`?ver=levar&dia=${AMANHA}`);
    expect($("[data-vista='levar']")!.getAttribute("data-dia-levar")).toBe(AMANHA);
    expect(linhas($("[data-lista-materiais]"))).toEqual(["Dreno|3 m"]);
    await act(async () => { separei("Dreno").click(); });
    await esperar();
    expect(texto($("[data-separados]"))).toBe("Tudo separado");
    expect(await banco.ler("levarSeparado")).toEqual({ [AMANHA]: ["d:dreno|m"] });
    // o voltar leva à Agenda, onde o dia de amanhã mostra o separado e o de hoje não
    await clicar($("[data-vista='levar'] button"));
    await esperarAte(() => $$("[data-o-que-levar-dia]").length === 2, "agenda de novo");
    expect($$("[data-o-que-levar-dia]").map((b) => b.getAttribute("data-separados"))).toEqual(["0/2", "1/1"]);
  });

  it("A10 (auditoria 05/12): o card de HOJE na Agenda abre a lista DA AGENDA (a mesma do card) e o voltar leva à Agenda", async () => {
    await abrirMeuDia(); // o Meu dia guardado no aparelho tem mais OS hoje do que a Agenda (a lista não pode vir dele)
    await reabrir({}, "/tecnico?ver=agenda");
    await esperarAte(() => $$("[data-cartao]").length === 2, "agenda");
    const [deHoje] = $$("[data-o-que-levar-dia]");
    expect(texto(deHoje.querySelector("[data-resumo-o-que-levar]"))).toBe("2 materiais · 1 OS");
    await abrirTelaLevar(deHoje);
    expect(window.location.search).toBe(`?ver=levar&dia=${HOJE}`);
    expect(texto($("[data-dia-resumo-levar]"))).toBe("Hoje");
    expect(texto($("[data-contagem-levar]"))).toBe("2 materiais · 1 OS");
    expect(linhas($("[data-lista-materiais]"))).toEqual(["Filtro G4|2 un", "Gás R410A|1,5 kg"]);
    const voltar = $("[data-vista='levar'] button")!;
    expect(texto(voltar)).toBe("Agenda");
    await clicar(voltar);
    await esperarAte(() => vista() === "agenda", "de volta à Agenda");
    expect(window.location.search).toBe("?ver=agenda");
  });

  it("DENTRO DA OS: fora da tela da execução; em 'Detalhes' (um toque), os materiais daquela OS", async () => {
    await abrirApp({}, "/tecnico?ver=os&a=aB");
    await esperarAte(() => $("[data-vista]")?.getAttribute("data-vista") === "os" && !!$("[data-abrir-detalhes]"), "OS aberta");
    expect($("[data-o-que-levar-os]")).toBeNull(); // não disputa com a execução
    await clicar($("[data-abrir-detalhes]"));
    const daOs = $("[data-detalhes-os] [data-o-que-levar-os]")!;
    expect(texto(daOs.querySelector("h4 > span"))).toBe("O que levar");
    expect(texto(daOs.querySelector("h4 [data-contagem-o-que-levar-os]"))).toBe("1 material");
    expect(linhas(daOs)).toEqual(["Filtro G4|1 un"]);
    // Com a opção desligada, a OS abre sem o bloco (nem em Detalhes)
    await reabrir({ oQueLevar: false }, "/tecnico?ver=os&a=aB");
    await esperarAte(() => $("[data-vista]")?.getAttribute("data-vista") === "os", "OS aberta");
    await clicar($("[data-abrir-detalhes]"));
    expect($("[data-o-que-levar-os]")).toBeNull();
  });
});

describe("Como chegar — o botão de rota", () => {
  it("o botão se chama 'Como chegar', é um link de verdade para o mapa e pergunta o app na primeira vez", async () => {
    // P-17: a aB (em andamento) pausada, para a aA seguir a próxima com o "Cheguei" ao lado do "Como chegar" (sem a
    // pausa, a aA perde o "Cheguei" enquanto a aB está em andamento: tests/unit/app-p02-p17-meu-dia*.test.ts)
    ajustarCartao = (c) => (c.atividadeId === "aB" ? { ...c, pausa: { clientId: "pz", motivo: "Aguardando peça", inicio: "2026-11-12T14:00:00.000Z", impedimento: false } } : c);
    await abrirMeuDia();
    // Nova tela inicial: a rota fica no cartão de destaque (a OS de agora), ao lado do botão grande
    expect(acoes("aA")).toEqual(["Cheguei", "Como chegar", "Avisar que estou a caminho"]);
    expect(acoes("aS")).toEqual([]); // as de "Depois" são compactas: tocar abre a OS (a rota fica no topo dela)
    const link = card("aA")!.querySelector<HTMLAnchorElement>("[data-rota]")!;
    expect(link.getAttribute("aria-label")).toBe("Como chegar");
    expect(link.getAttribute("href")).toBe(ROTA);
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.className).toContain("touch-target");
    await clicar(link);
    // Android: Google Maps e Waze (o Mapas da Apple não existe nesse aparelho)
    expect($$("[data-abrir-rota]").map((a) => `${a.getAttribute("data-abrir-rota")}|${texto(a)}`)).toEqual(["google|Google Maps", "waze|Waze"]);
    expect($("[data-abrir-rota='waze']")!.getAttribute("href")).toBe("https://waze.com/ul?ll=-23.5%2C-46.6&navigate=yes");
  });

  it("no iPHONE o Mapas da Apple entra na escolha; escolhido, fica lembrado e o botão passa a abrir direto nele", async () => {
    usarAparelho(IPHONE);
    await abrirMeuDia();
    // a aB em andamento é o destaque (com a rota)
    await clicar(card("aB")!.querySelector("[data-rota]"));
    expect($$("[data-abrir-rota]").map((a) => texto(a))).toEqual(["Google Maps", "Waze", "Mapas da Apple"]);
    const apple = $<HTMLAnchorElement>("[data-abrir-rota='apple']")!;
    expect(apple.getAttribute("href")).toBe("https://maps.apple.com/?daddr=-23.5%2C-46.6&dirflg=d");
    await clicar(apple);
    expect(window.localStorage.getItem("frivo:app-rota")).toBe("apple");
    expect($("[data-escolher-rota]")).toBeNull();
    const link = card("aB")!.querySelector<HTMLAnchorElement>("[data-rota]")!;
    expect(link.getAttribute("data-app-rota")).toBe("apple");
    expect(link.getAttribute("href")).toBe("https://maps.apple.com/?daddr=-23.5%2C-46.6&dirflg=d");
  });

  it("'Mapas da Apple' lembrado num aparelho que NÃO é Apple: o botão volta a perguntar (e o link segue sendo o do Google)", async () => {
    window.localStorage.setItem("frivo:app-rota", "apple");
    await abrirMeuDia();
    const link = card("aB")!.querySelector<HTMLAnchorElement>("[data-rota]")!;
    expect(link.getAttribute("data-app-rota")).toBeNull();
    expect(link.getAttribute("href")).toBe(ROTA);
    await clicar(link);
    expect($$("[data-abrir-rota]").map((a) => a.getAttribute("data-abrir-rota"))).toEqual(["google", "waze"]);
  });

  it("SEM ENDEREÇO no cadastro: o botão fica no lugar, apagado, com o porquê — e o 'Cheguei' continua valendo", async () => {
    // a aN (sem endereço) é a OS de agora: as outras do dia já terminaram
    ajustarCartao = (c) => (c.atividadeId === "aN" ? c : { ...c, status: "CONCLUIDA" });
    await abrirMeuDia();
    expect($("[data-destaque]")!.getAttribute("data-destaque")).toBe("aN");
    const semEndereco = card("aN")!.querySelector<HTMLButtonElement>("[data-rota-sem-endereco]")!;
    expect(semEndereco).toBeTruthy();
    expect(semEndereco.disabled).toBe(true);
    expect(semEndereco.getAttribute("aria-label")).toBe("Como chegar: sem endereço no cadastro");
    // o porquê fica no lugar do endereço, na linha
    expect(texto(card("aN")!.querySelector("[data-aviso-sem-endereco]"))).toBe("Sem endereço no cadastro");
    expect(card("aN")!.querySelector("[data-rota]")).toBeNull();
    // Os cards com endereço não ganham o aviso
    expect(card("aA")!.querySelector("[data-rota-sem-endereco], [data-aviso-sem-endereco]")).toBeNull();
    expect(card("aN")!.querySelector("[data-cheguei]")).not.toBeNull();
    // o "Cheguei" continua valendo: o cartão abre a OS, e o rodapé dela tem o "Cheguei"
    await clicar(card("aN")!.querySelector("[data-corpo-cartao]"));
    await esperarAte(() => vista() === "os-antes-de-chegar", "prévia da OS");
    expect($("[data-rodape-os] [data-cheguei]")).toBeTruthy();
  });

  it("PRIVACIDADE: com 'Exibir dados do cliente' desligado não há rota nem aviso de endereço (não é falta de cadastro)", async () => {
    await abrirMeuDia({ exibirDadosCliente: false });
    for (const id of DO_DIA) { expect(card(id)!.querySelector("[data-rota]"), id).toBeNull(); expect(card(id)!.querySelector("[data-rota-sem-endereco]"), id).toBeNull(); }
    expect(texto()).not.toMatch(/Como chegar|Sem endereço|Paulista/);
  });

  it("cartão que o servidor já mandou SEM os dados do cliente (chave desligada depois): também não é 'sem endereço'", async () => {
    ajustarCartao = (c) => ({ ...c, cliente: "", unidade: null, endereco: "", rota: null });
    await abrirMeuDia();
    expect($$("[data-rota-sem-endereco]")).toEqual([]);
    expect($$("[data-rota]")).toEqual([]);
  });

  // P-19: a Rota do topo vale antes de iniciar (aA, agendada) e com a OS em andamento (aB); antes (T1 (1)) ela sumia ao
  // iniciar. O mesmo botão, com o mesmo link e o mesmo "Sem endereço"
  it("DENTRO DA OS: com endereço, 'Rota' no topo (antes de iniciar e em andamento); sem endereço no cadastro, o botão apagado com o aviso", async () => {
    await abrirApp({}, "/tecnico?ver=os&a=aB");
    await esperarAte(() => $("[data-vista]")?.getAttribute("data-vista") === "os" && !!$("[data-topo-os] [data-rota]"), "OS em andamento com rota");
    expect($("[data-topo-os] [data-acoes-topo] [data-rota]")!.getAttribute("aria-label")).toBe("Como chegar"); // direção A: o ícone no cartão
    expect($("[data-topo-os] [data-rota]")!.getAttribute("href")).toBe(ROTA);
    expect($("[data-topo-os] [data-rota]")!.getAttribute("target")).toBe("_blank");
    expect($("[data-topo-os] [data-rota-sem-endereco]")).toBeNull();
    ajustarCartao = (c) => (c.atividadeId === "aB" ? { ...c, endereco: "", rota: null } : c);
    await reabrir({}, "/tecnico?ver=os&a=aB");
    await esperarAte(() => !!$("[data-topo-os] [data-rota-sem-endereco]"), "OS em andamento sem endereço");
    expect(texto($("[data-topo-os] [data-aviso-sem-endereco]"))).toBe("Sem endereço no cadastro"); // direção A: a rota apagada e o porquê embaixo do local
    expect($("[data-topo-os] [data-rota]")).toBeNull();
    ajustarCartao = (c) => c;
    // a empresa esconde os dados do cliente: em andamento também não há Rota nem "Sem endereço" (a regra de antes)
    await reabrir({ exibirDadosCliente: false }, "/tecnico?ver=os&a=aB");
    await esperarAte(() => $("[data-vista]")?.getAttribute("data-vista") === "os" && !!$("[data-topo-os]"), "OS em andamento sem dados do cliente");
    expect($("[data-topo-os] [data-rota], [data-topo-os] [data-rota-sem-endereco]")).toBeNull();
    await reabrir({}, "/tecnico?ver=os&a=aA");
    await esperarAte(() => $("[data-vista]")?.getAttribute("data-vista") === "os-antes-de-chegar" && !!$("header [data-rota]"), "OS com rota");
    expect($("header [data-rota]")!.getAttribute("aria-label")).toBe("Como chegar");
    expect($("header [data-rota-sem-endereco]")).toBeNull();
    ajustarCartao = (c) => (c.atividadeId === "aA" ? { ...c, endereco: "", rota: null } : c);
    await reabrir({}, "/tecnico?ver=os&a=aA");
    await esperarAte(() => !!$("header [data-rota-sem-endereco]"), "OS sem endereço");
    expect(texto($("header [data-aviso-sem-endereco]"))).toBe("Sem endereço no cadastro");
    expect($("header [data-rota-sem-endereco]")!.getAttribute("aria-label")).toBe("Como chegar: sem endereço no cadastro"); // o ícone do cartão (direção A)
    expect($("header [data-rota]")).toBeNull();
  });

  it("PERFIL: a preferência do app de rota oferece o Mapas da Apple só em aparelho Apple", async () => {
    const { PreferenciaRota } = await import("@/components/tecnico/rota");
    const montar = async () => {
      caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
      await act(async () => { root.render(createElement(PreferenciaRota)); });
      await esperar(2);
    };
    await montar();
    expect($$("[data-opcao-rota]").map((b) => texto(b))).toEqual(["Perguntar", "Google Maps", "Waze"]);
    expect(texto($("[data-preferencia-rota]"))).toContain("App que abre em “Como chegar”, neste aparelho.");
    act(() => root.unmount()); caixa.remove();
    usarAparelho(IPHONE);
    await montar();
    expect($$("[data-opcao-rota]").map((b) => texto(b))).toEqual(["Perguntar", "Google Maps", "Waze", "Mapas da Apple"]);
    await clicar($("[data-opcao-rota='apple']"));
    expect(window.localStorage.getItem("frivo:app-rota")).toBe("apple");
    expect($("[data-opcao-rota='apple']")!.getAttribute("aria-pressed")).toBe("true");
  });
});
