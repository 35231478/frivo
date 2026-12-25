// @vitest-environment happy-dom
/**
 * P-11 (g3-35) — "Sem QR" e "Colar etiqueta QR" na ficha do equipamento, num DOM de verdade, com o banco do aparelho
 * de verdade (IndexedDB via fake-indexeddb) e o motor real. O leitor é o do app (components/os/scanner-qr, aqui um
 * falso que "lê" um valor). Confere: a permissão (a mesma de vincular QR no escritório: Equipamentos › Editar ou
 * Criar), o módulo QR Codes, a OS aberta para gravar, a recusa do servidor na hora e, 24/12, a etiqueta que não existe
 * (pergunta e cria) e a gravação sem sinal (fila). Dados fictícios.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MotorSync } from "@/lib/tecnico/offline/motor";
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";
import { MSG_QR_SEM_SINAL, ROTULO_COLAR_QR, ROTULO_SEM_QR } from "@/lib/tecnico/qr-na-ficha";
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
const leitura = vi.hoisted(() => ({ valor: "https://app.exemplo.test/qr/tok-novo-1" }));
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
    equipamentosUnidade: [{ ...info("eqA", "Split Sala 1"), tipoEquipamentoId: "te1", qr: qrNoServidor }],
    checklistsPorTipo: { te1: [item("i1", "Limpeza dos filtros")] },
    cadastro: { unidadeId: "un1", tipos: [], setores: [], ambientes: [] },
    modulos: { equipamentos: true, qrcodes: true },
    geradoEm: new Date().toISOString(),
  }) as RetratoAtividade;
}

/* ───────── servidor simulado + aparelho ───────── */
let online = true;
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
  online = true; pedidos = []; ajustar = (r) => r; qrNoServidor = null; recusa = null; existe = true; pendurar = false; responder = false; perguntas.length = 0; leitura.valor = "https://app.exemplo.test/qr/tok-novo-1"; fetchFalso.mockClear();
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

/** Abre o equipamento (com sinal), e a ficha pelo nome; `semSinal` corta o sinal antes de abrir a ficha */
async function abrirFicha(permissoes: Permissoes, semSinal = false) {
  const { ProvedorTecnico } = await import("@/components/tecnico/contexto");
  const { VistaOs } = await import("@/components/tecnico/execucao");
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  online = true;
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  const app = createElement(ProvedorTecnico, { usuario: USUARIO, config: CONFIG_APP_PADRAO, motorPronto: motor, children: createElement(VistaOs, { atividadeId: "aA", equipamentoId: "eqA" }) });
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "TECNICO", permissoes, children: app })); });
  await esperarAte(() => !!$("[data-abrir-ficha]"), "equipamento aberto");
  await esperar();
  if (semSinal) online = false;
  await clicar($("[data-abrir-ficha]"));
  await esperarAte(() => !!$('[data-ficha-leitura="eqA"]'), "ficha aberta");
}
const posts = () => pedidos.filter((p) => p.metodo === "POST" && p.url.includes("/qr"));

describe("P-11: equipamento sem QR na ficha", () => {
  it("'Sem QR' e 'Colar etiqueta QR': lê com o leitor do app, o servidor liga e a ficha mostra o QR na hora", async () => {
    await abrirFicha(EDITAR);
    expect(texto($("[data-ficha-sem-qr]"))).toBe(`${ROTULO_SEM_QR} ${ROTULO_COLAR_QR}`);
    expect($('[data-ficha-qr-grande="tag"]')).toBeTruthy(); // sem QR, o rodapé tinha a TAG
    await clicar($("[data-ficha-colar-qr]"));
    expect($("[data-scanner-falso]")!.getAttribute("data-titulo")).toBe(ROTULO_COLAR_QR);
    await clicar($("[data-scanner-ler]"));
    await esperarAte(() => !$("[data-ficha-sem-qr]"), "QR ligado");
    expect(posts()).toEqual([{ url: "/api/tecnico/equipamentos/eqA/qr", metodo: "POST", corpo: { atividadeId: "aA", valor: "https://app.exemplo.test/qr/tok-novo-1" } }]);
    expect($("[data-scanner-falso]")).toBeNull();
    expect(texto($("[data-ficha-ident]"))).toContain("QR-0077");
    expect(texto($('[data-ficha-tecnicos] [data-ficha-linha="qr"] dd'))).toBe("QR-0077");
    expect($('[data-ficha-qr-grande="qr"]')).toBeTruthy();
    expect($("[data-ficha-colar-qr-erro]")).toBeNull();
    // nada foi para a fila do aparelho: a gravação é direta (com sinal)
    expect((await banco.fila()).length).toBe(0);
  });

  it("só 'Equipamentos › Criar' também pode (a mesma regra do escritório)", async () => {
    await abrirFicha(SO_CRIAR);
    expect($("[data-ficha-colar-qr]")).toBeTruthy();
  });

  it("sem a permissão de vincular QR: 'Sem QR' sem o botão", async () => {
    await abrirFicha(SO_VER);
    expect(texto($("[data-ficha-sem-qr]"))).toBe(ROTULO_SEM_QR);
    expect($("[data-ficha-colar-qr]")).toBeNull();
  });

  const fila = async () => (await banco.fila()).filter((o: any) => o.tipo === "colarEtiquetaQr");
  const LINK = "https://etiquetas.exemplo.test/e/00012345";

  it("24/12, etiqueta que não existe: pergunta; 'Cancelar' não grava, 'Vincular' cria", async () => {
    leitura.valor = LINK; existe = false;
    await abrirFicha(EDITAR);
    await clicar($("[data-ficha-colar-qr]")); await clicar($("[data-scanner-ler]"));
    await esperarAte(() => perguntas.length === 1, "pergunta");
    expect(perguntas[0]).toMatchObject({ titulo: "Vincular esta etiqueta ao equipamento?", confirmarTexto: "Vincular" });
    expect(perguntas[0].mensagem).toContain("“Split Sala 1”");
    expect(posts().map((p) => p.corpo.criar)).toEqual([undefined]);
    expect(texto($("[data-ficha-sem-qr]"))).toContain(ROTULO_SEM_QR);
    responder = true;
    await clicar($("[data-ficha-colar-qr]")); await clicar($("[data-scanner-ler]"));
    await esperarAte(() => !$("[data-ficha-sem-qr]"), "QR ligado");
    expect(posts().map((p) => p.corpo.criar)).toEqual([undefined, undefined, true]);
    expect(await fila()).toEqual([]);
  });

  it("sem sinal: pergunta no aparelho, guarda na fila e a ficha diz que está a enviar; com o sinal, sobe", async () => {
    leitura.valor = LINK; responder = true;
    await abrirFicha(EDITAR, true);
    await clicar($("[data-ficha-colar-qr]")); await clicar($("[data-scanner-ler]"));
    await esperarAte(() => !!$("[data-ficha-qr-guardado]"), "guardada");
    expect(perguntas).toHaveLength(1);
    expect(texto($("[data-ficha-qr-guardado]"))).toBe("Etiqueta QR a enviar");
    expect($("[data-ficha-colar-qr]")).toBeNull();
    expect((await fila()).map((o: any) => [o.equipamentoId, o.dados, o.estado])).toEqual([["eqA", { valor: LINK }, "pendente"]]);
    online = true; qrNoServidor = { tokenPublico: LINK, codigo: "QR-0088" };
    await act(async () => { await motor.sincronizar(); });
    await esperarAte(() => !$("[data-ficha-qr-guardado]") && texto($("[data-ficha-ident]")).includes("QR-0088"), "subiu e o retrato trouxe o QR");
  });

  it("sem sinal, a etiqueta curta e o código que só o servidor conhece: o motivo, sem pergunta e sem fila", async () => {
    await abrirFicha(EDITAR, true);
    for (const [valor, erro] of [["1234", "Etiqueta curta demais. Use outra etiqueta."], ["QR-2277", MSG_QR_SEM_SINAL]]) {
      leitura.valor = valor;
      await clicar($("[data-ficha-colar-qr]")); await clicar($("[data-scanner-ler]"));
      await esperarAte(() => texto($('[data-ficha-colar-qr-erro][role="alert"]')) === erro, erro);
    }
    expect([perguntas.length, (await fila()).length, posts().length]).toEqual([0, 0, 0]);
    expect(texto($("[data-ficha-sem-qr]"))).toContain(ROTULO_SEM_QR);
  });

  it("o sinal cai depois de ler: não se perde, pergunta e vai para a fila", async () => {
    responder = true;
    await abrirFicha(EDITAR);
    await clicar($("[data-ficha-colar-qr]"));
    online = false;
    await clicar($("[data-scanner-ler]"));
    await esperarAte(() => !!$("[data-ficha-qr-guardado]"), "guardada");
    expect(await fila()).toHaveLength(1);
  });

  it("sinal fraco, sem resposta: passado o prazo, pergunta e guarda na fila em vez de girar sem fim", async () => {
    responder = true; pendurar = true;
    await abrirFicha(EDITAR);
    await clicar($("[data-ficha-colar-qr]")); await clicar($("[data-scanner-ler]"));
    await esperarAte(() => !!$("[data-ficha-qr-guardado]"), "guardada");
    expect(perguntas).toHaveLength(1);
  });

  it("etiqueta de outro equipamento: a mensagem do servidor, sem ligar nada", async () => {
    recusa = { status: 422, erro: "Este QR Code já está vinculado." };
    await abrirFicha(EDITAR);
    await clicar($("[data-ficha-colar-qr]"));
    await clicar($("[data-scanner-ler]"));
    await esperarAte(() => !!$("[data-ficha-colar-qr-erro]"), "recusa");
    expect(texto($('[data-ficha-colar-qr-erro][role="alert"]'))).toBe("Este QR Code já está vinculado.");
    expect(texto($("[data-ficha-sem-qr]"))).toBe(`${ROTULO_SEM_QR} ${ROTULO_COLAR_QR}`);
    expect($('[data-ficha-qr-grande="qr"]')).toBeNull();
  });

  it("equipamento com QR: nem 'Sem QR' nem o botão", async () => {
    qrNoServidor = { tokenPublico: "tok-1", codigo: "QR-1" };
    await abrirFicha(EDITAR);
    expect($("[data-ficha-sem-qr]")).toBeNull();
    expect($("[data-ficha-colar-qr]")).toBeNull();
  });

  it("módulo QR Codes desligado: a ficha não fala de QR", async () => {
    ajustar = (r) => ({ ...r, modulos: { equipamentos: true, qrcodes: false } });
    await abrirFicha(EDITAR);
    expect($("[data-ficha-sem-qr]")).toBeNull();
  });

  it("OS concluída (só leitura): 'Sem QR' sem o botão", async () => {
    ajustar = (r) => ({ ...r, execucao: { ...r.execucao, bloqueada: true, atividade: { ...r.execucao.atividade, status: "CONCLUIDA" } } });
    await abrirFicha(EDITAR);
    expect(texto($("[data-ficha-sem-qr]"))).toBe(ROTULO_SEM_QR);
    expect($("[data-ficha-colar-qr]")).toBeNull();
  });
});
