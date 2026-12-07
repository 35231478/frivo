// @vitest-environment happy-dom
/**
 * Auditoria 05/12 (docs/auditoria-pontas-soltas-app-05-12.md), PR 2 — o que ATRAPALHA na OS e no equipamento, num DOM
 * de verdade (banco do aparelho e motor reais, sem sinal):
 *  - A16: no equipamento marcado como não atendido, a observação É o motivo: editar não o volta para "atendido";
 *  - A17: equipamento tirado da OS com gravações por subir: o aviso e "Descartar o que não subiu dele" (confirmado);
 *  - A23: concluída só no aparelho: a legenda das fotos fica só leitura;
 *  - A24: encerrada com fotos da câmera rápida por conferir: a conferência continua aberta (só para descartar);
 *  - A25: "Tirar este serviço extra" pede confirmação;
 *  - A26: concluída por outro técnico: a faixa diz isso (não "concluída no aparelho");
 *  - A27: "Não se aplica" mostra as fotos já tiradas (para apagar); limite de fotos e da medição conferidos antes da fila.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MotorSync } from "@/lib/tecnico/offline/motor";
import { guardaDo } from "@/lib/tecnico/offline/rapida";
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";
import type { OperacaoFila, RetratoAtividade } from "@/lib/tecnico/offline/tipos";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/imagem-cliente", async () => {
  const { vi: v } = await import("vitest");
  return {
    FOTO_GALERIA: { ladoMax: 1280, qualidade: 0.8 },
    reduzirImagem: v.fn(async (f: Blob) => ({ imagem: { dataUrl: "data:image/jpeg;base64,/9j/FOTO", largura: 10, altura: 10, bytes: f.size }, qualidade: {} })),
    aplicarMarcaDagua: async (d: string) => d,
    dataUrlParaArquivo: (_d: string, nome: string) => new File([new Uint8Array([1])], nome, { type: "image/jpeg" }),
  };
});

const MEIO_DIA = Date.parse("2026-11-12T15:00:00.000Z");
const HOJE = "2026-11-12";
const ok = (id: string, texto: string, ordem: number) => ({ id, texto, tipoResposta: "OK_ATENCAO_NA", unidade: null, ordem, pedirFoto: false, pedirObservacao: false, ativo: true, grandeza: null, valorMin: null, valorMax: null });
const ITENS = [ok("i1", "Limpeza dos filtros", 1), { id: "m1", texto: "Pressão de sucção", tipoResposta: "MEDICAO", unidade: "psi", ordem: 2, pedirFoto: false, pedirObservacao: false, ativo: true, grandeza: null, valorMin: null, valorMax: null }];
const vazio = { semResposta: [], semFoto: [], semObservacao: [], formulario: null };
const equip = (id: string, titulo: string) => ({ id, titulo, descricao: "Split", fabricante: "Marca", tag: null, numeroSerie: null, local: "Sala", unidade: "Matriz", ativo: true, tipo: { id: "te1", nome: "Split" }, garantiaAte: null });
const vinculo = (id: string, titulo: string, extra: Record<string, unknown> = {}) =>
  ({ vinculoId: `v-${id}`, feito: false, observacao: null, equipamento: equip(id, titulo), itens: ITENS, respostas: {}, fotos: [], formulario: null, faltas: vazio, completo: false, ...extra });
const fotoServidor = (id: string, extra: Record<string, unknown> = {}) => ({ id, clientId: null, itemId: null, momento: "ANTES", legenda: null, ...extra });

interface Opcoes { status?: string; equipamentos?: unknown[]; adicionais?: unknown[] }
/** A1: o equipamento em abas (Antes › Checklist › Depois) é a opção "em abas" do tipo de OS (o padrão é o automático) */
const TIPO_EM_ABAS = { id: "toAbas", nome: "Preventiva", cor: "#555555", etapasEquipamento: "ANTES_DEPOIS_ABAS", abaMateriais: true, checklistGeral: true };
const retrato = (o: Opcoes = {}): RetratoAtividade => ({
  cartao: {
    atividadeId: "aA", osId: "osA", osNumero: "OS-1", titulo: "Preventiva", tipoOs: null, status: o.status ?? "EM_ANDAMENTO", prioridade: "NORMAL", dataAgendada: null, dia: HOJE, hora: "09:00",
    duracaoMin: 60, cliente: "Cliente Exemplo", telefone: null, unidade: "Matriz", endereco: "Rua Exemplo, 1", rota: null, descricao: "Preventiva", equipamentos: 2, atendidos: 0, adicionais: 0, avisos: {},
  },
  execucao: {
    atividade: { id: "aA", titulo: "Preventiva", status: o.status ?? "EM_ANDAMENTO", tipoOs: TIPO_EM_ABAS }, os: { id: "osA", numero: "OS-1", status: "ABERTA", clienteId: "c1", unidadeId: "un1" },
    bloqueada: o.status === "CONCLUIDA", adicionais: o.adicionais ?? [], avisos: {}, materiais: [], comentarios: [], fotosServico: [],
    equipamentos: o.equipamentos ?? [vinculo("eqA", "Split Sala 1"), vinculo("eqB", "Split Sala 2")],
    conclusao: { ok: false, semEquipamento: false, pendencias: [], atendidos: 0, naoAtendidos: 0, mensagem: null, dispensa: null },
  },
  equipamentosUnidade: [{ ...equip("eqA", "Split Sala 1"), tipoEquipamentoId: "te1", qr: null }, { ...equip("eqB", "Split Sala 2"), tipoEquipamentoId: "te1", qr: null }],
  checklistsPorTipo: { te1: ITENS }, cadastro: null, avisoCliente: null, geradoEm: new Date().toISOString(),
} as unknown as RetratoAtividade);
const fetchApp = vi.fn(async () => { throw new TypeError("Failed to fetch"); });

let root: Root | null = null; let caixa: HTMLDivElement; let banco: BancoTecnico; let motor: MotorSync;
let toast: ReturnType<typeof vi.fn>;
beforeAll(async () => { await Promise.all([import("@/components/tecnico/contexto"), import("@/components/tecnico/execucao"), import("@/components/ui/avisos")]); }, 120_000);
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(MEIO_DIA);
  (globalThis as any).indexedDB = new IDBFactory();
  sessionStorage.clear();
  vi.stubGlobal("fetch", fetchApp);
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => false });
  (Element.prototype as any).scrollIntoView = function () {};
  banco = await BancoTecnico.abrir("uT");
  motor = new MotorSync(banco, { fetch: fetchApp as unknown as typeof fetch, online: () => false, agora: () => Date.now() });
  toast = vi.fn();
  vi.spyOn(await import("@/components/ui/avisos"), "toast").mockImplementation(toast as any);
});
afterEach(() => {
  if (root) act(() => root!.unmount());
  caixa?.remove(); document.body.innerHTML = ""; root = null;
  banco.fechar(); vi.unstubAllGlobals(); vi.useRealTimers(); vi.restoreAllMocks();
});

const esperar = async (k = 8) => { for (let i = 0; i < k; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
async function esperarAte(cond: () => boolean | Promise<boolean>, msg = "condição") { for (let i = 0; i < 150; i++) { if (await cond()) return; await esperar(1); } throw new Error(`não aconteceu: ${msg}`); }
const $ = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector(sel) as T | null;
const texto = (el: Element | null = document.body) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const escrever = async (el: HTMLInputElement | HTMLTextAreaElement | null, v: string) => {
  expect(el).toBeTruthy();
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => { el!.focus(); Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar(2);
};
const sair = async (el: HTMLElement) => { await act(async () => { el.blur(); el.dispatchEvent(new FocusEvent("focusout", { bubbles: true })); }); await esperar(); };
async function foto(input: Element | null) {
  expect(input).not.toBeNull();
  await act(async () => {
    Object.defineProperty(input, "files", { configurable: true, value: [new File([new Uint8Array([1, 2, 3])], "foto.jpg", { type: "image/jpeg" })] });
    input!.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await esperar();
}
const fila = () => banco.fila();
let seq = 0;
async function naFila(o: Record<string, unknown>, estado: OperacaoFila["estado"] = "pendente") {
  await banco.enfileirar({ id: `op-${++seq}-xxxxxxxx`, atividadeId: "aA", criadoEm: new Date().toISOString(), estado, tentativas: 0, ...(estado === "erro" && { erro: "Recusada", status: 409 }), ...o } as unknown as OperacaoFila);
}

async function abrir(r: RetratoAtividade, e: string | null = null) {
  await banco.guardarRetrato(r, Date.now());
  const { ProvedorTecnico, useVista } = await import("@/components/tecnico/contexto");
  const { VistaOs } = await import("@/components/tecnico/execucao");
  const { Avisos } = await import("@/components/ui/avisos"); // confirmações, como no app
  function Vistas() { const v = useVista(); return v?.ver === "os" ? createElement(VistaOs, { key: v.a, atividadeId: v.a, equipamentoId: v.e }) : null; }
  window.history.replaceState(null, "", `/tecnico?ver=os&a=aA${e ? `&e=${e}` : ""}`);
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => {
    root!.render(createElement(ProvedorTecnico, { usuario: { id: "uT", nome: "Técnico", email: "t@x.com", empresaNome: "Empresa", podeGravar: true }, config: CONFIG_APP_PADRAO, motorPronto: motor,
      children: [createElement(Avisos, { key: "avisos" }), createElement(Vistas, { key: "vistas" })] }));
  });
  await esperarAte(() => !!$("[data-vista]") && $("[data-vista]")!.getAttribute("data-vista") !== "os-indisponivel", "OS aberta");
  await esperar();
}

describe("A25: tirar o serviço extra confirma", () => {
  it("'Tirar este serviço extra' pergunta antes (com as fotos); só confirmado vai para a fila", async () => {
    const adicional = { id: "ad1", clientId: null, descricao: "Troca do controle remoto", equipamentoId: null, cobrancaDecidida: false, fotos: [{ id: "fa1", clientId: null }], criadoPor: null };
    await abrir(retrato({ adicionais: [adicional] }));
    await clicar($("[data-aba='extras']"));
    await clicar($("[data-adicional]"));
    await clicar($("[data-tirar-adicional]"));
    expect(texto()).toContain("Tirar este serviço extra?");
    expect(texto()).toContain("“Troca do controle remoto” sai desta OS, com a foto.");
    expect((await fila()).filter((o) => o.tipo === "adicionalRemover")).toEqual([]); // só pedir não tira
    await clicar($("[data-confirmar-nao]"));
    expect((await fila()).filter((o) => o.tipo === "adicionalRemover")).toEqual([]);
    expect($("[data-modal-adicional]")).toBeTruthy(); // continua no serviço
    await clicar($("[data-tirar-adicional]"));
    await clicar($("[data-confirmar-sim]"));
    await esperarAte(async () => (await fila()).some((o) => o.tipo === "adicionalRemover"), "tirado");
    expect((await fila()).find((o) => o.tipo === "adicionalRemover")!.dados).toEqual({ id: "ad1" });
  });
});

describe("A17: equipamento tirado da OS pelo escritório", () => {
  it("avisa com o nome; 'Descartar o que não subiu dele' (confirmado) tira da fila só as gravações dele", async () => {
    await naFila({ tipo: "resposta", equipamentoId: "eqB", itemId: "i1", dados: { status: "OK" } }, "erro");
    await naFila({ tipo: "foto", equipamentoId: "eqB", dados: { dataUrl: "data:image/jpeg;base64,/9j/X", clientId: "cliente-foto-eqb" } });
    await naFila({ tipo: "resposta", equipamentoId: "eqA", itemId: "i1", dados: { status: "OK" } });
    await abrir(retrato({ equipamentos: [vinculo("eqA", "Split Sala 1")] })); // o escritório tirou o eqB
    const aviso = $("[data-equipamento-fora-da-os='eqB']");
    expect(texto(aviso)).toContain("Split Sala 2 saiu da OS");
    expect(texto(aviso)).toContain("2 gravações dele neste aparelho não vão entrar");
    await clicar(aviso!.querySelector("[data-descartar-equipamento-fora]"));
    expect(texto()).toContain("Descartar o que não subiu?");
    await clicar($("[data-confirmar-sim]"));
    await esperarAte(() => !$("[data-equipamento-fora-da-os]"), "aviso saiu");
    expect((await fila()).map((o: any) => [o.tipo, o.equipamentoId])).toEqual([["resposta", "eqA"]]);
  });
});

describe("A24: encerrada com fotos da câmera rápida por conferir", () => {
  it("a conferência continua a um toque, só para descartar (sem 'mais fotos')", async () => {
    await guardaDo(banco).adicionar("aA", { id: "rapida-foto-1", em: Date.now(), momento: "ANTES", qr: null } as any, "data:image/jpeg;base64,/9j/R");
    await abrir(retrato({ status: "CONCLUIDA" }));
    await esperarAte(() => !!$("[data-conferir-encerrada]"), "aviso da conferência");
    // g2-70: a linha curta com "Ver"
    expect(texto($("[data-texto-conferir-encerrada]"))).toBe("1 foto sem equipamento.");
    expect(texto($("[data-conferir-so-descartar]"))).toBe("Ver");
    expect($("[data-acao-principal]")).toBeNull(); // encerrada: sem botão principal
    await clicar($("[data-conferir-so-descartar]"));
    await esperarAte(() => !!$("[data-descartar-grupo]"), "conferência aberta");
    expect($("[data-mais-fotos]")).toBeNull();
    await clicar($("[data-descartar-grupo]"));
    await clicar($("[data-confirmar-sim]"));
    await esperarAte(async () => (await guardaDo(banco).sessao("aA")).fotos.length === 0, "foto descartada");
  });
});

describe("A26: concluída por outro técnico", () => {
  it("o que este aparelho tinha voltou recusado: a faixa diz quem concluiu (não 'concluída no aparelho')", async () => {
    await naFila({ tipo: "resposta", equipamentoId: "eqA", itemId: "i1", dados: { status: "OK" } }, "erro");
    await abrir(retrato({ status: "CONCLUIDA" }));
    const f = $("[data-somente-leitura-faixa]");
    expect(texto(f)).toContain("Atividade concluída por outro técnico ou pelo escritório.");
    expect(texto(f)).toContain("1 gravação deste celular não entrou"); // g2-19
    expect(texto(f)).not.toContain("no celular (a enviar)");
  });
});

describe("A16: o motivo do não atendido", () => {
  it("marcado como não atendido: a seção vira 'Motivo do não atendido' e editar mantém o não atendido", async () => {
    await abrir(retrato({ equipamentos: [vinculo("eqA", "Split Sala 1", { observacao: "Casa de máquinas trancada" }), vinculo("eqB", "Split Sala 2")] }), "eqA");
    await clicar($("[data-etapa='depois']"));
    expect(texto($("[data-painel-etapa='depois']"))).toContain("Motivo do não atendido");
    const campo = $<HTMLTextAreaElement>("[data-painel-etapa='depois'] textarea")!;
    await escrever(campo, "Casa de máquinas trancada, síndico sem a chave");
    await sair(campo);
    await esperarAte(async () => (await fila()).some((o) => o.tipo === "equipamento"), "gravou");
    // (o blur do teste dispara a gravação duas vezes; cada uma mantém o não atendido)
    const ops = (await fila()).filter((o) => o.tipo === "equipamento").map((o: any) => o.dados);
    expect(ops.length).toBeGreaterThan(0);
    for (const d of ops) expect(d).toEqual({ observacao: "Casa de máquinas trancada, síndico sem a chave", feito: false });
    await esperar();
    expect(texto($("[data-painel-etapa='depois']"))).toContain("Motivo do não atendido"); // continua não atendido
  });
});

describe("A23: legenda depois de concluir sem sinal", () => {
  it("concluída só no aparelho: a legenda das fotos fica só leitura (com a atividade em andamento, edita)", async () => {
    const eqA = vinculo("eqA", "Split Sala 1", { feito: true, fotos: [fotoServidor("f1")] });
    await abrir(retrato({ equipamentos: [eqA] }), "eqA");
    await clicar($("[data-etapa='antes']"));
    expect($("[data-legenda-foto-equip]")).toBeTruthy();
    act(() => root!.unmount()); root = null; caixa.remove();
    await naFila({ tipo: "concluir", dados: {} });
    await abrir(retrato({ equipamentos: [eqA] }), "eqA");
    await clicar($("[data-etapa='antes']"));
    expect($("[data-foto-equip]")).toBeTruthy();
    expect($("[data-legenda-foto-equip]")).toBeNull();
  });
});

describe("A27: N/A e os limites", () => {
  it("'Não se aplica' com foto já tirada: a foto continua à vista para apagar (sem a câmera)", async () => {
    const eqA = vinculo("eqA", "Split Sala 1", { feito: true, fotos: [fotoServidor("fi1", { itemId: "i1", momento: null })], respostas: { i1: { status: "NAO_SE_APLICA", observacao: null, valor: null, unidade: null, audio: false, audioId: null } } });
    await abrir(retrato({ equipamentos: [eqA] }), "eqA");
    await clicar($("[data-etapa='checklist']"));
    const fotos = $("[data-fotos-item='i1']");
    expect(fotos?.querySelector("[data-foto-equip]")).toBeTruthy();
    expect(fotos?.querySelector("[data-foto-input]")).toBeNull(); // N/A: sem câmera
    await clicar(fotos!.querySelector("[data-excluir-foto]"));
    await clicar($("[data-confirmar-sim]"));
    await esperarAte(async () => (await fila()).some((o) => o.tipo === "fotoRemover"), "foto apagada");
    expect((await fila()).find((o) => o.tipo === "fotoRemover")!.dados).toEqual({ id: "fi1" });
  });

  it("40 fotos no equipamento: a 41ª não entra na fila (avisa já, sem travar a OS ao subir)", async () => {
    const quarenta = Array.from({ length: 40 }, (_, i) => fotoServidor(`f${i}`));
    await abrir(retrato({ equipamentos: [vinculo("eqA", "Split Sala 1", { feito: true, fotos: quarenta })] }), "eqA");
    await clicar($("[data-etapa='antes']"));
    await foto($("[data-painel-etapa='antes'] [data-foto-input]"));
    expect(toast).toHaveBeenCalledWith("Limite de 40 fotos por equipamento nesta atividade.", "erro");
    expect((await fila()).filter((o) => o.tipo === "foto")).toEqual([]);
  });

  it("com 39, a 40ª entra; medição acima do que o servidor guarda: erro na hora, nada na fila", async () => {
    const trinta9 = Array.from({ length: 39 }, (_, i) => fotoServidor(`f${i}`));
    await abrir(retrato({ equipamentos: [vinculo("eqA", "Split Sala 1", { feito: true, fotos: trinta9 })] }), "eqA");
    await clicar($("[data-etapa='antes']"));
    await foto($("[data-painel-etapa='antes'] [data-foto-input]"));
    await esperarAte(async () => (await fila()).filter((o) => o.tipo === "foto").length === 1, "a 40ª entrou");
    await clicar($("[data-etapa='checklist']"));
    const campo = $<HTMLInputElement>("[data-item=m1] input[data-campo-medicao]")!;
    await escrever(campo, "1000000000"); await sair(campo);
    expect(texto($("[data-item=m1]"))).toContain("Número grande demais para uma medição.");
    expect((await fila()).filter((o) => o.tipo === "resposta")).toEqual([]);
    await escrever(campo, "120"); await sair(campo);
    await esperarAte(async () => (await fila()).some((o) => o.tipo === "resposta"), "medição gravada");
  });
});
