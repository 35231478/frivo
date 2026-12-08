// @vitest-environment happy-dom
/**
 * Item 12 (2ª rodada, A30+A31) — a UNIDADE EXTERNA depois do cadastro, no app, num DOM de verdade, com o banco do
 * aparelho de verdade (IndexedDB via fake-indexeddb) e o motor de sincronização real. Dados fictícios.
 *  - o "⋯" do equipamento: "Unidade externa" (evaporadora) / "Ligar evaporadoras" (condensadora): ligar e fotos com
 *    "Equipamentos › Editar" e o cadastro em campo ligado; os dados da externa pelo modo da correção da empresa
 *    (A24/A30: com conferência vale na tela, só sugere mostra a sugestão, "Não" esconde);
 *  - SEM SINAL: a sugestão num toque (nunca liga sozinha), escolher da lista, desligar — tudo na fila e na tela na hora;
 *    o Desfazer tira da fila;
 *  - os dados do split 1 para 1 (capacidade, fluido, tensão, Local com as opções rápidas da empresa) e as fotos (até 5);
 *  - a etiqueta da condensadora: série de uma cadastrada vira a sugestão; senão, preenche os campos vazios;
 *  - a condensadora: as sugeridas primeiro ("Ligar a sugerida"), marcar outras, desligar;
 *  - o cadastro em campo usa os mesmos campos (capacidade, fluido, tensão, Local) e, na condensadora, fluido e tensão.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MotorSync } from "@/lib/tecnico/offline/motor";
import { CONFIG_APP_PADRAO, type ConfigApp } from "@/lib/tecnico/config-app";
import { PRESETS, montarPermissoes, type Permissoes } from "@/lib/permissoes";
import type { RetratoAtividade } from "@/lib/tecnico/offline/tipos";
import { MSG_SEM_SINAL_ETIQUETA } from "@/lib/tecnico/etiqueta-sem-sinal";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("@/lib/imagem-cliente", () => ({
  FOTO_GALERIA: { ladoMax: 1280, qualidade: 0.8 },
  FOTO_ETIQUETA: { ladoMax: 1600, qualidade: 0.82 },
  reduzirImagem: vi.fn(async (f: File) => ({ imagem: { dataUrl: `data:image/jpeg;base64,/9j/${f.name}-xxxxxxxxxxxxxxxxxxxxxxxx`, largura: 10, altura: 10, bytes: 9 }, qualidade: {} })),
  aplicarMarcaDagua: vi.fn(async (d: string) => d),
}));
vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/os/scanner-qr", async () => {
  const { createElement: h } = await import("react");
  return { ScannerQR: () => h("div", { "data-scanner-falso-caixa": "" }) };
});

/* ───────── dados ───────── */
const item = (id: string, texto: string) => ({ id, texto, pedirFoto: false, pedirObservacao: false, ativo: true, ordem: 1, tipoResposta: "OK_ATENCAO_NA" as const, unidade: null });
const vazio = { semResposta: [], semFoto: [], semObservacao: [], formulario: null };
const info = (id: string, titulo: string, extra: Record<string, unknown> = {}) => ({
  id, titulo, descricao: titulo, fabricante: "Marca Fria MF-12", tag: null, numeroSerie: null, local: "Sala 1", unidade: "Matriz", ativo: true, tipo: { id: "te1", nome: "Split" },
  marca: "Marca Fria", modelo: "MF-12", capacidade: "12000 BTU/h", setor: null, ambiente: "Sala 1", garantiaAte: null, tipoChave: "AR_CONDICIONADO_SPLIT", externa: null, ligadaAId: null, ...extra,
});
const daUnidade = (e: ReturnType<typeof info>) => ({ ...e, tipoEquipamentoId: "te1", qr: null });
const cond = (id: string, sala: string, extra: Record<string, unknown> = {}) =>
  info(id, `Condensadora ${sala}`, { local: sala, ambiente: sala, tipo: { id: "teC", nome: "Condensadora" }, tipoChave: "CONDENSADORA", capacidade: "36000 BTU/h", modelo: "CD-36", ...extra });
const EVAP = info("eqA", "Split Sala 1");
const COND1 = cond("cond1", "Telhado", { numeroSerie: "CS-9" });
const COND2 = cond("cond2", "Cobertura", { marca: "Outra Marca", modelo: "OM-1" });
const EVAP_B = info("eqB", "Split Sala 2", { local: "Sala 2", ambiente: "Sala 2", externa: { marca: "Marca Fria", modelo: "CD-36", numeroSerie: null, local: null } });
const EVAP_C = info("eqC", "Split Sala 3", { local: "Sala 3", ambiente: "Sala 3", marca: "Terceira", capacidade: "9000 BTU/h" });

let naOs: ReturnType<typeof info> = EVAP;
let ajustar: (r: any) => any = (r) => r;
function retrato(atividadeId = "aA"): RetratoAtividade {
  return ajustar({
    cartao: {
      atividadeId, osId: "os1", osNumero: "OS-0001", titulo: "Preventiva", tipoOs: null, status: "EM_ANDAMENTO", prioridade: "NORMAL", dataAgendada: null, dia: null, hora: "08:30", duracaoMin: 60,
      cliente: "Cliente Exemplo", telefone: null, unidade: "Matriz", endereco: "Rua Exemplo, 100", rota: null, descricao: "Preventiva mensal", equipamentos: 1, atendidos: 0, adicionais: 0,
    },
    execucao: {
      atividade: { id: atividadeId, titulo: "Preventiva", status: "EM_ANDAMENTO", tipoOs: null }, os: { id: "os1", numero: "OS-0001", status: "ABERTA", clienteId: "c1", unidadeId: "un1" },
      bloqueada: false, adicionais: [],
      equipamentos: [{ vinculoId: "v1", feito: false, observacao: null, equipamento: naOs, itens: [item("i1", "Limpeza dos filtros")], respostas: {}, fotos: [], formulario: null, faltas: vazio, completo: false }],
      conclusao: { ok: false, semEquipamento: true, pendencias: [], atendidos: 0, naoAtendidos: 1, mensagem: null },
    },
    equipamentosUnidade: [EVAP, COND1, COND2, EVAP_B, EVAP_C].map(daUnidade),
    checklistsPorTipo: { te1: [item("i1", "Limpeza dos filtros")] },
    cadastro: { unidadeId: "un1", tipos: [], setores: [], ambientes: [] },
    modulos: { equipamentos: true, qrcodes: true },
    geradoEm: new Date().toISOString(),
  }) as RetratoAtividade;
}

/* ───────── servidor simulado + aparelho ───────── */
let online = true;
let enviadas: any[] = [];
let etiqueta: Record<string, unknown> = {};
let config: ConfigApp = CONFIG_APP_PADRAO;
const fetchFalso = vi.fn(async (url: string, init?: RequestInit) => {
  if (!online) throw new TypeError("Failed to fetch");
  const json = (c: unknown, status = 200) => new Response(JSON.stringify(c), { status, headers: { "content-type": "application/json" } });
  if (url.endsWith("/etiqueta")) return json({ legivel: true, unidade: "EXTERNA", campos: etiqueta });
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
  await Promise.all([import("@/components/tecnico/contexto"), import("@/components/tecnico/execucao"), import("@/components/providers/permissoes-provider")]);
}, 120_000);
beforeEach(async () => {
  (globalThis as any).indexedDB = new IDBFactory();
  online = true; enviadas = []; etiqueta = {}; ajustar = (r) => r; naOs = EVAP; config = CONFIG_APP_PADRAO; fetchFalso.mockClear();
  vi.stubGlobal("fetch", fetchFalso);
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => online });
  banco = await BancoTecnico.abrir("uF");
  motor = new MotorSync(banco, { fetch: fetchFalso as unknown as typeof fetch, online: () => online });
  window.history.replaceState(null, "", "/tecnico?ver=os&a=aA");
});
afterEach(() => {
  if (root) act(() => root.unmount());
  caixa?.remove(); document.body.innerHTML = "";
  root = undefined as unknown as Root;
  banco.fechar(); vi.unstubAllGlobals();
});

const USUARIO = { id: "uF", nome: "Técnico Exemplo", email: "tecnico@exemplo.test", empresaNome: "Empresa Exemplo", podeGravar: true };
const esperar = async (n = 8) => { for (let i = 0; i < n; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
async function esperarAte(cond: () => boolean, msg = "condição") {
  for (let i = 0; i < 120; i++) { if (cond()) return; await esperar(1); }
  throw new Error(`não aconteceu: ${msg}`);
}
const $ = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.body.querySelectorAll(sel)] as HTMLElement[];
const texto = (el: Element | null = document.body) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function digitar(el: Element | null, valor: string) {
  expect(el).toBeTruthy();
  await act(async () => {
    const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, valor);
    el!.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
  });
  await esperar(2);
}
async function fotografar(input: Element | null, nome: string) {
  expect(input).toBeTruthy();
  await act(async () => {
    Object.defineProperty(input, "files", { configurable: true, value: [new File([new Uint8Array([1, 2, 3])], nome, { type: "image/jpeg", lastModified: Date.now() })] });
    input!.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await esperar();
}
const fila = async (tipo: string) => (await banco.fila()).filter((o) => o.tipo === tipo);

/** Abre o equipamento da OS (baixada com sinal), corta o sinal e abre o "⋯" */
async function abrirMenu(permissoes: Permissoes | null = PRESETS.TECNICO, semSinal = true) {
  const { ProvedorTecnico } = await import("@/components/tecnico/contexto");
  const { VistaOs } = await import("@/components/tecnico/execucao");
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  online = true;
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  const app = createElement(ProvedorTecnico, { usuario: USUARIO, config, motorPronto: motor, children: createElement(VistaOs, { atividadeId: "aA", equipamentoId: naOs.id }) });
  await act(async () => { root.render(permissoes ? createElement(PermissoesProvider, { role: "TECNICO", permissoes, children: app }) : app); });
  await esperarAte(() => !!$("[data-mais-acoes-equipamento]"), "equipamento aberto");
  await esperar();
  if (semSinal) online = false;
  await clicar($("[data-mais-acoes-equipamento]"));
}
async function abrirTela(semSinal = true, permissoes: Permissoes = PRESETS.TECNICO) {
  await abrirMenu(permissoes, semSinal);
  await clicar($("[data-abrir-unidade-externa]"));
  await esperarAte(() => !!$("[data-tela-interna]"), "tela da unidade externa");
}

describe("o '⋯' do equipamento", () => {
  it("evaporadora: 'Unidade externa'; condensadora: 'Ligar evaporadoras'", async () => {
    await abrirMenu();
    expect(texto($("[data-abrir-unidade-externa]"))).toBe("Unidade externa");
    act(() => root.unmount()); caixa.remove(); root = undefined as unknown as Root;
    naOs = COND1;
    await abrirMenu();
    expect(texto($("[data-abrir-unidade-externa]"))).toBe("Ligar evaporadoras");
  });

  it("sem 'Equipamentos › Editar' (ou com o cadastro em campo desligado) e a correção em 'Não', ou a OS só leitura, a ação não aparece", async () => {
    const SEM_EDITAR = montarPermissoes({ ordens: ["visualizar", "editar"], equipamentos: ["visualizar", "criar"] });
    config = { ...CONFIG_APP_PADRAO, corrigirEquipamento: "NAO" };
    await abrirMenu(SEM_EDITAR);
    expect($("[data-menu-equipamento]")).toBeTruthy();
    expect($("[data-abrir-unidade-externa]")).toBeNull();
    act(() => root.unmount()); caixa.remove(); root = undefined as unknown as Root;
    config = { ...CONFIG_APP_PADRAO, cadastrarEquipamento: false, corrigirEquipamento: "NAO" };
    await abrirMenu();
    expect($("[data-abrir-unidade-externa]")).toBeNull();
    act(() => root.unmount()); caixa.remove(); root = undefined as unknown as Root;
    // na condensadora, só "Ligar evaporadoras": sem Editar, nada (mesmo com a correção ligada — os dados dela são o cadastro dela)
    config = CONFIG_APP_PADRAO; naOs = COND1;
    await abrirMenu(SEM_EDITAR);
    expect($("[data-abrir-unidade-externa]")).toBeNull();
    act(() => root.unmount()); caixa.remove(); root = undefined as unknown as Root;
    naOs = EVAP;
    config = CONFIG_APP_PADRAO;
    ajustar = (r) => ({ ...r, execucao: { ...r.execucao, bloqueada: true } });
    await abrirMenu();
    expect($("[data-abrir-unidade-externa]")).toBeNull();
  });
});

describe("a evaporadora, sem sinal", () => {
  it("a sugestão é um botão (nunca liga sozinha); um toque liga, a tela mostra na hora; o Desfazer tira da fila", async () => {
    await abrirTela();
    expect(await fila("ligarExterna")).toHaveLength(0);
    // a mesma marca e capacidade compatível: a do Telhado (a da Cobertura é de outra marca)
    expect($('[data-sugestao-externa="cond1"]')).toBeTruthy();
    expect(texto($("[data-motivo-sugestao]"))).toBe("Mesma marca, capacidade compatível");
    await clicar($("[data-ligar-sugestao]"));
    const ops = await fila("ligarExterna");
    expect(ops.map((o: any) => o.dados)).toEqual([{ condensadoraId: "cond1", equipamentoIds: ["eqA"] }]);
    expect($('[data-externa-ligada="cond1"]')).toBeTruthy();
    expect(texto($("[data-externa-ligada]"))).toContain("Telhado");
    expect($("[data-externa-dados]")).toBeNull(); // ligada: os dados são os da condensadora
    expect(texto($("[data-tela-interna] [data-faixa-desfazer]"))).toContain("Ligada a Telhado");
    await clicar($("[data-tela-interna] [data-desfazer]"));
    await esperarAte(() => !$("[data-externa-ligada]"), "desfeito");
    expect(await fila("ligarExterna")).toHaveLength(0);
    expect(enviadas).toEqual([]);
  });

  it("escolher da lista (a sala em destaque) e desligar com o Desfazer", async () => {
    await abrirTela();
    await clicar($("[data-escolher-condensadora]"));
    expect($$("[data-lista-condensadoras] [data-escolher]").map((b) => b.getAttribute("data-escolher"))).toEqual(["cond1", "cond2"]);
    expect(texto($('[data-escolher="cond2"] .font-bold'))).toBe("Cobertura");
    await clicar($('[data-escolher="cond2"]'));
    expect($('[data-externa-ligada="cond2"]')).toBeTruthy();
    await clicar($("[data-desligar-externa]"));
    expect($("[data-externa-ligada]")).toBeNull();
    expect(texto($("[data-tela-interna] [data-faixa-desfazer]"))).toContain("Unidade externa desligada");
    expect((await fila("ligarExterna")).map((o: any) => o.dados.condensadoraId)).toEqual(["cond2", null]);
  });

  it("os dados do split 1 para 1: capacidade, fluido, tensão e o Local com as opções rápidas; só o alterado vai", async () => {
    await abrirTela();
    expect($$("[data-local-rapido]").map((b) => b.getAttribute("data-local-rapido"))).toEqual(["Telhado", "Fachada", "Sacada", "Casa de máquinas", "Área técnica"]);
    expect($<HTMLButtonElement>("[data-salvar-externa]")!.disabled).toBe(true);
    await clicar($('[data-local-rapido="Sacada"]'));
    expect($<HTMLInputElement>("[data-externa-local]")!.value).toBe("Sacada");
    expect($('[data-local-rapido="Sacada"]')!.getAttribute("aria-pressed")).toBe("true");
    await digitar($("[data-externa-capacidade]"), "24000");
    await digitar($("[data-externa-fluido]"), "R32");
    await clicar($("[data-salvar-externa]"));
    // A24/A30: um jeito só — a correção do cadastro da master, com os campos externa*; com conferência, vale na tela
    expect((await fila("corrigirEquipamento")).map((o: any) => [o.equipamentoId, o.dados, o.correcaoNaTela])).toEqual([["eqA", { campos: { externaCapacidade: "24000 BTU/h", externaFluido: "R32", externaLocal: "Sacada" } }, true]]);
    expect($<HTMLButtonElement>("[data-salvar-externa]")!.disabled).toBe(true); // a tela já tem o que foi gravado
    expect($("[data-externa-sugerida]")).toBeNull();
  });

  it("só sugere: a tela não muda (o cadastro fica), a sugestão aparece à parte, 'A conferir'", async () => {
    config = { ...CONFIG_APP_PADRAO, corrigirEquipamento: "SUGERE" };
    await abrirTela();
    expect(texto($("[data-salvar-externa]"))).toBe("Sugerir");
    await clicar($('[data-local-rapido="Telhado"]'));
    await digitar($("[data-externa-tensao]"), "220 V");
    await clicar($("[data-salvar-externa]"));
    const [o] = (await fila("corrigirEquipamento")) as any[];
    expect([o.dados, o.correcaoNaTela]).toEqual([{ campos: { externaTensao: "220 V", externaLocal: "Telhado" } }, undefined]);
    // o formulário volta ao cadastro (nada mudou nele) e a sugestão fica à parte
    expect($<HTMLInputElement>("[data-externa-local]")!.value).toBe("");
    expect($<HTMLButtonElement>("[data-salvar-externa]")!.disabled).toBe(true);
    expect(texto($("[data-externa-sugerida] p"))).toBe("Sugestão enviada, aguardando o escritório");
    expect($("[data-externa-sugerida] p")!.className).not.toMatch(/atencao/);
    expect($$("[data-externa-sugerida] [data-sugerido]").map((l) => texto(l))).toEqual(["Tensão: 220 V", "Local: Telhado"]);
  });

  it("a correção em 'Não': a edição dos dados não aparece (ligar e fotos ficam, com Equipamentos › Editar)", async () => {
    config = { ...CONFIG_APP_PADRAO, corrigirEquipamento: "NAO" };
    await abrirTela();
    expect($("[data-externa-dados]")).toBeNull();
    expect($("[data-sugestao-externa]")).toBeTruthy();
    expect($("[data-fotos-externa]")).toBeTruthy();
  });

  it("sem 'Equipamentos › Editar' e a correção ligada: só os dados (sem ligar, sugestão e fotos)", async () => {
    await abrirTela(true, montarPermissoes({ ordens: ["visualizar", "editar"], equipamentos: ["visualizar", "criar"] }));
    expect($("[data-externa-dados]")).toBeTruthy();
    expect($("[data-sugestao-externa]")).toBeNull();
    expect($("[data-escolher-condensadora]")).toBeNull();
    expect($("[data-fotos-externa]")).toBeNull();
  });

  it("as opções do Local são da empresa: outra lista, ou nenhuma (só o campo livre)", async () => {
    config = { ...CONFIG_APP_PADRAO, locaisExterna: ["Laje", "Subsolo"] };
    await abrirTela();
    expect($$("[data-local-rapido]").map((b) => b.getAttribute("data-local-rapido"))).toEqual(["Laje", "Subsolo"]);
    act(() => root.unmount()); caixa.remove(); root = undefined as unknown as Root;
    config = { ...CONFIG_APP_PADRAO, locaisExterna: [] };
    await abrirTela();
    expect($("[data-locais-externa]")).toBeNull();
    expect($("[data-externa-local]")).toBeTruthy();
  });

  it("fotos da unidade externa: na fila, na tela na hora, até 5", async () => {
    await abrirTela();
    expect(texto($("[data-contagem-fotos]"))).toBe("0 de 5");
    for (let i = 1; i <= 5; i++) await fotografar($("[data-fotos-externa] input[type=file]"), `ext${i}.jpg`);
    const ops = await fila("fotoExterna");
    expect(ops).toHaveLength(5);
    expect(ops.every((o: any) => o.dados.equipamentoId === "eqA")).toBe(true);
    expect(texto($("[data-contagem-fotos]"))).toBe("5 de 5");
    expect($$("[data-lista-fotos-externa] [data-miniatura]")).toHaveLength(5);
    expect($("[data-fotos-externa] input[type=file]")).toBeNull();
    expect($("[data-limite-fotos-externa]")).toBeTruthy();
  });

  it("ligada: as fotos vão para a condensadora (a mesma para todas as evaporadoras dela)", async () => {
    ajustar = (r) => ({ ...r, execucao: { ...r.execucao, equipamentos: r.execucao.equipamentos.map((q: any) => ({ ...q, equipamento: { ...q.equipamento, ligadaAId: "cond1" } })) } });
    await abrirTela();
    expect($('[data-fotos-externa="cond1"]')).toBeTruthy();
    await fotografar($("[data-fotos-externa] input[type=file]"), "telhado.jpg");
    expect((await fila("fotoExterna")).map((o: any) => o.dados.equipamentoId)).toEqual(["cond1"]);
    expect(texto($("[data-contagem-fotos]"))).toBe("1 de 5");
  });

  it("sem sinal, a etiqueta espera: a frase do cadastro (A23) e, quando o sinal volta, lê sozinha a mesma foto", async () => {
    etiqueta = { marca: "Nova Marca", fluido: "R410A" };
    await abrirTela();
    await fotografar($("[data-externa-acoes] input[type=file]"), "etq.jpg");
    expect(texto($('[data-leitura="aviso"]'))).toBe(MSG_SEM_SINAL_ETIQUETA);
    expect($("[data-leitura-espera-sinal]")).toBeTruthy();
    online = true;
    await act(async () => { window.dispatchEvent(new Event("online")); });
    await esperarAte(() => !!$('[data-leitura="ok"]'), "lida quando o sinal voltou");
    expect([$<HTMLInputElement>("[data-externa-marca]")!.value, $<HTMLInputElement>("[data-externa-fluido]")!.value]).toEqual(["Nova Marca", "R410A"]);
  });

  it("sem sinal e a tela fechada antes: a foto fica guardada no aparelho para ler quando houver sinal", async () => {
    await abrirTela();
    await fotografar($("[data-externa-acoes] input[type=file]"), "etq.jpg");
    await clicar($("[data-tela-interna] [data-voltar-barra]"));
    await esperarAte(() => !$("[data-tela-unidade-externa]"), "tela fechada");
    const { etiquetasGuardadas } = await import("@/lib/tecnico/offline/etiqueta-guardada");
    expect((await etiquetasGuardadas(banco)).map((g) => [g.equipamentoId, g.onde])).toEqual([["eqA", "externa"]]);
  });
});

describe("a etiqueta da condensadora (com sinal)", () => {
  it("a série de uma condensadora cadastrada vira a sugestão (um toque liga)", async () => {
    etiqueta = { marca: "Marca Fria", modelo: "CD-36", numero_serie: "CS-9" };
    await abrirTela(false);
    await fotografar($("[data-externa-acoes] input[type=file]"), "etq.jpg");
    await esperarAte(() => !!$("[data-leitura]"), "lida");
    expect(texto($('[data-leitura="ok"]'))).toBe("Etiqueta de Telhado.");
    expect(texto($("[data-motivo-sugestao]"))).toBe("Mesma série da etiqueta");
    expect(await fila("ligarExterna")).toHaveLength(0);
  });

  it("sem condensadora cadastrada com a série: preenche os campos vazios (capacidade, fluido, tensão)", async () => {
    etiqueta = { marca: "Nova Marca", modelo: "NM-48", numero_serie: "NM-1", capacidade_valor: "48000", capacidade_unidade: "BTU/h", fluido: "R410A", tensao: "380 V" };
    await abrirTela(false);
    await digitar($("[data-externa-modelo]"), "Digitado");
    await fotografar($("[data-externa-acoes] input[type=file]"), "etq.jpg");
    await esperarAte(() => !!$("[data-leitura]"), "lida");
    expect(texto($('[data-leitura="ok"]'))).toBe("Lido da etiqueta: confira os campos.");
    const v = (s: string) => $<HTMLInputElement>(s)!.value;
    expect([v("[data-externa-marca]"), v("[data-externa-modelo]"), v("[data-externa-serie]"), v("[data-externa-capacidade]"), v("[data-externa-fluido]"), v("[data-externa-tensao]")])
      .toEqual(["Nova Marca", "Digitado", "NM-1", "48000", "R410A", "380 V"]);
  });
});

describe("a condensadora: Ligar evaporadoras", () => {
  it("as sugeridas primeiro (um toque); marcar outras; desligar", async () => {
    naOs = COND1;
    await abrirTela();
    expect($("[data-tela-interna]")!.getAttribute("aria-label")).toBe("Ligar evaporadoras");
    expect($('[data-tela-ligar-evaporadoras="cond1"]')).toBeTruthy();
    // eqB tem a externa com o mesmo modelo da condensadora; eqA, mesma marca e capacidade compatível; eqC, outra marca
    expect($$("[data-evaporadoras-sugeridas] [data-sugerida]").map((l) => l.getAttribute("data-sugerida"))).toEqual(["eqA", "eqB"]);
    expect($$("[data-marcar-evaporadora]").map((l) => l.getAttribute("data-marcar-evaporadora"))).toEqual(["eqC"]);
    expect(await fila("ligarExterna")).toHaveLength(0);
    await clicar($("[data-ligar-sugeridas]"));
    expect((await fila("ligarExterna")).map((o: any) => o.dados)).toEqual([{ condensadoraId: "cond1", equipamentoIds: ["eqA", "eqB"] }]);
    expect($$("[data-ligada]").map((l) => l.getAttribute("data-ligada"))).toEqual(["eqA", "eqB"]);
    await clicar($('[data-marcar-evaporadora="eqC"]'));
    expect(texto($("[data-ligar-marcadas]"))).toBe("Ligar (1)");
    await clicar($("[data-ligar-marcadas]"));
    expect($$("[data-ligada]").map((l) => l.getAttribute("data-ligada"))).toEqual(["eqA", "eqB", "eqC"]);
    await clicar($('[data-desligar="eqB"]'));
    expect($$("[data-ligada]").map((l) => l.getAttribute("data-ligada"))).toEqual(["eqA", "eqC"]);
    expect((await fila("ligarExterna")).map((o: any) => o.dados)).toEqual([
      { condensadoraId: "cond1", equipamentoIds: ["eqA", "eqB"] }, { condensadoraId: "cond1", equipamentoIds: ["eqC"] }, { condensadoraId: null, equipamentoIds: ["eqB"] },
    ]);
  });
});

describe("com sinal, a fila sobe", () => {
  it("a ligação vai ao servidor como 'ligarExterna'", async () => {
    await abrirTela(false);
    await clicar($("[data-ligar-sugestao]"));
    await esperarAte(() => enviadas.some((o) => o.tipo === "ligarExterna"), "enviada");
    expect(enviadas.find((o) => o.tipo === "ligarExterna")).toMatchObject({ atividadeId: "aA", dados: { condensadoraId: "cond1", equipamentoIds: ["eqA"] } });
  });
});
