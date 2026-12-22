// @vitest-environment happy-dom
/**
 * SEGUNDA RODADA DO APP, item 9 (A22+A33) — checklist e situação na tela do equipamento, com o banco do aparelho e o
 * motor reais (sem sinal):
 *  - tocar de novo desmarca (o item do checklist; a situação já desmarcava); medição apagada limpa o valor;
 *  - "Tudo normal" com o Desfazer, e a situação já Normal quando a empresa a usa como obrigatória;
 *  - situação obrigatória (padrão): o asterisco e o "Falta 1" até escolher; desligada: a seção some;
 *  - Atenção/Parado abre "O que está acontecendo" (obrigatório, campo que cresce) com "Foto do problema"; Normal fecha;
 *  - o lembrete único da foto do problema; a empresa que obriga a foto: no "Faltam";
 *  - o aviso discreto (Normal com Atenção no checklist), uma linha; sem o "OK" verde repetido ao lado do item.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MotorSync } from "@/lib/tecnico/offline/motor";
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";
import { MSG_LEMBRETE_FOTO_PROBLEMA } from "@/lib/tecnico/situacao-equipamento";
import type { RegrasSituacao } from "@/lib/tecnico/regras-situacao";
import type { RetratoAtividade } from "@/lib/tecnico/offline/tipos";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));

const MEIO_DIA = Date.parse("2026-12-06T15:00:00.000Z");
const ok = (id: string, texto: string, ordem: number, extra: Record<string, unknown> = {}) => ({ id, texto, tipoResposta: "OK_ATENCAO_NA", unidade: null, ordem, pedirFoto: false, pedirObservacao: false, ativo: true, grandeza: null, valorMin: null, valorMax: null, ...extra });
const r = (status: string | null, extra: Record<string, unknown> = {}) => ({ status, observacao: null, valor: null, unidade: null, audio: false, audioId: null, ...extra });
const vazio = { semResposta: [], semFoto: [], semObservacao: [], formulario: null };
const OBRIGATORIA: RegrasSituacao = { situacao: "OBRIGATORIA", fotoProblema: "OPCIONAL" };
let itens: ReturnType<typeof ok>[] = [];
let respostasEqA: Record<string, unknown> = {};
let eqA: Record<string, unknown> = {};
let regras: RegrasSituacao | undefined = OBRIGATORIA;
const equip = (id: string, titulo: string) => ({ id, titulo, descricao: "Split", fabricante: "Marca Demo", tag: null, numeroSerie: null, local: "Sala 101", unidade: "Matriz", ativo: true, tipo: { id: "te1", nome: "Split" }, garantiaAte: null });
const retrato = (): RetratoAtividade => ({
  cartao: {
    atividadeId: "aA", osId: "osA", osNumero: "OS-1", titulo: "Serviço", tipoOs: null, status: "EM_ANDAMENTO", prioridade: "NORMAL", dataAgendada: null, dia: "2026-12-06", hora: "09:00",
    duracaoMin: 60, cliente: "Cliente Demo", telefone: null, unidade: "Matriz", endereco: "Rua Demo, 1", rota: null, descricao: "Serviço", equipamentos: 2, atendidos: 0, adicionais: 0, avisos: {},
  },
  execucao: {
    atividade: { id: "aA", titulo: "Serviço", status: "EM_ANDAMENTO", tipoOs: null }, os: { id: "osA", numero: "OS-1", status: "ABERTA", clienteId: "c1", unidadeId: "un1" },
    bloqueada: false, adicionais: [], avisos: {}, materiais: [], comentarios: [], fotosServico: [], fotosGeraisOutras: 0,
    ...(regras && { regrasSituacao: regras }),
    equipamentos: [
      { vinculoId: "v-eqA", feito: false, observacao: null, equipamento: equip("eqA", "Split Sala 101"), itens, respostas: respostasEqA, fotos: [], formulario: null, faltas: vazio, completo: false, ...eqA },
      { vinculoId: "v-eqB", feito: false, observacao: null, equipamento: equip("eqB", "Split Sala 102"), itens, respostas: {}, fotos: [], formulario: null, faltas: vazio, completo: false },
    ],
    conclusao: { ok: false, semEquipamento: false, pendencias: [], atendidos: 0, naoAtendidos: 0, mensagem: null, dispensa: null },
  },
  equipamentosUnidade: [{ ...equip("eqA", "Split Sala 101"), tipoEquipamentoId: "te1", qr: null }, { ...equip("eqB", "Split Sala 102"), tipoEquipamentoId: "te1", qr: null }],
  checklistsPorTipo: { te1: itens }, cadastro: null, avisoCliente: null, geradoEm: new Date().toISOString(),
} as unknown as RetratoAtividade);
const fetchApp = vi.fn(async () => { throw new TypeError("Failed to fetch"); });

let root: Root | null = null; let caixa: HTMLDivElement; let banco: BancoTecnico; let motor: MotorSync;
let respostaConfirmar = true;
let confirmar: ReturnType<typeof vi.fn>;
beforeAll(async () => { await Promise.all([import("@/components/tecnico/contexto"), import("@/components/tecnico/execucao")]); }, 120_000);
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(MEIO_DIA);
  (globalThis as any).indexedDB = new IDBFactory();
  sessionStorage.clear();
  itens = [ok("i1", "Limpeza dos filtros", 1), ok("i2", "Dreno e bandeja", 2)];
  respostasEqA = {}; eqA = {}; regras = OBRIGATORIA; respostaConfirmar = true;
  vi.stubGlobal("fetch", fetchApp);
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => false });
  (Element.prototype as any).scrollIntoView = function () {};
  banco = await BancoTecnico.abrir("uT");
  motor = new MotorSync(banco, { fetch: fetchApp as unknown as typeof fetch, online: () => false, agora: () => Date.now() });
  const avisos = await import("@/components/ui/avisos");
  vi.spyOn(avisos, "toast").mockImplementation(() => {});
  confirmar = vi.fn(async () => respostaConfirmar);
  vi.spyOn(avisos, "confirmar").mockImplementation(confirmar as never);
});
afterEach(async () => {
  const { fecharDesfazer } = await import("@/components/tecnico/desvincular");
  act(() => fecharDesfazer());
  if (root) act(() => root!.unmount());
  caixa?.remove(); document.body.innerHTML = ""; root = null;
  banco.fechar(); vi.unstubAllGlobals(); vi.useRealTimers(); vi.restoreAllMocks();
});

const esperar = async (k = 8) => { for (let i = 0; i < k; i++) await act(async () => { await new Promise((ok) => setTimeout(ok, 5)); }); };
async function esperarAte(cond: () => boolean, msg = "condição") { for (let i = 0; i < 150; i++) { if (cond()) return; await esperar(1); } throw new Error(`não aconteceu: ${msg}`); }
const $ = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.body.querySelectorAll<HTMLElement>(sel)];
const texto = (el: Element | null = document.body) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const fila = () => banco.fila();
const bloco = () => $("[data-situacao-equip=checklist]")!;
const opcao = (s: string) => bloco().querySelector<HTMLButtonElement>(`[data-situacao=${s}]`)!;
const chip = (item: string, s: string) => $<HTMLButtonElement>(`[data-item=${item}] [data-chip=${s}]`)!;
const concluirTexto = () => texto($("[data-concluir-equipamento]"));

async function abrir() {
  await banco.guardarRetrato(retrato(), Date.now());
  const { ProvedorTecnico, useVista } = await import("@/components/tecnico/contexto");
  const { VistaOs } = await import("@/components/tecnico/execucao");
  function Vistas() { const v = useVista(); return v?.ver === "os" ? createElement(VistaOs, { key: `${v.a}-${v.e}`, atividadeId: v.a, equipamentoId: v.e, fim: v.fim }) : null; }
  window.history.replaceState(null, "", "/tecnico?ver=os&a=aA&e=eqA");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(ProvedorTecnico, { usuario: { id: "uT", nome: "Técnico", email: "t@x.com", empresaNome: "Empresa", podeGravar: true }, config: CONFIG_APP_PADRAO, motorPronto: motor, children: createElement(Vistas) })); });
  await esperarAte(() => $("[data-vista]")?.getAttribute("data-vista") === "equipamento", "tela aberta");
  await esperar();
  await clicar($("[data-etapa=checklist]"));
}
async function escrever(campo: HTMLTextAreaElement | HTMLInputElement, v: string) {
  const proto = campo instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(campo, v);
    campo.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => { campo.dispatchEvent(new FocusEvent("focusout", { bubbles: true })); campo.blur(); });
  await esperar();
}

describe("A22: o checklist", () => {
  it("tocar de novo no escolhido desmarca (OK, N/A e Atenção); sem o 'OK' verde repetido ao lado do item", async () => {
    respostasEqA = { i2: r("ATENCAO", { observacao: "bandeja com lodo" }) };
    await abrir();
    await clicar(chip("i1", "OK"));
    await esperarAte(() => chip("i1", "OK").getAttribute("aria-pressed") === "true", "OK marcado");
    expect($("[data-item=i1] [data-etiqueta-item]")).toBeNull(); // o OK já está no botão
    expect($("[data-item=i2] [data-etiqueta-item]")).toBeNull(); // g3-09: a Atenção também já está no botão (com a cor)
    expect(chip("i2", "ATENCAO").getAttribute("aria-pressed")).toBe("true");
    // g3-07: o OK não escolhido sem ícone (o visto é só do escolhido)
    expect(chip("i2", "OK").querySelector("svg")).toBeNull();
    expect(chip("i2", "NAO_SE_APLICA").querySelector("svg")).not.toBeNull();
    await clicar(chip("i1", "OK"));
    await esperarAte(() => chip("i1", "OK").getAttribute("aria-pressed") === "false", "OK desmarcado");
    await clicar(chip("i1", "NAO_SE_APLICA"));
    await esperarAte(() => chip("i1", "NAO_SE_APLICA").getAttribute("aria-pressed") === "true", "N/A");
    await clicar(chip("i1", "NAO_SE_APLICA"));
    await esperarAte(() => chip("i1", "NAO_SE_APLICA").getAttribute("aria-pressed") === "false", "N/A desmarcado");
    // Atenção: tocar de novo desmarca direto (sem abrir o aviso de novo); a observação fica guardada no item
    await clicar(chip("i2", "ATENCAO"));
    await esperarAte(() => chip("i2", "ATENCAO").getAttribute("aria-pressed") === "false", "Atenção desmarcada");
    expect($("[data-modal-atencao]")).toBeNull();
    const respostas = (await fila()).filter((o) => o.tipo === "resposta").map((o: any) => [o.itemId, o.dados]);
    // o desmarcar diz o que desmarca (varredura do app, 22/12: não apaga o que outro técnico marcou depois)
    expect(respostas).toEqual([["i1", { status: "OK" }], ["i1", { status: null, de: "OK" }], ["i1", { status: "NAO_SE_APLICA" }], ["i1", { status: null, de: "NAO_SE_APLICA" }], ["i2", { status: null, de: "ATENCAO" }]]);
  });

  it("medição: apagar o número limpa o valor (volta a faltar)", async () => {
    itens = [ok("i1", "Limpeza dos filtros", 1), ok("m1", "Temperatura de insuflamento", 2, { tipoResposta: "MEDICAO", unidade: "°C", valorMin: 8, valorMax: 16 })];
    respostasEqA = { i1: r("OK") };
    eqA = { situacao: "FUNCIONANDO" };
    await abrir();
    const campo = $<HTMLInputElement>("[data-item=m1] input[data-campo-medicao]") ?? $<HTMLInputElement>("input[data-campo-medicao]")!;
    await escrever(campo, "12");
    await esperarAte(() => !!$("[data-concluir-equipamento] [data-destino-concluir]"), "completo");
    await escrever(campo, "");
    await esperarAte(() => /Falta 1/.test(concluirTexto()), "volta a faltar");
    expect(campo.value).toBe("");
    const medicoes = (await fila()).filter((o) => o.tipo === "resposta" && (o as any).itemId === "m1").map((o: any) => o.dados);
    expect(medicoes).toEqual([{ valor: 12 }, { valor: null }]);
  });

  it("'Tudo normal': marca os sem resposta e já marca Normal; o Desfazer volta os itens e a situação", async () => {
    await abrir();
    expect(opcao("FUNCIONANDO").getAttribute("aria-pressed")).toBe("false");
    await clicar($("[data-tudo-ok]"));
    await esperarAte(() => opcao("FUNCIONANDO").getAttribute("aria-pressed") === "true", "Normal escolhido");
    expect([chip("i1", "OK").getAttribute("aria-pressed"), chip("i2", "OK").getAttribute("aria-pressed")]).toEqual(["true", "true"]);
    expect($$("[data-item] [data-etiqueta-item]")).toEqual([]);
    await esperarAte(() => !!$("[data-faixa-desfazer]"), "faixa do Desfazer");
    expect(texto($("[data-faixa-desfazer] span"))).toBe("2 itens OK, situação Normal");
    await esperarAte(() => !!$("[data-concluir-equipamento] [data-destino-concluir]"), "completo");
    await clicar($("[data-desfazer]"));
    await esperarAte(() => chip("i1", "OK").getAttribute("aria-pressed") === "false", "itens desfeitos");
    expect(chip("i2", "OK").getAttribute("aria-pressed")).toBe("false");
    await esperarAte(() => opcao("FUNCIONANDO").getAttribute("aria-pressed") === "false", "situação desfeita");
    expect($("[data-faixa-desfazer]")).toBeNull();
    const ops = (await fila()).map((o: any) => [o.tipo, o.itemId ?? null, o.dados?.status ?? o.dados?.situacao ?? null]);
    expect(ops).toEqual([
      ["tudoOk", null, null], ["situacaoEquipamento", null, "FUNCIONANDO"],
      ["resposta", "i1", null], ["resposta", "i2", null], ["situacaoEquipamento", null, null],
    ]);
  });

  it("'Tudo normal' com Atenção no checklist: não marca Normal (o Desfazer diz só os itens)", async () => {
    respostasEqA = { i2: r("ATENCAO", { observacao: "bandeja com lodo" }) };
    await abrir();
    await clicar($("[data-tudo-ok]"));
    await esperarAte(() => !!$("[data-faixa-desfazer]"), "faixa do Desfazer");
    expect(texto($("[data-faixa-desfazer] span"))).toBe("1 item OK");
    expect(opcao("FUNCIONANDO").getAttribute("aria-pressed")).toBe("false");
    expect((await fila()).some((o) => o.tipo === "situacaoEquipamento")).toBe(false);
  });
});

describe("A33: a situação", () => {
  it("obrigatória (padrão): asterisco e 'Falta 1' até escolher; Normal completa e não abre a caixa", async () => {
    respostasEqA = { i1: r("OK"), i2: r("OK") };
    await abrir();
    expect(bloco().querySelector("[data-situacao-obrigatoria]")).not.toBeNull();
    expect(concluirTexto()).toMatch(/Falta 1/);
    await clicar(opcao("FUNCIONANDO"));
    await esperarAte(() => !!$("[data-concluir-equipamento] [data-destino-concluir]"), "completo");
    expect(bloco().querySelector("[data-o-que-acontece]")).toBeNull();
    expect(bloco().querySelector("[data-aviso-normal-atencao]")).toBeNull();
  });

  it("Atenção abre 'O que está acontecendo' (obrigatório, cresce) com 'Foto do problema'; descrever completa; Normal fecha", async () => {
    respostasEqA = { i1: r("OK"), i2: r("OK") };
    await abrir();
    expect(bloco().querySelector("[data-o-que-acontece]")).toBeNull();
    await clicar(opcao("COM_RESTRICAO"));
    await esperarAte(() => !!bloco().querySelector("[data-o-que-acontece]"), "caixa aberta");
    const caixaProblema = bloco().querySelector("[data-o-que-acontece]")!;
    const campo = caixaProblema.querySelector<HTMLTextAreaElement>("textarea")!;
    expect(campo.getAttribute("aria-label")).toBe("O que está acontecendo");
    expect(campo.hasAttribute("data-cresce")).toBe(true);
    expect(campo.className).toMatch(/resize-none/);
    expect(texto(caixaProblema)).toMatch(/O que está acontecendo\s*\*/);
    expect(texto(caixaProblema.querySelector("[data-fotos-problema]"))).toBe("Foto do problema");
    // padrão visual: sem tracejado, sem frase de instrução no meio da tela
    expect(bloco().innerHTML).not.toMatch(/dashed/);
    expect(texto(bloco())).not.toMatch(/Selecione|Escolha|Informe|Descreva/);
    await esperarAte(() => /Falta 1/.test(concluirTexto()), "falta a descrição");
    await escrever(campo, "compressor não parte");
    await esperarAte(() => !!$("[data-concluir-equipamento] [data-destino-concluir]"), "completo");
    // em Normal a caixa some (o texto gravado fica guardado)
    await clicar(opcao("FUNCIONANDO"));
    await esperarAte(() => !bloco().querySelector("[data-o-que-acontece]"), "caixa fechada");
    const sit = (await fila()).filter((o) => o.tipo === "situacaoEquipamento").map((o: any) => o.dados);
    expect(sit.map((d: any) => d.situacao ?? d.necessidade)).toEqual(["COM_RESTRICAO", "compressor não parte", "FUNCIONANDO"]);
  });

  it("o aviso discreto: Normal escolhido com Atenção no checklist — uma linha, não trava", async () => {
    respostasEqA = { i1: r("OK"), i2: r("ATENCAO", { observacao: "bandeja com lodo" }) };
    await abrir();
    expect(bloco().querySelector("[data-aviso-normal-atencao]")).toBeNull(); // sem escolha: a sugestão (Atenção) já diz
    const faltam = () => Number($("[data-faltam]")?.getAttribute("data-faltam") ?? 0);
    const antes = faltam(); // a foto do item em Atenção + a situação
    await clicar(opcao("FUNCIONANDO"));
    await esperarAte(() => !!bloco().querySelector("[data-aviso-normal-atencao]"), "aviso");
    const aviso = bloco().querySelector<HTMLElement>("[data-aviso-normal-atencao]")!;
    expect(aviso.tagName).toBe("P");
    expect(texto(aviso)).toBe("Checklist com Atenção");
    expect(aviso.className).not.toMatch(/border|bg-|rounded/); // linha, não faixa
    // não trava: a situação escolhida sai do "Faltam" (só fica a foto do item em Atenção)
    expect(antes).toBe(2);
    await esperarAte(() => faltam() === 1, "a situação saiu do Faltam");
    await clicar(opcao("COM_RESTRICAO"));
    await esperarAte(() => !bloco().querySelector("[data-aviso-normal-atencao]"), "aviso some");
  });

  it("o lembrete único: Atenção sem a foto do problema — 'Tirar foto' fica no equipamento; no segundo Concluir não pergunta de novo", async () => {
    respostasEqA = { i1: r("OK"), i2: r("OK") };
    eqA = { situacao: "COM_RESTRICAO", necessidade: "vazamento na conexão" };
    await abrir();
    await esperarAte(() => !!$("[data-concluir-equipamento] [data-destino-concluir]"), "completo");
    await clicar($("[data-concluir-equipamento]"));
    await esperarAte(() => confirmar.mock.calls.length === 1, "lembrete");
    expect(confirmar.mock.calls[0][0]).toMatchObject({ mensagem: MSG_LEMBRETE_FOTO_PROBLEMA, confirmarTexto: "Tirar foto", cancelarTexto: "Seguir sem foto" });
    await esperar();
    expect(window.location.search).toContain("e=eqA"); // ficou para tirar a foto
    expect(bloco().querySelector("[data-fotos-problema]")).not.toBeNull();
    await clicar($("[data-concluir-equipamento]"));
    await esperarAte(() => window.location.search.includes("e=eqB"), "foi ao próximo");
    expect(confirmar.mock.calls.filter((c) => c[0]?.mensagem === MSG_LEMBRETE_FOTO_PROBLEMA)).toHaveLength(1);
  });

  it("a empresa que obriga a foto do problema: o botão diz 'pedida' e conta no 'Faltam' (sem lembrete)", async () => {
    regras = { situacao: "OBRIGATORIA", fotoProblema: "OBRIGATORIA" };
    respostasEqA = { i1: r("OK"), i2: r("OK") };
    eqA = { situacao: "PARADO", necessidade: "não liga" };
    await abrir();
    expect(texto(bloco().querySelector("[data-fotos-problema]"))).toBe("Foto do problema (pedida)");
    expect(concluirTexto()).toMatch(/Falta 1/);
    await clicar($("[data-concluir-equipamento]"));
    await esperarAte(() => !!$("[data-faltas]"), "o que falta");
    expect(texto($("[data-faltas]"))).toMatch(/Foto do problema/);
    expect(confirmar).not.toHaveBeenCalled();
  });

  it("desligada pela empresa: a seção some e nada da situação conta", async () => {
    regras = { situacao: "DESLIGADA", fotoProblema: "OPCIONAL" };
    respostasEqA = { i1: r("OK"), i2: r("OK") };
    await abrir();
    expect($("[data-situacao-equip]")).toBeNull();
    await esperarAte(() => !!$("[data-concluir-equipamento] [data-destino-concluir]"), "completo");
    await clicar($("[data-tudo-ok]"));
    expect((await fila()).some((o) => o.tipo === "situacaoEquipamento")).toBe(false);
  });

  it("dado antigo: o que já estava gravado (sem situação) continua à vista e nada é reescrito", async () => {
    regras = undefined; // retrato guardado antes desta versão
    respostasEqA = { i1: r("OK"), i2: r("OK") };
    eqA = { necessidade: "trocar o capacitor", feito: true, completo: true };
    await abrir();
    expect(bloco().querySelector("[data-situacao-obrigatoria]")).toBeNull();
    expect(bloco().querySelector<HTMLTextAreaElement>("[data-o-que-acontece] textarea")!.value).toBe("trocar o capacitor");
    await esperarAte(() => !!$("[data-concluir-equipamento] [data-destino-concluir]"), "completo, como antes");
    expect(await fila()).toEqual([]);
  });
});
