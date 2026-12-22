// @vitest-environment happy-dom
/**
 * App do técnico (PR3) — o EQUIPAMENTO EM ETAPAS, na tela, com o banco do aparelho e o motor reais:
 *  - Antes › Checklist e medições › Depois: abre na etapa certa; "Continuar" leva à seguinte; o visto marca o feito;
 *  - "Concluir e ir para o próximo" sempre embaixo; com falta, mostra o que falta e abre o Checklist;
 *  - "Tudo normal" (antes "TUDO OK") marca OK o que está sem resposta;
 *  - medição fora da faixa vira "Atenção", com a foto do item a um toque (sem bloquear);
 *  - ⋯ do equipamento: Materiais deste equipamento e Não atendido (com o motivo).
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
const ITENS = [ok("i1", "Limpeza dos filtros", 1), ok("i2", "Dreno e bandeja", 2),
  { id: "m1", texto: "Pressão de sucção", tipoResposta: "MEDICAO", unidade: "psi", ordem: 3, pedirFoto: false, pedirObservacao: false, ativo: true, grandeza: null, valorMin: 115, valorMax: 140 }];
const vazio = { semResposta: [], semFoto: [], semObservacao: [], formulario: null };
const equip = (id: string, titulo: string) => ({ id, titulo, descricao: "Split", fabricante: "Marca", tag: null, numeroSerie: null, local: "Sala", unidade: "Matriz", ativo: true, tipo: { id: "te1", nome: "Split" }, garantiaAte: null });
let fotosEqA: unknown[] = [];
let respostasEqA: Record<string, unknown> = {};
/** A1: as etapas em abas (Antes › Checklist › Depois) são a opção "em abas" do tipo de OS; o padrão é o automático (app-a1-camera-antes-depois-ui) */
const TIPO_EM_ABAS = { id: "toAbas", nome: "Preventiva", cor: "#555555", etapasEquipamento: "ANTES_DEPOIS_ABAS", abaMateriais: true, checklistGeral: true };
const retrato = (): RetratoAtividade => ({
  cartao: {
    atividadeId: "aA", osId: "osA", osNumero: "OS-1", titulo: "Preventiva", tipoOs: null, status: "EM_ANDAMENTO", prioridade: "NORMAL", dataAgendada: null, dia: HOJE, hora: "09:00",
    duracaoMin: 60, cliente: "Cliente Exemplo", telefone: null, unidade: "Matriz", endereco: "Rua Exemplo, 1", rota: null, descricao: "Preventiva", equipamentos: 2, atendidos: 0, adicionais: 0, avisos: {},
  },
  execucao: {
    atividade: { id: "aA", titulo: "Preventiva", status: "EM_ANDAMENTO", tipoOs: TIPO_EM_ABAS }, os: { id: "osA", numero: "OS-1", status: "ABERTA", clienteId: "c1", unidadeId: "un1" },
    bloqueada: false, adicionais: [], avisos: {}, materiais: [], comentarios: [],
    equipamentos: [
      { vinculoId: "v-eqA", feito: false, observacao: null, equipamento: equip("eqA", "Split Sala 1"), itens: ITENS, respostas: respostasEqA, fotos: fotosEqA, formulario: null, faltas: vazio, completo: false },
      { vinculoId: "v-eqB", feito: false, observacao: null, equipamento: equip("eqB", "Split Sala 2"), itens: ITENS, respostas: {}, fotos: [], formulario: null, faltas: vazio, completo: false },
    ],
    conclusao: { ok: false, semEquipamento: false, pendencias: [], atendidos: 0, naoAtendidos: 0, mensagem: null, dispensa: null },
  },
  equipamentosUnidade: [{ ...equip("eqA", "Split Sala 1"), tipoEquipamentoId: "te1", qr: null }, { ...equip("eqB", "Split Sala 2"), tipoEquipamentoId: "te1", qr: null }],
  checklistsPorTipo: { te1: ITENS }, cadastro: null, avisoCliente: null, geradoEm: new Date().toISOString(),
} as unknown as RetratoAtividade);
const fetchApp = vi.fn(async () => { throw new TypeError("Failed to fetch"); });

let root: Root | null = null; let caixa: HTMLDivElement; let banco: BancoTecnico; let motor: MotorSync;
beforeAll(async () => { await Promise.all([import("@/components/tecnico/contexto"), import("@/components/tecnico/execucao")]); }, 120_000);
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(MEIO_DIA);
  (globalThis as any).indexedDB = new IDBFactory();
  sessionStorage.clear();
  fotosEqA = []; respostasEqA = {};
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
const digitar = async (el: HTMLInputElement | null, v: string) => {
  expect(el).toBeTruthy();
  await act(async () => { el!.focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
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
const etapa = () => $("[data-etapas-equipamento] [aria-selected=true]")?.getAttribute("data-etapa");
const visivel = (id: string) => !$(`[data-painel-etapa="${id}"]`)!.hidden;
const fila = () => banco.fila();

async function abrir(e = "eqA") {
  await banco.guardarRetrato(retrato(), Date.now());
  const { ProvedorTecnico, useVista } = await import("@/components/tecnico/contexto");
  const { VistaOs } = await import("@/components/tecnico/execucao");
  function Vistas() { const v = useVista(); return v?.ver === "os" ? createElement(VistaOs, { key: v.a, atividadeId: v.a, equipamentoId: v.e, fim: v.fim }) : null; }
  window.history.replaceState(null, "", `/tecnico?ver=os&a=aA&e=${e}`);
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(ProvedorTecnico, { usuario: { id: "uT", nome: "Técnico", email: "t@x.com", empresaNome: "Empresa", podeGravar: true }, config: CONFIG_APP_PADRAO, motorPronto: motor, children: createElement(Vistas) })); });
  await esperarAte(() => $("[data-vista]")?.getAttribute("data-vista") === "equipamento", "equipamento aberto");
  await esperar();
}

describe("etapas do equipamento", () => {
  it("nada feito: abre em 'Antes'; 'Continuar' leva ao Checklist e depois às fotos depois; só uma etapa aparece", async () => {
    await abrir();
    expect($$("[data-etapas-equipamento] [role=tab]").map((t) => texto(t))).toEqual(["Antes", "Checklist e medições", "Depois"]);
    expect(etapa()).toBe("antes");
    expect(["antes", "checklist", "depois"].filter(visivel)).toEqual(["antes"]);
    for (const t of $$("[data-etapas-equipamento] [role=tab]")) expect(t.className).toContain("touch-target");
    expect(texto($("[data-avancar-etapa]"))).toBe("Continuar: checklist");
    await clicar($("[data-avancar-etapa]"));
    expect(etapa()).toBe("checklist");
    expect(visivel("checklist")).toBe(true);
    expect(texto($("[data-avancar-etapa]"))).toBe("Continuar: fotos depois");
    await clicar($("[data-avancar-etapa]"));
    expect(etapa()).toBe("depois");
    expect($("[data-avancar-etapa]")).toBeNull(); // a última: o principal é concluir, embaixo
    expect($("[data-painel-etapa='depois'] [data-secao='depois']")).toBeTruthy();
  });

  it("começado: abre no Checklist; a foto antes ganha o visto na etapa", async () => {
    fotosEqA = [{ id: "f1", clientId: null, itemId: null, momento: "ANTES", legenda: null }];
    await abrir();
    expect(etapa()).toBe("checklist");
    expect($("[data-etapa='antes']")!.hasAttribute("data-feita")).toBe(true);
    expect($("[data-etapa='checklist']")!.hasAttribute("data-feita")).toBe(false);
  });

  it("o nome do 'Tudo normal' para o leitor de tela concorda com 1 item (dizia 'os 1 itens')", async () => {
    const { rotuloTudoNormal } = await import("@/components/tecnico/equipamento");
    expect(rotuloTudoNormal(1)).toBe("Tudo normal: marca OK o item ainda sem resposta");
    expect(rotuloTudoNormal(2)).toBe("Tudo normal: marca OK os 2 itens ainda sem resposta");
  });

  it("'Tudo normal' marca OK o que está sem resposta (a medição fica para digitar)", async () => {
    await abrir();
    await clicar($("[data-etapa='checklist']"));
    const b = $("[data-tudo-ok]")!;
    expect(texto(b)).toBe("Tudo normal");
    expect(b.getAttribute("aria-label")).toBe("Tudo normal: marca OK os 2 itens ainda sem resposta");
    await clicar(b);
    expect((await fila()).filter((o: any) => o.tipo === "tudoOk").length).toBe(1);
    // T1 (contagem única): a medição ainda falta — o botão sai (não diz "Tudo respondido" com o rodapé em "Falta 1")
    await esperarAte(() => !$("[data-tudo-ok]"), "marcou");
    expect(texto($("[data-faltam]"))).toMatch(/^Falta(m)? \d/);
  });

  it("com falta, o principal mostra o que falta e abre o Checklist (de qualquer etapa)", async () => {
    await abrir();
    expect(etapa()).toBe("antes");
    const principal = $("[data-concluir-equipamento]")!;
    expect(texto(principal)).toBe("Faltam 3 Ver o que falta");
    expect(texto(principal)).not.toMatch(/[—·]/);
    await clicar(principal);
    expect(etapa()).toBe("checklist");
    expect($$("[data-faltas] [data-pendencia]").length).toBe(3);
  });

  it("completo: 'Concluir e ir para o próximo' leva ao equipamento seguinte, que abre na etapa dele", async () => {
    await abrir();
    await clicar($("[data-etapa='checklist']"));
    await clicar($("[data-tudo-ok]"));
    const campo = $<HTMLInputElement>("[data-item=m1] input[data-campo-medicao]")!;
    await digitar(campo, "120"); await sair(campo);
    await esperarAte(() => !!$("[data-destino-concluir]"), "completo");
    // A18: "Próximo" e "2 de 2" numa linha, e o destino (a sala em letra grande)
    expect([...$("[data-concluir-equipamento] [data-conteudo-proximo] > span")!.children].map((s) => texto(s))).toEqual(["Próximo equipamento", "2 de 2"]);
    expect(texto($("[data-concluir-equipamento] [data-sala-proximo]"))).toBe("Sala");
    expect($("[data-etapa='checklist']")!.hasAttribute("data-feita")).toBe(true);
    await clicar($("[data-concluir-equipamento]"));
    await esperarAte(() => window.location.search === "?ver=os&a=aA&e=eqB", "foi para o próximo");
    await esperarAte(() => $("[data-equipamento]")?.getAttribute("data-equipamento") === "eqB", "abriu o próximo");
    expect(etapa()).toBe("antes");
  });
});

describe("medição fora da faixa vira 'Atenção' com foto", () => {
  it("fora: 'Atenção' com a foto do item e a observação a um toque; a foto vai para o item; nada bloqueia", async () => {
    await abrir();
    await clicar($("[data-etapa='checklist']"));
    const campo = $<HTMLInputElement>("[data-item=m1] input[data-campo-medicao]")!;
    await digitar(campo, "90"); await sair(campo);
    const aviso = $("[data-item=m1] [data-fora-da-faixa]")!;
    expect(texto(aviso)).toContain("Atenção Abaixo do esperado (115–140 psi)");
    expect(texto(aviso)).not.toContain("·");
    expect(aviso.querySelector(":scope > p svg")).toBeNull(); // o estado em texto, sem ícone de enfeite (o botão da foto tem o dele)
    expect($("[data-item=m1] [data-acoes-atencao-faixa] [data-observar-faixa]")).toBeTruthy();
    await foto($("[data-item=m1] [data-acoes-atencao-faixa] input[data-foto-input]"));
    const fotos = (await fila()).filter((o: any) => o.tipo === "foto").map((o: any) => o.dados.itemId);
    expect(fotos).toEqual(["m1"]);
    // com a foto, ela aparece na linha do item e o botão sai do aviso
    await esperarAte(() => !!$("[data-item=m1] [data-miniatura]"), "miniatura no item");
    expect($("[data-item=m1] [data-acoes-atencao-faixa] input[data-foto-input]")).toBeNull();
    // não bloqueia: com o resto respondido, o equipamento conclui sem observação
    await clicar($("[data-tudo-ok]"));
    await esperarAte(() => !!$("[data-destino-concluir]"), "completo mesmo fora da faixa");
  });

  it("dentro da faixa: sem 'Atenção'", async () => {
    await abrir();
    await clicar($("[data-etapa='checklist']"));
    const campo = $<HTMLInputElement>("[data-item=m1] input[data-campo-medicao]")!;
    await digitar(campo, "120"); await sair(campo);
    expect($("[data-item=m1] [data-fora-da-faixa]")).toBeNull();
  });
});

describe("⋯ do equipamento", () => {
  it("Materiais deste equipamento (numa folha) e Não atendido (com o motivo)", async () => {
    await abrir();
    expect($("[data-materiais='eqA']")).toBeNull(); // fora da tela: no ⋯
    await clicar($("[data-mais-acoes-equipamento]"));
    // Item 12 + A24/A30: os dados da unidade externa seguem a correção do cadastro da empresa (de fábrica: com
    // conferência), sem pedir "Equipamentos › Editar" — o item "Unidade externa" aparece (só com os dados)
    expect($$("[data-menu-equipamento] button").map((b) => texto(b))).toEqual(["Materiais deste equipamento", "Não atendido", "Unidade externa"]);
    for (const b of $$("[data-menu-equipamento] button")) expect(b.className).toContain("touch-target");
    await clicar($("[data-abrir-materiais-equipamento]"));
    expect($("[data-materiais='eqA'] [data-novo-material]")).toBeTruthy();
    await clicar($("[role=dialog] button[aria-label*='echar']"));
    await clicar($("[data-mais-acoes-equipamento]"));
    await clicar($("[data-nao-atendido]"));
    // g3-20: sem "Informe o motivo para marcar." (o asterisco do Motivo já diz); g3-21: o (i) ao lado do rótulo Motivo
    expect(texto($("[role=dialog]"))).not.toContain("Informe o motivo");
    const rotuloMotivo = $("[data-modal-nao-atendido] label")!;
    expect(texto(rotuloMotivo)).toBe("Motivo*");
    expect(rotuloMotivo.parentElement!.querySelector("[data-dica]")!.getAttribute("aria-label")).toBe("Ajuda: Não atendido");
    // A15/A16 (auditoria 05/12): sem motivo não marca; o motivo e a marcação vão numa gravação só
    expect($<HTMLButtonElement>("[data-confirmar-nao-atendido]")!.disabled).toBe(true);
    const motivo = $<HTMLTextAreaElement>("[data-modal-nao-atendido] textarea")!;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(motivo, "Casa de máquinas trancada"); motivo.dispatchEvent(new Event("input", { bubbles: true })); });
    await esperar(2);
    expect((await fila()).filter((o: any) => o.tipo === "equipamento")).toEqual([]); // digitar não grava nada sozinho
    await clicar([...document.querySelectorAll("[role=dialog] button")].find((b) => texto(b) === "Marcar como não atendido"));
    expect((await fila()).filter((o: any) => o.tipo === "equipamento").map((o: any) => o.dados)).toEqual([{ feito: false, observacao: "Casa de máquinas trancada" }]);
    await esperarAte(() => window.location.search === "?ver=os&a=aA&e=eqB", "seguiu para o próximo");
  });
});

describe("PR D: o equipamento no padrão do app (docs/padrao-visual-app-tecnico.md)", () => {
  it("topo sem cartão: A18, a sala em letra grande e o tipo embaixo (sem repetir), sem travessão nem ícone de enfeite", async () => {
    await abrir();
    const topo = $("[data-topo-equipamento]")!;
    expect(topo.className).not.toMatch(/rounded-card|\bborder\b|bg-white/);
    expect(texto(topo.querySelector("h1"))).toBe("Sala");
    // o nome próprio ("Split Sala 1") só aparece porque diz mais que a sala e o tipo (o número); o tipo não se repete
    expect(Array.from($("[data-ident-equip]")!.children).map((s) => texto(s))).toEqual(["Split Sala 1", "· Split"]);
    expect(texto(topo)).not.toMatch(/[—–]|…/);
    expect(topo.querySelector("h1 svg, [data-ident-equip] svg")).toBeNull();
  });

  it("etapas sublinhadas; a feita ganha o ponto (sem ícone), com o nome acessível 'feita'", async () => {
    fotosEqA = [{ id: "f1", clientId: null, itemId: null, momento: "ANTES", legenda: null }];
    await abrir();
    const abas = $("[data-etapas-equipamento]")!;
    expect(abas.className).toContain("border-b");
    expect(abas.className).not.toContain("bg-surface-linha");
    const feita = $("[data-etapa='antes'] [data-etapa-feita]")!;
    expect(feita.getAttribute("aria-label")).toBe("feita");
    expect(feita.className).toContain("bg-success-600");
    expect(abas.querySelector("svg")).toBeNull();
    expect($("[data-etapa='checklist']")!.className).toContain("border-primary-600"); // a aberta
    // a seção: título em texto, sem caixa alta e sem ícone; a contagem em texto, sem pílula
    const secao = $("[data-secao='antes'] h2")!;
    expect(texto(secao)).toBe("Fotos antes 1");
    expect(secao.querySelector("svg")).toBeNull();
    expect($("[data-secao='antes'] [data-contagem-fotos]")!.className).not.toMatch(/rounded-full|\bbg-/);
  });

  it("checklist numa caixa só, um item por linha; o que falta ganha o fundo do estado; a medição sem ícone", async () => {
    await abrir();
    await clicar($("[data-etapa='checklist']"));
    const lista = $("[data-lista-checklist]")!;
    expect(lista.className).toContain("divide-y");
    expect($$("[data-lista-checklist] > li").length).toBe(3);
    for (const li of $$("[data-lista-checklist] > li")) expect(li.className).not.toMatch(/rounded-card|\bborder\b/);
    expect($("[data-item=m1] [data-medicao] > p svg")).toBeNull();
    await clicar($("[data-concluir-equipamento]"));
    expect($$("[data-falta-item]").map((li) => li.getAttribute("data-item"))).toEqual(["i1", "i2", "m1"]);
    for (const li of $$("[data-falta-item]")) expect(li.className).toContain("bg-atrasado-claro");
  });
});

describe("direção A: o topo é o cartão escuro e o checklist vai em seções", () => {
  const respondido = (status: string) => ({ status, observacao: null, valor: null, unidade: null, audio: false });
  const lista = (k: string) => $(`[data-lista-checklist="${k}"]`)!;
  const cabeca = (k: string) => $(`[data-abrir-secao="${k}"]`)!;

  it("o cartão do topo: o estado, a posição com as setas, a sala grande e a barra; a ficha também numa linha recolhida", async () => {
    await abrir();
    const c = $("[data-topo-equipamento] [data-cabecalho-equipamento]")!;
    expect(c.className).toContain("bg-primary-800");
    expect(texto(c.querySelector("[data-estado-equipamento]"))).toBe("A fazer");
    expect(c.querySelector("[data-estado-equipamento]")!.getAttribute("data-estado-equipamento")).toBe("a-fazer");
    expect(texto(c.querySelector("[data-posicao-equipamento]"))).toBe("Equipamento 1 de 2");
    expect(c.querySelector("[data-nav-equipamento=proximo]")).not.toBeNull();
    expect(texto(c.querySelector("h1"))).toBe("Sala");
    expect(c.querySelector("[data-progresso]")).not.toBeNull();
    await clicar($("[data-abrir-ficha-linha]"));
    await esperarAte(() => !!$("[data-rodape-ficha]"), "ficha aberta");
  });

  it("nada respondido: a primeira pendente (Checklist) aberta, Medições recolhida com a contagem; o cabeçalho abre e fecha", async () => {
    await abrir();
    await clicar($("[data-etapa='checklist']"));
    expect($$("[data-secao-checklist]").map((s) => s.getAttribute("data-secao-checklist"))).toEqual(["checklist", "medicoes"]);
    expect(cabeca("checklist").getAttribute("aria-expanded")).toBe("true");
    expect(lista("checklist").hidden).toBe(false);
    expect(cabeca("medicoes").getAttribute("aria-expanded")).toBe("false");
    expect(lista("medicoes").hidden).toBe(true);
    expect(texto(cabeca("medicoes").querySelector("[data-contagem-secao]"))).toBe("0 de 1");
    await clicar(cabeca("medicoes"));
    expect(lista("medicoes").hidden).toBe(false);
    await clicar(cabeca("checklist"));
    expect(lista("checklist").hidden).toBe(true);
  });

  it("o Checklist resolvido abre recolhido, com o marcador verde; a próxima pendente (Medições) abre", async () => {
    respostasEqA = { i1: respondido("OK"), i2: respondido("NAO_SE_APLICA") };
    await abrir();
    const sc = $("[data-secao-checklist=checklist]")!;
    expect(sc.hasAttribute("data-resolvida")).toBe(true);
    expect(sc.querySelector("[data-marcador-secao]")!.className).toContain("bg-success-600");
    expect(texto(cabeca("checklist").querySelector("[data-contagem-secao]"))).toBe("2 de 2");
    expect(lista("checklist").hidden).toBe(true);
    expect(lista("medicoes").hidden).toBe(false);
  });

  it("'Tudo normal' resolve o Checklist: ele continua aberto (nada pula) e Medições abre", async () => {
    await abrir();
    await clicar($("[data-etapa='checklist']"));
    await clicar($("[data-tudo-ok]"));
    await esperarAte(() => $("[data-secao-checklist=checklist]")!.hasAttribute("data-resolvida"), "checklist resolvido");
    expect(lista("checklist").hidden).toBe(false);
    expect(lista("medicoes").hidden).toBe(false);
  });

  it("'Ver o que falta' abre as seções com falta; o atalho de um item abre a seção dele", async () => {
    await abrir();
    expect(lista("medicoes").hidden).toBe(true);
    await clicar($("[data-concluir-equipamento]"));
    expect(lista("checklist").hidden).toBe(false);
    expect(lista("medicoes").hidden).toBe(false);
    await clicar(cabeca("medicoes"));
    expect(lista("medicoes").hidden).toBe(true);
    const atalho = $$("[data-faltas] [data-pendencia]").find((b) => /Pressão de sucção/.test(texto(b)));
    await clicar(atalho);
    expect(lista("medicoes").hidden).toBe(false);
  });
});
