// @vitest-environment happy-dom
/**
 * App do TÉCNICO — as telas num DOM de verdade (happy-dom), com o banco do aparelho de verdade
 * (IndexedDB via fake-indexeddb) e o motor de sincronização real contra um "servidor" simulado:
 *  - Meu dia: cartões na ordem do horário (cliente, endereço, rota no mapa, horário, situação, nº de
 *    equipamentos); sem sinal mostra o que ficou guardado;
 *  - execução guiada: TUDO OK marca só os sem resposta; "Atenção" só salva com foto + observação;
 *    medição só aceita número (vírgula vale) e grava número + unidade; concluir equipamento leva ao
 *    próximo; serviço extra entra na MESMA OS; concluir mostra o que falta (trava da Etapa 1);
 *  - SEM SINAL: tudo isso fica na fila do aparelho (nada é enviado) e o indicador diz "Offline";
 *    o sinal volta → sobe tudo e o indicador fica "Sincronizado";
 *  - regras puras: quem é técnico puro, para onde o middleware leva, cartão (endereço/rota/hora).
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { PRESETS, montarPermissoes, permissoesTotais } from "@/lib/permissoes";
import { destinoModoTecnico, ehTecnicoPuro, emModoTecnico } from "@/lib/tecnico/modo";
import { aplicarPrivacidade, enderecoEmLinha, horaMarcada, linkDoApp, linkRota, linkWaze, ordenarDoDia } from "@/lib/tecnico/cartao";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MotorSync } from "@/lib/tecnico/offline/motor";
import type { RetratoAtividade } from "@/lib/tecnico/offline/tipos";

vi.mock("@/lib/imagem-cliente", () => ({
  FOTO_GALERIA: { ladoMax: 1280, qualidade: 0.8 },
  reduzirImagem: vi.fn(async () => ({ imagem: { dataUrl: "data:image/jpeg;base64,/9j/FOTO", largura: 10, altura: 10, bytes: 9 }, qualidade: {} })),
  // A marca d'água carimba no <canvas> (sem canvas no happy-dom): no teste é passthrough (a foto não
  // muda) e as linhas do carimbo são conferidas pelo spy.
  aplicarMarcaDagua: vi.fn(async (dataUrl: string) => dataUrl),
}));
vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));

/* ───────── dados ───────── */
const item = (id: string, texto: string, extra: Record<string, unknown> = {}) =>
  ({ id, texto, pedirFoto: false, pedirObservacao: false, ativo: true, ordem: 1, tipoResposta: "OK_ATENCAO_NA" as const, unidade: null, ...extra });
const ITENS = [item("i1", "Limpeza dos filtros", { pedirFoto: true }), item("i2", "Dreno e bandeja"), item("m1", "Pressão de sucção", { tipoResposta: "MEDICAO", unidade: "psi" })];
const vazio = { semResposta: [], semFoto: [], semObservacao: [], formulario: null };
const info = (id: string, titulo: string) => ({ id, titulo, descricao: titulo, fabricante: "Daikin FTXS", tag: id === "eqA" ? "AC-01" : null, numeroSerie: null, local: "Sala 1", unidade: "Matriz", ativo: true, tipo: { id: "te1", nome: "Split" } });
const cartao = (atividadeId: string, hora: string | null, cliente: string, extra: Record<string, unknown> = {}) => ({
  atividadeId, osId: `os-${atividadeId}`, osNumero: `OS-${atividadeId}`, titulo: "Preventiva", tipoOs: { nome: "Preventiva", cor: "#0EA5E9" }, status: "AGENDADA", prioridade: "NORMAL",
  dataAgendada: "2026-10-20T11:30:00.000Z", dia: "2026-10-20", hora, duracaoMin: 60, cliente, telefone: "1133334444", unidade: "Matriz",
  endereco: "Av. Paulista, 1000 — São Paulo/SP", rota: "https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=-23.5%2C-46.6", descricao: "Preventiva mensal",
  equipamentos: 2, atendidos: 0, adicionais: 0, ...extra,
});
/**
 * A OS só abre depois do "Cheguei" do card. Nos testes da EXECUÇÃO o técnico já chegou (o servidor
 * manda a chegada de hoje); os do Meu dia começam antes da chegada (`jaChegou = false`).
 */
let jaChegou = true;
/** A1: o equipamento em abas (Antes › Checklist › Depois) é a opção "em abas" do tipo de OS (o padrão é o automático) */
const TIPO_EM_ABAS = { id: "toAbas", nome: "Preventiva", cor: "#0EA5E9", etapasEquipamento: "ANTES_DEPOIS_ABAS", abaMateriais: true, checklistGeral: true };
function retrato(atividadeId = "aA"): RetratoAtividade {
  return {
    cartao: cartao(atividadeId, "08:30", "Hospital Santa Luzia"),
    execucao: {
      atividade: { id: atividadeId, titulo: "Preventiva", status: "AGENDADA", tipoOs: TIPO_EM_ABAS },
      os: { id: `os-${atividadeId}`, numero: `OS-${atividadeId}`, status: "ABERTA", clienteId: "c1", unidadeId: "un1" },
      bloqueada: false,
      equipamentos: [
        { vinculoId: "v1", feito: false, observacao: null, equipamento: info("eqA", "Split Sala 1"), itens: ITENS, respostas: {}, fotos: [], formulario: null, faltas: vazio, completo: false },
        { vinculoId: "v2", feito: false, observacao: null, equipamento: info("eqB", "Split Sala 2"), itens: ITENS, respostas: {}, fotos: [], formulario: null, faltas: vazio, completo: false },
      ],
      adicionais: [],
      conclusao: { ok: false, semEquipamento: true, pendencias: [], atendidos: 0, naoAtendidos: 2, mensagem: null },
      avisos: jaChegou ? { CHEGOU: { em: new Date().toISOString(), status: "ENVIADO" } } : {},
    },
    equipamentosUnidade: [{ ...info("eqN", "Split Sala 3"), tipoEquipamentoId: "te1", qr: null }],
    checklistsPorTipo: { te1: ITENS },
    geradoEm: new Date().toISOString(),
  } as unknown as RetratoAtividade;
}

/* ───────── servidor simulado + aparelho ───────── */
let online = true;
let enviadas: { tipo: string; dados?: any; valor?: unknown; equipamentoIds?: string[]; itemId?: string }[] = [];
const meuDia = { tecnico: { id: "t1", nome: "João Silva" }, dia: "2026-10-20", atividades: [cartao("aB", "08:30", "Padaria Pão Quente"), cartao("aA", "14:00", "Hospital Santa Luzia"), cartao("aG", null, "Escola Viva")], anteriores: [] };
/** Deixa um teste mexer no retrato que o "servidor" manda (ex.: um adicional já avaliado) */
let ajustarRetrato: (r: RetratoAtividade) => RetratoAtividade = (r) => r;
/** Segura a resposta do Meu dia (para ver a tela carregando) */
let segurarMeuDia: Promise<void> | null = null;
/** A resposta da Agenda (null = o "servidor" não conhece a rota: erro) */
let agenda: unknown = null;
const fetchFalso = vi.fn(async (url: string, init?: RequestInit) => {
  if (!online) throw new TypeError("Failed to fetch");
  if (segurarMeuDia && url === "/api/tecnico/meu-dia") await segurarMeuDia;
  const json = (c: unknown, status = 200) => new Response(JSON.stringify(c), { status, headers: { "content-type": "application/json" } });
  if (url === "/api/tecnico/meu-dia") return json(meuDia);
  if (agenda && url.startsWith("/api/tecnico/agenda")) return json(agenda);
  if (url.startsWith("/api/tecnico/atividades/")) return json(ajustarRetrato(retrato(decodeURIComponent(url.split("/").pop()!))));
  if (url === "/api/tecnico/sync") {
    const { operacoes } = JSON.parse(String(init!.body));
    // a 1ª abertura da atividade vai como "visualizada" (parte 14; teste próprio abaixo): fora das contas destes testes
    enviadas.push(...operacoes.filter((o: any) => o.tipo !== "visualizada"));
    return json({ resultados: operacoes.map((o: any) => ({ id: o.id, ok: true, status: 200, dados: {} })) });
  }
  return json({}, 404);
});

let root: Root;
let caixa: HTMLDivElement;
let banco: BancoTecnico;
let motor: MotorSync;

beforeAll(async () => {
  await Promise.all([import("@/components/tecnico/contexto"), import("@/components/tecnico/meu-dia"), import("@/components/tecnico/execucao"), import("@/components/tecnico/indicador-sync")]);
}, 120_000);

beforeEach(async () => {
  (globalThis as any).indexedDB = new IDBFactory();
  online = true; enviadas = []; fetchFalso.mockClear(); segurarMeuDia = null; agenda = null; ajustarRetrato = (r) => r; jaChegou = true;
  window.localStorage.clear();
  banco = await BancoTecnico.abrir("uT");
  motor = new MotorSync(banco, { fetch: fetchFalso as unknown as typeof fetch, online: () => online });
  window.history.replaceState(null, "", "/tecnico");
});
afterEach(() => {
  if (root) act(() => root.unmount());
  caixa?.remove();
  root = undefined as unknown as Root; caixa = undefined as unknown as HTMLDivElement;
  banco.fechar();
});

const USUARIO = { id: "uT", nome: "João Silva", email: "joao@clima.com", empresaNome: "Clima Total", podeGravar: true };
/** Quem está no app (o teste do acesso só de consulta troca e devolve) */
let usuarioDoTeste = USUARIO;
async function montar(filho: any, config?: any) {
  const { ProvedorTecnico } = await import("@/components/tecnico/contexto");
  const { IndicadorSync } = await import("@/components/tecnico/indicador-sync");
  const { useTecnico } = await import("@/components/tecnico/contexto");
  function Topo() { const { estado } = useTecnico(); return createElement(IndicadorSync, { estado }); }
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root.render(createElement(ProvedorTecnico, { usuario: usuarioDoTeste, config, motorPronto: motor, children: [createElement(Topo, { key: "t" }), createElement("div", { key: "c" }, filho)] })); });
  await esperar();
}
const esperar = async (n = 8) => { for (let i = 0; i < n; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
async function esperarAte(cond: () => boolean, msg = "condição") {
  for (let i = 0; i < 80; i++) { if (cond()) return; await esperar(1); }
  throw new Error(`não aconteceu: ${msg}`);
}
const $ = <T extends Element = HTMLElement>(sel: string) => caixa.querySelector(sel) as T | null;
const $$ = (sel: string) => [...caixa.querySelectorAll(sel)] as HTMLElement[];
const clicar = async (el: Element | null) => { expect(el).not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
/**
 * "Concluir atividade": o botão principal do rodapé ou, com equipamento ainda por fazer, o item do menu "Mais opções"
 * (A18: o ⋯ fica na barra fina do topo e a folha abre no body, fora da barra)
 */
const concluirAtividade = async () => {
  if (!$("[data-concluir-atividade]")) await clicar($("[data-mais-acoes]"));
  await clicar(document.body.querySelector("[data-concluir-atividade]"));
};
async function digitar(el: Element | null, v: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => { Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
}
async function sair(el: Element | null) { await act(async () => { (el as HTMLElement).dispatchEvent(new FocusEvent("focusout", { bubbles: true })); }); await esperar(); }
async function foto(input: Element | null) {
  expect(input).not.toBeNull();
  await act(async () => {
    Object.defineProperty(input, "files", { configurable: true, value: [new File([new Uint8Array([1, 2, 3])], "foto.jpg", { type: "image/jpeg" })] });
    input!.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await esperar();
}
// sem a "visualizada" da 1ª abertura (parte 14: o teste dela lê banco.fila() direto)
const fila = async () => (await banco.fila()).filter((o) => o.tipo !== "visualizada");
const situacao = () => $("[data-sync]")?.getAttribute("data-sync");

async function abrirOs(atividadeId = "aA", equipamentoId?: string, config?: any) {
  const { VistaOs } = await import("@/components/tecnico/execucao");
  await montar(createElement(VistaOs, { atividadeId, equipamentoId }), config);
  await esperarAte(() => !!$("[data-vista]") && $("[data-vista]")!.getAttribute("data-vista") !== null && !caixa.querySelector(".animate-spin:not([data-sync] *)"), "OS carregada");
}

/* ═════════════════════════ regras puras ═════════════════════════ */
describe("modo técnico (puro, roda no middleware)", () => {
  it("técnico puro = perfil que cabe no de Técnico e vê OS; admin, supervisor, financeiro e perfil com algo a mais NÃO", () => {
    expect(ehTecnicoPuro("TECNICO", PRESETS.TECNICO)).toBe(true);
    expect(ehTecnicoPuro("OPERADOR", PRESETS.TECNICO)).toBe(true); // vale o perfil, não o rótulo
    expect(ehTecnicoPuro("OPERADOR", PRESETS.AUXILIAR)).toBe(true);
    expect(ehTecnicoPuro("ADMIN", PRESETS.TECNICO)).toBe(false);
    expect(ehTecnicoPuro("SUPER_ADMIN", PRESETS.TECNICO)).toBe(false);
    expect(ehTecnicoPuro("OPERADOR", PRESETS.SUPERVISOR)).toBe(false);
    expect(ehTecnicoPuro("OPERADOR", PRESETS.FINANCEIRO)).toBe(false);
    expect(ehTecnicoPuro("OPERADOR", montarPermissoes({ ordens: ["visualizar"], clientes: ["visualizar"] }))).toBe(false); // uma permissão a mais
    expect(ehTecnicoPuro("OPERADOR", montarPermissoes({ equipamentos: ["visualizar"] }))).toBe(false); // não vê OS
    expect(ehTecnicoPuro("OPERADOR", null)).toBe(false);
    // O papel TECNICO está SEMPRE no app (painel travado), com ou sem vínculo — sem vínculo não vê OS.
    expect(emModoTecnico({ role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: "t1" })).toBe(true);
    expect(emModoTecnico({ role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: null })).toBe(true);
    // Técnico puro por PERMISSÃO (sem o papel TECNICO) só entra no modo quando ligado a um técnico.
    expect(emModoTecnico({ role: "OPERADOR", permissoes: PRESETS.TECNICO, tecnicoId: "t1" })).toBe(true);
    expect(emModoTecnico({ role: "OPERADOR", permissoes: PRESETS.TECNICO, tecnicoId: null })).toBe(false);
    expect(emModoTecnico({ role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: "t1" })).toBe(false);
  });

  it("para onde o técnico puro vai: o sistema leva a Meu dia; link antigo de execução abre a mesma atividade no app", () => {
    // G12 (UX-3): área do escritório leva ao app COM aviso; a raiz é só a entrada (sem aviso)
    expect(destinoModoTecnico("/dashboard")).toBe("/tecnico?aviso=restrito");
    expect(destinoModoTecnico("/")).toBe("/tecnico");
    expect(destinoModoTecnico("/ordens")).toBe("/tecnico?aviso=restrito");
    expect(destinoModoTecnico("/clientes/123")).toBe("/tecnico?aviso=restrito");
    expect(destinoModoTecnico("/ordens/os1/atividades/at9/executar")).toBe("/tecnico?ver=os&a=at9");
    expect(destinoModoTecnico("/tecnicos")).toBe("/tecnico?aviso=restrito"); // cadastro de técnicos ≠ app do técnico
    for (const livre of ["/tecnico", "/veiculos/checklist", "/sem-permissao", "/offline", "/api/tecnico/sync", "/api/ordens/1"]) expect(destinoModoTecnico(livre)).toBeNull();
  });

  it("cartão: endereço numa linha, rota (coordenadas ou endereço), hora (meia-noite = sem horário), ordem do dia", () => {
    expect(enderecoEmLinha({ logradouro: "Rua A", numero: "10", complemento: "sala 2", bairro: "Centro", cidade: "Santos", estado: "SP" })).toBe("Rua A, 10 (sala 2) — Centro, Santos/SP");
    expect(enderecoEmLinha({ cidade: "Santos" })).toBe("Santos");
    expect(enderecoEmLinha(null)).toBe("");
    expect(linkRota({ latitude: -23.5, longitude: -46.6, logradouro: "x" })).toBe("https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=-23.5%2C-46.6");
    expect(linkRota({ latitude: 0, longitude: 0, logradouro: "Rua A", cidade: "Santos", cep: "11000-000" })).toContain("destination=Rua%20A%20%E2%80%94%20Santos%2011000-000");
    expect(linkRota({})).toBeNull();
    expect(horaMarcada("2026-10-20T11:30:00.000Z")).toBe("08:30"); // Brasília
    expect(horaMarcada("2026-10-20T03:00:00.000Z")).toBeNull();
    const l = [{ dataAgendada: "2026-10-20T17:00:00Z", hora: "14:00", osNumero: "OS-2" }, { dataAgendada: "2026-10-20T03:00:00Z", hora: null, osNumero: "OS-1" }, { dataAgendada: "2026-10-20T11:30:00Z", hora: "08:30", osNumero: "OS-3" }];
    expect(ordenarDoDia(l).map((x) => x.osNumero)).toEqual(["OS-3", "OS-2", "OS-1"]);
  });

  it("medição digitada no celular: vírgula decimal, negativo, vazio; texto inválido não vira número", async () => {
    const { lerNumero } = await import("@/components/tecnico/equipamento");
    expect([lerNumero("12,5"), lerNumero("-3"), lerNumero(" 118.5 "), lerNumero("1.234,5"), lerNumero("")]).toEqual([12.5, -3, 118.5, 1234.5, null]);
    expect(lerNumero("abc")).toBeNaN();
    expect(lerNumero("12,5,1")).toBeNaN();
  });
});

/* ═════════════════════════ telas ═════════════════════════ */
describe("Meu dia", () => {
  beforeEach(() => { jaChegou = false; });
  it("cartões na ordem do servidor (horário): a próxima em destaque (tipo, local, equipamentos e rota) e as outras em Depois; prepara as OS para abrir sem sinal", async () => {
    const { MeuDia } = await import("@/components/tecnico/meu-dia");
    await montar(createElement(MeuDia));
    await esperarAte(() => $$("[data-cartao]").length === 3, "3 cartões");
    expect($$("[data-cartao]").map((c) => c.getAttribute("data-cartao"))).toEqual(["aB", "aA", "aG"]);
    expect($$("[data-hora]").map((h) => h.textContent)).toEqual(["08:30", "14:00", "Sem hora"]);
    // Nova tela inicial (direção A): a próxima é o cartão de destaque; as outras ficam em "Depois", compactas
    const d = $("[data-destaque]")!;
    expect(d.getAttribute("data-destaque")).toBe("aB");
    expect(d.querySelector("[data-equipamentos-destaque]")!.textContent).toContain("Equipamentos");
    expect(d.querySelector<HTMLAnchorElement>("[data-rota]")!.href).toContain("google.com/maps/dir/");
    expect([...$("[data-secao-depois]")!.querySelectorAll("[data-cartao]")].map((x) => x.getAttribute("data-cartao"))).toEqual(["aA", "aG"]);
    const c = $("[data-cartao=aA]")!;
    // o tipo de OS e para onde ele vai (print real de 20/12): o CLIENTE e a cidade; a unidade "Matriz" (genérica, do
    // cliente de uma unidade só) não entra; sem a barra colorida na esquerda
    expect(c.querySelector("[data-tipo-os-texto]")!.textContent).toBe("Preventiva");
    expect(c.querySelector("[data-cliente-os]")!.textContent).toBe("Hospital Santa Luzia");
    expect(c.querySelector("[data-cidade-os]")!.textContent).toContain("São Paulo");
    expect(c.querySelector("[data-unidade-os]")).toBeNull();
    expect(c.querySelector("[data-cor-tipo], [data-barra-tipo]")).toBeNull();
    // o topo: a data pequena (longa, sem saudação nem nome), "Hoje" e a quantidade de serviços
    expect($("h1")!.textContent).toBe("Hoje");
    expect($("[data-data-dia]")!.textContent).toMatch(/^(Domingo|Segunda-feira|Terça-feira|Quarta-feira|Quinta-feira|Sexta-feira|Sábado), \d{1,2} de [a-zç]+$/);
    expect($("[data-resumo-dia]")!.textContent).toBe("3 serviços");
    expect(caixa.textContent).not.toMatch(/Bom dia|Boa tarde|Boa noite|João/);
    // as 3 OS ficam guardadas no aparelho
    await esperarAte(() => fetchFalso.mock.calls.filter(([u]) => String(u).startsWith("/api/tecnico/atividades/")).length === 3, "retratos baixados");
    await esperar();
    expect((await banco.retratos()).map((r) => r.atividadeId).sort()).toEqual(["aA", "aB", "aG"]);
    // PR5: tocar no cartão abre a OS — antes de chegar, a PRÉVIA (só leitura; a execução abre pelo "Cheguei")
    await clicar(c.querySelector("[data-corpo-cartao]"));
    expect(window.location.search).toBe("?ver=os&a=aA");
  });

  it("SEM SINAL: mostra o Meu dia guardado e o aviso diz 'Sem internet' com a hora da lista", async () => {
    await motor.baixarLista("meuDia", "/api/tecnico/meu-dia");
    online = false;
    const { MeuDia } = await import("@/components/tecnico/meu-dia");
    await montar(createElement(MeuDia));
    await esperarAte(() => $$("[data-cartao]").length === 3, "cartões guardados");
    await esperarAte(() => situacao() === "offline", "offline");
    await esperarAte(() => !!$("[data-aviso-conexao=sem-internet]"), "aviso sem internet");
    expect($("[data-aviso-conexao]")!.getAttribute("data-origem")).toBe("aparelho");
    expect($("[data-aviso-conexao]")!.textContent).toMatch(/^Sem internet\. Lista guardada às \d\d:\d\d\.$/);
  });
});

describe("Um dia inteiro (23/12)", () => {
  it("servidor lento: a lista de hoje guardada aparece sem esperar por ele, sem aviso de falha; a nova entra quando chega", async () => {
    const { chaveDiaBR } = await import("@/lib/fuso");
    const { MeuDia } = await import("@/components/tecnico/meu-dia");
    const original = { dia: meuDia.dia, atividades: meuDia.atividades };
    let soltar = () => {};
    try {
      meuDia.dia = chaveDiaBR(new Date())!;
      await motor.baixarLista("meuDia", "/api/tecnico/meu-dia");
      meuDia.atividades = original.atividades.slice(0, 2); // o escritório tirou uma enquanto isso
      segurarMeuDia = new Promise<void>((r) => { soltar = r; });
      await montar(createElement(MeuDia));
      await esperarAte(() => $$("[data-cartao]").length === 3, "a lista guardada");
      expect($("[data-aviso-conexao]")).toBeNull();
      soltar();
      await esperarAte(() => $$("[data-cartao]").length === 2, "a lista nova");
    } finally { soltar(); Object.assign(meuDia, original); }
  });

  it("dois técnicos na mesma OS: o Concluir busca a cópia nova; o que o colega já fez some do que falta", async () => {
    // Só a Sala 1, atendida: falta o checklist; depois, o colega o respondeu
    const incompleta = (feita: boolean) => (r: RetratoAtividade) => {
      const x = r.execucao as any;
      const resposta = { status: "OK", observacao: null, valor: null, unidade: null };
      x.equipamentos = x.equipamentos.slice(0, 1).map((e: any) => ({ ...e, feito: true, completo: feita, itens: ITENS.slice(1, 2), respostas: feita ? { i2: resposta } : {} }));
      x.conclusao = { ...x.conclusao, ok: feita, semEquipamento: false, atendidos: 1, naoAtendidos: 0 };
      return r;
    };
    ajustarRetrato = incompleta(false);
    await abrirOs();
    const pedidos = () => fetchFalso.mock.calls.filter(([u]) => String(u).endsWith("/api/tecnico/atividades/aA")).length;
    const antes = pedidos();
    ajustarRetrato = incompleta(true); // o colega terminou, e este celular ainda não sabe
    await concluirAtividade();
    await esperarAte(() => pedidos() > antes, "a cópia nova pedida");
    await esperarAte(() => !(document.body.textContent ?? "").includes("Antes de concluir"), "sem nada faltando");
    expect(document.body.querySelector("[role=dialog]")?.textContent).toContain("Concluir atividade");
  });
});

describe("Meu dia — lapidado (Etapa 2a)", () => {
  beforeEach(() => { jaChegou = false; });
  /** Os botões e links das ações de uma linha, na ordem (a ação de ícone vale pelo nome acessível) */
  const acoes = (linha: Element) => [...linha.querySelectorAll("[data-acoes-cartao] a, [data-acoes-cartao] button")].map((b) => b.textContent?.trim() || b.getAttribute("aria-label"));
  const abrirMeuDia = async (config?: any, n = 3) => {
    const { MeuDia } = await import("@/components/tecnico/meu-dia");
    await montar(createElement(MeuDia), config);
    if (n) await esperarAte(() => $$("[data-cartao]").length === n, `${n} cartões`);
  };

  it("permissões do app: 'Exibir dados do cliente' DESLIGADO — cartão sem nome, unidade, endereço nem rota; o resto fica", async () => {
    await abrirMeuDia(cfg({ exibirDadosCliente: false }));
    const c = $("[data-cartao=aA]")!;
    for (const oculto of ["Hospital Santa Luzia", "Av. Paulista", "Matriz"]) expect(c.textContent, oculto).not.toContain(oculto);
    expect(c.querySelector("[data-tipo-os-texto]")!.textContent).toBe("Preventiva"); // identifica pelo tipo de OS (T1 (14))
    expect(c.querySelector("[data-os-linha]")!.textContent).toBe("OS-aA");
    expect(c.querySelector("[data-local-os], [data-cliente-os]")).toBeNull();
    expect($$("[data-rota], [data-rota-sem-endereco]")).toEqual([]); // sem "Como chegar"
    // o que ele precisa para o dia continua: horário, equipamentos — e o "Cheguei" (na próxima OS, em destaque)
    expect(c.querySelector("[data-hora]")!.textContent).toBe("14:00");
    expect($("[data-cartao=aB] [data-equipamentos-destaque]")).not.toBeNull();
    expect($("[data-cartao=aB] [data-cheguei]")).not.toBeNull();
    expect($$("[data-ligar]")).toEqual([]); // o "Ligar" saiu da linha
  });

  it("pedido do cliente (PC-1): o cliente exige o pedido antes da execução — a próxima OS avisa antes do 'Cheguei'; outra OS diz 'Aguardando pedido' na linha; sem a exigência, nada", async () => {
    const proxima = meuDia.atividades.find((c) => c.atividadeId === "aB") as Record<string, unknown>;
    const outra = meuDia.atividades.find((c) => c.atividadeId === "aA") as Record<string, unknown>;
    proxima.aguardandoPedido = true;
    outra.aguardandoPedido = true;
    try {
      await abrirMeuDia();
      // o bloqueio é a exceção da regra "sem frase": junto do "Cheguei", o porquê inteiro
      expect($("[data-cartao=aB] [data-cartao-aguardando-pedido]")!.textContent).toBe("Aguardando pedido do cliente: o escritório precisa informar o pedido antes do início.");
      expect($("[data-cartao=aB] [data-linha-aguardando-pedido]")).toBeNull(); // não repete
      expect($("[data-cartao=aA] [data-linha-aguardando-pedido]")!.textContent).toBe("Aguardando pedido");
      expect($("[data-cartao=aG] [data-cartao-aguardando-pedido], [data-cartao=aG] [data-linha-aguardando-pedido]")).toBeNull();
    } finally { delete proxima.aguardandoPedido; delete outra.aguardandoPedido; }
  });

  it("o card não tem mais 'Ligar' (com ou sem 'Exibir contatos'); com os dados do cliente desligados, some a rota e ficam 'Cheguei' e 'A caminho'", async () => {
    await abrirMeuDia();
    const c = $("[data-cartao=aA]")!;
    expect(c.querySelector("[data-ligar]")).toBeNull();
    expect(c.textContent).not.toContain("Ligar");
    expect($$("a[href^='tel:']")).toEqual([]);
    // Na próxima OS (o destaque): "Cheguei", a rota e o "A caminho" discreto embaixo; as de depois, compactas, sem
    // ações (tocar abre). Sem Câmera (a foto é no local)
    expect(acoes($("[data-cartao=aB]")!)).toEqual(["Como chegar", "Cheguei", "Avisar que estou a caminho"]);
    expect(acoes(c)).toEqual([]);
    expect(c.textContent).toContain("Hospital Santa Luzia");
    act(() => root.unmount()); caixa.remove();
    await abrirMeuDia(cfg({ exibirDadosCliente: false, exibirContatosCliente: false }));
    expect(acoes($("[data-cartao=aB]")!)).toEqual(["Cheguei", "Avisar que estou a caminho"]);
    expect($$("[data-local-os]")).toEqual([]); // sem os dados do cliente: nem cliente, nem unidade, nem cidade
    for (const id of ["aA", "aG"]) expect(acoes($(`[data-cartao=${id}]`)!), id).toEqual([]);
    expect($$("[data-rota]")).toEqual([]);
    expect($$("a[href^='tel:']")).toEqual([]);
    expect($$("[data-camera-cartao]")).toEqual([]);
  });

  it("o servidor já mandou o cartão sem os dados (chave desligada depois da página aberta): a tela não quebra nem mostra vazio", async () => {
    const original = meuDia.atividades;
    meuDia.atividades = original.map((c) => aplicarPrivacidade(c, { exibirDadosCliente: false, exibirContatosCliente: false }));
    try {
      await abrirMeuDia(); // config da página ainda "tudo ligado"
      const c = $("[data-cartao=aA]")!;
      expect(c.querySelector("[data-tipo-os-texto]")!.textContent).toBe("Preventiva");
      expect(c.querySelector("[data-os-linha]")!.textContent).toBe("OS-aA");
      // Sem rota (não veio) e sem "Sem endereço" (não é falta de cadastro): na próxima ficam "Cheguei" e "A caminho"
      expect(acoes($("[data-cartao=aB]")!)).toEqual(["Cheguei", "Avisar que estou a caminho"]);
      expect(acoes(c)).toEqual([]);
      expect($$("[data-rota], [data-rota-sem-endereco], [data-aviso-sem-endereco]")).toEqual([]);
      expect(c.querySelector("[data-ligar]")).toBeNull();
    } finally { meuDia.atividades = original; }
  });

  it("carregando: esqueleto até a lista chegar", async () => {
    let soltar!: () => void;
    segurarMeuDia = new Promise((r) => { soltar = r; });
    await abrirMeuDia(undefined, 0);
    expect($("[data-carregando]")).not.toBeNull();
    expect($$("[data-cartao]")).toEqual([]);
    soltar();
    await esperarAte(() => $$("[data-cartao]").length === 3, "lista chegou");
    expect($("[data-carregando]")).toBeNull();
  });

  it("vazio: 'Nada agendado hoje', sem contador nem destaque, com 'Ver agenda' (≥44px)", async () => {
    const original = meuDia.atividades;
    meuDia.atividades = [];
    try {
      await abrirMeuDia(undefined, 0);
      await esperarAte(() => !!$("[data-dia-vazio]"), "estado vazio");
      expect($("[data-dia-vazio] p")!.textContent).toBe("Nada agendado hoje.");
      expect($("[data-resumo-dia]")).toBeNull();
      expect($("[data-destaque]")).toBeNull();
      const atalho = $("[data-dia-vazio] button")!;
      expect(atalho.textContent).toBe("Ver agenda");
      expect(atalho.className).toContain("touch-target");
      await clicar(atalho);
      expect(window.location.search).toBe("?ver=agenda");
    } finally { meuDia.atividades = original; }
  });

  it("sem internet e sem nada guardado: explica e deixa tentar de novo (não quebra); o sinal volta e a lista aparece", async () => {
    online = false;
    await abrirMeuDia(undefined, 0);
    await esperarAte(() => !!$("[data-sem-dados]"), "aviso sem dados");
    expect($("[data-sem-dados]")!.textContent).toContain("Sem sinal e nada guardado ainda");
    expect($$("[data-cartao]")).toEqual([]);
    online = true;
    await clicar($("[data-sem-dados] button"));
    await esperarAte(() => $$("[data-cartao]").length === 3, "lista depois do sinal");
    expect($("[data-sem-dados]")).toBeNull();
  });

  it("A9 (auditoria 05/12): Agenda sem sinal ou com erro do servidor e nada guardado — explica e tenta de novo; o sinal volta e ela recarrega sozinha", async () => {
    const { Agenda } = await import("@/components/tecnico/meu-dia");
    // o "servidor" não conhece a agenda (erro): antes, a tela ficava em branco
    await montar(createElement(Agenda));
    await esperarAte(() => !!$("[data-sem-dados]"), "aviso sem dados na Agenda");
    // C2 (auditoria 05/12): com sinal e o servidor em erro, o aviso diz isso (não "Sem sinal")
    expect($("[data-sem-dados]")!.getAttribute("data-sem-dados")).toBe("erro");
    expect($("[data-sem-dados]")!.textContent).toContain("Não foi possível baixar a sua agenda");
    expect($("[data-sem-dados]")!.textContent).not.toMatch(/sem sinal/i);
    expect($("[data-carregando]")).toBeNull();
    // o servidor volta a responder e o sinal "volta": a Agenda recarrega sem o técnico tocar
    fetchFalso.mockImplementationOnce(async (url: string) => {
      expect(url).toBe("/api/tecnico/agenda?dias=14");
      return new Response(JSON.stringify({ tecnico: meuDia.tecnico, dias: [{ dia: "2026-10-20", atividades: meuDia.atividades }] }), { status: 200 });
    });
    await act(async () => { window.dispatchEvent(new Event("online")); });
    await esperarAte(() => $$("[data-cartao]").length === 3, "agenda depois do sinal");
    expect($("[data-sem-dados]")).toBeNull();
  });

  it("Varredura g1-13: a Agenda mostra as 'Começadas antes' no topo, como o Meu dia", async () => {
    const { Agenda } = await import("@/components/tecnico/meu-dia");
    const antiga = { ...(meuDia.atividades[0] as any), atividadeId: "aV", osNumero: "OS-V", status: "EM_ANDAMENTO", dia: "2026-10-18" };
    agenda = { tecnico: meuDia.tecnico, dias: [{ dia: "2026-10-20", atividades: meuDia.atividades }], anteriores: [antiga] };
    await montar(createElement(Agenda));
    await esperarAte(() => $$("[data-cartao]").length === 4, "agenda com a começada antes");
    const grupo = $("[data-agenda-anteriores]")!;
    expect(grupo.querySelector("h2")!.textContent).toBe("Começadas antes1 OS");
    expect([...grupo.querySelectorAll("[data-cartao]")].map((c) => c.getAttribute("data-cartao"))).toEqual(["aV"]);
    expect($("[data-agenda-vazia]")).toBeNull();
  });

  it("Varredura g1-14: Agenda sem nenhuma OS: 'Nenhuma OS agendada'", async () => {
    const { Agenda } = await import("@/components/tecnico/meu-dia");
    agenda = { tecnico: meuDia.tecnico, dias: [], anteriores: [] };
    await montar(createElement(Agenda));
    await esperarAte(() => !!$("[data-agenda-vazia]"), "agenda vazia");
    expect($("[data-agenda-vazia]")!.textContent).toBe("Nenhuma OS agendada.");
    expect($("[data-agenda-anteriores]")).toBeNull();
  });

  it("Varredura g1-50: sem técnico ligado, a frase curta e o porquê no (i)", async () => {
    const { Agenda, PORQUE_SEM_TECNICO } = await import("@/components/tecnico/meu-dia");
    agenda = { tecnico: null, aviso: "Seu usuário não está ligado a um colaborador ativo. Fale com o escritório.", dias: [] };
    await montar(createElement(Agenda));
    await esperarAte(() => !!$("[data-aviso-agenda]"), "o aviso");
    expect($("[data-aviso-agenda]")!.textContent!.trim()).toBe("Seu usuário não está ligado a um colaborador ativo. Fale com o escritório.");
    const dica = $("[data-aviso-agenda] [data-dica]")!;
    expect(document.getElementById(dica.getAttribute("aria-describedby")!)!.textContent).toBe(PORQUE_SEM_TECNICO);
    expect(PORQUE_SEM_TECNICO).toBe("O app liga o login ao colaborador pelo mesmo e-mail do cadastro de Colaboradores. O escritório confere esse cadastro.");
    expect($("[data-agenda-vazia]")).toBeNull();
  });

  it("contador do dia e a PRÓXIMA: conta o que ele já concluiu no aparelho (sem sinal) e diz que a lista é a guardada", async () => {
    await abrirMeuDia();
    // de início: nada concluído, a primeira do horário é a próxima (o cartão de destaque)
    expect($("[data-progresso-dia]")).toBeNull(); // a barra do dia saiu do topo (a do destaque conta os equipamentos)
    expect($("[data-resumo-dia]")!.textContent).toBe("3 serviços");
    expect($$("[data-proxima]").map((c) => c.getAttribute("data-cartao"))).toEqual(["aB"]);
    expect($("[data-destaque]")!.getAttribute("data-destaque")).toBe("aB");
    expect($("[data-aviso-conexao]")).toBeNull(); // veio do servidor: sem aviso nenhum (o "Atualizado às" saiu)
    act(() => root.unmount()); caixa.remove();

    online = false;
    await motor.registrar([{ tipo: "concluir", atividadeId: "aB", dados: {} }]);
    await abrirMeuDia();
    expect($("[data-resumo-dia]")!.textContent).toBe("1 de 3 feitos");
    // a concluída desce para "Concluídas", e a seguinte vira o destaque
    expect($("[data-cartao=aB] [data-status]")!.textContent).toBe("Concluída");
    expect([...$("[data-secao-encerradas]")!.querySelectorAll("[data-cartao]")].map((c) => c.getAttribute("data-cartao"))).toEqual(["aB"]);
    expect($$("[data-proxima]").map((c) => c.getAttribute("data-cartao"))).toEqual(["aA"]);
    await esperarAte(() => !!$("[data-aviso-conexao=sem-internet]"), "aviso sem internet");
    expect($("[data-aviso-conexao]")!.textContent).toMatch(/^Sem internet\. Lista guardada às \d\d:\d\d\. 1 gravação no celular, sobe quando voltar\.$/);
  });

  it("o contador do topo conta só os serviços de HOJE: a OS parada de outro dia fica na seção dela (print real de 20/12)", async () => {
    const original = meuDia.anteriores;
    meuDia.anteriores = [{ ...cartao("aV", "09:00", "Indústria Alfa"), dia: "2026-10-12", status: "EM_ANDAMENTO", pausa: { clientId: "pV", motivo: "Chuva", inicio: "2026-10-12T15:00:00.000Z", impedimento: true } }] as never;
    try {
      await abrirMeuDia(undefined, 4); // as 3 de hoje e a parada
      expect($("[data-resumo-dia]")!.textContent).toBe("3 serviços");
      expect([...$("[data-secao-parado]")!.querySelectorAll("[data-cartao]")].map((c) => c.getAttribute("data-cartao"))).toEqual(["aV"]);
      expect($("[data-secao-parado] [data-os-linha]")?.textContent).toMatch(/^OS-/); // 23/12: o parado também diz qual OS é
    } finally { meuDia.anteriores = original; }
  });

  it("selo de prioridade só quando merece destaque; toque ≥44px no cartão e nas ações", async () => {
    const original = meuDia.atividades;
    meuDia.atividades = [cartao("aB", "08:30", "Padaria Pão Quente", { prioridade: "URGENTE" }), cartao("aA", "14:00", "Hospital Santa Luzia")];
    try {
      await abrirMeuDia(undefined, 2);
      expect($("[data-cartao=aB] [data-prioridade]")!.textContent).toBe("Urgente");
      expect($("[data-cartao=aA] [data-prioridade]")).toBeNull();
      // a prioridade é texto (sem pílula): peso, sem fundo
      expect($("[data-cartao=aB] [data-prioridade]")!.className).not.toMatch(/\bbg-|rounded-full/);
      // o local sempre inteiro (sem cortar com reticências)
      const local = $("[data-cartao=aA] [data-local-os]")!;
      expect(local.className).not.toMatch(/line-clamp|truncate/);
      expect(local.querySelector("[data-cliente-os]")!.textContent).toBe("Hospital Santa Luzia");
      for (const el of [$("[data-cartao=aA] button"), $("[data-cartao=aB] [data-corpo-cartao]"), $("[data-cartao=aB] [data-rota]"), $("[data-cartao=aB] [data-cheguei]"), $("[data-cartao=aB] [data-aviso=A_CAMINHO]")]) expect(el!.className).toContain("touch-target");
    } finally { meuDia.atividades = original; }
  });

  it("ROTA: na 1ª vez pergunta o app (Google Maps ou Waze), lembra neste aparelho e passa a abrir direto; o Perfil troca", async () => {
    const naoNavegar = (e: Event) => e.preventDefault(); // o teste não sai da página
    document.addEventListener("click", naoNavegar, true);
    try {
      await abrirMeuDia();
      // A rota fica no cartão de destaque (a próxima, aB); as compactas de "Depois" não têm ação
      const link = (id = "aB") => $<HTMLAnchorElement>(`[data-cartao=${id}] [data-rota]`)!;
      expect(link().href).toContain("google.com/maps/dir/"); // link de verdade mesmo antes de escolher
      await clicar(link());
      expect($("[data-escolher-rota]")).not.toBeNull();
      expect($<HTMLAnchorElement>("[data-abrir-rota=google]")!.href).toContain("google.com/maps/dir/");
      expect($<HTMLAnchorElement>("[data-abrir-rota=waze]")!.href).toBe("https://waze.com/ul?ll=-23.5%2C-46.6&navigate=yes");
      await clicar($("[data-abrir-rota=waze]"));
      expect(window.localStorage.getItem("frivo:app-rota")).toBe("waze");
      expect($("[data-escolher-rota]")).toBeNull();
      // todos os cartões passam a abrir o Waze direto (sem perguntar)
      expect(link().href).toBe("https://waze.com/ul?ll=-23.5%2C-46.6&navigate=yes");
      expect(link().getAttribute("data-app-rota")).toBe("waze");
      await clicar(link());
      expect($("[data-escolher-rota]")).toBeNull();
      act(() => root.unmount()); caixa.remove();

      // Perfil: troca o app lembrado, ou volta a perguntar
      const { PreferenciaRota } = await import("@/components/tecnico/rota");
      await montar(createElement(PreferenciaRota));
      expect($("[data-opcao-rota=waze]")!.getAttribute("aria-pressed")).toBe("true");
      await clicar($("[data-opcao-rota=google]"));
      expect(window.localStorage.getItem("frivo:app-rota")).toBe("google");
      expect($("[data-opcao-rota=google]")!.getAttribute("aria-pressed")).toBe("true");
      await clicar($("[data-opcao-rota=perguntar]"));
      expect(window.localStorage.getItem("frivo:app-rota")).toBeNull();
    } finally { document.removeEventListener("click", naoNavegar, true); }
  });

  it("regras puras: link do Waze (coordenada ou endereço), app escolhido e privacidade do cartão", () => {
    const comCoord = linkRota({ latitude: -23.56, longitude: -46.65 })!;
    const comEndereco = linkRota({ logradouro: "Rua das Flores", numero: "10", cidade: "Santos", estado: "SP" })!;
    expect(linkWaze(comCoord)).toBe("https://waze.com/ul?ll=-23.56%2C-46.65&navigate=yes");
    expect(linkWaze(comEndereco)).toBe(`https://waze.com/ul?q=${encodeURIComponent("Rua das Flores, 10 — Santos/SP")}&navigate=yes`);
    expect([linkWaze(null), linkWaze(""), linkWaze("não é url"), linkWaze("https://www.google.com/maps")]).toEqual([null, null, null, null]);
    expect(linkDoApp(comCoord, "google")).toBe(comCoord);
    expect(linkDoApp(comCoord, "waze")).toBe(linkWaze(comCoord));
    expect(linkDoApp("https://www.google.com/maps", "waze")).toBe("https://www.google.com/maps"); // sem destino: fica no Google

    const c = cartao("aA", "14:00", "Hospital Santa Luzia");
    expect(aplicarPrivacidade(c, { exibirDadosCliente: true, exibirContatosCliente: true })).toEqual(c);
    // Sem os dados do cliente saem nome, unidade, endereço e rota; a descrição do SERVIÇO fica (o técnico precisa dela)
    expect(aplicarPrivacidade(c, { exibirDadosCliente: false, exibirContatosCliente: true }))
      .toEqual({ ...c, cliente: "", unidade: null, endereco: "", rota: null });
    expect(aplicarPrivacidade(c, { exibirDadosCliente: true, exibirContatosCliente: false })).toEqual({ ...c, telefone: null });
  });
});

describe("Visualizado em (parte 14): a 1ª abertura da atividade vai na fila", () => {
  it("abrir a OS sem sinal grava UMA 'visualizada' (com a hora do toque); reabrir não grava outra; não inicia a atividade; o sinal volta e sobe", async () => {
    await motor.baixarRetrato("aA");
    online = false;
    await abrirOs("aA");
    for (let i = 0; i < 40 && !(await banco.fila()).length; i++) await esperar(1);
    const fila1 = await banco.fila();
    expect(fila1.map((o) => [o.tipo, o.atividadeId, o.estado])).toEqual([["visualizada", "aA", "pendente"]]);
    expect(typeof (fila1[0] as any).em).toBe("string"); // a hora do toque, para o servidor
    act(() => root.unmount()); caixa.remove();
    await abrirOs("aA");
    expect((await banco.fila()).filter((o) => o.tipo === "visualizada")).toHaveLength(1);
    expect($("[data-vista]")).not.toBeNull();
    // o sinal volta: a "visualizada" sobe ao servidor
    online = true;
    await motor.sincronizar(true);
    const enviouVisualizada = () => fetchFalso.mock.calls.some(([u, init]: any[]) => u === "/api/tecnico/sync" && String(init?.body).includes('"visualizada"'));
    for (let i = 0; i < 40 && !enviouVisualizada(); i++) await esperar(1);
    expect(enviouVisualizada()).toBe(true);
  });
});

describe("acesso só de consulta (OS › Visualizar; varredura do app, 22/12)", () => {
  it("abrir a OS não grava nada (o servidor recusaria e o app ficava em 'Não enviado') e o rodapé diz o porquê, sem Cheguei", async () => {
    usuarioDoTeste = { ...USUARIO, podeGravar: false };
    try {
      await motor.baixarRetrato("aA");
      // sem sinal, como no teste da parte 14: o que entrasse na fila ficaria nela
      online = false;
      await abrirOs("aA");
      // o mesmo tempo que a "visualizada" leva para entrar na fila de quem grava (o teste da parte 14)
      for (let i = 0; i < 40; i++) await esperar(1);
      expect(await banco.fila()).toEqual([]);
      expect($("[data-cheguei]")).toBeNull();
      expect($("[data-acao-principal='consulta']")?.textContent).toBe("Somente consulta. Para registrar a execução é preciso a permissão OS › Editar ou OS › Concluir.");
    } finally { usuarioDoTeste = USUARIO; }
  });

  it("OS em andamento: o 'Mais opções' não oferece Pausar (o servidor recusa e a pausa ficava em 'Não enviado' para sempre)", async () => {
    usuarioDoTeste = { ...USUARIO, podeGravar: false };
    try {
      ajustarRetrato = (r) => ({ ...r, execucao: { ...r.execucao, atividade: { ...r.execucao.atividade, status: "EM_ANDAMENTO" } } }) as RetratoAtividade;
      await motor.baixarRetrato("aA");
      online = false;
      await abrirOs("aA");
      const mais = $("[data-mais-acoes]");
      if (mais) await clicar(mais);
      expect(document.body.querySelector("[data-pausar]")).toBeNull();
      expect(await fila()).toEqual([]);
    } finally { usuarioDoTeste = USUARIO; }
  });

  it("OS pausada por outro da equipe: mostra a pausa, sem Retomar nem Encerrar sem concluir", async () => {
    usuarioDoTeste = { ...USUARIO, podeGravar: false };
    try {
      ajustarRetrato = (r) => ({ ...r, execucao: { ...r.execucao, atividade: { ...r.execucao.atividade, status: "EM_ANDAMENTO" },
        pausa: { clientId: "pX", motivo: "Falta de peça/material", impedimento: true, inicio: "2026-10-20T12:00:00.000Z", observacao: null } } }) as RetratoAtividade;
      await motor.baixarRetrato("aA");
      online = false;
      await abrirOs("aA", "eqA");
      expect($("[data-pausada]"), caixa.textContent!.slice(0, 400)).not.toBeNull();
      expect($("[data-retomar]")).toBeNull();
      expect($("[data-encerrar-nao-concluida]")).toBeNull();
      expect(await fila()).toEqual([]);
    } finally { usuarioDoTeste = USUARIO; }
  });
});

describe("fechar o app no meio da medição (varredura do app, 22/12)", () => {
  it("o número digitado grava quando o app sai da tela sem sair do campo", async () => {
    await motor.baixarRetrato("aA");
    online = false;
    await abrirOs("aA", "eqA");
    const campo = $<HTMLInputElement>("[data-item=m1] input")!;
    await act(async () => { campo.dispatchEvent(new FocusEvent("focusin", { bubbles: true })); campo.focus(); });
    await digitar(campo, "118,5");
    expect((await fila()).some((o) => o.tipo === "resposta")).toBe(false);
    const vis = Object.getOwnPropertyDescriptor(document, "visibilityState");
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    try { await act(async () => { document.dispatchEvent(new Event("visibilitychange")); }); }
    finally { if (vis) Object.defineProperty(document, "visibilityState", vis); else delete (document as any).visibilityState; }
    await esperar();
    expect((await fila()).find((o) => o.tipo === "resposta")).toMatchObject({ equipamentoId: "eqA", itemId: "m1", dados: { valor: 118.5 } });
  });
});

describe("execução guiada", () => {
  it("TUDO OK marca só os sem resposta (medição fica); medição grava número + unidade; tudo SEM SINAL fica na fila; o sinal volta e sobe", async () => {
    await motor.baixarRetrato("aA");
    online = false;
    await abrirOs("aA", "eqA");
    expect($("[data-vista=equipamento]")).not.toBeNull();
    expect($("[data-progresso]")!.textContent).toBe("0 de 3");
    await clicar($("[data-tudo-ok]"));
    // T1 (contagem única): o "N de M" conta os itens PRONTOS — o i1 respondido ainda pede a foto (antes: "2 de 3",
    // contando só respostas, enquanto o rodapé dizia "Faltam 2")
    await esperarAte(() => $$("[data-item=i1] [data-chip=OK], [data-item=i2] [data-chip=OK]").every((b) => b.getAttribute("aria-pressed") === "true"), "TUDO OK aplicado");
    expect($("[data-progresso]")!.textContent).toBe("1 de 3");
    expect($("[data-faltam]")!.getAttribute("data-faltam")).toBe("2");
    // nada sem resposta, mas falta a foto: o botão sai (não diz "Tudo respondido" com algo faltando)
    expect($("[data-tudo-ok]")).toBeNull();
    // medição: texto inválido não grava; "118,5" grava 118.5 com a unidade do item
    const campo = $<HTMLInputElement>("[data-item=m1] input")!;
    await digitar(campo, "abc"); await sair(campo);
    expect($("[data-item=m1]")!.textContent).toContain("Número inválido");
    await digitar(campo, "118,5"); await sair(campo);
    await esperarAte(() => $("[data-progresso]")!.textContent === "2 de 3", "medição gravada");
    expect($("[data-faltam]")!.textContent).toContain("Falta 1");
    const ops = await fila();
    expect(ops.map((o) => [o.tipo, o.estado])).toEqual([["iniciar", "pendente"], ["tudoOk", "pendente"], ["resposta", "pendente"]]);
    expect(ops[2]).toMatchObject({ equipamentoId: "eqA", itemId: "m1", dados: { valor: 118.5 } });
    expect(enviadas).toEqual([]); // sem sinal: nada saiu
    await esperarAte(() => situacao() === "offline", "indicador offline");
    // ainda falta a foto pedida pelo item 1 → concluir mostra o que falta
    await clicar($("[data-concluir-equipamento]"));
    // UX-7 (Y8): a pendência é um BOTÃO que leva ao item
    const pendencia = $$("[data-faltas] [data-pendencia]").find((b) => b.textContent!.includes("Foto: Limpeza dos filtros"));
    expect(pendencia).toBeTruthy();
    const alvoPulo: Element[] = [];
    (Element.prototype as any).scrollIntoView = function () { alvoPulo.push(this); };
    await clicar(pendencia!);
    expect(alvoPulo.some((el) => (el as HTMLElement).getAttribute("data-item") === "i1")).toBe(true);
    await foto($("[data-item=i1] input[data-foto-input]"));
    await esperarAte(() => !!$("[data-item=i1] [data-miniatura]"), "miniatura da foto");
    expect($("[data-item=i1] [data-miniatura]")!.textContent).toContain("no celular");
    // UX-7 (Y9): depois de anexar, o botão confirma — e (G11) o progresso tem legenda
    expect($$("[data-item=i1] button").some((b) => b.textContent!.includes("Foto registrada (1)"))).toBe(true);
    // App-campo 3 (PR C): a legenda do progresso foi para a dica ao lado do número (tela curta: o TUDO OK sobe)
    expect($("[data-dica][aria-label='Ajuda: Progresso']")).toBeTruthy();
    await clicar($("[data-concluir-equipamento]"));
    await esperarAte(() => window.location.search === "?ver=os&a=aA&e=eqB", "foi para o próximo");
    // o sinal volta: sobe tudo, em ordem, e o indicador fica Sincronizado
    online = true;
    await act(async () => { window.dispatchEvent(new Event("online")); });
    await motor.sincronizar(true);
    await esperarAte(() => situacao() === "sincronizado", "sincronizado");
    expect(enviadas.map((o) => o.tipo)).toEqual(["iniciar", "tudoOk", "resposta", "foto"]); // já estava atendido: concluir o equipamento não grava nada a mais
  });

  it("“Atenção” só salva com foto + observação; grava status + observação; a foto vai junto", async () => {
    await motor.baixarRetrato("aA");
    online = false;
    await abrirOs("aA", "eqA");
    await clicar($("[data-item=i2] [data-chip=ATENCAO]"));
    expect($("[data-modal-atencao]")).not.toBeNull();
    const salvar = () => $("[data-salvar-atencao]")!;
    expect(salvar().hasAttribute("disabled")).toBe(true);
    await foto($("[data-modal-atencao] input[data-foto-input]"));
    await esperarAte(() => !!$("[data-modal-atencao] [data-miniatura]"), "foto no modal");
    expect(salvar().hasAttribute("disabled")).toBe(true); // falta a observação
    await digitar($("[data-modal-atencao] textarea"), "Bandeja com lodo");
    await esperarAte(() => !salvar().hasAttribute("disabled"), "salvar habilitado");
    await clicar(salvar());
    await esperarAte(() => !$("[data-modal-atencao]"), "modal fechado");
    expect($("[data-item=i2] [data-chip=ATENCAO]")!.getAttribute("aria-pressed")).toBe("true");
    expect($("[data-resumo-atencao]")!.textContent).toContain("Bandeja com lodo");
    const ops = await fila();
    expect(ops.map((o) => o.tipo)).toEqual(["iniciar", "foto", "resposta"]);
    expect(ops[1]).toMatchObject({ dados: { itemId: "i2", clientId: expect.any(String), dataUrl: "data:image/jpeg;base64,/9j/FOTO" } });
    expect(ops[2]).toMatchObject({ itemId: "i2", dados: { status: "ATENCAO", observacao: "Bandeja com lodo" } });
  });

  it("serviço extra entra na MESMA OS (com foto) e aparece destacado; concluir com pendência mostra o que falta e não grava", async () => {
    await motor.baixarRetrato("aA");
    online = false;
    await abrirOs("aA");
    expect($$("[data-equip-linha]").map((l) => l.getAttribute("data-situacao"))).toEqual(["nao-iniciado", "nao-iniciado"]);
    await clicar($("[data-novo-adicional]"));
    // UX-7 (G13): a option diz QUAL equipamento (TAG e local), não só o nome repetido
    // g2-14: curta — nome, a sala só se o nome não a traz, e a TAG (sem o rótulo "TAG")
    expect($$("[data-modal-adicional] select option").map((o) => o.textContent)).toContain("Split Sala 1 · AC-01");
    const salvar = () => $("[data-salvar-adicional]")!;
    expect(salvar().hasAttribute("disabled")).toBe(true);
    await digitar($("[data-modal-adicional] textarea"), "Troca do controle remoto");
    await foto($("[data-modal-adicional] input[data-foto-input]"));
    await clicar(salvar());
    await esperarAte(() => $$("[data-adicional]").length === 1, "adicional na lista");
    // C5 (auditoria 05/12): um nome só no app — a linha fica sob "Serviço extra", sem o rótulo "Adicional"
    expect($("[data-adicional]")!.textContent).not.toContain("Adicional");
    expect($("[data-adicionais] h2")!.textContent).toBe("Serviço extra");
    expect($("[data-adicional]")!.textContent).toContain("Troca do controle remoto");
    const ops = await fila();
    expect(ops.map((o) => o.tipo)).toEqual(["iniciar", "adicional", "adicionalFoto"]);
    const ad = ops[1] as any;
    expect(ad.dados).toMatchObject({ descricao: "Troca do controle remoto", equipamentoId: null, clientId: expect.any(String) });
    expect((ops[2] as any).dados.servicoClientId).toBe(ad.dados.clientId);
    // concluir: nenhum equipamento atendido → mostra o motivo, nada vai para a fila
    await concluirAtividade();
    // A22: a trava dita para o técnico (o que ele pode fazer agora), sem o "tipo de OS" do escritório
    expect($("[data-trava-sem-equipamento] [data-o-que-fazer]")!.textContent).toContain("preencha o que falta");
    expect($("[data-pendencias]")!.textContent).not.toContain("tipo de OS");
    expect((await fila()).some((o) => o.tipo === "concluir")).toBe(false);
  });

  it("foto do serviço (T2, itens 5 e 20): a foto entra na hora como Geral; depois, opcional, a que se refere + legenda; fila e OS; remover pede confirmação", async () => {
    await motor.baixarRetrato("aA");
    online = false;
    await abrirOs("aA");
    // A explicação saiu da tela e foi para a dica (ⓘ) do título — o balão fica no DOM, mesmo fechado
    // g2-20/g2-22: o título é "Fotos gerais" e o (i) curto; sem ícone de enfeite
    expect(document.body.textContent).toContain("Fotos sem equipamento. Antes e depois ficam no equipamento.");
    expect($("[data-fotos-servico] h2")!.textContent).toBe("Fotos gerais");
    expect($("[data-fotos-servico] h2 svg")).toBeNull();
    const escolher = async (el: Element | null, v: string) => {
      await act(async () => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("change", { bubbles: true })); });
      await esperar();
    };
    const salvar = () => $<HTMLButtonElement>("[data-salvar-foto-servico]")!;
    // A câmera das fotos gerais é a do rodapé (sem câmera ao vivo aqui: o campo de arquivo da câmera do sistema)
    const tirar = () => foto($("input[data-foto-os-camera-input]"));

    expect($("[data-modal-foto-servico]")).toBeNull();
    await tirar();
    await esperarAte(() => !!$("[data-modal-foto-servico]"), "classificar a foto");
    // A foto já entrou (Geral da OS, sem legenda); a classificação vem com "Geral da OS" escolhido e nada desligado
    expect($$("[data-foto-servico]")).toHaveLength(1);
    expect($$("[data-modal-foto-servico] [data-lote-foto]")).toHaveLength(1);
    expect($$("[data-modal-foto-servico] [data-referencia] option").map((o) => o.getAttribute("value"))).toEqual(["GERAL", "eqA", "eqB"]);
    expect($<HTMLSelectElement>("[data-modal-foto-servico] [data-referencia]")!.value).toBe("GERAL");
    expect($$("[data-modal-foto-servico] [data-referencia] option")[1].textContent).toBe("Split Sala 1 · Daikin FTXS"); // sem a TAG (o select nativo cortava)
    expect(salvar().disabled).toBe(false);
    await digitar($("[data-modal-foto-servico] [data-legenda]"), "Placa da condensadora");
    await esperar();
    await escolher($("[data-modal-foto-servico] [data-referencia]"), "eqA");
    await clicar(salvar());
    await esperarAte(() => !$("[data-modal-foto-servico]"), "classificação fechada");
    expect($("[data-foto-servico]")!.textContent).toContain("Placa da condensadora");
    // g2-14: o rótulo único do equipamento (sem "TAG", sem repetir a sala)
    expect($("[data-foto-servico] [data-referencia-foto]")!.textContent).toBe("Split Sala 1 · AC-01");
    expect($("[data-foto-servico]")!.textContent).toContain("no celular");

    await tirar();
    await esperarAte(() => !!$("[data-modal-foto-servico]"), "classificar a 2ª");
    await digitar($("[data-modal-foto-servico] [data-legenda]"), "Quadro elétrico");
    await clicar(salvar());
    await esperarAte(() => !$("[data-modal-foto-servico]"), "2ª classificada");
    expect($$("[data-foto-servico] [data-referencia-foto]").map((e) => e.textContent)).toEqual(["Split Sala 1 · AC-01", "Geral da OS"]);

    let ops = await fila();
    expect(ops.map((o) => o.tipo)).toEqual(["iniciar", "fotoOs", "fotoOsClassificar", "fotoOs", "fotoOsClassificar"]);
    const [, f1, c1, f2, c2] = ops as any[];
    expect(f1).toMatchObject({ atividadeId: "aA", dados: { equipamentoId: null, legenda: null, dataUrl: "data:image/jpeg;base64,/9j/FOTO", clientId: expect.any(String) } });
    expect(c1.dados).toEqual({ fotos: [{ clientId: f1.dados.clientId }], equipamentoId: "eqA", legenda: "Placa da condensadora" });
    expect(f2.dados).toMatchObject({ equipamentoId: null, legenda: null });
    expect(c2.dados).toEqual({ fotos: [{ clientId: f2.dados.clientId }], equipamentoId: null, legenda: "Quadro elétrico" });

    // Remover: confirmação (sem host de avisos, cai no confirm do navegador); cancelar não remove
    const confirmar = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    await clicar($$("[data-foto-servico] button[aria-label^='Excluir']")[0]);
    expect((await fila()).map((o) => o.tipo)).toEqual(["iniciar", "fotoOs", "fotoOsClassificar", "fotoOs", "fotoOsClassificar"]);
    await clicar($$("[data-foto-servico] button[aria-label^='Excluir']")[0]);
    await esperarAte(() => $$("[data-foto-servico]").length === 1, "foto removida");
    ops = await fila();
    expect(ops.at(-1)).toMatchObject({ tipo: "fotoOsRemover", dados: { clientId: f1.dados.clientId } });
    expect(confirmar).toHaveBeenCalledTimes(2);
    confirmar.mockRestore();

    // Leva F: corrigir a legenda (com a OS aberta): abre com a atual; legenda curta não grava; a nova vai pela fila
    await clicar($("[data-foto-servico] [data-legenda-editar-abrir]"));
    expect($<HTMLInputElement>("[data-legenda-editar]")!.value).toBe("Quadro elétrico");
    await digitar($("[data-legenda-editar]"), "x");
    await clicar($("[data-legenda-salvar]"));
    expect((await fila()).at(-1)!.tipo).toBe("fotoOsRemover");
    await digitar($("[data-legenda-editar]"), "Quadro elétrico do 2º andar");
    await clicar($("[data-legenda-salvar]"));
    await esperarAte(() => ($("[data-foto-servico]")?.textContent ?? "").includes("Quadro elétrico do 2º andar"), "legenda nova");
    expect($("[data-legenda-editar]")).toBeNull();
    expect((await fila()).at(-1)).toMatchObject({ tipo: "fotoOsLegenda", atividadeId: "aA", dados: { clientId: f2.dados.clientId, legenda: "Quadro elétrico do 2º andar" } });
  });

  it("foto do serviço com a OS já encerrada (Leva F): a legenda não se edita mais no app (só o escritório)", async () => {
    const comFoto = (status: string) => (r: RetratoAtividade) => ({ ...r, execucao: { ...r.execucao, os: { ...r.execucao.os, status }, fotosServico: [{ id: "f0", clientId: null, equipamentoId: null, legenda: "Fachada" }] } }) as RetratoAtividade;
    ajustarRetrato = comFoto("CONCLUIDA");
    await motor.baixarRetrato("aA");
    await abrirOs("aA");
    await esperarAte(() => $$("[data-foto-servico]").length === 1, "foto do serviço");
    expect($("[data-foto-servico] [data-legenda-editar-abrir]")).toBeNull();
  });
});

/* ═════════════════════════ execução guiada — lapidada (Etapa 2b) ═════════════════════════ */
describe("execução guiada — lapidada (Etapa 2b)", () => {
  /** Arquivo ANTIGO (galeria/pasta): a data dele é de quando foi tirado, não de agora */
  async function fotoAntiga(input: Element | null) {
    expect(input).not.toBeNull();
    await act(async () => {
      Object.defineProperty(input, "files", { configurable: true, value: [new File([new Uint8Array([1, 2, 3])], "galeria.jpg", { type: "image/jpeg", lastModified: Date.now() - 3 * 60 * 60 * 1000 })] });
      input!.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await esperar();
  }
  /** A OS aberta PELA URL (como no app): tocar em voltar, nas setas ou em concluir troca a tela de verdade */
  async function abrirNaUrl(equipamentoId?: string, config?: any) {
    const { VistaOs } = await import("@/components/tecnico/execucao");
    const { useVista } = await import("@/components/tecnico/contexto");
    function Roteada() { const v = useVista(); return v?.ver === "os" ? createElement(VistaOs, { key: v.a, atividadeId: v.a, equipamentoId: v.e }) : null; }
    window.history.replaceState(null, "", `/tecnico?ver=os&a=aA${equipamentoId ? `&e=${equipamentoId}` : ""}`);
    await montar(createElement(Roteada), config);
    await esperarAte(() => !!$("[data-vista]"), "OS carregada");
  }
  const offline = async (equipamentoId?: string, config?: any) => { await motor.baixarRetrato("aA"); online = false; await abrirNaUrl(equipamentoId, config); };
  const rodape = () => $("[data-concluir-equipamento]")!;
  /** Deixa o equipamento aberto completo: TUDO OK + a medição + a foto pedida pelo item 1 */
  async function completar() {
    await clicar($("[data-tudo-ok]"));
    const campo = $<HTMLInputElement>("[data-item=m1] input")!;
    await digitar(campo, "118,5"); await sair(campo);
    await foto($("[data-item=i1] input[data-foto-input]"));
    await esperarAte(() => !!$("[data-destino-concluir]"), "equipamento completo");
  }

  it("1 · TUDO OK é reversível: depois dele o técnico vira um item para N/A, volta para OK, e Atenção só troca quando há prova", async () => {
    await offline("eqA");
    await clicar($("[data-tudo-ok]"));
    const pressionado = (item: string, chip: string) => $(`[data-item=${item}] [data-chip=${chip}]`)!.getAttribute("aria-pressed");
    expect([pressionado("i1", "OK"), pressionado("i2", "OK")]).toEqual(["true", "true"]);
    await clicar($("[data-item=i2] [data-chip=NAO_SE_APLICA]"));
    expect([pressionado("i2", "NAO_SE_APLICA"), pressionado("i2", "OK")]).toEqual(["true", "false"]);
    await clicar($("[data-item=i2] [data-chip=OK]"));
    expect(pressionado("i2", "OK")).toBe("true");
    // Atenção: abre a prova; fechar sem prova NÃO troca o item (continua OK)
    await clicar($("[data-item=i2] [data-chip=ATENCAO]"));
    expect($("[data-modal-atencao]")).not.toBeNull();
    await clicar($("[data-modal-atencao]")!.closest("[role=dialog]")?.querySelector("button[aria-label*='echar']") ?? $("button[aria-label*='echar']"));
    await esperarAte(() => !$("[data-modal-atencao]"), "modal fechado");
    expect([pressionado("i2", "OK"), pressionado("i2", "ATENCAO")]).toEqual(["true", "false"]);
    expect((await fila()).map((o) => [o.tipo, (o as any).dados?.status ?? null])).toEqual([["iniciar", null], ["tudoOk", null], ["resposta", "NAO_SE_APLICA"], ["resposta", "OK"]]);
  });

  it("g3-04 · Atenção com o texto digitado: o X pergunta 'Descartar edições?' antes de perder o texto", async () => {
    await offline("eqA");
    await clicar($("[data-item=i2] [data-chip=ATENCAO]"));
    await digitar($("[data-modal-atencao] textarea"), "Bandeja com lodo");
    const xDaFolha = () => $("[data-modal-atencao]")!.closest("[role=dialog]")!.querySelector<HTMLElement>("button[aria-label='Fechar']");
    // sem host de avisos, cai no confirm do navegador: "Voltar à edição" fica com o texto
    const pergunta = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    await clicar(xDaFolha());
    expect(pergunta).toHaveBeenCalledTimes(1);
    expect(pergunta).toHaveBeenCalledWith("Todas as edições feitas serão perdidas.");
    expect($<HTMLTextAreaElement>("[data-modal-atencao] textarea")!.value).toBe("Bandeja com lodo");
    // "Descartar edições": fecha e o item não muda
    await clicar(xDaFolha());
    await esperarAte(() => !$("[data-modal-atencao]"), "modal fechado");
    expect(pergunta).toHaveBeenCalledTimes(2);
    expect($("[data-item=i2] [data-chip=ATENCAO]")!.getAttribute("aria-pressed")).toBe("false");
    pergunta.mockRestore();
  });

  it("3 · Atenção exige prova: diz o que falta (foto, depois observação); a foto leva a marca d'água da OS; sem a foto o equipamento não conclui", async () => {
    const { aplicarMarcaDagua } = await import("@/lib/imagem-cliente");
    (aplicarMarcaDagua as any).mockClear();
    await offline("eqA", cfg({ marcaDaguaEndereco: true }));
    await clicar($("[data-item=i2] [data-chip=ATENCAO]"));
    const falta = () => $("[data-falta-atencao]")?.textContent ?? null;
    expect(falta()).toBe("Para marcar Atenção: 1 foto e o que está acontecendo."); // g3-10: o nome da Situação
    expect($("[data-modal-atencao] textarea")!.getAttribute("aria-label")).toBe("O que está acontecendo");
    await digitar($("[data-modal-atencao] textarea"), "Bandeja com lodo");
    await esperarAte(() => falta() === "Falta a foto do problema.", "pede a foto");
    expect($("[data-salvar-atencao]")!.hasAttribute("disabled")).toBe(true);
    await foto($("[data-modal-atencao] input[data-foto-input]"));
    await esperarAte(() => falta() === null, "prova completa");
    // a foto do problema é carimbada com a OS e o endereço (antes saía só com data/hora)
    const linhas = (aplicarMarcaDagua as any).mock.calls.at(-1)[1] as string[];
    // varredura do app (22/12): o número já traz o "OS" — a foto dizia "OS OS-1285"
    expect(linhas).toContain("OS-aA");
    expect(linhas).not.toContain("OS OS-aA");
    expect(linhas).toContain("Av. Paulista, 1000 — São Paulo/SP");
    await clicar($("[data-salvar-atencao]"));
    await esperarAte(() => !$("[data-modal-atencao]"), "modal fechado");
    // tira a foto do item em Atenção: volta a faltar e o equipamento não conclui
    await clicar($("[data-tudo-ok]"));
    const campo = $<HTMLInputElement>("[data-item=m1] input")!;
    await digitar(campo, "10"); await sair(campo);
    await foto($("[data-item=i1] input[data-foto-input]"));
    await esperarAte(() => !!$("[data-destino-concluir]"), "completo com a prova");
    const confirmar = vi.spyOn(await import("@/components/ui/avisos"), "confirmar").mockResolvedValue(true);
    await clicar($("[data-item=i2] [data-miniatura] button"));
    confirmar.mockRestore();
    await esperarAte(() => rodape().querySelector("[data-faltam]")?.getAttribute("data-faltam") === "1", "voltou a faltar a foto");
    await clicar(rodape());
    expect(window.location.search).toBe("?ver=os&a=aA&e=eqA"); // não saiu do equipamento
    // A18: sem seta em texto
    expect($$("[data-faltas] [data-pendencia]").map((b) => b.textContent)).toEqual(["Foto: Dreno e bandeja"]);
  });

  it("4 · Próximo equipamento: 'Equipamento 1 de 2', setas para pular, rodapé conta o que falta e diz para onde vai", async () => {
    await offline("eqA");
    expect($("[data-posicao-equipamento]")!.textContent).toBe("Equipamento 1 de 2");
    expect($<HTMLButtonElement>("[data-nav-equipamento=anterior]")!.disabled).toBe(true);
    expect($("[data-nav-equipamento=proximo]")!.className).toContain("touch-target");
    // incompleto: o rodapé conta (3 itens sem resposta) e, embaixo, a ação — sem travessão (PR D)
    expect(rodape().textContent).toBe("Faltam 3 Ver o que falta");
    expect(Array.from(rodape().querySelectorAll("[data-faltam] > span")).map((s) => s.textContent)).toEqual(["Faltam 3", "Ver o que falta"]);
    expect(rodape().textContent).not.toMatch(/[—·]/);
    await completar();
    // A18: "Próximo" e "2 de 2" numa linha; a sala em letra grande; embaixo o tipo (e a marca), sem travessão nem seta
    expect($("[data-destino-concluir] [data-conteudo-proximo] > span")!.textContent).toBe("Próximo equipamento2 de 2");
    expect($("[data-contador-proximo]")!.textContent).toBe("2 de 2");
    expect($("[data-sala-proximo]")!.textContent).toBe("Sala 1");
    expect($("[data-linha-proximo]")!.textContent).toBe("Split Sala 2");
    expect($("[data-destino-concluir]")!.textContent).not.toMatch(/[—–→›]|…/);
    expect(rodape().querySelector("svg")).toBeNull(); // sem seta
    // largura cheia (sozinho na linha do rodapé) e plano
    expect(rodape().parentElement!.children.length).toBe(1);
    expect(rodape().className).toContain("flex-1");
    expect(rodape().className).not.toContain("shadow");
    await clicar(rodape());
    await esperarAte(() => window.location.search === "?ver=os&a=aA&e=eqB", "foi para o próximo");
    expect($("[data-posicao-equipamento]")!.textContent).toBe("Equipamento 2 de 2");
    expect($<HTMLButtonElement>("[data-nav-equipamento=proximo]")!.disabled).toBe(true);
    // último (nada mais a fazer): "Voltar para a atividade" (app de campo, item 1: o Concluir só na tela da atividade)
    await completar();
    expect($("[data-destino-concluir]")!.textContent).toBe("Voltar para a atividade");
    expect($("[data-ultimo-equipamento]")).not.toBeNull();
    // as setas pulam sem concluir nem gravar nada
    const antes = (await fila()).length;
    await clicar($("[data-nav-equipamento=anterior]"));
    await esperarAte(() => window.location.search === "?ver=os&a=aA&e=eqA", "voltou pela seta");
    expect((await fila()).length).toBe(antes);
    await clicar($("[data-nav-equipamento=proximo]"));
    await esperarAte(() => window.location.search === "?ver=os&a=aA&e=eqB", "avançou pela seta");
    await clicar(rodape());
    // App de campo, item 1: o último volta à OS sem pedir a conclusão (antes, …&fim=1 abria o Concluir)
    await esperarAte(() => window.location.search === "?ver=os&a=aA", "voltou para a OS");
  });

  it("5 · Fotos ANTES e DEPOIS por equipamento: cada uma na sua seção, com a contagem, gravadas com o momento (sem mudança de banco)", async () => {
    await offline("eqA");
    expect($("[data-secao=antes] [data-contagem-fotos]")).toBeNull();
    await foto($("[data-secao=antes] input[data-foto-input]"));
    await foto($("[data-secao=antes] input[data-foto-input]"));
    await foto($("[data-secao=depois] input[data-foto-input]"));
    await esperarAte(() => $$("[data-secao=antes] [data-miniatura]").length === 2 && $$("[data-secao=depois] [data-miniatura]").length === 1, "fotos nas seções");
    expect($("[data-secao=antes] [data-contagem-fotos]")!.textContent).toBe("2");
    expect($("[data-secao=depois] [data-contagem-fotos]")!.textContent).toBe("1");
    expect((await fila()).filter((o) => o.tipo === "foto").map((o: any) => [o.dados.momento, o.dados.itemId ?? null])).toEqual([["ANTES", null], ["ANTES", null], ["DEPOIS", null]]);
  });

  it("permissões · 'Foto somente pela câmera' bloqueia a galeria DE VERDADE: arquivo antigo é recusado e nada é gravado; foto tirada agora passa", async () => {
    await offline("eqA", cfg({ fotoSomenteCamera: true }));
    const campo = () => $("[data-secao=antes] input[data-foto-input]");
    expect(campo()!.getAttribute("capture")).toBe("environment");
    await fotoAntiga(campo());
    expect($("[data-secao=antes] [data-erro-foto]")!.textContent).toContain("Fotos da galeria ficam bloqueadas");
    expect($$("[data-secao=antes] [data-miniatura]")).toEqual([]);
    expect((await fila()).some((o) => o.tipo === "foto")).toBe(false);
    await foto(campo());
    await esperarAte(() => $$("[data-secao=antes] [data-miniatura]").length === 1, "foto da câmera aceita");
    expect($("[data-secao=antes] [data-erro-foto]")).toBeNull();
    // a prova da Atenção segue a mesma regra
    await clicar($("[data-item=i2] [data-chip=ATENCAO]"));
    await fotoAntiga($("[data-modal-atencao] input[data-foto-input]"));
    expect($("[data-modal-atencao] [data-erro-foto]")).not.toBeNull();
    expect($("[data-modal-atencao] [data-miniatura]")).toBeNull();
  });

  it("permissões · P-06: com a chave desligada (padrão de fábrica), a foto do EQUIPAMENTO aceita a galeria; regra pura da data do arquivo", async () => {
    await offline("eqA", cfg({ fotoSomenteCamera: false }));
    const campo = () => $("[data-secao=antes] input[data-foto-input]");
    expect(campo()!.getAttribute("capture")).toBeNull();
    expect(campo()!.hasAttribute("data-somente-camera")).toBe(false);
    await fotoAntiga(campo());
    expect($("[data-secao=antes] [data-erro-foto]")).toBeNull();
    await esperarAte(() => $$("[data-secao=antes] [data-miniatura]").length === 1, "foto da galeria aceita");
    await foto(campo());
    await esperarAte(() => $$("[data-secao=antes] [data-miniatura]").length === 2, "foto da câmera aceita");
    expect((await fila()).filter((o) => o.tipo === "foto").map((o: any) => o.dados.momento)).toEqual(["ANTES", "ANTES"]);
    const { fotoTiradaAgora, TOLERANCIA_CAMERA_MS } = await import("@/lib/tecnico/camera");
    const agora = 1_800_000_000_000;
    expect(fotoTiradaAgora({ lastModified: agora - 1000 }, agora)).toBe(true);
    expect(fotoTiradaAgora({ lastModified: agora - TOLERANCIA_CAMERA_MS }, agora)).toBe(true);
    expect(fotoTiradaAgora({ lastModified: agora - TOLERANCIA_CAMERA_MS - 1 }, agora)).toBe(false);
    expect(fotoTiradaAgora({ lastModified: agora - 86_400_000 }, agora)).toBe(false);
    expect([fotoTiradaAgora({}, agora), fotoTiradaAgora({ lastModified: 0 }, agora)]).toEqual([true, true]); // sem data: vale o capture
  });

  it("permissões · com 'Exibir dados do cliente' desligado, a tela do equipamento e a OS não mostram cliente, unidade nem endereço", async () => {
    await offline("eqA", cfg({ exibirDadosCliente: false, exibirContatosCliente: false }));
    for (const dado of ["Hospital Santa Luzia", "Av. Paulista", "Matriz", "1133334444"]) expect(caixa.textContent, dado).not.toContain(dado);
    // o trabalho segue identificado pelo equipamento (A18: a sala em letra grande; embaixo o tipo, a marca e a TAG)
    expect($("h1")!.textContent).toBe("Sala 1");
    expect(texto($("[data-ident-equip]"))).toBe("Split Sala 1 · TAG AC-01");
    await clicar($("[data-vista=equipamento] button")); // "Equipamentos da OS"
    await esperarAte(() => !!$("[data-vista=os]"), "voltou para a OS");
    for (const dado of ["Hospital Santa Luzia", "Av. Paulista", "Matriz", "Ligar", "Como chegar"]) expect(caixa.textContent, dado).not.toContain(dado);
  });

  it("salvamento incremental SEM SINAL: fechar e reabrir não apaga resposta nem foto (ficam no aparelho) — e nada foi enviado", async () => {
    await offline("eqA");
    await clicar($("[data-item=i2] [data-chip=NAO_SE_APLICA]"));
    await foto($("[data-secao=antes] input[data-foto-input]"));
    await foto($("[data-item=i1] input[data-foto-input]"));
    await esperarAte(() => $$("[data-miniatura]").length === 2, "fotos gravadas");
    act(() => root.unmount()); caixa.remove();
    await abrirNaUrl("eqA"); // reabre, ainda sem sinal
    expect($("[data-item=i2] [data-chip=NAO_SE_APLICA]")!.getAttribute("aria-pressed")).toBe("true");
    expect($$("[data-secao=antes] [data-miniatura]").length).toBe(1);
    expect($$("[data-item=i1] [data-miniatura]").length).toBe(1);
    expect($("[data-progresso]")!.textContent).toBe("1 de 3");
    expect(enviadas).toEqual([]);
    expect((await fila()).map((o) => [o.tipo, o.estado])).toEqual([["iniciar", "pendente"], ["resposta", "pendente"], ["foto", "pendente"], ["foto", "pendente"]]);
  });

  it("trava de conclusão mantida: atendido com checklist incompleto barra a atividade; completo, conclui (o não atendido não trava)", async () => {
    // eqA tem etiqueta: o cartão da pendência mostra o QR, como a lista da OS (item 17)
    ajustarRetrato = (r) => ({ ...r, equipamentosUnidade: [...r.equipamentosUnidade, { ...r.execucao.equipamentos[0].equipamento, tipoEquipamentoId: "te1", qr: { codigo: "QR-0007" } }] }) as RetratoAtividade;
    await offline("eqA");
    await clicar($("[data-tudo-ok]")); // atendido, mas faltam a medição e a foto pedida
    await clicar($("[data-vista=equipamento] button"));
    await esperarAte(() => !!$("[data-vista=os]"), "na OS");
    await concluirAtividade();
    // Item 17: a pendência é o cartão do equipamento (a sala como título) com o que falta embaixo
    const pendencia = $("[data-pendencias] [data-pendencia-concluir=eqA]")!;
    expect(pendencia.querySelector("[data-sala-equip]")!.textContent).toBe("Sala 1");
    // g2-40: "Falta para concluir" e um item por linha, em texto escuro (não vermelho)
    expect($("[data-titulo-pendencias]")!.textContent).toBe("Falta para concluir");
    expect([...pendencia.querySelectorAll("[data-falta-item]")].map((s) => s.textContent)).toEqual(["1 item sem resposta (“Pressão de sucção”)", "Foto em “Limpeza dos filtros”"]);
    expect(pendencia.querySelector("[data-falta-item]")!.className).not.toMatch(/atrasado/);
    expect(pendencia.querySelector("[data-chip-estado]")).toBeNull(); // sem o "Em andamento" ao lado do que falta
    expect(pendencia.querySelector("[data-qr-equip]")!.textContent).toContain("0007");
    expect(pendencia.querySelector("[data-tag-equip]")).toBeNull();
    expect($("[data-confirmar-conclusao]")).toBeNull();
    expect((await fila()).some((o) => o.tipo === "concluir")).toBe(false);
    await clicar(pendencia);
    await esperarAte(() => !!$("[data-vista=equipamento]"), "abriu o equipamento pela pendência");
    const campo = $<HTMLInputElement>("[data-item=m1] input")!;
    await digitar(campo, "118,5"); await sair(campo);
    await foto($("[data-item=i1] input[data-foto-input]"));
    await esperarAte(() => !!$("[data-destino-concluir]"), "equipamento completo");
    await clicar($("[data-vista=equipamento] button"));
    await esperarAte(() => !!$("[data-vista=os]"), "na OS de novo");
    await concluirAtividade(); // outro equipamento por fazer: o principal é "Próximo"; concluir fica no "Mais opções"
    // Item 14 (D3): com o outro por fazer, o Concluir pelo menu confirma antes ("Falta 1"); seguir abre o Concluir
    expect($("[data-faltam-ao-concluir]")!.getAttribute("data-faltam-ao-concluir")).toBe("1");
    await clicar($("[data-seguir-para-concluir]"));
    expect($("[data-pendencias]")).toBeNull();
    await clicar($("[data-confirmar-conclusao]"));
    // App de campo, item 1: a unidade tem equipamento sem registro nesta visita: a segunda confirmação antes de concluir
    expect($("[data-segunda-confirmacao]")).not.toBeNull();
    expect((await fila()).some((o) => o.tipo === "concluir")).toBe(false);
    await clicar($("[data-confirmar-conclusao]"));
    await esperar();
    expect((await fila()).at(-1)).toMatchObject({ tipo: "concluir", estado: "pendente" });
  });
});

/* ═════════════════════════ Etapa 2c: medição só captura + serviço adicional ═════════════════════════ */
describe("Etapa 2c — medição é só captura; serviço adicional dentro da OS", () => {
  async function abrirNaUrl(equipamentoId?: string, config?: any) {
    const { VistaOs } = await import("@/components/tecnico/execucao");
    const { useVista } = await import("@/components/tecnico/contexto");
    function Roteada() { const v = useVista(); return v?.ver === "os" ? createElement(VistaOs, { key: v.a, atividadeId: v.a, equipamentoId: v.e }) : null; }
    window.history.replaceState(null, "", `/tecnico?ver=os&a=aA${equipamentoId ? `&e=${equipamentoId}` : ""}`);
    await montar(createElement(Roteada), config);
    await esperarAte(() => !!$("[data-vista]"), "OS carregada");
  }
  const offline = async (equipamentoId?: string, config?: any) => { await motor.baixarRetrato("aA"); online = false; await abrirNaUrl(equipamentoId, config); };
  async function fotoAntiga(input: Element | null) {
    await act(async () => {
      Object.defineProperty(input, "files", { configurable: true, value: [new File([new Uint8Array([1, 2, 3])], "galeria.jpg", { type: "image/jpeg", lastModified: Date.now() - 3 * 60 * 60 * 1000 })] });
      input!.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await esperar();
  }
  const JULGAMENTO = /fora d|faixa|alt[oa]\b|baix[oa]\b|normal|ideal|padrão|acima|abaixo|ruim|bo[am]\b|crític|alerta/i;

  it("A · a medição é só NÚMERO + UNIDADE + N/A: sem chips de OK/Atenção, sem cor, alerta ou texto que julgue o valor — qualquer número é guardado como veio", async () => {
    await offline("eqA");
    const m = () => $("[data-item=m1]")!;
    // o campo: um número, a unidade e o N/A — nada de OK/Atenção
    expect(m().querySelectorAll("input").length).toBe(1);
    expect(m().querySelectorAll("select").length).toBe(1);
    expect([...m().querySelectorAll("[data-chip]")].map((c) => c.getAttribute("data-chip"))).toEqual(["NAO_SE_APLICA"]);
    const campo = () => m().querySelector("input") as HTMLInputElement;
    const classeVazia = campo().className;
    // valores absurdos (muito alto, negativo, zero): guardados sem julgamento
    for (const [digitado, valor] of [["9999", 9999], ["-40", -40], ["0", 0], ["118,5", 118.5]] as const) {
      await digitar(campo(), digitado); await sair(campo());
      await esperar();
      expect(m().textContent ?? "", `texto com ${digitado}`).not.toMatch(JULGAMENTO);
      expect(m().querySelector("[role=alert]"), `alerta com ${digitado}`).toBeNull();
      expect(campo().className, `cor com ${digitado}`).toBe(classeVazia); // o campo não muda de cor conforme o valor
      expect(m().className).not.toMatch(/atrasado|atencao|success/);
      expect(((await fila()).at(-1) as any)).toMatchObject({ tipo: "resposta", itemId: "m1", dados: { valor } });
    }
    // a única mensagem do campo é de DIGITAÇÃO (não é número), nunca do valor
    await digitar(campo(), "abc"); await sair(campo());
    expect(m().textContent).toContain("Número inválido");
    // N/A no lugar do número
    await clicar(m().querySelector("[data-chip=NAO_SE_APLICA]"));
    expect(((await fila()).at(-1) as any).dados).toEqual({ status: "NAO_SE_APLICA" });
    // medição não entra na trava como "atenção": responder basta (não pede foto nem observação por causa do valor)
    expect($$("[data-item=m1] [data-foto-input]").length).toBe(0);
  });

  it("A · sem sinal a medição não se perde: fechar e reabrir traz o número e a unidade do aparelho", async () => {
    await offline("eqA");
    const campo = $<HTMLInputElement>("[data-item=m1] input")!;
    await digitar(campo, "72,4"); await sair(campo);
    await esperar();
    act(() => root.unmount()); caixa.remove();
    await abrirNaUrl("eqA");
    expect($<HTMLInputElement>("[data-item=m1] input")!.value).toBe("72,4");
    expect($<HTMLSelectElement>("[data-item=m1] select")!.value).toBe("psi");
    expect(enviadas).toEqual([]);
  });

  it("B · serviço extra: entra na MESMA OS (nenhuma OS nova), destacado como Adicional, com descrição, foto e equipamento opcional; o técnico não vê nem define preço", async () => {
    await offline();
    expect($("[data-novo-adicional]")!.className).toContain("touch-target");
    await clicar($("[data-novo-adicional]"));
    const modal = () => $("[data-modal-adicional]")!;
    // A18: a explicação vai para o (i), fora do meio da tela
    const dica = modal().querySelector("[data-dica]")!;
    const explicacao = document.getElementById(dica.getAttribute("aria-describedby")!)!.textContent;
    expect(explicacao).toContain("sem criar outra OS");
    expect(explicacao).toContain("O escritório decide a cobrança");
    expect(modal().textContent).not.toContain("sem criar outra OS");
    // nada de preço/cobrança para o técnico preencher
    expect(modal().querySelectorAll("input[type=number], input[inputmode=decimal], [data-preco-adicional], [data-cobranca]").length).toBe(0);
    expect(modal().textContent).not.toMatch(/R\$|preço|valor/i);
    await digitar(modal().querySelector("textarea"), "Troca do controle remoto");
    await act(async () => { const sel = modal().querySelector("select") as HTMLSelectElement; sel.value = "eqB"; sel.dispatchEvent(new Event("change", { bubbles: true })); });
    await foto(modal().querySelector("input[data-foto-input]"));
    await clicar($("[data-salvar-adicional]"));
    await esperarAte(() => $$("[data-adicional]").length === 1, "adicional na lista");
    const cartaoAd = $("[data-adicional]")!;
    expect(cartaoAd.className).toContain("touch-target");
    expect(cartaoAd.textContent).not.toContain("Adicional"); // C5: um nome só no app ("Serviço extra", o título)
    expect(cartaoAd.textContent).toContain("Split Sala 2"); // o equipamento vinculado
    expect(cartaoAd.textContent).toContain("1 foto");
    const ops = await fila();
    expect(ops.map((o) => o.tipo)).toEqual(["iniciar", "adicional", "adicionalFoto"]);
    expect(new Set(ops.map((o) => o.atividadeId))).toEqual(new Set(["aA"])); // tudo na mesma atividade/OS
    expect((ops[1] as any).dados).toEqual({ clientId: expect.any(String), descricao: "Troca do controle remoto", equipamentoId: "eqB" });
    expect(JSON.stringify(ops)).not.toMatch(/valor|statusCobranca|preco/);
    expect(enviadas).toEqual([]);
    // sem sinal não se perde: reabrir traz o adicional (com a foto) do aparelho
    act(() => root.unmount()); caixa.remove();
    await abrirNaUrl();
    expect($$("[data-adicional]").length).toBe(1);
    expect($("[data-adicional] [data-estado-adicional]")!.textContent).toBe("No celular"); // g2-26
    await clicar($("[data-adicional]"));
    expect($$("[data-modal-adicional] [data-miniatura]").length).toBe(1);
  });

  it("B · adicional JÁ AVALIADO pelo escritório: cartão diz 'Avaliado' (g2-26) e abre só para consulta — sem editar, tirar, nem mostrar a decisão ou o preço", async () => {
    ajustarRetrato = (r) => ({
      ...r,
      execucao: { ...r.execucao, adicionais: [{ id: "s9", clientId: null, descricao: "Troca do capacitor", equipamentoId: "eqA", cobrancaDecidida: true, fotos: [{ id: "f9", clientId: null }], criadoPor: "João" }] },
    });
    await motor.baixarRetrato("aA");
    await abrirNaUrl();
    const c = $("[data-adicional]")!;
    expect(c.getAttribute("data-avaliado")).toBe("true");
    expect(c.querySelector("[data-estado-adicional]")!.textContent).toBe("Avaliado");
    expect(caixa.textContent).not.toMatch(/R\$|COBRAR|Cobrar|cortesia/);
    await clicar(c);
    const modal = $("[data-modal-adicional]")!;
    expect(modal.hasAttribute("data-somente-leitura")).toBe(true);
    expect($("[data-adicional-avaliado]")!.textContent!.trim()).toBe("Avaliado pelo escritório. Só leitura.");
    expect(modal.textContent).toContain("Troca do capacitor");
    expect(modal.textContent).toContain("Split Sala 1");
    expect(modal.querySelectorAll("textarea, select, input, [data-salvar-adicional]").length).toBe(0);
    expect([...modal.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["Fechar"]); // nem "tirar este serviço", nem excluir foto
    // a foto já sincronizada vem da rota do adicional (antes apontava para a de equipamento e aparecia em branco)
    expect(modal.querySelector("[data-miniatura] img")!.getAttribute("src")).toBe("/api/servicos-adicionais/fotos/f9");
    await clicar(modal.querySelector("button"));
    expect($("[data-modal-adicional]")).toBeNull();
    expect((await fila()).filter((o) => o.tipo.startsWith("adicional"))).toEqual([]);
  });

  it("B · adicional já sincronizado e ainda a avaliar: abre para editar e a miniatura da foto vem da rota do adicional", async () => {
    ajustarRetrato = (r) => ({
      ...r,
      execucao: { ...r.execucao, adicionais: [{ id: "s8", clientId: null, descricao: "Reaperto do suporte", equipamentoId: null, cobrancaDecidida: false, fotos: [{ id: "f8", clientId: null }], criadoPor: "João" }] },
    });
    await motor.baixarRetrato("aA");
    await abrirNaUrl();
    expect($("[data-adicional] [data-estado-adicional]")!.textContent).toBe("Em avaliação"); // g2-26
    expect($("[data-adicional]")!.hasAttribute("data-avaliado")).toBe(false);
    await clicar($("[data-adicional]"));
    const modal = $("[data-modal-adicional]")!;
    expect(modal.hasAttribute("data-somente-leitura")).toBe(false);
    expect(modal.querySelector("textarea")).not.toBeNull();
    expect(modal.querySelector("[data-miniatura] img")!.getAttribute("src")).toBe("/api/servicos-adicionais/fotos/f8");
    const { srcFotoAdicional } = await import("@/components/tecnico/execucao");
    expect(srcFotoAdicional({ id: null, local: "data:image/jpeg;base64,AAA" })).toBe("data:image/jpeg;base64,AAA"); // ainda no aparelho
  });

  it("B · regra pura: 'já avaliado' pelo sinal novo ou, em retrato antigo guardado no aparelho, pela situação que vinha antes", async () => {
    const { adicionalAvaliado } = await import("@/lib/tecnico/offline/estado");
    expect(adicionalAvaliado({ cobrancaDecidida: true })).toBe(true);
    expect(adicionalAvaliado({ cobrancaDecidida: false })).toBe(false);
    expect(adicionalAvaliado({ cobrancaDecidida: false, statusCobranca: "COBRAR" })).toBe(false); // o sinal novo manda
    expect([adicionalAvaliado({ statusCobranca: "COBRAR" }), adicionalAvaliado({ statusCobranca: "NAO_COBRAR" })]).toEqual([true, true]);
    expect([adicionalAvaliado({ statusCobranca: "A_AVALIAR" }), adicionalAvaliado({})]).toEqual([false, false]);
  });

  it("permissões no adicional: 'Foto somente pela câmera' recusa a galeria; a foto leva a marca d'água da OS e do endereço", async () => {
    const { aplicarMarcaDagua } = await import("@/lib/imagem-cliente");
    (aplicarMarcaDagua as any).mockClear();
    await offline(undefined, cfg({ fotoSomenteCamera: true, marcaDaguaEndereco: true }));
    await clicar($("[data-novo-adicional]"));
    const campo = () => $("[data-modal-adicional] input[data-foto-input]");
    expect(campo()!.getAttribute("capture")).toBe("environment");
    await fotoAntiga(campo());
    expect($("[data-modal-adicional] [data-erro-foto]")!.textContent).toContain("Fotos da galeria ficam bloqueadas");
    expect($("[data-modal-adicional] [data-miniatura]")).toBeNull();
    expect(aplicarMarcaDagua).not.toHaveBeenCalled();
    await foto(campo());
    await esperarAte(() => !!$("[data-modal-adicional] [data-miniatura]"), "foto da câmera aceita");
    const linhas = (aplicarMarcaDagua as any).mock.calls.at(-1)[1] as string[];
    // varredura do app (22/12): o número já traz o "OS" — a foto dizia "OS OS-1285"
    expect(linhas).toContain("OS-aA");
    expect(linhas).not.toContain("OS OS-aA");
    expect(linhas).toContain("Av. Paulista, 1000 — São Paulo/SP");
  });

  it("permissões no adicional: com 'Exibir dados do cliente' desligado, o adicional não mostra cliente, unidade nem endereço (e o carimbo não leva o endereço)", async () => {
    const { aplicarMarcaDagua } = await import("@/lib/imagem-cliente");
    (aplicarMarcaDagua as any).mockClear();
    // o servidor já manda o cartão sem os dados
    ajustarRetrato = (r) => ({ ...r, cartao: aplicarPrivacidade(r.cartao, { exibirDadosCliente: false, exibirContatosCliente: false }) });
    await offline(undefined, cfg({ exibirDadosCliente: false, exibirContatosCliente: false, marcaDaguaEndereco: true }));
    await clicar($("[data-novo-adicional]"));
    await foto($("[data-modal-adicional] input[data-foto-input]"));
    await esperarAte(() => !!$("[data-modal-adicional] [data-miniatura]"), "foto");
    for (const dado of ["Hospital Santa Luzia", "Av. Paulista", "Matriz"]) expect(caixa.textContent, dado).not.toContain(dado);
    const linhas = (aplicarMarcaDagua as any).mock.calls.at(-1)[1] as string[];
    expect(linhas.some((l) => l.includes("Paulista"))).toBe(false);
    // varredura do app (22/12): o número já traz o "OS" — a foto dizia "OS OS-1285"
    expect(linhas).toContain("OS-aA");
    expect(linhas).not.toContain("OS OS-aA");
  });

  it("trava de conclusão mantida com adicional: registrar serviço extra não libera a atividade sem equipamento atendido", async () => {
    await offline();
    await clicar($("[data-novo-adicional]"));
    await digitar($("[data-modal-adicional] textarea"), "Reaperto do suporte");
    await clicar($("[data-salvar-adicional]"));
    await esperarAte(() => $$("[data-adicional]").length === 1, "adicional");
    await concluirAtividade();
    expect($("[data-trava-sem-equipamento] [data-o-que-fazer]")!.textContent).toContain("preencha o que falta");
    expect($("[data-confirmar-conclusao]")).toBeNull();
    expect((await fila()).some((o) => o.tipo === "concluir")).toBe(false);
  });
});

/* ═════════════════════════ App do colaborador (config por empresa) ═════════════════════════ */
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";
const cfg = (over: Partial<typeof CONFIG_APP_PADRAO>) => ({ ...CONFIG_APP_PADRAO, ...over });

describe("App do colaborador: o que o técnico vê e pode fazer (por empresa)", () => {
  it("Exibir dados do cliente DESLIGADO: esconde nome, endereço e a rota no mapa; a descrição do serviço fica", async () => {
    await abrirOs("aA", undefined, cfg({ exibirDadosCliente: false }));
    const cab = $("header")!.textContent!;
    expect(cab).not.toContain("Hospital Santa Luzia"); // nome do cliente oculto
    expect(cab).not.toContain("Av. Paulista"); // endereço oculto
    expect($("[data-descricao]")!.textContent).toBe("Preventiva mensal"); // o que fazer continua à vista
    expect($("header [data-rota], header [data-rota-sem-endereco]")).toBeNull(); // sem rota
    await clicar($("[data-abrir-detalhes]"));
    expect($("[data-detalhes-os]")!.textContent).not.toContain("Av. Paulista"); // nem em Detalhes
    expect(cab).toContain("Preventiva"); // ainda identifica a OS pelo título/nº
  });

  it("sem 'Ligar' (app de campo, item 2), mas a rota (dados) continua", async () => {
    await abrirOs("aA", undefined, cfg({}));
    const cab = $("header")!.textContent!;
    expect(cab).not.toContain("Ligar");
    expect($("header [data-rota]")!.getAttribute("aria-label")).toBe("Como chegar"); // direção A: o ícone da rota no cartão do topo
    expect(cab).toContain("Hospital Santa Luzia");
  });

  it("padrão: nome e rota no topo (sem Ligar nem WhatsApp: app de campo, item 2); endereço em Detalhes", async () => {
    await abrirOs("aA");
    const cab = $("header")!.textContent!;
    expect(cab).toContain("Hospital Santa Luzia");
    expect($("header [data-rota]")!.getAttribute("aria-label")).toBe("Como chegar"); // direção A: o ícone da rota no cartão do topo
    expect(cab).not.toContain("Ligar");
    expect(cab).not.toContain("WhatsApp");
    expect($("a[href^='tel:'], a[href*='wa.me']")).toBeNull();
    await clicar($("[data-abrir-detalhes]"));
    expect($("[data-detalhes-os] [data-endereco-topo]")!.textContent).toContain("Av. Paulista");
  });

  it("Foto somente pela câmera: LIGADO força capture=environment; DESLIGADO libera a galeria", async () => {
    const { BotaoFoto } = await import("@/components/tecnico/captura");
    await montar(createElement(BotaoFoto, { onde: "equipamento", onFoto() {} }), cfg({ fotoSomenteCamera: true }));
    expect($("[data-foto-input]")!.getAttribute("capture")).toBe("environment");
    expect($("[data-foto-input]")!.getAttribute("data-somente-camera")).toBe("true");
    if (root) act(() => root.unmount()); caixa?.remove();
    await montar(createElement(BotaoFoto, { onde: "equipamento", onFoto() {} }), cfg({ fotoSomenteCamera: false }));
    expect($("[data-foto-input]")!.getAttribute("capture")).toBeNull();
    // P-06: o cupom da despesa é documento: galeria mesmo com a chave ligada
    if (root) act(() => root.unmount()); caixa?.remove();
    await montar(createElement(BotaoFoto, { onde: "despesa", onFoto() {} }), cfg({ fotoSomenteCamera: true }));
    expect($("[data-foto-input]")!.getAttribute("capture")).toBeNull();
    expect($("[data-foto-input]")!.hasAttribute("data-somente-camera")).toBe(false);
  });

  it("Marca d'água LIGADA: carimba data/hora + OS + endereço; DESLIGADA não carimba", async () => {
    const { BotaoFoto } = await import("@/components/tecnico/captura");
    const { aplicarMarcaDagua } = await import("@/lib/imagem-cliente");
    (aplicarMarcaDagua as any).mockClear();
    await montar(createElement(BotaoFoto, { onde: "equipamento", onFoto() {}, marca: { osNumero: "OS-aA", endereco: "Av. Paulista, 1000" } }), cfg({ marcaDagua: true, marcaDaguaOs: true, marcaDaguaEndereco: true }));
    await foto($("[data-foto-input]"));
    expect(aplicarMarcaDagua).toHaveBeenCalledTimes(1);
    const linhas = (aplicarMarcaDagua as any).mock.calls[0][1] as string[];
    expect(linhas[0]).toMatch(/^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/); // data/hora sempre, primeiro
    // varredura do app (22/12): o número já traz o "OS" — a foto dizia "OS OS-1285"
    expect(linhas).toContain("OS-aA");
    expect(linhas).not.toContain("OS OS-aA");
    expect(linhas).toContain("Av. Paulista, 1000");
    if (root) act(() => root.unmount()); caixa?.remove();

    (aplicarMarcaDagua as any).mockClear();
    await montar(createElement(BotaoFoto, { onde: "equipamento", onFoto() {}, marca: { osNumero: "OS-aA" } }), cfg({ marcaDagua: false }));
    await foto($("[data-foto-input]"));
    expect(aplicarMarcaDagua).not.toHaveBeenCalled();
  });

  it("Campo de conclusão obrigatório: sem o resumo, o botão de concluir fica travado", async () => {
    const { ModalConcluir } = await import("@/components/tecnico/execucao");
    const x: any = { atividade: { id: "aA", titulo: "Preventiva", status: "EM_ANDAMENTO", tipoOs: null }, os: { id: "os", numero: "OS-1" }, adicionais: [], conclusao: { ok: true, semEquipamento: false, pendencias: [], atendidos: 1, naoAtendidos: 0, mensagem: null } };
    await montar(createElement(ModalConcluir, { x, onFechar() {}, onConcluir() {} }), cfg({ conclusaoObrigatoria: true }));
    const botao = $("[data-confirmar-conclusao]") as HTMLButtonElement;
    expect(botao.disabled).toBe(true);
    expect($("[data-falta-resumo]")).not.toBeNull();
    await digitar($("textarea"), "Troca de filtro e limpeza concluídas");
    expect((($("[data-confirmar-conclusao]")) as HTMLButtonElement).disabled).toBe(false);
  });

  it("conclusão opcional (padrão): conclui mesmo sem resumo", async () => {
    const { ModalConcluir } = await import("@/components/tecnico/execucao");
    const x: any = { atividade: { id: "aA", titulo: "Preventiva", status: "EM_ANDAMENTO", tipoOs: null }, os: { id: "os", numero: "OS-1" }, adicionais: [], conclusao: { ok: true, semEquipamento: false, pendencias: [], atendidos: 1, naoAtendidos: 0, mensagem: null } };
    await montar(createElement(ModalConcluir, { x, onFechar() {}, onConcluir() {} }));
    expect((($("[data-confirmar-conclusao]")) as HTMLButtonElement).disabled).toBe(false);
    expect($("[data-falta-resumo]")).toBeNull();
  });

  // B9 (auditoria 05/12) ajustado pela decisão N13: a justificativa ia FORA da fila (direto à rota da OS), por isso só
  // com sinal e com a fila desta OS vazia — senão concluía antes das fotos e materiais ainda no aparelho. Agora o motivo
  // vai NA FILA, junto do "concluir", e sobe depois do que já está lá, em ordem: a espera do B9 deixou de ser necessária
  // (e o MSG_JUSTIFICAR_ESPERA saiu). O que o B9 protegia continua garantido pela ordem da fila (teste abaixo).
  it("N13 × B9: quem conclui OS justifica no próprio Concluir, sem esperar a fila e sem sinal; o motivo vai com a conclusão", async () => {
    const { ModalConcluir } = await import("@/components/tecnico/execucao");
    const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
    const { MSG_JUSTIFICAR_SEM_SINAL } = await import("@/lib/tecnico/sem-equipamento-app");
    const x: any = { atividade: { id: "aA", titulo: "Preventiva", status: "EM_ANDAMENTO", tipoOs: null }, os: { id: "os", numero: "OS-1" }, adicionais: [], equipamentos: [], conclusao: { ok: false, semEquipamento: true, pendencias: [], atendidos: 0, naoAtendidos: 0, mensagem: "Vincule um equipamento." } };
    const onConcluir = vi.fn();
    online = false;
    await montar(createElement(PermissoesProvider, { role: "TECNICO", permissoes: PRESETS.TECNICO, children: createElement(ModalConcluir, { x, onFechar() {}, onConcluir }) }));
    expect($("[data-justificar-espera]")).toBeNull();
    expect($("[data-concluir-sem-equipamento]")).toBeNull(); // o botão do escritório (fetch direto) não está no app
    expect($("[data-saida-sem-equipamento]")!.textContent).toBe(MSG_JUSTIFICAR_SEM_SINAL);
    const continuar = () => $<HTMLButtonElement>("[data-justificar-continuar]")!;
    await digitar($("[data-motivo-sem-equipamento]"), "curto");
    await esperar(1);
    expect(continuar().disabled).toBe(true); // o mesmo mínimo da rota (10)
    await digitar($("[data-motivo-sem-equipamento]"), "  Visita de avaliação do local  ");
    await esperar(1);
    await clicar(continuar());
    // segue para a conclusão de sempre (resumo, término), com o motivo à vista
    expect($("[data-sem-equipamento-justificado]")!.textContent).toContain("Visita de avaliação do local");
    await clicar($("[data-confirmar-conclusao]"));
    expect(onConcluir).toHaveBeenCalledWith("", undefined, null, "Visita de avaliação do local");
  });

  it("OS sem nenhum equipamento: o Concluir oferece Adicionar equipamento antes de justificar; com um por atender, não", async () => {
    const { ModalConcluir } = await import("@/components/tecnico/execucao");
    const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
    const x = (naoAtendidos: number): any => ({ atividade: { id: "aA", titulo: "Preventiva", status: "EM_ANDAMENTO", tipoOs: null }, os: { id: "os", numero: "OS-1" }, adicionais: [], equipamentos: [], conclusao: { ok: false, semEquipamento: true, pendencias: [], atendidos: 0, naoAtendidos, mensagem: "Vincule um equipamento." } });
    const onAdicionarEquipamento = vi.fn();
    const abrir = async (n: number, extra = {}) => {
      if (root) act(() => root.unmount()); caixa?.remove();
      await montar(createElement(PermissoesProvider, { role: "TECNICO", permissoes: PRESETS.TECNICO, children: createElement(ModalConcluir, { x: x(n), onFechar() {}, onConcluir() {}, ...extra }) }));
    };
    await abrir(0, { onAdicionarEquipamento });
    expect($("[data-o-que-fazer]")!.textContent).toBe("Para concluir, adicione pelo menos 1 equipamento.");
    expect($("[data-justificar-sem-equipamento]")).not.toBeNull();
    await clicar($("[data-adicionar-antes-de-concluir]"));
    expect(onAdicionarEquipamento).toHaveBeenCalledTimes(1);
    await abrir(1, { onAdicionarEquipamento });
    expect($("[data-adicionar-antes-de-concluir]")).toBeNull();
    expect($("[data-o-que-fazer]")!.textContent).toContain("preencha o que falta");
    // Quem não pode incluir equipamento nesta OS segue com o texto de sempre
    await abrir(0);
    expect($("[data-adicionar-antes-de-concluir]")).toBeNull();
  });

  it("N13: sem 'OS › Concluir', a trava não oferece justificar (o caminho é o escritório)", async () => {
    const { ModalConcluir } = await import("@/components/tecnico/execucao");
    const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
    const x: any = { atividade: { id: "aA", titulo: "Preventiva", status: "EM_ANDAMENTO", tipoOs: null }, os: { id: "os", numero: "OS-1" }, adicionais: [], equipamentos: [], conclusao: { ok: false, semEquipamento: true, pendencias: [], atendidos: 0, naoAtendidos: 0, mensagem: "Vincule um equipamento." } };
    const semConcluir = montarPermissoes({ ordens: ["visualizar", "editar"] });
    await montar(createElement(PermissoesProvider, { role: "TECNICO", permissoes: semConcluir, children: createElement(ModalConcluir, { x, onFechar() {}, onConcluir() {} }) }));
    expect($("[data-justificar-sem-equipamento]")).toBeNull();
    expect($("[data-saida-sem-equipamento]")!.textContent).toContain("Fale com o escritório");
  });

  it("N13: na OS do app, sem sinal e com gravações na fila, a justificativa entra na fila DEPOIS delas, dentro do 'concluir'", async () => {
    const { VistaOs } = await import("@/components/tecnico/execucao");
    const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
    await motor.baixarRetrato("aA");
    online = false;
    await montar(createElement(PermissoesProvider, { role: "TECNICO", permissoes: PRESETS.TECNICO, children: createElement(VistaOs, { atividadeId: "aA" }) }));
    await esperarAte(() => !!$("[data-vista]") && !caixa.querySelector(".animate-spin:not([data-sync] *)"), "OS carregada");
    // algo do serviço ainda no aparelho (o que o B9 protegia): um serviço extra com foto
    await clicar($("[data-novo-adicional]"));
    await digitar($("[data-modal-adicional] textarea"), "Troca do controle remoto");
    await foto($("[data-modal-adicional] input[data-foto-input]"));
    await clicar($("[data-salvar-adicional]"));
    await esperarAte(() => $$("[data-adicional]").length === 1, "adicional na lista");
    await concluirAtividade();
    expect($("[data-trava-sem-equipamento]")).not.toBeNull();
    await digitar($("[data-motivo-sem-equipamento]"), "Cliente pediu só avaliação técnica");
    await esperar(1);
    await clicar($("[data-justificar-continuar]"));
    await clicar($("[data-confirmar-conclusao]"));
    const ops = await fila();
    expect(ops.map((o) => o.tipo)).toEqual(["iniciar", "adicional", "adicionalFoto", "concluir"]);
    expect((ops[3] as any).dados).toMatchObject({ semEquipamentoMotivo: "Cliente pediu só avaliação técnica" });
  });
});

/* ═════════════════════════ escritório ═════════════════════════ */
async function montarSimples(el: any, role = "OPERADOR", permissoes = permissoesTotais()) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role, permissoes, children: el })); });
  await esperar(2);
}
const ADICIONAL = {
  id: "s1", descricao: "Troca do controle remoto", statusCobranca: "A_AVALIAR" as const, criadoEm: "2026-10-20T15:00:00Z",
  atividade: { titulo: "Preventiva" }, equipamento: { nome: "Split Sala 2", marca: "Daikin", modelo: "FTXS", patrimonio: "AC-02" },
  criadoPor: { nome: "João" }, fotos: [{ id: "f1" }],
};

describe("escritório: adicional na OS e no relatório", () => {
  it("painel da OS: o escritório decide a cobrança (grava e desfaz se falhar); o técnico só vê", async () => {
    const { OsAdicionais } = await import("@/components/os/os-adicionais");
    const chamadas: { url: string; corpo: unknown }[] = [];
    let ok = true;
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
      chamadas.push({ url, corpo: JSON.parse(String(init.body)) });
      return new Response(JSON.stringify(ok ? {} : { erro: "Sem permissão para esta ação. Fale com o administrador." }), { status: ok ? 200 : 403, headers: { "content-type": "application/json" } });
    }));
    try {
      await montarSimples(createElement(OsAdicionais, { osId: "osA", adicionais: [ADICIONAL] }));
      expect($("[data-os-adicionais]")!.textContent).toContain("Serviços adicionais pedidos na visita (1)");
      expect($("[data-a-avaliar]")!.textContent).toBe("1 a avaliar para cobrança");
      expect($("[data-adicional-os=s1]")!.textContent).toContain("Split Sala 2 · TAG AC-02");
      // Leva 4 (D4) + UX-1: marcar COBRAR pede o preço num MODAL da casa (não window.prompt)
      await clicar($("[data-cobranca=COBRAR]"));
      expect(chamadas).toEqual([]); // ainda não gravou: abriu o modal do preço
      expect($("[data-modal-preco-adicional]")).not.toBeNull();
      // preço inválido não grava e explica
      await digitar($("[data-preco-adicional]"), "0");
      await clicar($("[data-confirmar-preco]"));
      expect($("[data-erro-preco]")!.textContent).toContain("preço válido");
      expect(chamadas).toEqual([]);
      await digitar($("[data-preco-adicional]"), "180");
      await clicar($("[data-confirmar-preco]"));
      expect(chamadas).toEqual([{ url: "/api/ordens/osA/servicos-adicionais/s1", corpo: { statusCobranca: "COBRAR", valor: 180 } }]);
      expect($("[data-modal-preco-adicional]")).toBeNull(); // modal fechou
      expect($("[data-cobranca=COBRAR]")!.getAttribute("aria-pressed")).toBe("true");
      expect($("[data-a-avaliar]")).toBeNull();
      ok = false;
      await clicar($("[data-cobranca=NAO_COBRAR]"));
      await esperar();
      expect($("[data-cobranca=COBRAR]")!.getAttribute("aria-pressed")).toBe("true"); // desfeito
      expect($("[data-os-adicionais]")!.textContent).toContain("Sem permissão para esta ação. Fale com o administrador.");
      act(() => root.unmount()); caixa.remove();
      // técnico (mesmo com "editar OS"): só a situação, sem botões
      await montarSimples(createElement(OsAdicionais, { osId: "osA", adicionais: [ADICIONAL] }), "TECNICO", PRESETS.TECNICO);
      expect($("[data-cobranca=COBRAR]")).toBeNull();
      expect($("[data-adicional-os=s1]")!.textContent).toContain("A avaliar");
      act(() => root.unmount()); caixa.remove();
      // sem adicional: nada aparece
      await montarSimples(createElement(OsAdicionais, { osId: "osA", adicionais: [] }));
      expect($("[data-os-adicionais]")).toBeNull();
    } finally { vi.unstubAllGlobals(); }
  });

  it("documento: medição com o valor e a unidade; sem áudio nem cobrança (ficam na OS); adicional em destaque", async () => {
    const { BlocoEquip, SecaoAdicionais } = await import("@/components/relatorio/relatorio-os-documento");
    const bloco = {
      id: "eqA", local: { principal: "Sala 1", complemento: null, unidade: "Matriz" }, titulo: "Split Sala 1", descricao: "Split", fabricante: "Daikin", tag: "AC-01", numeroSerie: null,
      checklist: [], observacoes: [], fotos: [],
      checklistTipo: [{ atividade: "Preventiva", itens: [
        { texto: "Dreno e bandeja", status: "ATENCAO" as const, observacao: "Bandeja com lodo", medicao: null, audio: true },
        { texto: "Pressão de sucção", status: null, observacao: null, medicao: { valor: 118.5, unidade: "psi" }, audio: false },
      ] }],
      resumoChecklist: { ok: 0, atencao: 1, naoSeAplica: 0, medicoes: 1 },
    };
    const ad = [{ id: "s1", descricao: "Troca do controle remoto", atividade: "Preventiva", equipamento: "Split Sala 2", fotos: [], statusCobranca: "COBRAR" as const, criadoPor: "João" }];
    // Relatório único (21/12): o mesmo documento para todos; o áudio e a cobrança ficam na OS, no sistema
    const doc = () => createElement("div", null, createElement(BlocoEquip, { b: bloco, checklist: true, fotos: true }), createElement(SecaoAdicionais, { adicionais: ad, fotos: true }));
    await montarSimples(doc());
    expect($("[data-resumo-checklist]")!.textContent).toContain("1 medição");
    expect($("[data-adicional-relatorio]")!.textContent).toContain("Adicional");
    expect($("[data-medicao-relatorio]")!.textContent).toBe("118,5 psi");
    expect($("[data-audio-relatorio]")).toBeNull();
    expect($("[data-cobranca]")).toBeNull();
    expect($("[data-adicional-relatorio]")!.textContent).toContain("Troca do controle remoto");
  });
});

/* ═════════════════════ T1 (leva de campo 05/12): telas e navegação ═════════════════════ */
const texto = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
describe("T1 (leva de campo 05/12): telas e navegação", () => {
  // Nova tela inicial (direção A, 20/12): o Meu dia tem cartões próprios (components/tecnico/inicio-dia); a LINHA da OS
  // continua na Agenda
  const abrirAgenda = async (config?: any) => {
    const { Agenda } = await import("@/components/tecnico/meu-dia");
    agenda = { tecnico: meuDia.tecnico, dias: [{ dia: "2026-10-20", atividades: meuDia.atividades }], anteriores: [] };
    await montar(createElement(Agenda), config);
    await esperarAte(() => $$("[data-cartao]").length === 3, "3 cartões");
  };
  it("(14) direção A: a linha da Agenda é a do Meu dia: a hora e o nº da OS, o tipo, o cliente (a regra do #1156) e a cidade, o estado com o ponto", async () => {
    jaChegou = false;
    await abrirAgenda();
    const c = $("[data-cartao=aA]")!;
    expect(texto(c.querySelector("[data-hora]"))).toBe("14:00");
    expect(c.querySelector("[data-os-linha]")).not.toBeNull();
    expect(texto(c.querySelector("[data-tipo-os-texto]"))).toBe("Preventiva");
    expect(texto(c.querySelector("[data-cliente-os]"))).toBe("Hospital Santa Luzia");
    expect(texto(c.querySelector("[data-cidade-os]"))).toContain("São Paulo");
    expect(c.querySelector("[data-unidade-os]")).toBeNull();
    expect(c.querySelector("[data-estado-linha] [data-ponto-estado], [data-estado-linha] [data-status]")).not.toBeNull();
    // sem a barra do tipo e sem os ícones na linha (Como chegar, Câmera e Detalhes ficam na OS, a um toque)
    expect(c.querySelector("[data-cor-tipo], [data-barra-tipo], [data-rota], [data-camera-cartao], [data-detalhes-cartao], [data-detalhes-linha]")).toBeNull();
  });

  it("(2) direção A: tocar na linha da Agenda abre a OS", async () => {
    jaChegou = false;
    await abrirAgenda();
    await clicar($("[data-cartao=aA] [data-corpo-cartao]"));
    expect(window.location.search).toBe("?ver=os&a=aA");
  });

  it("(2) sem os dados do cliente, a linha da Agenda fica só com o tipo (sem nome, unidade nem cidade)", async () => {
    jaChegou = false;
    await abrirAgenda(cfg({ exibirDadosCliente: false, exibirContatosCliente: false }));
    const c = $("[data-cartao=aA]")!;
    expect(texto(c.querySelector("[data-tipo-os-texto]"))).toBe("Preventiva");
    expect(c.querySelector("[data-cliente-os], [data-cidade-os], [data-unidade-os]")).toBeNull();
  });

  it("(14) direção A: o topo da OS é o cartão do Meu dia — o tipo, o cliente (a regra do #1156) e a cidade; o progresso na barra", async () => {
    await abrirOs("aA");
    const t = $("[data-topo-os] [data-cabecalho-os]")!;
    expect(texto(t.querySelector("[data-tipo-os-texto]"))).toBe("Preventiva");
    // o cliente na linha principal; "Matriz" (unidade única, nome genérico) não entra; a cidade ao lado
    expect(texto(t.querySelector("[data-cliente-os]"))).toBe("Hospital Santa Luzia");
    expect(t.querySelector("[data-unidade-os]")).toBeNull();
    expect(t.querySelector("[data-equipamentos-os]")).toBeNull();
    expect(t.querySelector("[data-progresso-os]")!.getAttribute("data-progresso-os")).toBe("0/2");
    expect(texto($("[data-aba=equipamentos] [data-atendidos]"))).toBe("2");
  });

  it("(1) e P-19: a Rota antes de iniciar e também em andamento (antes ela saía da barra); 'Detalhes' é um ícone pequeno", async () => {
    await abrirOs("aA");
    expect($("[data-topo-os] [data-rota]")).not.toBeNull(); // agendada (chegou, ainda não iniciou no servidor)
    // Direção A: "Detalhes da OS" é a linha recolhida logo abaixo do cartão (abre e fecha no lugar)
    const det = $("[data-topo-os] [data-abrir-detalhes]")!;
    expect(texto(det)).toBe("Detalhes da OS");
    expect(det.getAttribute("aria-expanded")).toBe("false");
    expect($("[data-detalhes-os]")).toBeNull();
    await clicar(det);
    expect(det.getAttribute("aria-expanded")).toBe("true");
    expect($("[data-topo-os] [data-detalhes-os]")).not.toBeNull();
    act(() => root.unmount()); caixa.remove();
    ajustarRetrato = (r) => ({ ...r, execucao: { ...r.execucao, atividade: { ...r.execucao.atividade, status: "EM_ANDAMENTO" } } }) as RetratoAtividade;
    await abrirOs("aB");
    expect($("[data-topo-os] [data-rota]")!.getAttribute("href")).toContain("google.com/maps/dir/");
    // Direção A: a rota é o ícone do cartão escuro (como no Meu dia), com o nome no aria-label
    expect([...$$("[data-topo-os] [data-acoes-topo] > *")].map((e) => e.getAttribute("aria-label"))).toEqual(["Como chegar"]);
  });

  it("(19) a barra fina do topo: voltar ao Meu dia, o chat da OS e 'Tipo de OS · OS-0000' (G10: desde o alto, sem rolar)", async () => {
    await abrirOs("aA");
    const voltar = $("[data-voltar-os]")!;
    expect(voltar.getAttribute("aria-label")).toBe("Voltar para Meu dia");
    expect($("[data-barra-interna] [data-abrir-comentarios]")).not.toBeNull();
    const titulo = $("[data-titulo-barra]")!;
    expect(texto(titulo)).toBe("Preventiva · OS-aA");
    // G10 (teste de campo 19/12): no alto da OS o título já está à vista (antes, só depois de rolar)
    expect(titulo.hasAttribute("data-visivel")).toBe(true);
    expect(titulo.getAttribute("aria-hidden")).toBe("false");
    // e continua ao rolar (a tela montada sozinha, sem a área do app: vale a rolagem da janela)
    Object.defineProperty(window, "scrollY", { configurable: true, value: 200 });
    await act(async () => { window.dispatchEvent(new Event("scroll")); });
    expect($("[data-titulo-barra]")!.hasAttribute("data-visivel")).toBe(true);
    Object.defineProperty(window, "scrollY", { configurable: true, value: 0 });
  });

  it("G10: os ícones da barra da OS têm nome: o aria-label inteiro e o rótulo curto embaixo (Câmera, Mais, Chat)", async () => {
    ajustarRetrato = (r) => ({ ...r, execucao: { ...r.execucao, atividade: { ...r.execucao.atividade, status: "EM_ANDAMENTO" } } }) as RetratoAtividade;
    await abrirOs("aA");
    const barra = $("[data-barra-interna]")!;
    expect(barra.hasAttribute("data-rotulos")).toBe(true);
    const nome = (sel: string) => { const b = barra.querySelector(sel)!; return [b.getAttribute("aria-label"), texto(b.querySelector("[data-rotulo-barra]"))]; };
    expect(nome("[data-abrir-camera-rapida]")).toEqual(["Câmera rápida", "Câmera"]);
    expect(nome("[data-mais-acoes]")).toEqual(["Mais opções", "Mais"]);
    expect(nome("[data-abrir-comentarios]")).toEqual(["Comentários", "Chat"]);
    // o rótulo é só para quem vê: o leitor de tela lê o aria-label (sem repetir)
    expect([...barra.querySelectorAll("[data-rotulo-barra]")].every((r) => r.getAttribute("aria-hidden") === "true")).toBe(true);
  });

  it("(10) equipamentos (A18 + item 17): na ordem do relatório (bloco, sala, nome), o chip 'Feito' verde com ✓; o número na aba", async () => {
    ajustarRetrato = (r) => {
      const [a, b] = r.execucao.equipamentos;
      const medicao = (i: { tipoResposta: string }) => i.tipoResposta === "MEDICAO";
      const respostas = Object.fromEntries(ITENS.map((i) => [i.id, { status: medicao(i) ? null : "OK", observacao: null, valor: medicao(i) ? 10 : null, unidade: "psi", audio: false }]));
      const fotos = [{ id: "f1", clientId: null, itemId: "i1", momento: null, legenda: null }];
      return { ...r, execucao: { ...r.execucao, equipamentos: [{ ...a, feito: true, respostas, fotos, completo: true }, b] } } as RetratoAtividade;
    };
    await abrirOs("aA");
    // A18: a mesma sala, e o nome desempata (Split Sala 1 antes de Split Sala 2) — o concluído não muda de lugar
    expect($$("[data-lista-equipamentos] [data-equip-linha]").map((e) => e.getAttribute("data-equip-linha"))).toEqual(["eqA", "eqB"]);
    // Direção A: o estado é o marcador à esquerda (cheio com o ✓ = feito; vazio = falta); o texto do estado fica para o
    // leitor de tela (o chip só aparece quando diz algo a mais, como "Falta 1")
    const pronto = $("[data-equip-linha=eqA] [data-marcador-estado]")!;
    expect(pronto.getAttribute("data-marcador-estado")).toBe("feito");
    expect(pronto.className).toContain("bg-success-600");
    expect(pronto.querySelector("svg")).not.toBeNull();
    expect(texto($("[data-equip-linha=eqA] [data-situacao-texto] [data-chip-estado]"))).toBe("Feito");
    expect($("[data-equip-linha=eqA] [data-situacao-texto]")!.className).toBe("sr-only");
    expect($("[data-equip-linha=eqB] [data-situacao-texto]")!.className).toBe("sr-only");
    expect($("[data-equip-linha=eqB] [data-marcador-estado]")!.getAttribute("data-marcador-estado")).toBe("a-fazer");
    expect(texto($("[data-equip-linha=eqB] [data-situacao-texto] [data-chip-estado]"))).toBe("A fazer");
    // o próximo (o do botão do rodapé) fica destacado na lista
    expect($("[data-equip-linha=eqB]")!.hasAttribute("data-proximo-na-lista")).toBe(true);
    expect(texto($("[data-equip-linha=eqB] [data-destaque-na-lista]"))).toBe("Próximo");
    expect($("[data-equip-linha=eqA]")!.hasAttribute("data-proximo-na-lista")).toBe(false);
    // o "1 de 2" fica na barra do cartão do topo; a aba diz quantos são
    expect($("[data-progresso-os]")!.getAttribute("data-progresso-os")).toBe("1/2");
    expect(texto($("[data-aba=equipamentos]"))).toBe("Equipamentos2");
  });

  it("(A18) a lista agrupada por bloco (com mais de um), na ordem da sala; o bloco não se repete na linha; o Próximo da OS mostra a sala e a linha do cartão (g2-04/g2-13)", async () => {
    ajustarRetrato = (r) => {
      const [a, b] = r.execucao.equipamentos;
      const com = (e: typeof a, setor: string, ambiente: string) => ({ ...e, equipamento: { ...e.equipamento, setor, ambiente, marca: "daikin" } });
      return { ...r, execucao: { ...r.execucao, equipamentos: [com(a, "Bloco B", "Sala 3"), com(b, "Bloco A", "Sala 10")] } } as RetratoAtividade;
    };
    await abrirOs("aA");
    // Item 17: o cabeçalho do bloco com o progresso dele (feitos de quantos)
    expect($$("[data-grupo-bloco] [data-rotulo-bloco]").map((h) => texto(h))).toEqual(["Bloco A · 0 de 1", "Bloco B · 0 de 1"]); // g2-12
    expect($$("[data-lista-equipamentos] [data-equip-linha]").map((e) => e.getAttribute("data-equip-linha"))).toEqual(["eqB", "eqA"]);
    const linha = $("[data-equip-linha=eqB]")!;
    expect(texto(linha.querySelector("[data-sala-equip]"))).toBe("Sala 10");
    // Item 17: embaixo da sala, só o tipo curto e a marca (o nome repetiria a sala; sem QR nem TAG no exemplo)
    expect(texto(linha.querySelector("[data-ident-equip]"))).toBe("Split · Daikin");
    expect(linha.querySelector("[data-bloco-equip]")).toBeNull();
    // o botão da OS: largura toda, a sala do próximo em letra grande. g2-04: sem a posição "1 de 2" (confundia com o
    // progresso da aba); g2-13: embaixo, a MESMA linha do cartão da lista
    const prox = $("[data-acao-principal=proximo]")!;
    expect(texto(prox.querySelector("[data-sala-proximo]"))).toBe("Sala 10");
    expect(prox.querySelector("[data-contador-proximo]")).toBeNull();
    expect(texto(prox.querySelector("[data-linha-proximo]"))).toBe(texto(linha.querySelector("[data-ident-equip]")));
    expect(texto(prox.querySelector("[data-linha-proximo]"))).toBe("Split · Daikin");
    expect(prox.querySelector("svg")).toBeNull();
    expect(prox.className).not.toContain("shadow");
  });

  it("(item 17) com QR na etiqueta, o cartão e o Próximo mostram o QR no lugar da TAG, sem quebrar no meio", async () => {
    ajustarRetrato = (r) => ({ ...r, equipamentosUnidade: [...r.equipamentosUnidade, { ...r.execucao.equipamentos[0].equipamento, tipoEquipamentoId: "te1", qr: { codigo: "QR-1513" } }] }) as RetratoAtividade;
    await abrirOs("aA");
    const qrCartao = $("[data-equip-linha=eqA] [data-qr-equip]")!;
    expect(texto(qrCartao)).toBe("QR-1513");
    expect(qrCartao.className).toContain("whitespace-nowrap");
    expect($("[data-equip-linha=eqA] [data-tag-equip]")).toBeNull();
    const prox = $("[data-acao-principal=proximo]")!;
    expect(texto(prox.querySelector("[data-sala-proximo]"))).toBe("Sala 1");
    // g2-13: o Próximo da OS usa a linha do cartão (o mesmo texto, com o QR no fim)
    expect(texto(prox.querySelector("[data-linha-proximo]"))).toBe(texto($("[data-equip-linha=eqA] [data-ident-equip]")));
    expect(texto(prox.querySelector("[data-linha-proximo]"))).toMatch(/QR-1513$/);
    expect(texto(prox.querySelector("[data-linha-proximo]"))).not.toContain("TAG");
    const qrProx = prox.querySelector("[data-linha-proximo] [data-qr-equip]")!;
    expect(texto(qrProx)).toBe("QR-1513");
    expect(qrProx.className).toContain("whitespace-nowrap");
  });

  it("(defeitos) 'Próximo equipamento' só na aba Equipamentos; a câmera na barra fina (A18: nada flutua nem divide o rodapé); o fim da tela acima do rodapé", async () => {
    await abrirOs("aA");
    expect($("[data-acao-principal=proximo]")).not.toBeNull();
    expect($("[data-barra-interna] [data-abrir-camera-rapida]")).not.toBeNull();
    expect($("[data-rodape-os] [data-abrir-camera-rapida]")).toBeNull();
    expect($("[data-rodape-os] [data-mais-acoes]")).toBeNull();
    expect($("[data-vista=os]")!.style.paddingBottom).toBe("calc(var(--tec-rodape, 10rem) - var(--tec-barra, 0px))");
    expect(document.documentElement.style.getPropertyValue("--tec-rodape")).not.toBe("");
    for (const aba of ["materiais", "fotos", "extras"]) {
      await clicar($(`[data-aba=${aba}]`));
      expect($("[data-acao-principal=proximo]"), aba).toBeNull();
      expect($("[data-barra-interna] [data-abrir-camera-rapida]"), aba).not.toBeNull();
    }
    await clicar($("[data-aba=equipamentos]"));
    expect($("[data-acao-principal=proximo]")).not.toBeNull();
    // fora da OS, o rodapé deixa de valer para o fim da tela
    act(() => root.unmount()); caixa.remove();
    expect(document.documentElement.style.getPropertyValue("--tec-rodape")).toBe("");
  });

  it("(defeitos) no equipamento: a barra fina volta para a OS; o QR sem o rótulo repetido", async () => {
    ajustarRetrato = (r) => ({ ...r, equipamentosUnidade: [...r.equipamentosUnidade, { ...r.execucao.equipamentos[0].equipamento, tipoEquipamentoId: "te1", qr: { codigo: "QR-0007" } }] }) as RetratoAtividade;
    await abrirOs("aA", "eqA");
    expect($("[data-voltar-equipamento]")!.getAttribute("aria-label")).toBe("Voltar para Equipamentos da OS");
    expect(texto($("[data-titulo-barra]"))).toBe("Preventiva · OS-aA");
    expect(texto($("[data-qr-equip]"))).toBe("QR-0007");
  });
});
