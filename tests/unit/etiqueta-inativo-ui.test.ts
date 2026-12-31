// @vitest-environment happy-dom
/**
 * 31/12 — a etiqueta QR de um cadastro INATIVO no app, num DOM de verdade, com o banco do aparelho de verdade
 * (fake-indexeddb) e o motor real. Quem pode vincular etiqueta em campo passa para um ativo do local, com a etiqueta que
 * ele já tem dita antes; quem não pode avisa o escritório sozinho; sem sinal, os dois vão para a fila. Dados fictícios.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MotorSync } from "@/lib/tecnico/offline/motor";
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";
import type { Permissoes } from "@/lib/permissoes";
import type { RetratoAtividade } from "@/lib/tecnico/offline/tipos";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));
// O prazo da gravação, curto no teste (o de verdade é de segundos)
vi.mock("@/lib/tecnico/buscar-com-prazo", async (original) => {
  const real = await original<typeof import("@/lib/tecnico/buscar-com-prazo")>();
  return { ...real, buscarComPrazo: (url: string, init: RequestInit) => real.buscarComPrazo(url, init, 60) };
});
// A pergunta antes de criar a etiqueta: a resposta de cada teste
const perguntas: any[] = [];
let responder = false;
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<typeof import("@/components/ui/avisos")>()), confirmar: async (o: any) => { perguntas.push(o); return responder; } }));
// O leitor do app: um falso com o título e um botão que "lê" a etiqueta
const leitura = vi.hoisted(() => ({ valor: "https://app.exemplo.test/qr/tok-velho" }));
vi.mock("@/components/os/scanner-qr", async () => {
  const { createElement: h } = await import("react");
  return {
    ScannerQR: ({ titulo, onLer, onFechar }: { titulo?: string; onLer: (v: string) => void; onFechar: () => void }) => h("div", { "data-scanner-falso": "", "data-titulo": titulo ?? "" },
      h("button", { type: "button", "data-scanner-ler": "", onClick: () => onLer(leitura.valor) }, "ler"),
      h("button", { type: "button", "data-scanner-fechar": "", onClick: onFechar }, "fechar")),
  };
});

/* ───────── dados ───────── */
const item = (id: string, texto: string) => ({ id, texto, pedirFoto: false, pedirObservacao: false, ativo: true, ordem: 1, tipoResposta: "OK_ATENCAO_NA" as const, unidade: null });
const vazio = { semResposta: [], semFoto: [], semObservacao: [], formulario: null };
const info = (id: string, titulo: string) => ({
  id, titulo, descricao: titulo, fabricante: "Marca Fria MF-12", tag: "AC-01", numeroSerie: "SER-A", local: "Sala 1", unidade: "Matriz", ativo: true, tipo: { id: "te1", nome: "Split" },
  marca: "Marca Fria", modelo: "MF-12", capacidade: "12000 BTU/h", setor: null, ambiente: "Sala 1", garantiaAte: null,
});

/** O QR que o "servidor" tem para o eqA (null = sem QR); muda quando a etiqueta é colada */
let passou = false;
let qrNoServidor: { tokenPublico: string; codigo: string } | null = null;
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
      equipamentos: [{
        vinculoId: "v1", feito: false, observacao: null, equipamento: info("eqA", "Split Sala 1"),
        itens: [item("i1", "Limpeza dos filtros")], respostas: {}, fotos: [], formulario: null, faltas: vazio, completo: false,
      }],
      conclusao: { ok: false, semEquipamento: true, pendencias: [], atendidos: 0, naoAtendidos: 1, mensagem: null },
    },
    equipamentosUnidade: [
      { ...info("eqA", "Split Sala 1"), tipoEquipamentoId: "te1", qr: qrNoServidor },
      { ...info("eqB", "Split Sala 2"), ambiente: "Sala 2", local: "Sala 2", tipoEquipamentoId: "te1", qr: { tokenPublico: "tok-b", codigo: "QR-0020" } },
    ],
    etiquetasInativas: passou ? [] : [{ id: "velho", titulo: "Split Sala 1 antigo", local: "Sala 1", ambiente: "Sala 1", qr: { tokenPublico: "tok-velho", codigo: "QR-0090" } }],
    checklistsPorTipo: { te1: [item("i1", "Limpeza dos filtros")] },
    cadastro: { unidadeId: "un1", tipos: [], setores: [], ambientes: [] },
    modulos: { equipamentos: true, qrcodes: true },
    geradoEm: new Date().toISOString(),
  }) as RetratoAtividade;
}

/* ───────── servidor simulado + aparelho ───────── */
let online = true;
/** O que chegou ao "servidor" pela fila */
const enviadas: any[] = [];
let pedidos: { url: string; metodo: string; corpo: any }[] = [];
/** A resposta do servidor ao colar (null = aceita e liga) */
let recusa: { status: number; erro: string } | null = null;
/** A etiqueta lida já existe no servidor (livre)? */
let existe = true;
/** A conexão que não responde (sinal fraco) */
let pendurar = false;
const presos: ((e: Error) => void)[] = [];
const semResposta = () => new Promise<Response>((_, falha) => { presos.push(falha); });
const fetchFalso = vi.fn(async (url: string, init?: RequestInit) => {
  if (!online) throw new TypeError("Failed to fetch");
  const json = (c: unknown, status = 200) => new Response(JSON.stringify(c), { status, headers: { "content-type": "application/json" } });
  pedidos.push({ url, metodo: String(init?.method ?? "GET"), corpo: init?.body ? JSON.parse(String(init.body)) : null });
  if (url.startsWith("/api/tecnico/atividades/")) return json(retrato(decodeURIComponent(url.split("/").pop()!)));
  if (url === "/api/tecnico/equipamentos/eqA/qr" && init?.method === "POST") {
    if (pendurar) return semResposta();
    if (recusa) return json({ erro: recusa.erro }, recusa.status);
    if (!existe && !JSON.parse(String(init.body)).criar) return json({ erro: "QR Code não reconhecido.", perguntar: true }, 404);
    qrNoServidor = { tokenPublico: "tok-novo-1", codigo: "QR-0077" };
    return json({ codigo: "QR-0077", tokenPublico: "tok-novo-1", jaEra: false });
  }
  if (url === "/api/tecnico/sync") {
    // Sinal fraco vale para o envio da fila também: com resposta na hora, a marca "a enviar" sumia antes de ser vista
    if (pendurar) return semResposta();
    const { operacoes } = JSON.parse(String(init!.body));
    enviadas.push(...operacoes);
    return json({ resultados: operacoes.map((o: any) => (recusa && o.tipo === "passarEtiquetaQr" ? { id: o.id, ok: false, status: recusa.status, erro: recusa.erro } : { id: o.id, ok: true, status: 200, dados: {} })) });
  }
  return json({}, 404);
});

let root: Root; let caixa: HTMLDivElement; let banco: BancoTecnico; let motor: MotorSync;

beforeAll(async () => {
  await Promise.all([import("@/components/tecnico/contexto"), import("@/components/tecnico/execucao"), import("@/components/providers/permissoes-provider")]);
}, 120_000);
beforeEach(async () => {
  (globalThis as any).indexedDB = new IDBFactory();
  online = true; pedidos = []; enviadas.length = 0; ajustar = (r) => r; qrNoServidor = null; passou = false; recusa = null; existe = true; pendurar = false; responder = false; perguntas.length = 0; leitura.valor = "https://app.exemplo.test/qr/tok-velho"; fetchFalso.mockClear();
  vi.stubGlobal("fetch", fetchFalso);
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => online });
  banco = await BancoTecnico.abrir("uQ");
  motor = new MotorSync(banco, { fetch: fetchFalso as unknown as typeof fetch, online: () => online });
  window.history.replaceState(null, "", "/tecnico?ver=os&a=aA");
});
afterEach(async () => {
  // O sinal cai e o envio da fila termina antes de o banco fechar: fechado no meio, o erro solto reprova o arquivo
  online = false;
  await act(async () => { for (const falha of presos.splice(0)) falha(new TypeError("Failed to fetch")); await motor.aguardar(); });
  if (root) act(() => root.unmount());
  caixa?.remove(); document.body.innerHTML = "";
  root = undefined as unknown as Root;
  banco.fechar(); vi.unstubAllGlobals();
});

const USUARIO = { id: "uQ", nome: "Técnico Exemplo", email: "tecnico@exemplo.test", empresaNome: "Empresa Exemplo", podeGravar: true };
const esperar = async (n = 8) => { for (let i = 0; i < n; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
async function esperarAte(cond: () => boolean, msg = "condição") {
  for (let i = 0; i < 120; i++) { if (cond()) return; await esperar(1); }
  throw new Error(`não aconteceu: ${msg}`);
}
const $ = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector(sel) as T | null;
const texto = (el: Element | null = document.body) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };

const EDITAR = { equipamentos: { visualizar: true, editar: true } } as unknown as Permissoes;
const SO_CRIAR = { equipamentos: { visualizar: true, criar: true } } as unknown as Permissoes;
const SO_VER = { equipamentos: { visualizar: true } } as unknown as Permissoes;

/** Abre a OS; `etiqueta` = a que foi lida no Meu dia; `equipamentoId` = direto no equipamento */
async function abrir(permissoes: Permissoes, props: object) {
  const { ProvedorTecnico } = await import("@/components/tecnico/contexto");
  const { VistaOs } = await import("@/components/tecnico/execucao");
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  await motor.baixarRetrato("aA");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  const app = createElement(ProvedorTecnico, { usuario: USUARIO, config: CONFIG_APP_PADRAO, motorPronto: motor, children: createElement(VistaOs, { atividadeId: "aA", ...props } as any) });
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "TECNICO", permissoes, children: app })); });
}
const lida = { etiqueta: "https://app.exemplo.test/qr/tok-velho" };
const fila = async (tipo: string) => (await banco.fila()).filter((o: any) => o.tipo === tipo);
const ativo = (id: string) => $(`[data-ativo-para-etiqueta="${id}"]`);

describe("etiqueta de cadastro inativo, lida no app", () => {
  it("quem pode: diz que está inativo, lista os ativos com a etiqueta de cada um, avisa qual sai e só então troca", async () => {
    await abrir(EDITAR, lida);
    await esperarAte(() => !!$("[data-etiqueta-inativa]"), "folha");
    expect(texto()).toContain("Cadastro inativo");
    expect(texto($("[data-etiqueta-inativa]"))).toContain("A etiqueta QR-0090 está em um cadastro inativo.");
    expect(texto(ativo("eqA"))).toContain("Sem etiqueta");
    expect(texto(ativo("eqB"))).toContain("QR-0020");
    await clicar(ativo("eqB"));
    expect(texto($("[data-confirmar-passagem]"))).toContain("Split Sala 2 já tem a etiqueta QR-0020. Ela sai do equipamento e entra a QR-0090.");
    expect(enviadas.some((o) => o.tipo === "passarEtiquetaQr")).toBe(false);
    passou = true;
    await clicar($("[data-passar-etiqueta]"));
    // O ativo não está nesta OS: a OS oferece vincular
    await esperarAte(() => new URLSearchParams(location.search).get("inc") === "eqB", "trocou");
    expect(enviadas.filter((o) => o.tipo === "passarEtiquetaQr").map((o) => o.dados)).toEqual([{ valor: lida.etiqueta, deEquipamentoId: "velho", paraEquipamentoId: "eqB", etiquetaAtual: "QR-0020" }]);
    expect(enviadas.some((o) => o.tipo === "avisarEtiquetaInativa")).toBe(false);
  });

  it("recusa do servidor: o motivo fica na folha e não sobra erro na fila", async () => {
    recusa = { status: 409, erro: "A etiqueta mudou de equipamento. Escanear de novo." };
    await abrir(SO_CRIAR, lida);
    await esperarAte(() => !!ativo("eqA"), "lista");
    await clicar(ativo("eqA")); await clicar($("[data-passar-etiqueta]"));
    await esperarAte(() => !!$("[data-passagem-erro]"), "motivo");
    expect(texto($("[data-passagem-erro]"))).toBe(recusa.erro);
    expect(await fila("passarEtiquetaQr")).toEqual([]);
  });

  it("sem sinal: a troca fica na fila e sobe com o sinal", async () => {
    await abrir(EDITAR, lida);
    await esperarAte(() => !!ativo("eqA"), "lista");
    online = false;
    await clicar(ativo("eqA")); await clicar($("[data-passar-etiqueta]"));
    await esperarAte(() => new URLSearchParams(location.search).get("e") === "eqA", "guardou e abriu o equipamento");
    expect((await fila("passarEtiquetaQr")).map((o: any) => o.estado)).toEqual(["pendente"]);
    online = true;
    await act(async () => { await motor.sincronizar(); });
    expect(enviadas.map((o) => o.tipo)).toContain("passarEtiquetaQr");
  });

  it("quem não pode: sem lista, o escritório é avisado sozinho, uma vez", async () => {
    await abrir(SO_VER, lida);
    await esperarAte(() => !!$("[data-aviso-escritorio]"), "aviso");
    expect(texto($("[data-aviso-escritorio]"))).toBe("Escritório avisado para corrigir a etiqueta.");
    expect(ativo("eqA")).toBeNull();
    expect(enviadas.map((o) => [o.tipo, o.dados])).toEqual([["avisarEtiquetaInativa", { valor: lida.etiqueta }]]);
  });

  it("quem não pode, sem sinal: o aviso fica guardado e a tela diz isso", async () => {
    await abrir(SO_VER, {});
    await esperarAte(() => texto().includes("OS-0001"), "OS aberta");
    act(() => root.unmount()); caixa.remove(); online = false;
    await abrir(SO_VER, lida);
    await esperarAte(() => !!$("[data-aviso-escritorio]"), "aviso");
    expect(texto($("[data-aviso-escritorio]"))).toBe("Aviso guardado no celular. Sobe quando houver sinal.");
    expect(await fila("avisarEtiquetaInativa")).toHaveLength(1);
  });

  it("pela ficha do equipamento ativo sem etiqueta: ler a do cadastro inativo pergunta e passa para ele", async () => {
    responder = true;
    await abrir(EDITAR, { equipamentoId: "eqA" });
    await esperarAte(() => !!$("[data-abrir-ficha]"), "equipamento aberto");
    await clicar($("[data-abrir-ficha]"));
    await esperarAte(() => !!$("[data-ficha-colar-qr]"), "ficha");
    await clicar($("[data-ficha-colar-qr]")); await clicar($("[data-scanner-ler]"));
    await esperarAte(() => enviadas.some((o) => o.tipo === "passarEtiquetaQr"), "passou");
    expect(perguntas[0].mensagem).toBe("A etiqueta QR-0090 sai do cadastro inativo Split Sala 1 antigo e passa para Split Sala 1.");
    expect(enviadas.find((o) => o.tipo === "passarEtiquetaQr").dados).toMatchObject({ paraEquipamentoId: "eqA", etiquetaAtual: null });
    expect(pedidos.filter((p) => p.url.includes("/qr"))).toEqual([]);
  });
});
