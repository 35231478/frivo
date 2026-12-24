// @vitest-environment happy-dom
/**
 * A16 (segunda rodada, item 8): o tipo do equipamento no cadastro em campo — a tela do app num DOM de verdade, com o
 * banco do aparelho de verdade (IndexedDB via fake-indexeddb) e o motor de sincronização real:
 *  - modelo já conhecido na empresa: o tipo já vem preenchido, sem pergunta, com a origem em cinza;
 *  - na dúvida: o campo vazio e 2 a 3 botões de sugestão; um toque escolhe;
 *  - a lista inteira pelo uso da empresa;
 *  - a correção ensina o modelo: vai no cadastro e o PRÓXIMO cadastro do mesmo modelo já vem com o tipo corrigido,
 *    sem sinal também;
 *  - etiqueta com o tipo duvidoso, etiqueta × modelo e capacidade que não combina: dúvida;
 *  - a foto do aparelho diz o tipo (só na dúvida e com sinal);
 *  - empresa que desliga (ou retrato antigo): como sempre foi, sem sugestão;
 *  - a explicação fica no (i), não no meio da tela.
 * Dados fictícios.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MotorSync } from "@/lib/tecnico/offline/motor";
import { lerRegrasTipo, type ConhecimentoTipos } from "@/lib/tecnico/tipo-sugestao";
import type { RetratoAtividade } from "@/lib/tecnico/offline/tipos";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("@/lib/imagem-cliente", () => ({
  FOTO_GALERIA: { ladoMax: 1280, qualidade: 0.8 },
  FOTO_ETIQUETA: { ladoMax: 1600, qualidade: 0.82 },
  reduzirImagem: async (f: File) => ({ imagem: { dataUrl: `data:image/jpeg;base64,/9j/${f.name}`, largura: 10, altura: 10, bytes: 9 }, qualidade: {} }),
  aplicarMarcaDagua: async (d: string) => d,
}));
vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/os/scanner-qr", () => ({ ScannerQR: () => null }));

/* ───────── dados ───────── */
const item = (id: string, texto: string) => ({ id, texto, pedirFoto: false, pedirObservacao: false, ativo: true, ordem: 1, tipoResposta: "OK_ATENCAO_NA" as const, unidade: null });
const vazio = { semResposta: [], semFoto: [], semObservacao: [], formulario: null };
const info = (id: string, titulo: string) => ({ id, titulo, descricao: titulo, fabricante: null, tag: null, numeroSerie: null, local: "Sala 1", unidade: "Matriz", ativo: true, tipo: { id: "te1", nome: "Split" } });
const TIPOS = [
  { valor: "AR_CONDICIONADO_SPLIT", nome: "Split Hi-Wall", tipoEquipamentoId: "te1" },
  { valor: "CASSETE", nome: "Cassete", tipoEquipamentoId: "teCas" },
  { valor: "CONDENSADORA", nome: "Condensadora", tipoEquipamentoId: null },
  { valor: "PISO_TETO", nome: "Piso-Teto", tipoEquipamentoId: null },
  { valor: "custom:teCam", nome: "Câmara fria", tipoEquipamentoId: "teCam" },
];
const SABER: ConhecimentoTipos = {
  regras: lerRegrasTipo(null),
  uso: { AR_CONDICIONADO_SPLIT: 40, CONDENSADORA: 22, CASSETE: 12, PISO_TETO: 3 },
  modelos: [
    { marca: "lg", modelo: "s4w12ja3aa", tipos: { AR_CONDICIONADO_SPLIT: 9 } },
    { marca: "daikin", modelo: "fcq36", tipos: { CASSETE: 2, AR_CONDICIONADO_SPLIT: 2 } },
  ],
};
let sugestaoTipo: ConhecimentoTipos | null | undefined = SABER;
function retrato(atividadeId = "aA"): RetratoAtividade {
  return {
    cartao: {
      atividadeId, osId: "os1", osNumero: "OS-0001", titulo: "Preventiva", tipoOs: null, status: "EM_ANDAMENTO", prioridade: "NORMAL", dataAgendada: null, dia: null, hora: "08:30", duracaoMin: 60,
      cliente: "Cliente Fictício", telefone: null, unidade: "Matriz", endereco: "Rua Fictícia, 100", rota: null, descricao: "Preventiva", equipamentos: 1, atendidos: 0, adicionais: 0,
    },
    execucao: {
      atividade: { id: atividadeId, titulo: "Preventiva", status: "EM_ANDAMENTO", tipoOs: null }, os: { id: "os1", numero: "OS-0001", status: "ABERTA", clienteId: "c1", unidadeId: "un1" },
      bloqueada: false, adicionais: [],
      equipamentos: [{ vinculoId: "v1", feito: false, observacao: null, equipamento: info("eqA", "Split Sala 1"), itens: [item("i1", "Limpeza")], respostas: {}, fotos: [], formulario: null, faltas: vazio, completo: false }],
      conclusao: { ok: false, semEquipamento: true, pendencias: [], atendidos: 0, naoAtendidos: 1, mensagem: null },
    },
    equipamentosUnidade: [{ ...info("eqA", "Split Sala 1"), tipoEquipamentoId: "te1", qr: null }],
    checklistsPorTipo: { te1: [item("i1", "Limpeza")], teCas: [item("iC", "Bandeja")] },
    cadastro: {
      unidadeId: "un1", tipos: TIPOS, setores: [], ambientes: [],
      ...(sugestaoTipo !== undefined && { sugestaoTipo }),
    },
    geradoEm: new Date().toISOString(),
  } as unknown as RetratoAtividade;
}

/* ───────── servidor simulado + aparelho ───────── */
let online = true;
let enviadas: any[] = [];
let pedidos: { url: string; corpo: any }[] = [];
let respostaEtiqueta: unknown = { legivel: true, campos: {} };
let respostaFoto: { status: number; corpo: unknown } = { status: 200, corpo: { tipo: "PISO_TETO", duvidoso: false } };
const fetchFalso = vi.fn(async (url: string, init?: RequestInit) => {
  if (!online) throw new TypeError("Failed to fetch");
  const json = (c: unknown, status = 200) => new Response(JSON.stringify(c), { status, headers: { "content-type": "application/json" } });
  pedidos.push({ url, corpo: init?.body ? JSON.parse(String(init.body)) : null });
  if (url.includes("/serie?")) return json({ doCliente: [], outrosClientes: 0 });
  if (url.endsWith("/etiqueta")) return json(respostaEtiqueta);
  if (url.endsWith("/tipo-pela-foto")) return json(respostaFoto.corpo, respostaFoto.status);
  if (url.startsWith("/api/tecnico/atividades/")) return json(retrato(decodeURIComponent(url.split("/").pop()!)));
  if (url === "/api/tecnico/sync") {
    const { operacoes } = JSON.parse(String(init!.body));
    enviadas.push(...operacoes);
    return json({ resultados: operacoes.map((o: any) => ({ id: o.id, ok: true, status: 200, dados: {} })) });
  }
  return json({}, 404);
});

let root: Root; let caixa: HTMLDivElement; let banco: BancoTecnico; let motor: MotorSync;
beforeAll(async () => {
  await Promise.all([import("@/components/tecnico/contexto"), import("@/components/tecnico/execucao"), import("@/components/tecnico/cadastro-equipamento")]);
}, 120_000);
beforeEach(async () => {
  (globalThis as any).indexedDB = new IDBFactory();
  online = true; enviadas = []; pedidos = []; sugestaoTipo = SABER; fetchFalso.mockClear();
  respostaEtiqueta = { legivel: true, campos: {} };
  respostaFoto = { status: 200, corpo: { tipo: "PISO_TETO", duvidoso: false } };
  vi.stubGlobal("fetch", fetchFalso);
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => online });
  banco = await BancoTecnico.abrir("uT");
  motor = new MotorSync(banco, { fetch: fetchFalso as unknown as typeof fetch, online: () => online });
  window.history.replaceState(null, "", "/tecnico?ver=os&a=aA");
});
afterEach(() => {
  if (root) act(() => root.unmount());
  caixa?.remove(); document.body.innerHTML = "";
  root = undefined as unknown as Root;
  banco.fechar(); vi.unstubAllGlobals();
});

const USUARIO = { id: "uT", nome: "Técnico Fictício", email: "t@ficticio.test", empresaNome: "Empresa Fictícia", podeGravar: true };
const esperar = async (n = 8) => { for (let i = 0; i < n; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
async function esperarAte(cond: () => boolean, msg = "condição") {
  for (let i = 0; i < 120; i++) { if (cond()) return; await esperar(1); }
  throw new Error(`não aconteceu: ${msg}`);
}
const $ = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.body.querySelectorAll(sel)] as HTMLElement[];
const texto = (el: Element | null = document.body) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
// app-06 (19/12): as opções de incluir equipamento ficam na folha do "+ Adicionar equipamento"
const opcaoAdicionar = async (sel: string) => { await clicar(document.querySelector("[data-adicionar-equipamento]")); await clicar(document.querySelector(`[data-folha-adicionar] ${sel}`)); };
async function digitar(el: Element | null, v: string) {
  expect(el).toBeTruthy();
  const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, v);
    el!.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
  });
  await esperar(2);
}
const modal = () => $("[data-modal-cadastro-equipamento]");
const secao = (rotulo: string) => [...(modal()?.querySelectorAll("div.space-y-2") ?? [])].find((d) => d.firstElementChild?.textContent?.startsWith(rotulo)) ?? null;
async function fotografar(sec: Element | null, nome: string) {
  const input = sec?.querySelector("[data-foto-input]") as HTMLInputElement | null;
  expect(input).toBeTruthy();
  await act(async () => {
    Object.defineProperty(input, "files", { configurable: true, value: [new File([new Uint8Array([1, 2, 3])], nome, { type: "image/jpeg", lastModified: Date.now() })] });
    input!.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await esperar();
}
const tipoNaTela = () => ($("[data-tipo]") as HTMLSelectElement).value;
const sugestoes = () => $$("[data-sugestao-tipo]").map((b) => texto(b));
const origem = () => texto($("[data-tipo-origem]"));
async function cadastros(): Promise<any[]> {
  const vistas = new Set<string>();
  return [...(await banco.fila()), ...enviadas].filter((o: any) => o.tipo === "cadastrarEquipamento" && !vistas.has(o.id) && vistas.add(o.id));
}

async function abrirCadastro() {
  if (!root) {
    const { ProvedorTecnico } = await import("@/components/tecnico/contexto");
    const { VistaOs } = await import("@/components/tecnico/execucao");
    caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    await act(async () => { root.render(createElement(ProvedorTecnico, { usuario: USUARIO, motorPronto: motor, children: createElement(VistaOs, { atividadeId: "aA" }) })); });
    await esperarAte(() => !!$("[data-vista]"), "OS carregada");
    await esperar();
  }
  await opcaoAdicionar("[data-abrir-lista-unidade]");
  await clicar($("[data-cadastrar-equipamento]"));
  expect(modal()).toBeTruthy();
}
const salvar = () => clicar($("[data-salvar-equipamento]"));

describe("na dúvida: campo vazio com 2 a 3 sugestões", () => {
  it("ao abrir (nada digitado): vazio e os 3 tipos mais usados da empresa; um toque escolhe e os botões saem", async () => {
    await abrirCadastro();
    expect(tipoNaTela()).toBe("");
    expect(sugestoes()).toEqual(["Split Hi-Wall", "Condensadora", "Cassete"]);
    expect($("[data-campo-tipo]")!.getAttribute("data-tipo-duvida")).toBe("semDados");
    // botão de toque de 44 px, sem borda tracejada
    for (const b of $$("[data-sugestao-tipo]")) { expect(b.className).toContain("touch-target"); expect(b.className).not.toContain("dashed"); }
    expect($("[data-sugestoes-tipo]")!.className).not.toContain("dashed");
    await clicar($("[data-sugestao-tipo='CASSETE']"));
    expect(tipoNaTela()).toBe("CASSETE");
    expect($("[data-sugestoes-tipo]")).toBeNull();
    expect($("[data-tipo-origem]")).toBeNull(); // escolhido pelo técnico: sem rótulo de origem
    await digitar($("[data-marca]"), "Marca Fictícia");
    await digitar($("[data-modelo]"), "MF-1");
    await salvar();
    const [op] = await cadastros();
    expect(op.dados).toEqual({ id: op.dados.id, tipo: "CASSETE", marca: "Marca Fictícia", modelo: "MF-1" }); // escolher na dúvida não é correção
  });

  it("modelo dividido na empresa (2 cassete, 2 hi-wall): vazio, os dois primeiro", async () => {
    await abrirCadastro();
    await digitar($("[data-marca]"), "Daikin");
    await digitar($("[data-modelo]"), "FCQ-36");
    expect(tipoNaTela()).toBe("");
    expect(sugestoes()).toEqual(["Cassete", "Split Hi-Wall", "Condensadora"]);
    expect($("[data-campo-tipo]")!.getAttribute("data-tipo-duvida")).toBe("modeloDividido");
  });

  it("capacidade que não combina com o tipo do modelo (hi-wall de 120.000 BTU/h): vazio", async () => {
    await abrirCadastro();
    await digitar($("[data-marca]"), "LG");
    await digitar($("[data-modelo]"), "S4-W12JA3AA");
    expect(tipoNaTela()).toBe("AR_CONDICIONADO_SPLIT");
    await digitar($("[data-capacidade]"), "120000");
    expect(tipoNaTela()).toBe("");
    expect($("[data-campo-tipo]")!.getAttribute("data-tipo-duvida")).toBe("incoerente");
    expect(sugestoes()[0]).toBe("Split Hi-Wall");
    await digitar($("[data-capacidade]"), "12000");
    expect(tipoNaTela()).toBe("AR_CONDICIONADO_SPLIT");
  });

  it("etiqueta com o tipo duvidoso: não decide, vira a primeira sugestão", async () => {
    respostaEtiqueta = { legivel: true, campos: { marca: "Gree", modelo: "GWH09", tipo: "PISO_TETO" }, duvidosos: ["tipo"] };
    await abrirCadastro();
    await fotografar(secao("Etiqueta do equipamento"), "etiqueta.jpg");
    await esperarAte(() => !!$("[data-leitura]"), "leitura");
    expect(tipoNaTela()).toBe("");
    expect(sugestoes()[0]).toBe("Piso-Teto");
  });

  it("etiqueta diz um tipo e o modelo da empresa outro: vazio com os dois", async () => {
    respostaEtiqueta = { legivel: true, campos: { marca: "LG", modelo: "S4-W12JA3AA", tipo: "CASSETE" } };
    await abrirCadastro();
    await fotografar(secao("Etiqueta do equipamento"), "etiqueta.jpg");
    await esperarAte(() => !!$("[data-leitura]"), "leitura");
    expect(tipoNaTela()).toBe("");
    expect($("[data-campo-tipo]")!.getAttribute("data-tipo-duvida")).toBe("conflito");
    expect(sugestoes().slice(0, 2)).toEqual(["Split Hi-Wall", "Cassete"]);
  });
});

describe("sem dúvida: o tipo já vem, sem pergunta", () => {
  it("modelo já conhecido na empresa: preenchido, a origem em cinza, sem sugestões; salvar não leva correção", async () => {
    await abrirCadastro();
    await digitar($("[data-marca]"), "lg");
    await digitar($("[data-modelo]"), "S4W12JA3AA");
    expect(tipoNaTela()).toBe("AR_CONDICIONADO_SPLIT");
    expect(origem()).toBe("Modelo já cadastrado na empresa");
    expect($("[data-tipo-origem]")!.className).toContain("text-ink-muted");
    expect($("[data-sugestoes-tipo]")).toBeNull();
    await salvar();
    const [op] = await cadastros();
    expect(op.dados).toEqual({ id: op.dados.id, tipo: "AR_CONDICIONADO_SPLIT", marca: "lg", modelo: "S4W12JA3AA" });
  });

  it("etiqueta que diz o tipo (modelo desconhecido): preenchido com 'Lido da etiqueta'", async () => {
    respostaEtiqueta = { legivel: true, campos: { marca: "Gree", modelo: "GWH09", tipo: "CASSETE" } };
    await abrirCadastro();
    await fotografar(secao("Etiqueta do equipamento"), "etiqueta.jpg");
    await esperarAte(() => !!$("[data-leitura]"), "leitura");
    expect(tipoNaTela()).toBe("CASSETE");
    expect(origem()).toBe("Lido da etiqueta");
  });

  it("foto do aparelho na dúvida: o tipo vem da foto; tirar a foto devolve a dúvida", async () => {
    await abrirCadastro();
    await fotografar(secao("Foto do equipamento"), "aparelho.jpg");
    await esperarAte(() => tipoNaTela() === "PISO_TETO", "tipo pela foto");
    expect(origem()).toBe("Pela foto do aparelho");
    expect(pedidos.find((p) => p.url === "/api/tecnico/atividades/aA/tipo-pela-foto")!.corpo).toEqual({ imagem: "data:image/jpeg;base64,/9j/aparelho.jpg" });
    // tirar a foto devolve a dúvida
    (window as any).confirm = () => true;
    await clicar(secao("Foto do equipamento")!.querySelector("[data-excluir-foto]"));
    expect(tipoNaTela()).toBe("");
  });

  it("foto do aparelho: com o tipo já decidido pelo modelo não é lida; sem sinal também não", async () => {
    await abrirCadastro();
    await digitar($("[data-marca]"), "LG");
    await digitar($("[data-modelo]"), "S4W12JA3AA");
    await fotografar(secao("Foto do equipamento"), "aparelho.jpg");
    expect(pedidos.some((p) => p.url.endsWith("/tipo-pela-foto"))).toBe(false);
    (window as any).confirm = () => true;
    await clicar(secao("Foto do equipamento")!.querySelector("[data-excluir-foto]"));
    await digitar($("[data-modelo]"), "");
    online = false;
    await fotografar(secao("Foto do equipamento"), "aparelho2.jpg");
    expect(pedidos.some((p) => p.url.endsWith("/tipo-pela-foto"))).toBe(false);
    expect(tipoNaTela()).toBe("");
  });

  it("foto duvidosa: não decide, vira a primeira sugestão", async () => {
    respostaFoto = { status: 200, corpo: { tipo: "PISO_TETO", duvidoso: true } };
    await abrirCadastro();
    await fotografar(secao("Foto do equipamento"), "aparelho.jpg");
    await esperarAte(() => sugestoes()[0] === "Piso-Teto", "sugestão pela foto");
    expect(tipoNaTela()).toBe("");
  });

  it("foto do aparelho desligada na empresa: não chama a leitura", async () => {
    sugestaoTipo = { ...SABER, regras: lerRegrasTipo({ fotoDoAparelho: false }) };
    await abrirCadastro();
    await fotografar(secao("Foto do equipamento"), "aparelho.jpg");
    await esperar();
    expect(pedidos.some((p) => p.url.endsWith("/tipo-pela-foto"))).toBe(false);
  });
});

describe("a lista pelo uso da empresa", () => {
  it("o mais usado primeiro; os sem uso no fim, na ordem de sempre", async () => {
    await abrirCadastro();
    expect([...$("[data-tipo]")!.querySelectorAll("option")].map((o) => o.textContent)).toEqual(["Escolha…", "Split Hi-Wall", "Condensadora", "Cassete", "Piso-Teto", "Câmara fria"]);
  });
});

describe("a correção ensina o modelo", () => {
  it("trocar o tipo que o app deu leva a correção; o próximo cadastro do mesmo modelo já vem com o corrigido (sem sinal)", async () => {
    await abrirCadastro();
    online = false;
    await digitar($("[data-marca]"), "LG");
    await digitar($("[data-modelo]"), "S4-W12JA3AA");
    expect(tipoNaTela()).toBe("AR_CONDICIONADO_SPLIT");
    await digitar($("[data-tipo]"), "CASSETE");
    expect($("[data-tipo-origem]")).toBeNull();
    await salvar();
    const [op] = await cadastros();
    expect(op.dados).toMatchObject({ tipo: "CASSETE", tipoCorrigidoDe: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: "S4-W12JA3AA" });
    expect(op.estado).toBe("pendente");
    // o próximo, do mesmo modelo, no mesmo aparelho e ainda sem sinal
    // app-06: a tela "Equipamento cadastrado" volta para a atividade
    await clicar($("[data-voltar-atividade-cadastro]"));
    await esperarAte(() => !!$("[data-adicionar-equipamento]"), "de volta à OS");
    await abrirCadastro();
    await digitar($("[data-marca]"), "LG");
    await digitar($("[data-modelo]"), "S4W12JA3AA");
    expect(tipoNaTela()).toBe("CASSETE");
    expect(origem()).toBe("Corrigido antes neste modelo");
    await salvar();
    const ops = await cadastros();
    expect(ops).toHaveLength(2);
    expect(ops[1].dados.tipoCorrigidoDe).toBeUndefined(); // aceitar o corrigido não é nova correção
  });

  it("a correção que veio do servidor (outro técnico da empresa): já vem com o corrigido", async () => {
    sugestaoTipo = { ...SABER, modelos: [{ marca: "lg", modelo: "s4w12ja3aa", tipos: { AR_CONDICIONADO_SPLIT: 9 }, corrigido: "CASSETE" }] };
    await abrirCadastro();
    await digitar($("[data-marca]"), "LG");
    await digitar($("[data-modelo]"), "S4W12JA3AA");
    expect(tipoNaTela()).toBe("CASSETE");
    expect(origem()).toBe("Corrigido antes neste modelo");
  });
});

describe("empresa que desliga, ou retrato antigo: como sempre foi", () => {
  for (const [nome, valor] of [["desligado (null)", null], ["retrato antigo (sem o campo)", undefined]] as const) {
    it(`${nome}: lista na ordem de sempre, sem sugestão, sem (i) do tipo, modelo conhecido não preenche, sem correção`, async () => {
      sugestaoTipo = valor;
      await abrirCadastro();
      expect([...$("[data-tipo]")!.querySelectorAll("option")].map((o) => o.textContent)).toEqual(["Escolha…", "Split Hi-Wall", "Cassete", "Condensadora", "Piso-Teto", "Câmara fria"]);
      expect($("[data-sugestoes-tipo]")).toBeNull();
      // g3-21: o (i) do Tipo é o único da tela (o do topo saiu); sem a sugestão, só o texto do cadastro, sem o do tipo
      const dica = $("[data-campo-tipo] [data-dica]")!;
      expect(document.getElementById(dica.getAttribute("aria-describedby")!)!.textContent).toBe("Fica neste local, já vinculado a esta OS.");
      await digitar($("[data-marca]"), "LG");
      await digitar($("[data-modelo]"), "S4W12JA3AA");
      expect(tipoNaTela()).toBe("");
      await fotografar(secao("Foto do equipamento"), "aparelho.jpg");
      expect(pedidos.some((p) => p.url.endsWith("/tipo-pela-foto"))).toBe(false);
      await digitar($("[data-tipo]"), "CASSETE");
      await salvar();
      const [op] = await cadastros();
      expect(op.dados.tipoCorrigidoDe).toBeUndefined();
    });
  }
});

describe("visual", () => {
  it("a explicação fica no (i) do campo, não no meio da tela; nada de frase de instrução", async () => {
    await abrirCadastro();
    const dica = $("[data-campo-tipo] [data-dica]")!;
    expect(dica).toBeTruthy();
    expect(document.getElementById(dica.getAttribute("aria-describedby")!)!.textContent).toContain("Na dúvida, fica vazio com as sugestões");
    expect(texto(modal())).not.toContain("Na dúvida, fica vazio");
    expect(texto($("[data-campo-tipo]"))).not.toMatch(/escolha um|toque em|selecione/i);
  });
});
