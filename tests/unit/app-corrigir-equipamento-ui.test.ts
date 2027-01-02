// @vitest-environment happy-dom
/**
 * A24 (segunda rodada, item 11) — o "Corrigir" da ficha do equipamento, num DOM de verdade, com o banco do aparelho de
 * verdade (IndexedDB via fake-indexeddb) e o motor de sincronização real. A operação é a `corrigirEquipamento` do #461
 * (lib/equipamento/alteracoes-campo), com os nomes de campo do cadastro:
 *  - abre a folha com tipo, sala, setor, marca, modelo, capacidade e série (unidade, PMOC, contrato, QR e fotos não);
 *  - com conferência (padrão de fábrica): vale na hora, SEM SINAL, pela fila do aparelho (a ficha já mostra o corrigido);
 *  - só sugere: vai como sugestão, a ficha continua como estava e diz que aguarda o escritório;
 *  - desligado: o Corrigir não aparece;
 *  - "Mesmo modelo cadastrado como outro tipo": curto, sem cor de erro, nunca trava;
 *  - "Outro dado" continua pela conversa da OS (o Corrigir de antes).
 * Dados fictícios.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MotorSync } from "@/lib/tecnico/offline/motor";
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";
import { REGRAS_TIPO_PADRAO, chaveModelo, type ConhecimentoTipos } from "@/lib/tecnico/tipo-sugestao";
import type { FichaRetrato } from "@/lib/tecnico/ficha-equipamento";
import type { RetratoAtividade } from "@/lib/tecnico/offline/tipos";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const imagem = vi.hoisted(() => ({
  reduzir: vi.fn(async (f: File, _lado: number, _q: number) => ({ imagem: { dataUrl: `data:image/jpeg;base64,/9j/${f.name}`, largura: 10, altura: 10, bytes: 9 }, qualidade: {} })),
}));
vi.mock("@/lib/imagem-cliente", () => ({
  FOTO_GALERIA: { ladoMax: 1280, qualidade: 0.8 },
  FOTO_ETIQUETA: { ladoMax: 1600, qualidade: 0.82 },
  reduzirImagem: imagem.reduzir,
  aplicarMarcaDagua: vi.fn(async (d: string) => d),
}));
vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/os/scanner-qr", async () => {
  const { createElement: h } = await import("react");
  return { ScannerQR: () => h("div", { "data-scanner-falso-caixa": "" }) };
});

/* ───────── dados ───────── */
const vazio = { semResposta: [], semFoto: [], semObservacao: [], formulario: null };
const info = (id: string, titulo: string, extra: Record<string, unknown> = {}) => ({
  id, titulo, descricao: titulo, fabricante: "Marca Fria MF-12", tag: "AC-01", numeroSerie: "SER-A", local: "Sala 1", unidade: "Matriz", ativo: true, tipo: { id: "te1", nome: "Split" },
  marca: "Marca Fria", modelo: "MF-12", capacidade: "12000 BTU/h", setor: null, ambiente: "Sala 1", garantiaAte: null, tipoChave: "AR_CONDICIONADO_SPLIT", ...extra,
});
const TIPOS = [
  { valor: "AR_CONDICIONADO_SPLIT", nome: "Split", tipoEquipamentoId: "te1" },
  { valor: "CASSETE", nome: "Cassete", tipoEquipamentoId: "te2" },
  { valor: "PISO_TETO", nome: "Piso teto", tipoEquipamentoId: "te3" },
];
const FICHA: FichaRetrato = {
  foto: `/api/tecnico/equipamentos/eqA/foto?f=${"a".repeat(32)}`,
  sugestoesPendentes: 0,
  tecnicos: { fluido: null, tensao: null, potencia: null, fase: null, corrente: null, anoFabricacao: null, dataFabricacao: null, dataInstalacao: null },
  historico: false, pmoc: null, pendencias: [], atendimentos: [], medicoes: [], pecas: [],
};
const k = chaveModelo("Marca Fria", "MF-12")!;
/** O mesmo modelo, na empresa: 2 como Split (um deles é este) e 3 como Cassete */
const SABER: ConhecimentoTipos = { regras: REGRAS_TIPO_PADRAO, uso: { AR_CONDICIONADO_SPLIT: 5, CASSETE: 3 }, modelos: [{ ...k, tipos: { AR_CONDICIONADO_SPLIT: 2, CASSETE: 3 } }] };

let ajustar: (r: any) => any = (r) => r;
let correcao: RetratoAtividade["correcao"] | undefined = { modo: "CONFERENCIA" };
function retrato(atividadeId = "aA"): RetratoAtividade {
  return ajustar({
    cartao: {
      atividadeId, osId: "os1", osNumero: "OS-0001", titulo: "Preventiva", tipoOs: null, status: "EM_ANDAMENTO", prioridade: "NORMAL", dataAgendada: null, dia: null, hora: "08:30", duracaoMin: 60,
      cliente: "Cliente Exemplo", telefone: null, unidade: "Matriz", endereco: "Rua Exemplo, 100", rota: null, descricao: "Preventiva mensal", equipamentos: 1, atendidos: 0, adicionais: 0,
    },
    execucao: {
      atividade: { id: atividadeId, titulo: "Preventiva", status: "EM_ANDAMENTO", tipoOs: null }, os: { id: "os1", numero: "OS-0001", status: "ABERTA", clienteId: "c1", unidadeId: "un1" },
      bloqueada: false, adicionais: [],
      equipamentos: [{ vinculoId: "v1", feito: false, observacao: null, equipamento: info("eqA", "Split Sala 1"), itens: [], respostas: {}, fotos: [], formulario: null, faltas: vazio, completo: false }],
      conclusao: { ok: false, semEquipamento: true, pendencias: [], atendidos: 0, naoAtendidos: 1, mensagem: null },
    },
    equipamentosUnidade: [
      { ...info("eqA", "Split Sala 1"), tipoEquipamentoId: "te1", qr: { tokenPublico: "tok-eqA", codigo: "QR-1" } },
      { ...info("eqB", "Split Sala 2", { ambiente: "Sala 2", local: "Sala 2", setor: "Térreo" }), tipoEquipamentoId: "te1", qr: null },
    ],
    checklistsPorTipo: {},
    cadastro: { unidadeId: "un1", tipos: TIPOS, setores: ["Térreo"], ambientes: ["Sala 2"], sugestaoTipo: SABER },
    ...(correcao !== undefined && { correcao }),
    modulos: { equipamentos: true, qrcodes: true },
    fichas: { eqA: FICHA },
    geradoEm: new Date().toISOString(),
  }) as RetratoAtividade;
}

/* ───────── servidor simulado + aparelho ───────── */
let online = true;
let enviadas: any[] = [];
const fetchFalso = vi.fn(async (url: string, init?: RequestInit) => {
  if (!online) throw new TypeError("Failed to fetch");
  const json = (c: unknown, status = 200) => new Response(JSON.stringify(c), { status, headers: { "content-type": "application/json" } });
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
  await Promise.all([import("@/components/tecnico/contexto"), import("@/components/tecnico/execucao")]);
}, 120_000);
beforeEach(async () => {
  (globalThis as any).indexedDB = new IDBFactory();
  online = true; enviadas = []; ajustar = (r) => r; correcao = { modo: "CONFERENCIA" }; fetchFalso.mockClear();
  vi.stubGlobal("fetch", fetchFalso);
  vi.stubGlobal("confirm", () => true);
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
const filaCorrecoes = async () => (await banco.fila()).filter((o: any) => o.tipo === "corrigirEquipamento") as any[];

/** Abre o equipamento (a OS já baixada com sinal), corta o sinal e abre a ficha pelo nome */
async function abrirFicha(semSinal = true) {
  const { ProvedorTecnico } = await import("@/components/tecnico/contexto");
  const { VistaOs } = await import("@/components/tecnico/execucao");
  online = true;
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(ProvedorTecnico, { usuario: USUARIO, config: CONFIG_APP_PADRAO, motorPronto: motor, children: createElement(VistaOs, { atividadeId: "aA", equipamentoId: "eqA" }) })); });
  await esperarAte(() => !!$("[data-abrir-ficha]"), "equipamento aberto");
  await esperar();
  if (semSinal) online = false;
  await clicar($("[data-abrir-ficha]"));
  await esperarAte(() => !!$('[data-ficha-leitura="eqA"]'), "ficha aberta");
}
async function abrirCorrigir() {
  await abrirFicha();
  await clicar($("[data-ficha-corrigir]"));
  await esperarAte(() => !!$("[data-folha-corrigir]"), "folha do corrigir");
}

describe("a folha do Corrigir", () => {
  it("só os campos corrigíveis (tipo, sala, setor, marca, modelo, capacidade, série), já com o cadastro; salvar apagado sem mudança", async () => {
    await abrirCorrigir();
    const folha = $("[data-folha-corrigir]")!;
    expect(folha.getAttribute("data-folha-corrigir")).toBe("CONFERENCIA");
    const rotulos = [...folha.querySelectorAll("label, span.text-sm.font-semibold")].map((l) => texto(l.querySelector("span") ?? l)).filter(Boolean);
    expect(rotulos).toEqual(expect.arrayContaining(["Tipo", "Sala", "Setor", "Marca", "Modelo", "Capacidade", "Nº de série"]));
    // unidade, PMOC, contrato, QR e fotos: nem aparecem como editáveis (fotos ficam fora da correção no #461)
    for (const nao of ["Unidade", "PMOC", "Contrato", "QR", "Fotos"]) expect(rotulos.some((r) => r.startsWith(nao))).toBe(false);
    expect(folha.querySelectorAll("input[type=file], [data-miniatura]")).toHaveLength(0);
    expect(folha.querySelectorAll("input, select")).toHaveLength(8); // 7 campos + a unidade da capacidade
    // o Tipo é o id do cadastro do tipo (tipoEquipamentoId)
    expect($<HTMLSelectElement>("[data-corrigir-tipo]")!.value).toBe("te1");
    expect($<HTMLInputElement>("[data-corrigir-localizacao]")!.value).toBe("Sala 1");
    expect($<HTMLInputElement>("[data-corrigir-capacidade]")!.value).toBe("12000");
    expect($<HTMLInputElement>("[data-corrigir-serie]")!.value).toBe("SER-A");
    // a lista dos tipos na ordem de uso da empresa (A16)
    expect([...$<HTMLSelectElement>("[data-corrigir-tipo]")!.options].map((o) => o.value)).toEqual(["te1", "te2", "te3"]);
    // sala e setor sugerem o que a unidade já tem (app-07: o próximo da sequência primeiro; o próprio equipamento não entra)
    expect([...$$("datalist")].map((d) => [...d.querySelectorAll("option")].map((o) => o.value))).toEqual([["Sala 3", "Sala 2"], ["Térreo"]]);
    expect($$("[data-chips-sugestao='corrigir-localizacao'] [data-chip-sugestao]").map((b) => texto(b))).toEqual(["Sala 3", "Sala 2"]);
    expect(texto($("[data-corrigir-salvar]"))).toBe("Salvar correção");
    expect($<HTMLButtonElement>("[data-corrigir-salvar]")!.disabled).toBe(true);
    // voltar ao mesmo valor = nada mudou
    await digitar($("[data-corrigir-localizacao]"), "Sala 9");
    expect($<HTMLButtonElement>("[data-corrigir-salvar]")!.disabled).toBe(false);
    await digitar($("[data-corrigir-localizacao]"), " Sala 1 ");
    expect($<HTMLButtonElement>("[data-corrigir-salvar]")!.disabled).toBe(true);
    // a mesma sala em outra grafia também não é mudança (a regra do servidor, mudancasDaCorrecao)
    await digitar($("[data-corrigir-localizacao]"), "SALA 1");
    expect($<HTMLButtonElement>("[data-corrigir-salvar]")!.disabled).toBe(true);
    // sem instrução na tela: a explicação fica no (i)
    expect($("[data-folha-corrigir] [aria-label*='Corrigir o cadastro']")).toBeTruthy();
  });

  it("g3-02: sem mudança, o X fecha direto; com mudança, o X e o toque fora perguntam 'Descartar edições?' antes de descartar", async () => {
    const pergunta = vi.fn(() => false);
    vi.stubGlobal("confirm", pergunta);
    await abrirCorrigir();
    const xDaFolha = () => $("[data-folha-corrigir]")!.closest("[data-modal]")!.querySelector<HTMLElement>('button[aria-label="Fechar"]');
    await clicar(xDaFolha());
    expect(pergunta).not.toHaveBeenCalled();
    expect($("[data-folha-corrigir]")).toBeNull();

    await clicar($("[data-ficha-corrigir]"));
    await digitar($("[data-corrigir-marca]"), "Marca Fria Pro");
    await clicar(xDaFolha());
    expect(pergunta).toHaveBeenCalledTimes(1);
    expect(pergunta).toHaveBeenCalledWith("Todas as edições feitas serão perdidas.");
    expect($<HTMLInputElement>("[data-corrigir-marca]")!.value).toBe("Marca Fria Pro");
    await clicar($("[data-folha-corrigir]")!.closest("[data-modal]")!.querySelector(":scope > div.absolute"));
    expect(pergunta).toHaveBeenCalledTimes(2);
    expect($<HTMLInputElement>("[data-corrigir-marca]")!.value).toBe("Marca Fria Pro");
    // "Descartar edições": fecha, nada vai para a fila e a folha reabre com o cadastro
    pergunta.mockReturnValue(true);
    await clicar(xDaFolha());
    expect($("[data-folha-corrigir]")).toBeNull();
    expect(await filaCorrecoes()).toEqual([]);
    await clicar($("[data-ficha-corrigir]"));
    expect($<HTMLInputElement>("[data-corrigir-marca]")!.value).toBe("Marca Fria");
  });
});

describe("com conferência: vale na hora, sem sinal", () => {
  it("o tipo, a sala e a capacidade corrigidos entram na fila com os nomes do cadastro e a ficha já mostra o corrigido", async () => {
    await abrirCorrigir();
    await digitar($("[data-corrigir-tipo]"), "te3");
    await digitar($("[data-corrigir-localizacao]"), "SALA  2"); // a unidade já tem "Sala 2": vale a grafia que existe
    await clicar($("[data-corrigir-salvar]"));
    const fila = await filaCorrecoes();
    expect(fila).toHaveLength(1);
    // a operação do #461: só `campos`, com o valor novo de cada campo que muda (sem modo e sem o "antes")
    expect(fila[0]).toMatchObject({ atividadeId: "aA", equipamentoId: "eqA", dados: { campos: { tipoEquipamentoId: "te3", localizacao: "Sala 2" } } });
    expect(Object.keys(fila[0].dados)).toEqual(["campos"]);
    // só o que mudou (a capacidade "12000 BTU/h" não vira outra coisa sozinha)
    expect(Object.keys(fila[0].dados.campos).sort()).toEqual(["localizacao", "tipoEquipamentoId"]);
    expect($("[data-folha-corrigir]")).toBeNull();
    expect(texto($("[data-ficha-sala]"))).toBe("Sala 2");
    expect(texto($('[data-ficha-linha="tipo"] dd'))).toBe("Piso teto");
    expect(texto($('[data-ficha-correcao="corrigida"]'))).toBe("Corrigido neste celular: Tipo, Sala");
    // sem sinal: nada foi enviado ainda; com sinal, sobe
    expect(enviadas).toEqual([]);
    online = true;
    await act(async () => { await motor.sincronizar(); });
    await esperarAte(() => enviadas.some((o) => o.tipo === "corrigirEquipamento"), "correção enviada");
  });

  it("a capacidade vai como texto, no formato que o cadastro grava", async () => {
    await abrirCorrigir();
    await digitar($("[data-corrigir-capacidade]"), "2");
    await digitar($("[aria-label='Unidade da capacidade']"), "TR");
    await clicar($("[data-corrigir-salvar]"));
    expect((await filaCorrecoes())[0].dados.campos).toEqual({ capacidade: "2 TR" });
    expect(texto($('[data-ficha-correcao="corrigida"]'))).toBe("Corrigido neste celular: Capacidade");
  });

  it("foto do cadastro: fora da folha; o cadastro sem foto continua com o 'Adicionar foto' da ficha (fotoCadastroEquipamento)", async () => {
    ajustar = (r) => ({ ...r, fichas: { eqA: { ...FICHA, foto: null } } });
    await abrirFicha();
    expect($("[data-ficha-sem-foto] [data-foto-input]")).toBeTruthy();
    await clicar($("[data-ficha-corrigir]"));
    expect($("[data-folha-corrigir] [data-foto-input]")).toBeNull();
  });

  it("'Mesmo modelo cadastrado como outro tipo': curto, sem cor de erro, nunca trava", async () => {
    await abrirCorrigir();
    expect($("[data-aviso-mesmo-modelo]")).toBeNull(); // nada mexido: nada a dizer
    await digitar($("[data-corrigir-tipo]"), "te3");
    expect(texto($("[data-aviso-mesmo-modelo]"))).toBe("Mesmo modelo já cadastrado como Cassete (3) e Split (1).");
    expect($("[data-aviso-mesmo-modelo]")!.className).not.toMatch(/atrasado|atencao|erro|red|amber/);
    expect($<HTMLButtonElement>("[data-corrigir-salvar]")!.disabled).toBe(false);
    // o tipo que a maioria tem: só lembra o outro
    await digitar($("[data-corrigir-tipo]"), "te2");
    expect(texto($("[data-aviso-mesmo-modelo]"))).toBe("Mesmo modelo já cadastrado como Split (1).");
    // corrigir o modelo também avisa (o modelo novo é outro: sem nada na empresa, sem aviso)
    await digitar($("[data-corrigir-tipo]"), "te1");
    await digitar($("[data-corrigir-modelo]"), "XYZ-999");
    expect($("[data-aviso-mesmo-modelo]")).toBeNull();
    await clicar($("[data-corrigir-salvar]"));
    expect((await filaCorrecoes())[0].dados.campos).toEqual({ modelo: "XYZ-999" });
  });
});

describe("ficha sem marca ou modelo: a visita completa", () => {
  const semEtiqueta = (extra: Record<string, unknown> = { marca: null, modelo: null }) => {
    ajustar = (r) => ({ ...r, execucao: { ...r.execucao, equipamentos: r.execucao.equipamentos.map((q: any) => ({ ...q, equipamento: { ...q.equipamento, ...extra } })) } });
  };
  /** Só a tela do equipamento (sem abrir a ficha) */
  async function abrirEquipamento(equipamentoId: string | null = "eqA") {
    const { ProvedorTecnico } = await import("@/components/tecnico/contexto");
    const { VistaOs } = await import("@/components/tecnico/execucao");
    caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    await act(async () => { root.render(createElement(ProvedorTecnico, { usuario: USUARIO, config: CONFIG_APP_PADRAO, motorPronto: motor, children: createElement(VistaOs, { atividadeId: "aA", equipamentoId }) })); });
    await esperarAte(() => !!$(equipamentoId ? "[data-abrir-ficha]" : "[data-lista-equipamentos]"), "tela aberta");
    await esperar();
    online = false;
  }

  it("diz o que falta, abre a correção pelo Completar e some quando os dois são gravados, sem sinal", async () => {
    semEtiqueta();
    await abrirEquipamento();
    expect(texto($("[data-falta-cadastro] p"))).toBe("Falta a marca e o modelo no cadastro");
    await clicar($("[data-completar-cadastro]"));
    await digitar($("[data-corrigir-marca]"), "Marca Fria");
    await digitar($("[data-corrigir-modelo]"), "MF-12");
    await clicar($("[data-corrigir-salvar]"));
    expect((await filaCorrecoes())[0].dados).toEqual({ campos: { marca: "Marca Fria", modelo: "MF-12" } });
    await esperarAte(() => !$("[data-falta-cadastro]"), "aviso some");
  });

  it("etiqueta ilegível: um toque avisa o escritório, a visita segue e nada é inventado, sem sinal", async () => {
    correcao = null; // vale também com a correção do cadastro desligada: é aviso, não correção
    semEtiqueta();
    await abrirEquipamento();
    await clicar($("[data-etiqueta-ilegivel]"));
    await esperarAte(() => !$("[data-etiqueta-ilegivel]"), "botão some");
    expect(texto($("[data-falta-cadastro] p"))).toBe("Etiqueta ilegível: aviso ao escritório");
    const ops = (await motor.banco.fila()).filter((o: any) => o.tipo === "etiquetaIlegivel");
    expect(ops).toHaveLength(1);
    expect(ops[0]).toMatchObject({ atividadeId: "aA", equipamentoId: "eqA" });
    expect("dados" in ops[0]).toBe(false);
  });

  it("na lista da OS, o cartão do equipamento também diz", async () => {
    semEtiqueta({ modelo: null });
    await abrirEquipamento(null);
    expect(texto($("[data-lista-equipamentos] [data-falta-cadastro]"))).toBe("Falta o modelo no cadastro");
  });

  it("equipamento inativo no cadastro: a lista, o equipamento e a ficha avisam, sem sinal; ativo, nada", async () => {
    const inativar = () => { ajustar = (r) => { r.execucao.equipamentos[0].equipamento.ativo = false; return r; }; };
    inativar();
    await abrirEquipamento(null);
    expect(texto($("[data-lista-equipamentos] [data-equip-inativo]"))).toBe("Inativo no cadastro");
    act(() => root.unmount()); document.body.innerHTML = ""; online = true;
    await abrirEquipamento();
    expect(texto($("[data-equip-inativo]"))).toBe("Equipamento inativo no cadastro. Confirmar com o escritório.");
    await clicar($("[data-abrir-ficha]"));
    await esperarAte(() => !!$('[data-ficha-leitura="eqA"] [data-equip-inativo]'), "ficha com o aviso");
    act(() => root.unmount()); document.body.innerHTML = ""; online = true; ajustar = (r) => r;
    await motor.baixarRetrato("aA"); await abrirEquipamento();
    expect($("[data-equip-inativo]")).toBeNull();
  });

  it("só sugere: depois de enviar, o aviso espera o escritório e não pede de novo", async () => {
    correcao = { modo: "SUGERE" };
    semEtiqueta({ marca: "N/I" });
    await abrirEquipamento();
    expect(texto($("[data-falta-cadastro] p"))).toBe("Falta a marca no cadastro");
    await clicar($("[data-completar-cadastro]"));
    await digitar($("[data-corrigir-marca]"), "Marca Fria");
    await clicar($("[data-corrigir-salvar]"));
    await esperarAte(() => !!$("[data-cadastro-sugerido]"), "aguardando");
    expect($("[data-completar-cadastro]")).toBeNull();
  });

  it("completa, retrato antigo (sem os campos) e correção desligada: sem aviso ou sem botão", async () => {
    await abrirEquipamento();
    expect($("[data-falta-cadastro]")).toBeNull();
    act(() => root.unmount()); document.body.innerHTML = ""; online = true;
    semEtiqueta({ marca: undefined, modelo: undefined });
    await motor.baixarRetrato("aA"); await abrirEquipamento();
    expect($("[data-falta-cadastro]")).toBeNull();
    act(() => root.unmount()); document.body.innerHTML = ""; online = true;
    correcao = null; semEtiqueta();
    await motor.baixarRetrato("aA"); await abrirEquipamento();
    expect($("[data-falta-cadastro]")).toBeTruthy();
    expect($("[data-completar-cadastro]")).toBeNull();
  });
});

describe("só sugere (SUGERE)", () => {
  it("vai como sugestão: o cadastro na tela fica como está e a ficha diz que aguarda o escritório", async () => {
    correcao = { modo: "SUGERE" };
    await abrirCorrigir();
    expect($("[data-folha-corrigir]")!.getAttribute("data-folha-corrigir")).toBe("SUGERE");
    expect(texto($("[data-corrigir-salvar]"))).toBe("Enviar sugestão");
    await digitar($("[data-corrigir-localizacao]"), "Sala 2");
    await clicar($("[data-corrigir-salvar]"));
    const [op] = await filaCorrecoes();
    expect(op.dados).toEqual({ campos: { localizacao: "Sala 2" } });
    expect(texto($("[data-ficha-sala]"))).toBe("Sala 1");
    expect(texto($('[data-ficha-correcao="sugerida"]'))).toBe("Correção sugerida, aguardando o escritório");
  });

  it("a sugestão que já está no escritório (do retrato) também aparece", async () => {
    correcao = { modo: "SUGERE" };
    ajustar = (r) => ({ ...r, fichas: { eqA: { ...FICHA, sugestoesPendentes: 1 } } });
    await abrirFicha();
    expect(texto($('[data-ficha-correcao="sugerida"]'))).toBe("Correção sugerida, aguardando o escritório");
  });
});

describe("desligado, retrato antigo e outro dado", () => {
  it("desligado na empresa (correcao null): o Corrigir não aparece", async () => {
    correcao = null;
    await abrirFicha();
    expect($("[data-ficha-corrigir]")).toBeNull();
  });

  it("retrato antigo (sem o campo): o Corrigir é a mensagem ao escritório, como antes", async () => {
    correcao = undefined;
    await abrirFicha();
    await clicar($("[data-ficha-corrigir]"));
    expect($("[data-folha-corrigir]")).toBeNull();
    expect($<HTMLTextAreaElement>("[data-novo-comentario]")!.value).toBe("Corrigir o cadastro de Sala 1 (QR-1): ");
  });

  it("'Outro dado' abre a conversa da OS com a mensagem já começada", async () => {
    await abrirCorrigir();
    await clicar($("[data-corrigir-outro-dado]"));
    expect($("[data-folha-corrigir]")).toBeNull();
    expect($<HTMLTextAreaElement>("[data-novo-comentario]")!.value).toBe("Corrigir o cadastro de Sala 1 (QR-1): ");
  });

  it("g3-03: 'Outro dado' com correção digitada pergunta antes; 'Voltar à edição' fica com o digitado", async () => {
    const pergunta = vi.fn(() => false);
    vi.stubGlobal("confirm", pergunta);
    await abrirCorrigir();
    await digitar($("[data-corrigir-marca]"), "Marca Fria Pro");
    await clicar($("[data-corrigir-outro-dado]"));
    expect(pergunta).toHaveBeenCalledTimes(1);
    expect(pergunta).toHaveBeenCalledWith("Todas as edições feitas serão perdidas.");
    expect($("[data-novo-comentario]")).toBeNull();
    expect($<HTMLInputElement>("[data-corrigir-marca]")!.value).toBe("Marca Fria Pro");
    // "Descartar edições": segue para a conversa
    pergunta.mockReturnValue(true);
    await clicar($("[data-corrigir-outro-dado]"));
    expect(pergunta).toHaveBeenCalledTimes(2);
    expect($("[data-folha-corrigir]")).toBeNull();
    expect($<HTMLTextAreaElement>("[data-novo-comentario]")!.value).toBe("Corrigir o cadastro de Sala 1 (QR-1): ");
  });

  it("OS concluída (só leitura): o Corrigir volta a ser a mensagem ao escritório (nada muda no cadastro)", async () => {
    ajustar = (r) => ({ ...r, execucao: { ...r.execucao, bloqueada: true } });
    await abrirFicha(false);
    await clicar($("[data-ficha-corrigir]"));
    expect($("[data-folha-corrigir]")).toBeNull();
    expect($("[data-novo-comentario]")).toBeTruthy();
  });
});
