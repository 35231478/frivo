// @vitest-environment happy-dom
/**
 * Item 15 (A26 no app) — a continuidade entre equipes na tela, com o banco do aparelho e o motor reais (sem sinal):
 *  - o bloco "Atendimento anterior" (curto; o detalhe no toque) e o "Falar com quem atendeu" (abre a conversa da OS);
 *  - o selo do equipamento já feito em outra atividade, na lista da unidade e no QR, e o "Atender de novo (refazer)";
 *  - o vínculo recusado pelo servidor (409): o cartão com "Atender de novo (refazer)" / "Deixar de fora";
 *  - o "Recado para a próxima equipe" no Concluir (com equipamento não atendido) e no "Encerrar a visita".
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
import type { ContinuidadeRetrato } from "@/lib/tecnico/continuidade";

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
  resumo: "Limpeza de 3 splits; o da Copa ficou sem acesso.", recado: "Falta o Split Copa; chave com o zelador",
  recadoPor: "Beto Lima", recadoEm: "2026-12-05T18:00:00.000Z",
};
let continuidade: ContinuidadeRetrato | null | undefined;
let status = "EM_ANDAMENTO";
const retrato = (): RetratoAtividade => {
  const eqs = [equip("eq1", "Split Recepção", "Recepção"), equip("eq2", "Split Diretoria", "Diretoria")];
  return {
    cartao: {
      atividadeId: "aA", osId: "osA", osNumero: "OS-1", titulo: "Corretiva", tipoOs: null, status, prioridade: "NORMAL", dataAgendada: null, dia: HOJE, hora: "09:00",
      duracaoMin: 60, cliente: "Cliente Exemplo", telefone: null, unidade: "Matriz", endereco: "Rua Exemplo, 1", rota: null, descricao: "Corretiva", equipamentos: 2, atendidos: 0, adicionais: 0,
      avisos: {}, materiais: [],
    },
    execucao: {
      atividade: { id: "aA", titulo: "Corretiva", status, tipoOs: null }, os: { id: "osA", numero: "OS-1", status: "ABERTA", clienteId: "c1", unidadeId: "un1" },
      bloqueada: false, adicionais: [], avisos: {}, materiais: [], comentarios: [], fotosServico: [],
      equipamentos: eqs.map((e) => ({ vinculoId: `v-${e.id}`, feito: false, observacao: null, equipamento: e, itens: ITENS, respostas: {}, fotos: [], formulario: null, faltas: vazio, completo: false })),
      conclusao: { ok: false, semEquipamento: false, pendencias: [], atendidos: 0, naoAtendidos: 0, mensagem: null, dispensa: null },
    },
    equipamentosUnidade: [...eqs, equip("eqC", "Split Copa", "Copa"), equip("eqD", "Split Depósito", "Depósito")].map((e) => ({ ...e, tipoEquipamentoId: "te1", qr: null })),
    checklistsPorTipo: { te1: ITENS },
    cadastro: { unidadeId: "un1", tipos: [], setores: [], ambientes: [] },
    avisoCliente: null, geradoEm: new Date().toISOString(),
    ...(continuidade !== undefined && { continuidade }),
  } as unknown as RetratoAtividade;
};
const comAnterior = (over: Partial<ContinuidadeRetrato> = {}): ContinuidadeRetrato => ({
  anterior: ANTERIOR, recado: { recado: null, recadoPor: null, recadoEm: null }, conversaOs: { chave: "os:osA", somenteLeitura: false },
  feitos: [{ equipamentoId: "eqC", atividadeId: "aZ", atividade: "Preventiva de novembro", tipo: "ATENDIDO", em: "2026-12-05T18:00:00.000Z", por: "Equipe B" }],
  ...over,
});
const fetchApp = vi.fn(async () => { throw new TypeError("Failed to fetch"); });

let root: Root | null = null; let caixa: HTMLDivElement; let banco: BancoTecnico; let motor: MotorSync;
beforeAll(async () => { await Promise.all([import("@/components/tecnico/contexto"), import("@/components/tecnico/execucao"), import("@/components/tecnico/pausa")]); }, 120_000);
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(AGORA);
  (globalThis as any).indexedDB = new IDBFactory();
  sessionStorage.clear();
  continuidade = comAnterior(); status = "EM_ANDAMENTO";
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
// app-06 (19/12): as opções de incluir equipamento ficam na folha do "+ Adicionar equipamento"
const opcaoAdicionar = async (sel: string) => { await clicar(document.querySelector("[data-adicionar-equipamento]")); await clicar(document.querySelector(`[data-folha-adicionar] ${sel}`)); };
const digitar = async (el: HTMLTextAreaElement | null, v: string) => {
  expect(el).toBeTruthy();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar(2);
};
const USUARIO = { id: "uT", nome: "Técnico", email: "t@x.com", empresaNome: "Empresa", podeGravar: true };

async function abrir(opcoes: { incluir?: string } = {}) {
  await banco.guardarRetrato(retrato(), Date.now());
  const { ProvedorTecnico, useVista } = await import("@/components/tecnico/contexto");
  const { VistaOs } = await import("@/components/tecnico/execucao");
  function Vistas() {
    const v = useVista();
    return v?.ver === "os" ? createElement(VistaOs, { key: `${v.a}:${v.e ?? ""}`, atividadeId: v.a, equipamentoId: v.e, incluir: v.inc ?? null }) : null;
  }
  window.history.replaceState(null, "", `/tecnico?ver=os&a=aA${opcoes.incluir ? `&inc=${opcoes.incluir}` : ""}`);
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(ProvedorTecnico, { usuario: USUARIO, config: CONFIG_APP_PADRAO, motorPronto: motor, children: createElement(Vistas) })); });
  await esperarAte(() => !!$("[data-vista]"), "tela carregada");
  await esperar();
}
async function montar(el: any) {
  const { ProvedorTecnico } = await import("@/components/tecnico/contexto");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(ProvedorTecnico, { usuario: USUARIO, config: CONFIG_APP_PADRAO, motorPronto: motor, children: el })); });
  await esperar();
}

describe("Atendimento anterior", () => {
  it("curto na OS (quando, quem, o recado em até 2 linhas); o detalhe no toque; 'Falar com quem atendeu' abre a conversa da OS", async () => {
    await abrir();
    const b = $("[data-atendimento-anterior]")!;
    expect(b.getAttribute("data-atendimento-anterior")).toBe("anterior");
    expect(texto($("[data-quando-anterior]"))).toBe("05/12");
    expect(texto($("[data-quem-anterior]"))).toBe("Equipe B");
    const t = $("[data-texto-anterior]")!;
    expect(t.getAttribute("data-texto-anterior")).toBe("Recado");
    expect(texto(t)).toContain("Falta o Split Copa; chave com o zelador");
    expect(t.className).toContain("line-clamp-2");
    expect(texto(b)).not.toContain("Limpeza de 3 splits"); // o resumo só no detalhe (há recado)
    expect(b.querySelector("[data-falar-com-quem-atendeu]")).toBeNull(); // g2-59: só no detalhe
    // sem emoji e sem borda tracejada
    expect(b.outerHTML).not.toMatch(/border-dashed/);
    expect(texto(b)).not.toMatch(/\p{Extended_Pictographic}/u);
    await clicar($("[data-abrir-anterior]"));
    const d = $("[data-detalhe-anterior]")!;
    expect(texto(d.querySelector("[data-atividade-anterior]"))).toContain("Preventiva de novembro");
    expect(texto(d.querySelector("[data-executores-anterior]"))).toContain("Equipe B");
    expect(texto(d.querySelector("[data-resumo-anterior]"))).toContain("Limpeza de 3 splits");
    expect(texto(d.querySelector("[data-recado-anterior]"))).toContain("Recado para a próxima equipe, Beto Lima");
    const falar = d.querySelector("[data-falar-com-quem-atendeu]")!;
    expect(texto(falar)).toBe("Falar com quem atendeu");
    await clicar(falar);
    await esperarAte(() => new URLSearchParams(window.location.search).get("ver") === "chat", "abriu a conversa");
    const q = new URLSearchParams(window.location.search);
    expect([q.get("c"), q.get("a")]).toEqual(["os:osA", "aA"]);
  });

  it("sem resumo e sem recado: só quem e quando; conversa só de leitura: 'Ver conversa da OS'; sem conversa: sem botão", async () => {
    continuidade = comAnterior({ anterior: { ...ANTERIOR, resumo: null, recado: null, recadoPor: null, recadoEm: null }, conversaOs: { chave: "os:osA", somenteLeitura: true } });
    await abrir();
    expect($("[data-texto-anterior]")).toBeNull();
    expect(texto($("[data-quem-anterior]"))).toBe("Equipe B");
    await clicar($("[data-abrir-anterior]"));
    expect(texto($("[data-falar-com-quem-atendeu]"))).toBe("Ver conversa da OS");
    if (root) act(() => root!.unmount()); caixa.remove(); document.body.innerHTML = "";
    continuidade = comAnterior({ conversaOs: null });
    await abrir();
    await clicar($("[data-abrir-anterior]"));
    expect($("[data-detalhe-anterior]")).toBeTruthy();
    expect($("[data-falar-com-quem-atendeu]")).toBeNull();
  });

  it("g2-59: quem atendeu foi o próprio técnico: o detalhe abre sem 'Falar com quem atendeu'; souEu falso ou ausente (retrato antigo): o botão fica", async () => {
    continuidade = comAnterior({ anterior: { ...ANTERIOR, souEu: true } });
    await abrir();
    expect($("[data-atendimento-anterior]")).toBeTruthy();
    await clicar($("[data-abrir-anterior]"));
    expect(texto($("[data-detalhe-anterior] [data-atividade-anterior]"))).toContain("Preventiva de novembro");
    expect($("[data-falar-com-quem-atendeu]")).toBeNull();
    // o recado da visita anterior desta atividade, deixado por mim: também sem o botão
    for (const [c, botao] of [
      [comAnterior({ anterior: null, recado: { recado: "Voltar com a escada", recadoPor: "Carlos", recadoEm: "2026-12-06T13:00:00.000Z", souEu: true } }), false],
      // a anterior foi minha, mas o recado da visita é de outra pessoa: há com quem falar
      [comAnterior({ anterior: { ...ANTERIOR, souEu: true }, recado: { recado: "Voltar com a escada", recadoPor: "Ana Souza", recadoEm: "2026-12-06T13:00:00.000Z", souEu: false } }), true],
      [comAnterior({ anterior: { ...ANTERIOR, souEu: false } }), true],
      [comAnterior(), true], // retrato antigo, sem o campo: como antes
    ] as const) {
      if (root) act(() => root!.unmount()); caixa.remove(); document.body.innerHTML = "";
      continuidade = c;
      await abrir();
      await clicar($("[data-abrir-anterior]"));
      expect(!!$("[data-falar-com-quem-atendeu]")).toBe(botao);
    }
  });

  it("a mesma atividade reagendada traz o recado da visita anterior dela; sem anterior e sem recado (ou retrato antigo): sem bloco", async () => {
    continuidade = comAnterior({ anterior: null, recado: { recado: "Voltar com a escada grande", recadoPor: "Ana Souza", recadoEm: "2026-12-06T13:00:00.000Z" } });
    await abrir();
    expect($("[data-atendimento-anterior]")!.getAttribute("data-atendimento-anterior")).toBe("visita");
    expect(texto($("[data-quem-anterior]"))).toBe("Ana Souza");
    expect(texto($("[data-quando-anterior]"))).toBe("06/12");
    expect(texto($("[data-texto-anterior]"))).toContain("Voltar com a escada grande");
    for (const c of [comAnterior({ anterior: null }), undefined, null]) {
      if (root) act(() => root!.unmount()); caixa.remove(); document.body.innerHTML = "";
      continuidade = c;
      await abrir();
      expect($("[data-atendimento-anterior]")).toBeNull();
    }
  });

  it("P-08: a anterior de OUTRA OS da unidade leva o número dela no cartão e no detalhe, com o recado; sem 'Falar com quem atendeu' (a conversa é desta OS)", async () => {
    continuidade = comAnterior({ anterior: { ...ANTERIOR, outraOs: "OS-0907", souEu: false } });
    await abrir();
    expect($("[data-atendimento-anterior]")!.getAttribute("data-atendimento-anterior")).toBe("anterior");
    // o número e quem fez, separados por peso (o número em negrito, na frente)
    const quem = $("[data-quem-anterior]")!;
    expect([...quem.children].map((s) => texto(s))).toEqual(["OS-0907", "Equipe B"]);
    expect(quem.firstElementChild!.hasAttribute("data-outra-os")).toBe(true);
    expect(quem.firstElementChild!.className).toContain("font-semibold");
    expect(texto($("[data-quem-anterior]"))).not.toContain("·");
    expect(texto($("[data-texto-anterior]"))).toBe("Recado: Falta o Split Copa; chave com o zelador");
    await clicar($("[data-abrir-anterior]"));
    const d = $("[data-detalhe-anterior]")!;
    expect(texto(d.querySelector("[data-os-anterior] p"))).toBe("OS");
    expect(texto(d.querySelector("[data-os-anterior] div"))).toBe("OS-0907");
    // o número vem antes da atividade
    expect(d.querySelector("[data-os-anterior]")!.nextElementSibling!.hasAttribute("data-atividade-anterior")).toBe(true);
    expect(texto(d.querySelector("[data-atividade-anterior] div"))).toBe("Preventiva de novembro");
    expect(texto(d.querySelector("[data-recado-anterior]"))).toContain("Recado para a próxima equipe, Beto Lima");
    expect($("[data-falar-com-quem-atendeu]")).toBeNull();
    // a anterior da MESMA OS (sem o campo): sem número e com o botão, como antes
    if (root) act(() => root!.unmount()); caixa.remove(); document.body.innerHTML = "";
    continuidade = comAnterior();
    await abrir();
    expect($("[data-outra-os]")).toBeNull();
    await clicar($("[data-abrir-anterior]"));
    expect($("[data-os-anterior]")).toBeNull();
    expect($("[data-falar-com-quem-atendeu]")).toBeTruthy();
  });

  it("P-08: com o recado da visita anterior desta atividade, a linha de cima é a da visita (sem o número da outra OS) e o botão da conversa fica", async () => {
    continuidade = comAnterior({
      anterior: { ...ANTERIOR, outraOs: "OS-0907" },
      recado: { recado: "Voltar com a escada grande", recadoPor: "Ana Souza", recadoEm: "2026-12-06T13:00:00.000Z" },
    });
    await abrir();
    expect(texto($("[data-quem-anterior]"))).toBe("Ana Souza");
    expect($("[data-outra-os]")).toBeNull();
    await clicar($("[data-abrir-anterior]"));
    expect(texto($("[data-os-anterior] div"))).toBe("OS-0907");
    expect($("[data-falar-com-quem-atendeu]")).toBeTruthy();
  });
});

describe("o equipamento já feito em outra atividade da OS", () => {
  it("'Da lista': o selo diz onde e quando; marcar e vincular pergunta 'Atender de novo?' — Cancelar não grava nada", async () => {
    const confirmar = vi.spyOn(await import("@/components/ui/avisos"), "confirmar").mockResolvedValue(false);
    await abrir();
    await opcaoAdicionar("[data-abrir-lista-unidade]");
    expect(texto($("[data-item-unidade='eqC'] [data-selo-feito]"))).toBe("Feito em 05/12 por Equipe B");
    expect($("[data-item-unidade='eqD'] [data-selo-feito]")).toBeNull();
    await clicar($("[data-item-unidade='eqC'] input"));
    await clicar($("[data-item-unidade='eqD'] input"));
    await clicar($("[data-vincular-lista]"));
    expect(confirmar).toHaveBeenCalledTimes(1);
    expect(confirmar.mock.calls[0][0]).toEqual({ titulo: "Atender de novo?", mensagem: "Split Copa: Feito em 05/12 por Equipe B", confirmarTexto: "Atender de novo (refazer)" });
    expect(await banco.fila()).toEqual([]);
    expect($("[data-lista-unidade]")).toBeTruthy(); // continua na lista para desmarcar
    confirmar.mockResolvedValue(true);
    await clicar($("[data-vincular-lista]"));
    await esperarAte(() => !$("[data-lista-unidade]"), "lista fechou");
    const fila = await banco.fila();
    expect(fila.map((o: any) => [o.tipo, o.equipamentoIds, o.refazer])).toEqual([["vincular", ["eqC", "eqD"], ["eqC"]]]);
  });

  it("'Da lista' sem nenhum já feito: vincula sem perguntar (como antes)", async () => {
    const confirmar = vi.spyOn(await import("@/components/ui/avisos"), "confirmar").mockResolvedValue(true);
    await abrir();
    await opcaoAdicionar("[data-abrir-lista-unidade]");
    await clicar($("[data-item-unidade='eqD'] input"));
    await clicar($("[data-vincular-lista]"));
    await esperarAte(() => !$("[data-lista-unidade]"), "lista fechou");
    expect(confirmar).not.toHaveBeenCalled();
    const fila = await banco.fila();
    expect(fila.map((o: any) => [o.tipo, o.equipamentoIds, o.refazer ?? null])).toEqual([["vincular", ["eqD"], null]]);
  });

  it("QR de equipamento já feito: o selo e 'Atender de novo (refazer)' no lugar de 'Incluir e abrir'", async () => {
    await abrir({ incluir: "eqC" });
    const m = $("[data-incluir-qr='eqC']")!;
    expect(texto(m.querySelector("[data-selo-feito]"))).toBe("Feito em 05/12 por Equipe B");
    const b = m.querySelector("[data-confirmar-incluir]")!;
    expect(texto(b)).toBe("Atender de novo (refazer)");
    await clicar(b);
    await esperarAte(() => new URLSearchParams(window.location.search).get("e") === "eqC", "abriu o equipamento");
    const fila = await banco.fila();
    expect(fila.map((o: any) => [o.tipo, o.equipamentoIds, o.origem, o.refazer])).toEqual([["vincular", ["eqC"], "qr", ["eqC"]]]);
  });

  it("QR de equipamento novo na OS: 'Incluir e abrir', sem selo (como antes)", async () => {
    await abrir({ incluir: "eqD" });
    const m = $("[data-incluir-qr='eqD']")!;
    expect(m.querySelector("[data-selo-feito]")).toBeNull();
    expect(texto(m.querySelector("[data-confirmar-incluir]"))).toBe("Incluir e abrir");
  });

  it("o vínculo recusado (409): cartão com o porquê e 'Atender de novo (refazer)' / 'Deixar de fora'; refazer resolve no lugar", async () => {
    await motor.registrar([{ tipo: "vincular", atividadeId: "aA", equipamentoIds: ["eqC"] }]);
    const [o] = await banco.fila();
    await banco.atualizar([{ ...o, estado: "erro", status: 409, erro: "Split Copa já foi atendido.", conflitos: [{ equipamentoId: "eqC", atividadeId: "aZ", tipo: "ATENDIDO" }] }]);
    await abrir();
    const card = $("[data-recusa-vinculo]")!;
    expect(texto(card)).toContain("Split Copa");
    expect(texto(card.querySelector("[data-conflito]"))).toContain("Feito em 05/12 por Equipe B, em Preventiva de novembro");
    expect(texto(card.querySelector("[data-refazer-vinculo]"))).toBe("Atender de novo (refazer)");
    expect(texto(card.querySelector("[data-deixar-de-fora]"))).toBe("Deixar de fora");
    expect(card.outerHTML).not.toMatch(/border-dashed/);
    await clicar(card.querySelector("[data-refazer-vinculo]"));
    await esperarAte(() => !$("[data-recusa-vinculo]"), "recusa resolvida");
    const fila = await banco.fila();
    expect(fila.map((q: any) => [q.seq === o.seq, q.estado, q.refazer, q.conflitos ?? null])).toEqual([[true, "pendente", ["eqC"], null]]);
  });

  it("feito depois do retrato (o aparelho não tinha o selo): o porquê vem da recusa, com o nome da anterior quando é ela", async () => {
    await motor.registrar([{ tipo: "vincular", atividadeId: "aA", equipamentoIds: ["eqD"] }]);
    const [o] = await banco.fila();
    await banco.atualizar([{ ...o, estado: "erro", status: 409, erro: "x", conflitos: [{ equipamentoId: "eqD", atividadeId: "aZ", tipo: "ATENDIDO" }] }]);
    await abrir();
    expect(texto($("[data-recusa-vinculo] [data-conflito] span.block"))).toBe("Já atendido em Preventiva de novembro");
  });
});

describe("Recado para a próxima equipe", () => {
  const x = (naoAtendidos: number): any => ({
    atividade: { id: "aA", titulo: "Corretiva", status: "EM_ANDAMENTO", tipoOs: null }, os: { id: "osA", numero: "OS-1" }, adicionais: [], equipamentos: [],
    conclusao: { ok: true, semEquipamento: false, pendencias: [], atendidos: 1, naoAtendidos, mensagem: null },
  });

  it("Concluir com equipamento não atendido: o campo opcional; o recado vai na fila antes da conclusão", async () => {
    const { ModalConcluir } = await import("@/components/tecnico/execucao");
    const ordem: string[] = [];
    const registrar = vi.fn(async (ops: any[]) => { ordem.push(...ops.map((p) => p.tipo)); });
    const onConcluir = vi.fn(() => { ordem.push("concluir"); });
    await montar(createElement(ModalConcluir, { x: x(1), onFechar() {}, onConcluir, registrar }));
    const campo = $<HTMLTextAreaElement>("[data-recado-proxima]")!;
    expect(campo.maxLength).toBe(1000);
    expect(texto($("[data-campo-recado] label"))).toBe("Recado para a próxima equipe (opcional)");
    await digitar(campo, "  Falta o Split Copa; chave com o zelador  ");
    await clicar($("[data-confirmar-conclusao]"));
    await esperarAte(() => onConcluir.mock.calls.length > 0, "concluiu");
    expect(registrar).toHaveBeenCalledWith([{ tipo: "recado", atividadeId: "aA", dados: { texto: "Falta o Split Copa; chave com o zelador" } }]);
    expect(ordem).toEqual(["recado", "concluir"]);
  });

  it("Concluir sem recado escrito: nada além da conclusão; tudo atendido: sem o campo", async () => {
    const { ModalConcluir } = await import("@/components/tecnico/execucao");
    const registrar = vi.fn(async () => {});
    const onConcluir = vi.fn();
    await montar(createElement(ModalConcluir, { x: x(1), onFechar() {}, onConcluir, registrar }));
    await clicar($("[data-confirmar-conclusao]"));
    await esperarAte(() => onConcluir.mock.calls.length > 0, "concluiu");
    expect(registrar).not.toHaveBeenCalled();
    if (root) act(() => root!.unmount()); caixa.remove(); document.body.innerHTML = "";
    await montar(createElement(ModalConcluir, { x: x(0), onFechar() {}, onConcluir, registrar }));
    expect($("[data-recado-proxima]")).toBeNull();
  });

  it("Encerrar a visita (impedimento): o recado vai antes do 'não concluída', na mesma gravação", async () => {
    const { FaixaPausa } = await import("@/components/tecnico/pausa");
    const registrar = vi.fn(async () => {});
    const tela: any = { atividade: { id: "aA", titulo: "Corretiva", status: "EM_ANDAMENTO", tipoOs: null }, bloqueada: false, equipamentos: [], adicionais: [],
      pausa: { clientId: "c9", motivo: "Falta de peça/material", impedimento: true, inicio: new Date(AGORA - 600_000).toISOString() } };
    await montar(createElement(FaixaPausa, { x: tela, registrar }));
    await clicar($("[data-encerrar-nao-concluida]"));
    await digitar($("[data-recado-proxima]"), "Compressor pedido; voltar com o gás");
    await clicar($("[data-confirmar-encerrar]"));
    expect(registrar).toHaveBeenCalledWith([
      { tipo: "recado", atividadeId: "aA", dados: { texto: "Compressor pedido; voltar com o gás" } },
      { tipo: "naoConcluida", atividadeId: "aA", dados: { pausaClientId: "c9" } },
    ]);
  });
});
