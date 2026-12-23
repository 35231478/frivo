// @vitest-environment happy-dom
/**
 * App de campo, leva 2 (PR B) — DESPESAS DE CAMPO na TELA, num DOM de verdade, com o banco do aparelho e o motor reais:
 *  - técnico: "Lançar despesa" no Meu dia e na OS (some com a permissão desligada); o lançamento só sai completo (com a
 *    foto do cupom; "Outros" pede descrição); sem sinal fica no aparelho e sobe sozinho; "Minhas despesas" com a
 *    situação, o motivo da recusa e o envio recusado;
 *  - escritório: Financeiro › Despesas de campo (aprovar do bolso com vencimento e categoria; pela empresa sem nada;
 *    recusar só com motivo; categorias; quem só vê não decide) e o card na OS (custo = só as aprovadas).
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MotorSync } from "@/lib/tecnico/offline/motor";
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";
import { SEM_OS, type DespesaTela } from "@/lib/tecnico/despesas";
import type { CartaoTela, RetratoAtividade } from "@/lib/tecnico/offline/tipos";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));
const FOTO = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==";
// A câmera do aparelho: o botão entrega a foto já pronta (a compressão tem teste próprio)
vi.mock("@/components/tecnico/captura", async () => {
  const { createElement: ce } = await import("react");
  return {
    BotaoDitar: () => null, // o Ditar (voz) tem o próprio teste: tecnico-ditado-ui
    BotaoFoto: ({ onFoto, rotulo }: { onFoto: (d: string) => void; rotulo?: string }) => ce("button", { type: "button", "data-foto-falsa": "", onClick: () => onFoto(FOTO) }, rotulo ?? "Tirar foto"),
    Miniatura: ({ src, onRemover }: { src: string; onRemover?: () => void }) => ce("div", { "data-miniatura": "" }, ce("img", { src }), onRemover && ce("button", { type: "button", "data-remover-foto": "", onClick: onRemover }, "x")),
  };
});

const MEIO_DIA = Date.parse("2026-11-12T15:00:00.000Z");
const HOJE = "2026-11-12";
let online = true;
let enviadas: any[] = [];
let servidor: DespesaTela[] = [];
let recusarNoServidor = false;
/** D7: as que o escritório já decidiu (a correção/exclusão é recusada) */
let decididas = new Set<string>();
const cartao = (): CartaoTela => ({
  atividadeId: "aA", osId: "osA", osNumero: "OS-1", titulo: "Preventiva", tipoOs: null, status: "EM_ANDAMENTO", prioridade: "NORMAL", dataAgendada: null, dia: HOJE, hora: "09:00",
  duracaoMin: 60, cliente: "Hospital", telefone: null, unidade: "Matriz", endereco: "Av. Paulista", rota: null, descricao: "Preventiva", equipamentos: 0, atendidos: 0, adicionais: 0, avisos: {},
} as CartaoTela);
const retrato = (): RetratoAtividade => ({
  cartao: cartao(),
  execucao: {
    atividade: { id: "aA", titulo: "Preventiva", status: "EM_ANDAMENTO", tipoOs: null }, os: { id: "osA", numero: "OS-1", status: "ABERTA", clienteId: "c1", unidadeId: "un1" },
    bloqueada: false, adicionais: [], avisos: {}, materiais: [], comentarios: [], equipamentos: [],
    conclusao: { ok: false, semEquipamento: true, pendencias: [], atendidos: 0, naoAtendidos: 0, mensagem: null, dispensa: null },
  },
  equipamentosUnidade: [], checklistsPorTipo: {}, cadastro: null, avisoCliente: null, geradoEm: new Date().toISOString(),
} as unknown as RetratoAtividade);
const json = (c: unknown, s = 200) => new Response(JSON.stringify(c), { status: s, headers: { "content-type": "application/json" } });
const fetchFalso = vi.fn(async (url: string, init?: RequestInit) => {
  if (!online) throw new TypeError("Failed to fetch");
  if (url === "/api/tecnico/meu-dia") return json({ tecnico: { id: "t1", nome: "João" }, dia: HOJE, atividades: [cartao()], anteriores: [] });
  if (url === "/api/tecnico/catalogo") return json({ produtos: [] });
  if (url === "/api/tecnico/despesas") return json({ despesas: servidor });
  if (url.startsWith("/api/tecnico/atividades/")) return json(retrato());
  if (url === "/api/tecnico/sync") {
    const corpo = JSON.parse(String(init!.body));
    enviadas.push(...corpo.operacoes);
    const resultados = corpo.operacoes.map((o: any) => {
      if (o.tipo === "despesa" && recusarNoServidor) return { id: o.id, ok: false, status: 422, erro: "A data não pode ser no futuro." };
      if ((o.tipo === "despesaEditar" || o.tipo === "despesaExcluir") && decididas.has(o.dados.clientId))
        return { id: o.id, ok: false, status: 409, erro: "O escritório já decidiu esta despesa: não dá mais para corrigir nem excluir." };
      if (o.tipo === "despesaEditar") servidor = servidor.map((d) => (d.clientId === o.dados.clientId ? { ...d, ...o.dados, foto: undefined, descricao: o.dados.descricao || null } as DespesaTela : d));
      if (o.tipo === "despesaExcluir") servidor = servidor.filter((d) => d.clientId !== o.dados.clientId);
      if (o.tipo === "despesa") servidor = [{ ...o.dados, id: `s-${o.dados.clientId}`, descricao: o.dados.descricao ?? null, osNumero: o.atividadeId === SEM_OS ? null : "OS-1", situacao: "PENDENTE", motivoRecusa: null, foto: undefined } as DespesaTela, ...servidor];
      return { id: o.id, ok: true, status: 201, dados: {} };
    });
    return json({ resultados });
  }
  return json({}, 404);
});

let root: Root; let caixa: HTMLDivElement; let banco: BancoTecnico; let motor: MotorSync;
beforeAll(async () => {
  await Promise.all([import("@/components/tecnico/contexto"), import("@/components/tecnico/meu-dia"), import("@/components/tecnico/execucao"), import("@/components/tecnico/despesas"),
    import("@/components/financeiro/despesas-campo-view"), import("@/components/os/despesas-campo-os")]);
}, 120_000);
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(MEIO_DIA);
  (globalThis as any).indexedDB = new IDBFactory();
  online = true; enviadas = []; servidor = []; recusarNoServidor = false; decididas = new Set();
  vi.stubGlobal("fetch", fetchFalso);
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => online });
  banco = await BancoTecnico.abrir("uT");
  motor = new MotorSync(banco, { fetch: fetchFalso as unknown as typeof fetch, online: () => online, agora: () => Date.now() });
  window.history.replaceState(null, "", "/tecnico");
  vi.spyOn(await import("@/components/ui/avisos"), "toast").mockImplementation(() => {});
});
afterEach(() => {
  if (root) act(() => root.unmount());
  caixa?.remove(); document.body.innerHTML = "";
  root = undefined as unknown as Root;
  banco.fechar(); vi.unstubAllGlobals(); vi.useRealTimers(); vi.restoreAllMocks();
});

const USUARIO = { id: "uT", nome: "João", email: "joao@clima.com", empresaNome: "Clima", podeGravar: true };
const esperar = async (n = 8) => { for (let i = 0; i < n; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
async function esperarAte(cond: () => boolean, msg = "condição") { for (let i = 0; i < 150; i++) { if (cond()) return; await esperar(1); } throw new Error(`não aconteceu: ${msg}`); }
const $ = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.body.querySelectorAll(sel)] as HTMLElement[];
const texto = (el: Element | null = document.body) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const digitar = async (el: HTMLTextAreaElement | HTMLInputElement | HTMLSelectElement | null, valor: string) => {
  expect(el).toBeTruthy();
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  await act(async () => { Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, valor); el!.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true })); });
  await esperar();
};
async function abrirApp(endereco = "/tecnico", config = CONFIG_APP_PADRAO) {
  const { ProvedorTecnico, useVista } = await import("@/components/tecnico/contexto");
  const { MeuDia } = await import("@/components/tecnico/meu-dia");
  const { VistaOs } = await import("@/components/tecnico/execucao");
  const { VistaDespesas } = await import("@/components/tecnico/despesas");
  function Vistas() {
    const v = useVista();
    if (!v) return null;
    if (v.ver === "os") return createElement(VistaOs, { key: v.a, atividadeId: v.a });
    if (v.ver === "despesas") return createElement(VistaDespesas);
    return createElement(MeuDia);
  }
  window.history.replaceState(null, "", endereco);
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(ProvedorTecnico, { usuario: USUARIO, config, motorPronto: motor, children: createElement(Vistas) })); });
  await esperarAte(() => !!$("[data-vista]") && !$("[data-carregando]") && !$(".animate-spin"), "tela");
  await esperar();
}
const fechar = () => { act(() => root.unmount()); caixa.remove(); document.body.innerHTML = ""; };
const salvar = () => $<HTMLButtonElement>("[data-salvar-despesa]")!;
/** Na OS, a despesa fica no menu "Mais ações" (⋯) do rodapé */
/** Nova tela inicial (direção A): no Meu dia, a despesa fora de OS fica na gaveta do "+" acima da barra de baixo */
const abrirMais = async () => {
  await esperarAte(() => !!$("[data-botao-mais]") || !!$("[data-gaveta-mais]"), "o +");
  if (!$("[data-gaveta-mais]")) await clicar($("[data-botao-mais]"));
};
const maisAcoes = async () => { if ($("[data-mais-acoes]") && !$("[data-menu-os]")) await clicar($("[data-mais-acoes]")); };

describe("técnico: lançar despesa", () => {
  it("o botão está no Meu dia (sem OS) e na OS (desta OS); com a permissão desligada, some dos dois e de Minhas despesas", async () => {
    await abrirApp();
    await abrirMais();
    expect(texto($(`[data-lancar-despesa="${SEM_OS}"]`))).toContain("Lançar despesa");
    fechar();
    await abrirApp("/tecnico?ver=os&a=aA");
    await maisAcoes();
    expect(texto($('[data-lancar-despesa="aA"]'))).toBe("Lançar despesa desta OS");
    fechar();
    const desligada = { ...CONFIG_APP_PADRAO, lancarDespesas: false };
    await abrirApp("/tecnico", desligada);
    await abrirMais(); // o "+" fica pelo "Escanear etiqueta"
    expect($("[data-lancar-despesa]")).toBeNull();
    fechar();
    await abrirApp("/tecnico?ver=os&a=aA", desligada);
    await maisAcoes();
    expect($("[data-lancar-despesa]")).toBeNull();
    fechar();
    await abrirApp("/tecnico?ver=despesas", desligada);
    expect($("[data-lancar-despesa]")).toBeNull();
  });

  it("só lança completo: categoria, valor > 0, como pagou e a FOTO do cupom; 'Outros' pede descrição", async () => {
    await abrirApp();
    await abrirMais();
    await clicar($(`[data-lancar-despesa="${SEM_OS}"]`));
    expect($$("[data-modal-despesa] [data-categoria]").map(texto)).toEqual(["Combustível", "Pedágio", "Estacionamento", "Alimentação", "Hospedagem", "Material comprado em campo", "Outros"]);
    expect(salvar().disabled).toBe(true);
    await clicar($('[data-categoria="COMBUSTIVEL"]'));
    // ERRO NO CAMPO: enquanto digita pela 1ª vez não acusa; saiu do campo, o erro aparece no campo (borda +
    // mensagem logo abaixo, aria-invalid) e some assim que o valor fica certo
    const campoValor = () => $("[data-valor-despesa-campo]") as HTMLInputElement;
    await digitar(campoValor(), "0");
    expect(campoValor().getAttribute("aria-invalid")).toBeNull();
    await act(async () => { campoValor().dispatchEvent(new FocusEvent("focusout", { bubbles: true })); });
    expect(campoValor().getAttribute("aria-invalid")).toBe("true");
    expect(document.getElementById(campoValor().getAttribute("aria-describedby")!)!.textContent).toBe("Informe um valor maior que zero.");
    await digitar(campoValor(), "187,40");
    expect(campoValor().getAttribute("aria-invalid")).toBeNull();
    await clicar($('[data-modal-despesa] [data-pagamento="PROPRIO"]'));
    expect(salvar().disabled).toBe(true); // falta a foto
    await clicar($("[data-foto-falsa]"));
    expect(salvar().disabled).toBe(false);
    await clicar($('[data-categoria="OUTROS"]'));
    expect(salvar().disabled).toBe(true);
    await digitar($("[data-descricao-despesa]"), "Chaveiro");
    expect(salvar().disabled).toBe(false);
    await clicar($("[data-remover-foto]"));
    expect(salvar().disabled).toBe(true);
  });

  it("sem sinal: grava no aparelho (fila, sem OS) e aparece em Minhas despesas como 'No aparelho'; com sinal sobe e vira 'Aguardando aprovação'", async () => {
    await abrirApp();
    online = false;
    await abrirMais();
    await clicar($(`[data-lancar-despesa="${SEM_OS}"]`));
    await clicar($('[data-categoria="PEDAGIO"]'));
    await digitar($("[data-valor-despesa-campo]"), "12,50");
    // As três escolhas do app (decisão do dono do produto): dinheiro da empresa, cartão da empresa, meu dinheiro
    expect($$('[data-modal-despesa] [data-forma-pagamento]').map((b) => b.getAttribute("data-forma-pagamento"))).toEqual(["EMPRESA_DINHEIRO", "EMPRESA_CARTAO", "PROPRIO"]);
    expect(texto($('[data-forma-pagamento="EMPRESA_CARTAO"]'))).toBe("Paguei com cartão da empresaEntra na fatura do cartão.");
    await clicar($('[data-modal-despesa] [data-forma-pagamento="EMPRESA_CARTAO"]'));
    await clicar($("[data-foto-falsa]"));
    await clicar(salvar());
    expect($("[data-modal-despesa]")).toBeNull();
    const fila = (await banco.fila()).filter((o) => o.tipo === "despesa");
    expect(fila).toHaveLength(1);
    expect(fila[0].atividadeId).toBe(SEM_OS);
    expect((fila[0] as any).dados).toEqual({ clientId: expect.any(String), categoria: "PEDAGIO", valor: 12.5, data: HOJE, pagamento: "EMPRESA", meio: "CARTAO", foto: FOTO });
    fechar();
    await abrirApp("/tecnico?ver=despesas");
    await esperarAte(() => !!$("[data-despesa][data-pendente]"), "no aparelho");
    expect(texto($("[data-despesa][data-pendente] [data-situacao-despesa]"))).toBe("No aparelho");
    expect(texto($("[data-despesa] [data-valor-despesa]"))).toBe("R$ 12,50");
    online = true;
    await act(async () => { await motor.sincronizar(true); });
    await esperarAte(() => !$("[data-despesa][data-pendente]") && !!$("[data-despesa]"), "subiu");
    expect(enviadas.filter((o) => o.tipo === "despesa")).toHaveLength(1);
    expect($$("[data-despesa]")).toHaveLength(1);
    expect(texto($("[data-situacao-despesa]"))).toBe("Aguardando aprovação");
    expect((await banco.fila()).filter((o) => o.tipo === "despesa")).toHaveLength(0); // a fila se limpa depois da lista nova
  });

  it("da OS: a fila leva a atividade (a despesa fica ligada à OS)", async () => {
    await abrirApp("/tecnico?ver=os&a=aA");
    online = false;
    await maisAcoes();
    await clicar($('[data-lancar-despesa="aA"]'));
    expect(texto($("[role=dialog] h2, [data-modal-despesa]")?.closest("[role=dialog]") ?? document.body)).toContain("Despesa · OS-1");
    await clicar($('[data-categoria="ESTACIONAMENTO"]'));
    await digitar($("[data-valor-despesa-campo]"), "18");
    await clicar($('[data-modal-despesa] [data-pagamento="EMPRESA"]'));
    await clicar($("[data-foto-falsa]"));
    await clicar(salvar());
    const [op] = (await banco.fila()).filter((o) => o.tipo === "despesa");
    expect([op.atividadeId, (op as any).dados.categoria]).toEqual(["aA", "ESTACIONAMENTO"]);
  });

  it("Minhas despesas: situação, OS, como pagou, motivo da recusa; o envio recusado pelo servidor aparece como 'Não enviada' com o motivo", async () => {
    servidor = [
      { id: "1", clientId: "a", categoria: "COMBUSTIVEL", valor: 187.4, data: "2026-11-10", pagamento: "PROPRIO", descricao: "Van", osNumero: null, situacao: "REEMBOLSADA", motivoRecusa: null },
      { id: "2", clientId: "b", categoria: "HOSPEDAGEM", valor: 220, data: "2026-11-09", pagamento: "PROPRIO", descricao: null, osNumero: "OS-7", situacao: "RECUSADA", motivoRecusa: "Cupom ilegível." },
    ];
    recusarNoServidor = true;
    await abrirApp("/tecnico?ver=despesas");
    await esperarAte(() => $$("[data-despesa]").length === 2, "lista");
    expect($$("[data-situacao-despesa]").map(texto)).toEqual(["Reembolsada", "Recusada"]);
    // PR D: os dados lado a lado, cada um no seu espaço (sem "·")
    expect(Array.from($("[data-despesa='REEMBOLSADA'] [data-meta-despesa]")!.children).map(texto)).toEqual(["10/11/2026", "Do meu bolso", "Van"]);
    expect(texto($("[data-despesa='REEMBOLSADA'] [data-meta-despesa]"))).not.toContain("·");
    // uma caixa, uma linha por despesa; o estado em ponto e texto (cor só para estado, sem pílula)
    expect($$("[data-lista-despesas] > [data-despesa]")).toHaveLength(2);
    for (const s of $$("[data-situacao-despesa]")) {
      expect(s.className).not.toMatch(/rounded-full|\bbg-/);
      expect(s.querySelector("[data-ponto-estado]")).toBeTruthy();
    }
    expect($("[data-situacao-despesa='REEMBOLSADA']")!.className).toContain("text-success-700");
    expect($("[data-situacao-despesa='RECUSADA']")!.className).toContain("text-atrasado-texto");
    expect(texto($("[data-motivo-recusa]"))).toBe("Motivo: Cupom ilegível.");
    await clicar($("[data-vista=despesas] > [data-lancar-despesa]"));
    await clicar($('[data-categoria="ALIMENTACAO"]'));
    await digitar($("[data-valor-despesa-campo]"), "35");
    await clicar($('[data-modal-despesa] [data-pagamento="PROPRIO"]'));
    await clicar($("[data-foto-falsa]"));
    await clicar(salvar());
    await act(async () => { await motor.sincronizar(true); });
    await esperarAte(() => !!$("[data-erro-envio]"), "não enviada");
    expect(texto($("[data-situacao-despesa='NAO_ENVIADA']"))).toBe("Não enviada");
    expect(texto($("[data-erro-envio]"))).toBe("A data não pode ser no futuro.");
  });

  it("sem colaborador ligado: o aviso no lugar do botão", async () => {
    vi.stubGlobal("fetch", vi.fn(async (u: string, i?: RequestInit) => (u === "/api/tecnico/despesas" ? json({ despesas: [], aviso: "Seu usuário não está ligado a um colaborador. Fale com o escritório." }) : fetchFalso(u, i))));
    motor = new MotorSync(banco, { fetch: globalThis.fetch as unknown as typeof fetch, online: () => online, agora: () => Date.now() });
    await abrirApp("/tecnico?ver=despesas");
    await esperarAte(() => !!$("[data-aviso-despesas]"), "aviso");
    expect($("[data-vista=despesas] > [data-lancar-despesa]")).toBeNull();
  });
});

/* ───────── escritório ───────── */

const D = (x: Record<string, unknown>) => ({
  id: "d1", colaborador: "João Silva", categoria: "COMBUSTIVEL", categoriaNome: "Combustível", valor: 187.4, data: "2026-11-10", pagamento: "PROPRIO", descricao: "Van",
  os: null, status: "PENDENTE", motivoRecusa: null, decididoPor: null, decididoEm: null, contaPagar: null, criadoEm: "2026-11-10T12:00:00.000Z", ...x,
});
let pedidos: { url: string; metodo: string; corpo: any }[] = [];
let lista: any[] = [];
let qtdExcluidas = 0;
/** Os números dos cards (FIN-90), como a rota devolve: por situação, mais o reembolso das a aprovar pagas do bolso */
function situacoesDe(l: any[]) {
  const s = (f: (d: any) => boolean) => ({ q: l.filter(f).length, v: l.filter(f).reduce((a, d) => a + d.valor, 0) });
  return {
    PENDENTE: s((d) => d.status === "PENDENTE"), APROVADA: s((d) => d.status === "APROVADA"), RECUSADA: s((d) => d.status === "RECUSADA"), TODAS: s(() => true),
    aReembolsar: l.filter((d) => d.status === "PENDENTE" && d.pagamento === "PROPRIO").reduce((a, d) => a + d.valor, 0),
  };
}
/** FIN-91: Política e Categorias ficam no ⋮ do cabeçalho */
async function abrirMenuDespesas() { await clicar($("[data-menu-despesas]")); }
const CATS = { mapa: {}, ativas: [{ id: "cfC", nome: "Combustível" }, { id: "cfV", nome: "Veículos" }], efetivas: { COMBUSTIVEL: "cfC", PEDAGIO: null, ESTACIONAMENTO: null, ALIMENTACAO: null, HOSPEDAGEM: null, MATERIAL: null, OUTROS: null } };
async function montarEscritorio(podeDecidir = true) {
  pedidos = [];
  vi.stubGlobal("fetch", vi.fn(async (u: string, init?: RequestInit) => {
    pedidos.push({ url: u, metodo: init?.method ?? "GET", corpo: init?.body ? JSON.parse(String(init.body)) : null });
    if (u === "/api/despesas-campo/categorias" && !init?.method) return json(CATS);
    if (u.startsWith("/api/despesas-campo?")) return json({ despesas: lista, total: lista.length, situacoes: situacoesDe(lista), qtdExcluidas });
    if (u.endsWith("/aprovar")) return json({ contaPagarId: "cp1" });
    // REEMBOLSO: o modal de aprovação pede a prévia (o dia sai da regra "Quando reembolsar"; aqui, "Na aprovação")
    // Decisão de 12/12: a paga pela empresa pede a conta ou o cartão que pagou (a prévia traz as contas e a sugerida)
    if (u.endsWith("/d2/previa")) return json({ empresa: { dia: "2026-11-12", meio: null, contas: [{ id: "cbX", nome: "Caixa", tipo: "CAIXINHA" }], sugerida: "cbX", centros: [], centroPadrao: null } });
    if (u.endsWith("/previa")) return json({ quando: "NA_APROVACAO", dia: "2026-11-12", agrupa: false, destino: "PIX · CPF ***.***.**9-09 · João Silva", semDadosPagamento: false, grupo: null });
    return json({ ok: true });
  }));
  const { DespesasCampoView } = await import("@/components/financeiro/despesas-campo-view");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(DespesasCampoView, { podeDecidir })); });
  await esperarAte(() => !$(".animate-spin"), "lista");
  await esperar();
}

describe("escritório: Financeiro › Despesas de campo", () => {
  // REEMBOLSO: o vencimento saiu do modal (vem da regra da empresa e aparece na prévia); a categoria segue indo
  it("lista as pendentes com o resumo; a do bolso mostra a prévia do reembolso e manda a categoria; a da empresa manda a conta que pagou", async () => {
    lista = [D({}), D({ id: "d2", categoria: "ESTACIONAMENTO", categoriaNome: "Estacionamento", valor: 18, pagamento: "EMPRESA", descricao: null, os: { id: "osA", numero: "OS-1" } })];
    await montarEscritorio();
    expect(pedidos[0].url).toBe("/api/despesas-campo?status=PENDENTE");
    // FIN-90: o resumo das a aprovar é o card da situação
    const card = $('[data-card="PENDENTE"]')!;
    expect(card.getAttribute("aria-pressed")).toBe("true");
    expect(texto(card.querySelector("[data-card-valor]"))).toBe("R$ 205,40");
    expect(texto(card.querySelector("[data-card-qtd]"))).toBe("2 despesas · R$ 187,40 de reembolso");
    expect(texto($("[data-despesa-campo=d1]"))).toContain("Do bolso do colaborador");
    expect(texto($("[data-despesa-campo=d2]"))).toContain("Pago pela empresa · OS-1");
    await clicar($("[data-despesa-campo=d1] [data-aprovar]"));
    await esperarAte(() => texto($("[data-previa-reembolso]")).includes("12/11/2026"), "prévia");
    expect(texto($("[data-previa-reembolso]"))).toContain("Na aprovação: reembolso em 12/11/2026");
    expect(texto($("[data-previa-destino]"))).toBe("PIX · CPF ***.***.**9-09 · João Silva");
    expect(($("[data-categoria-financeira]") as HTMLSelectElement).value).toBe("cfC");
    await digitar($("[data-categoria-financeira]"), "cfV");
    await clicar($("[data-confirmar-aprovar]"));
    expect(pedidos.find((p) => p.metodo === "POST")).toEqual({ url: "/api/despesas-campo/d1/aprovar", metodo: "POST", corpo: { categoriaId: "cfV" } });
    await clicar($("[data-despesa-campo=d2] [data-aprovar]"));
    await esperarAte(() => !!$("[data-conta-que-pagou]"), "contas");
    expect($("[data-previa-reembolso]")).toBeNull();
    expect(($("[data-conta-que-pagou]") as HTMLSelectElement).value).toBe("cbX");
    await clicar($("[data-confirmar-aprovar]"));
    expect(pedidos.filter((p) => p.metodo === "POST")[1]).toEqual({ url: "/api/despesas-campo/d2/aprovar", metodo: "POST", corpo: { contaBancariaId: "cbX", centroCustoId: null } });
  });

  it("recusar só com motivo (3+ letras), enviado sem espaços nas pontas", async () => {
    lista = [D({})];
    await montarEscritorio();
    await clicar($("[data-recusar]"));
    const ok = () => $<HTMLButtonElement>("[data-confirmar-recusar]")!.disabled;
    expect(ok()).toBe(true);
    await digitar($("[data-motivo-recusa-campo]"), "  ab ");
    expect(ok()).toBe(true);
    await digitar($("[data-motivo-recusa-campo]"), "  Cupom ilegível.  ");
    expect(ok()).toBe(false);
    await clicar($("[data-confirmar-recusar]"));
    expect(pedidos.find((p) => p.metodo === "POST")).toEqual({ url: "/api/despesas-campo/d1/recusar", metodo: "POST", corpo: { motivo: "Cupom ilegível." } });
  });

  it("categorias: mostra a efetiva de cada uma; salvar manda só as escolhidas", async () => {
    lista = [];
    await montarEscritorio();
    expect(texto($("[data-vazio]"))).toBe("Nenhuma despesa esperando aprovação.");
    await abrirMenuDespesas();
    expect(document.querySelector('[data-item="politica"]')!.getAttribute("href")).toBe("/configuracoes?aba=financeiras&secao=despesas-reembolso");
    await clicar(document.querySelector('[data-item="categorias"]'));
    expect(($('[data-mapa="COMBUSTIVEL"]') as HTMLSelectElement).value).toBe("cfC");
    expect(($('[data-mapa="PEDAGIO"]') as HTMLSelectElement).value).toBe("");
    await digitar($('[data-mapa="ALIMENTACAO"]'), "cfV");
    await clicar($("[data-salvar-mapa]"));
    expect(pedidos.find((p) => p.metodo === "PUT")).toEqual({ url: "/api/despesas-campo/categorias", metodo: "PUT", corpo: { mapa: { COMBUSTIVEL: "cfC", ALIMENTACAO: "cfV" } } });
  });

  it("quem só vê o Financeiro: vê a lista, o cupom e o filtro, sem aprovar, recusar nem categorias; a decidida mostra a conta de reembolso", async () => {
    lista = [D({ status: "APROVADA", decididoPor: "Ana", decididoEm: "2026-11-11T13:00:00.000Z", contaPagar: { id: "cp1", numero: "CP-12", status: "PENDENTE" } }), D({ id: "d2" })];
    await montarEscritorio(false);
    expect($("[data-despesa-campo=d2]")).not.toBeNull(); // pendente na lista, mas sem os botões
    expect($("[data-aprovar]")).toBeNull();
    expect($("[data-recusar]")).toBeNull();
    // VF-20: o menu aparece só com o Exportar (sem política nem categorias)
    await abrirMenuDespesas();
    expect($('[data-item="exportar"]')!.getAttribute("href")).toBe("/api/despesas-campo/exportar?status=PENDENTE");
    expect($('[data-item="politica"]')).toBeNull();
    expect($('[data-item="categorias"]')).toBeNull();
    expect($("[data-ver-cupom]")).not.toBeNull();
    expect(texto($("[data-conta-reembolso]"))).toBe("Reembolso: CP-12");
    expect($("[data-conta-reembolso]")!.getAttribute("href")).toBe("/financeiro/contas-pagar/cp1");
    await clicar($('[data-card="RECUSADA"]'));
    expect(pedidos.at(-1)!.url).toBe("/api/despesas-campo?status=RECUSADA");
  });
});

describe("escritório: as despesas na OS", () => {
  async function montarOs(l: any[]) {
    vi.stubGlobal("fetch", vi.fn(async () => json({ despesas: l })));
    const { DespesasCampoOs } = await import("@/components/os/despesas-campo-os");
    caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    await act(async () => { root.render(createElement(DespesasCampoOs, { osId: "osA" })); });
    await esperar();
  }
  it("o custo da OS soma só as aprovadas; sem despesas, o vazio do Field (o botão desabilitado com o motivo)", async () => {
    await montarOs([D({ status: "APROVADA", valor: 18 }), D({ id: "d2", status: "PENDENTE", valor: 100 }), D({ id: "d3", status: "RECUSADA", valor: 50 }), D({ id: "d4", status: "APROVADA", valor: 0.4 })]);
    expect(texto($("[data-custo-despesas]"))).toBe("R$ 18,40");
    expect($$("[data-despesa-os]")).toHaveLength(4);
    fechar();
    await montarOs([]);
    expect($("[data-secao-despesas-campo]")).toBeNull();
    expect(texto($("[data-despesas-vazio]"))).toContain("Nenhuma despesa adicionada.");
    const botao = $<HTMLButtonElement>("[data-adicionar-despesa]")!;
    expect(botao.disabled).toBe(true);
    // Sem a permissão de editar a OS (a montagem acima não passa): desabilitado, com o motivo. O lançamento pelo
    // escritório está em os-despesa-escritorio-ui.test.ts
    expect(botao.getAttribute("aria-label")).toMatch(/permissão de editar ordens de serviço/);
  });
});

/* ───────── D7 (App pronto pra janeiro 2): corrigir e excluir antes da decisão ───────── */

describe("D7: técnico corrige ou exclui a despesa que o escritório não decidiu", () => {
  const S = (x: Record<string, unknown>): DespesaTela => ({ id: "1", clientId: "a", categoria: "COMBUSTIVEL", valor: 187.4, data: "2026-11-10", pagamento: "PROPRIO", descricao: "Van", osNumero: null, situacao: "PENDENTE", motivoRecusa: null, ...x } as DespesaTela);

  it("os botões só na que aguarda aprovação (alvos de 44 px); a decidida não tem", async () => {
    servidor = [S({}), S({ id: "2", clientId: "b", situacao: "APROVADA" }), S({ id: "3", clientId: "c", situacao: "RECUSADA", motivoRecusa: "Ilegível" }), S({ id: "4", clientId: "d", situacao: "REEMBOLSADA" })];
    await abrirApp("/tecnico?ver=despesas");
    await esperarAte(() => $$("[data-despesa]").length === 4, "lista");
    expect($$("[data-corrigir-despesa]").map((b) => b.getAttribute("data-corrigir-despesa"))).toEqual(["a"]);
    expect($$("[data-excluir-despesa]").map((b) => b.getAttribute("data-excluir-despesa"))).toEqual(["a"]);
    expect([...$$("[data-corrigir-despesa]"), ...$$("[data-excluir-despesa]")].every((b) => b.className.includes("min-h-[44px]"))).toBe(true);
  });

  it("corrigir sem sinal: a tela vem preenchida (a foto já enviada vale); a lista mostra o novo e 'Correção no aparelho'; com sinal sobe", async () => {
    servidor = [S({})];
    await abrirApp("/tecnico?ver=despesas");
    await esperarAte(() => !!$("[data-corrigir-despesa]"), "lista");
    online = false;
    await clicar($("[data-corrigir-despesa=a]"));
    expect(texto(document.querySelector("[role=dialog]"))).toContain("Corrigir despesa");
    expect($<HTMLInputElement>("[data-valor-despesa-campo]")!.value).toBe("187,40");
    expect($('[data-categoria="COMBUSTIVEL"]')!.getAttribute("aria-checked")).toBe("true");
    expect($('[data-modal-despesa] [data-pagamento="PROPRIO"]')!.getAttribute("aria-checked")).toBe("true");
    expect($<HTMLInputElement>("[data-descricao-despesa]")!.value).toBe("Van");
    // g4-21: a foto já enviada aparece (a rota do cupom) com "Trocar foto"; sem a frase
    expect($<HTMLImageElement>("[data-foto-ja-enviada] [data-cupom-enviado]")!.getAttribute("src")).toBe("/api/tecnico/despesas/1/foto");
    expect(texto($("[data-foto-ja-enviada]"))).toBe("Trocar foto");
    // g4-22: sem nada alterado, "Salvar correção" fica apagado
    expect(salvar().disabled).toBe(true);
    expect(texto(salvar())).toBe("Salvar correção");
    await digitar($("[data-valor-despesa-campo]"), "178,90");
    expect(salvar().disabled).toBe(false);
    await clicar(salvar());
    const [op] = (await banco.fila()).filter((o) => o.tipo === "despesaEditar");
    expect([op.atividadeId, (op as any).dados]).toEqual([SEM_OS, { clientId: "a", categoria: "COMBUSTIVEL", valor: 178.9, data: "2026-11-10", pagamento: "PROPRIO", descricao: "Van" }]);
    await esperarAte(() => texto($("[data-despesa] [data-valor-despesa]")) === "R$ 178,90", "mostra o corrigido");
    expect($("[data-correcao-no-aparelho]")).not.toBeNull();
    online = true;
    await act(async () => { await motor.sincronizar(true); });
    await esperarAte(() => !$("[data-correcao-no-aparelho]") && texto($("[data-despesa] [data-valor-despesa]")) === "R$ 178,90", "subiu (a lista do servidor já com o corrigido)");
    expect(enviadas.map((o) => o.tipo)).toEqual(["despesaEditar"]);
  });

  it("excluir pede confirmação e some na hora (também sem sinal); a fila manda a exclusão", async () => {
    const avisos = await import("@/components/ui/avisos");
    const conf = vi.spyOn(avisos, "confirmar").mockResolvedValue(true);
    servidor = [S({}), S({ id: "2", clientId: "b", valor: 12.5, categoria: "PEDAGIO" })];
    await abrirApp("/tecnico?ver=despesas");
    await esperarAte(() => $$("[data-despesa]").length === 2, "lista");
    online = false;
    await clicar($("[data-excluir-despesa=b]"));
    expect(conf).toHaveBeenCalledTimes(1);
    // g4-24: a pergunta em frase, sem "·"
    expect(conf.mock.calls[0][0]).toMatchObject({ perigo: true, confirmarTexto: "Excluir" });
    expect((conf.mock.calls[0][0] as any).titulo.replace(/\s/g, " ")).toBe("Excluir a despesa de R$ 12,50 (Pedágio)?");
    expect((conf.mock.calls[0][0] as any).mensagem).toBe("Do dia 10/11/2026. A despesa sai da lista e da aprovação do escritório.");
    await esperarAte(() => $$("[data-despesa]").length === 1, "sumiu");
    expect((await banco.fila()).map((o) => [o.tipo, (o as any).dados.clientId])).toEqual([["despesaExcluir", "b"]]);
    online = true;
    await act(async () => { await motor.sincronizar(true); });
    expect(servidor.map((d) => d.clientId)).toEqual(["a"]);
    // não confirmou: nada acontece
    conf.mockResolvedValue(false);
    await clicar($("[data-excluir-despesa=a]"));
    expect((await banco.fila()).filter((o) => o.tipo === "despesaExcluir" && o.estado === "pendente")).toHaveLength(0);
  });

  it("a ainda no aparelho (não enviada): a correção vai na MESMA fila, atrás do lançamento (a da OS, pela atividade)", async () => {
    await abrirApp("/tecnico?ver=os&a=aA");
    online = false;
    await maisAcoes();
    await clicar($('[data-lancar-despesa="aA"]'));
    await clicar($('[data-categoria="ESTACIONAMENTO"]'));
    await digitar($("[data-valor-despesa-campo]"), "18");
    await clicar($('[data-modal-despesa] [data-pagamento="EMPRESA"]'));
    await clicar($("[data-foto-falsa]"));
    await clicar(salvar());
    fechar();
    await abrirApp("/tecnico?ver=despesas");
    await esperarAte(() => !!$("[data-corrigir-despesa]"), "no aparelho");
    await clicar($("[data-corrigir-despesa]"));
    expect($("[data-foto-ja-enviada] [data-miniatura]")).not.toBeNull(); // a foto ainda é a do aparelho
    expect(texto($("[data-foto-ja-enviada]"))).toBe("Trocar foto"); // g4-21: a miniatura e o "Trocar foto", sem a frase
    expect($("[data-foto-ja-enviada] [data-cupom-enviado]")).toBeNull();
    await digitar($("[data-valor-despesa-campo]"), "20");
    await clicar(salvar());
    const fila = await banco.fila();
    expect(fila.map((o) => [o.tipo, o.atividadeId])).toEqual([["despesa", "aA"], ["despesaEditar", "aA"]]);
    await esperarAte(() => texto($("[data-despesa] [data-valor-despesa]")) === "R$ 20,00", "mostra o corrigido");
  });

  it("o escritório decidiu antes de a correção subir: a linha diz por quê e os botões somem", async () => {
    servidor = [S({})];
    await abrirApp("/tecnico?ver=despesas");
    await esperarAte(() => !!$("[data-corrigir-despesa]"), "lista");
    online = false;
    await clicar($("[data-corrigir-despesa=a]"));
    await digitar($("[data-valor-despesa-campo]"), "100");
    await clicar(salvar());
    decididas.add("a");
    online = true;
    await act(async () => { await motor.sincronizar(true); });
    await esperarAte(() => !!$("[data-erro-correcao]"), "recusada");
    expect(texto($("[data-erro-correcao]"))).toBe("Correção não enviada: O escritório já decidiu esta despesa: não dá mais para corrigir nem excluir.");
    expect(texto($("[data-despesa] [data-valor-despesa]"))).toBe("R$ 187,40"); // a correção não entrou
    expect($("[data-corrigir-despesa]")).toBeNull();
  });
});

describe("D7: o escritório vê a trilha", () => {
  it("a despesa corrigida mostra o que mudou; a aba 'Excluídas pelo colaborador' mostra o que ela era", async () => {
    lista = [D({ correcoes: [{ em: "2026-11-12T14:00:00.000Z", detalhes: "Valor: R$ 187,40 → R$ 178,90" }] })];
    qtdExcluidas = 1;
    await montarEscritorio();
    qtdExcluidas = 0;
    // REEMBOLSO: a trilha D7 foi para a gaveta "Detalhes" (junto da foto grande e do contexto), fora do cartão
    expect($("[data-despesa-campo=d1] [data-correcoes]")).toBeNull();
    expect(texto($("[data-despesa-campo=d1] [data-corrigida]"))).toBe("Corrigida pelo colaborador"); // o selo avisa na lista
    await clicar($("[data-despesa-campo=d1] [data-ver-detalhes]"));
    expect(texto($("[data-correcoes]"))).toContain("Corrigida pelo colaborador");
    expect(texto($("[data-correcoes]"))).toContain("Valor: R$ 187,40 → R$ 178,90");
    await clicar($('[aria-label="Fechar"]'));
    vi.stubGlobal("fetch", vi.fn(async (u: string) => (u.includes("status=EXCLUIDAS")
      ? json({ despesas: [], excluidas: [{ id: "dx", colaborador: "João Silva", em: "2026-11-12T13:00:00.000Z", detalhes: "Pedágio · R$ 12,50 · 10/11/2026 · Cartão ou dinheiro da empresa" }] })
      : json(u.includes("categorias") ? CATS : { despesas: lista }))));
    // FIN-90: "Excluídas" é o filtro rápido ao lado de "Mais filtros", com a quantidade (as do app e as do escritório)
    expect(texto($('[data-filtro-rapido="situacao"]'))).toBe("Excluídas1");
    await clicar($('[data-filtro-rapido="situacao"]'));
    await esperarAte(() => !!$("[data-despesa-excluida]"), "excluídas");
    expect(texto($("[data-despesa-excluida=dx]"))).toContain("Pedágio · R$ 12,50 · 10/11/2026");
    expect(texto($("[data-despesa-excluida=dx]"))).toContain("Excluída pelo colaborador no app em");
    expect($("[data-aprovar]")).toBeNull();
  });
});

/* ───────── auditoria 05/12 (pontas soltas do app): despesas ───────── */

describe("auditoria 05/12 — despesas sem beco", () => {
  const S = (x: Record<string, unknown>): DespesaTela => ({ id: "1", clientId: "a", categoria: "COMBUSTIVEL", valor: 187.4, data: "2026-11-10", pagamento: "PROPRIO", descricao: "Van", osNumero: null, situacao: "PENDENTE", motivoRecusa: null, ...x } as DespesaTela);

  it("A4: a linha 'Não enviada' leva para a Sincronização (onde se tenta de novo ou descarta); a que aguarda não", async () => {
    servidor = [S({})];
    recusarNoServidor = true;
    await abrirApp("/tecnico?ver=despesas");
    await esperarAte(() => !!$("[data-corrigir-despesa=a]"), "lista");
    await clicar($("[data-vista=despesas] > [data-lancar-despesa]"));
    await clicar($('[data-categoria="ALIMENTACAO"]'));
    await digitar($("[data-valor-despesa-campo]"), "35");
    await clicar($('[data-modal-despesa] [data-pagamento="PROPRIO"]'));
    await clicar($("[data-foto-falsa]"));
    await clicar(salvar());
    await act(async () => { await motor.sincronizar(true); });
    await esperarAte(() => !!$("[data-erro-envio]"), "não enviada");
    expect($$("[data-resolver-sync]")).toHaveLength(1);
    const botao = $("[data-erro-envio]")!.closest("[data-despesa]")!.querySelector("[data-resolver-sync]");
    expect(texto(botao)).toBe("Resolver na sincronização");
    await clicar(botao);
    expect(window.location.search).toBe("?ver=perfil&sec=sincronizacao");
  });

  it("A4: a correção recusada também tem o caminho", async () => {
    servidor = [S({})];
    await abrirApp("/tecnico?ver=despesas");
    await esperarAte(() => !!$("[data-corrigir-despesa=a]"), "lista");
    online = false;
    await clicar($("[data-corrigir-despesa=a]"));
    await digitar($("[data-valor-despesa-campo]"), "100");
    await clicar(salvar());
    decididas.add("a");
    online = true;
    await act(async () => { await motor.sincronizar(true); });
    await esperarAte(() => !!$("[data-erro-correcao]"), "recusada");
    expect($("[data-resolver-sync=a]")).toBeTruthy();
  });

  it("A5: com 'exige OS' e sem OS, o lançamento mostra só o aviso e o caminho (nada de preencher à toa); da OS, o formulário", async () => {
    const config = { ...CONFIG_APP_PADRAO, politicaDespesas: { ...CONFIG_APP_PADRAO.politicaDespesas, exigeOs: true } };
    await abrirApp("/tecnico", config);
    // g4-16: o atalho fora de OS levava a um aviso sem saída ("Entendi"): com "exige OS" ele não aparece
    await abrirMais();
    expect($(`[data-gaveta-mais] [data-lancar-despesa="${SEM_OS}"]`)).toBeNull();
    fechar();
    // Minhas despesas: sem "Lançar despesa"; diz onde lançar e abre a OS do dia (a em andamento, da lista guardada)
    await abrirApp("/tecnico?ver=despesas", config);
    await esperarAte(() => !!$("[data-abrir-os-despesa]"), "atalho para a OS");
    expect($("[data-lancar-despesa]")).toBeNull();
    expect(texto($("[data-lance-pela-os] p"))).toBe("Lance a despesa pela OS.");
    expect(texto($("[data-abrir-os-despesa]"))).toBe("Abrir a OS-1");
    await clicar($("[data-abrir-os-despesa]"));
    expect(new URLSearchParams(window.location.search).get("a")).toBe("aA");
    fechar();
    await abrirApp("/tecnico?ver=os&a=aA", config);
    await maisAcoes();
    await clicar($('[data-lancar-despesa="aA"]'));
    expect($("[data-so-exige-os]")).toBeNull();
    expect($("[data-categoria]")).toBeTruthy();
  });

  it("A6: sem espaço no aparelho, lançar e excluir avisam (a mesma mensagem da OS) e nada finge que gravou", async () => {
    const avisos = await import("@/components/ui/avisos");
    const { MSG_SEM_ESPACO } = await import("@/lib/tecnico/offline/armazenamento");
    vi.spyOn(avisos, "confirmar").mockResolvedValue(true);
    servidor = [S({})];
    await abrirApp("/tecnico?ver=despesas");
    await esperarAte(() => !!$("[data-excluir-despesa=a]"), "lista");
    vi.spyOn(motor, "registrar").mockRejectedValue(new DOMException("cheio", "QuotaExceededError"));
    await clicar($("[data-vista=despesas] > [data-lancar-despesa]"));
    await clicar($('[data-categoria="ALIMENTACAO"]'));
    await digitar($("[data-valor-despesa-campo]"), "35");
    await clicar($('[data-modal-despesa] [data-pagamento="PROPRIO"]'));
    await clicar($("[data-foto-falsa]"));
    await clicar(salvar());
    expect(avisos.toast).toHaveBeenCalledWith(MSG_SEM_ESPACO, "erro");
    expect(avisos.toast).not.toHaveBeenCalledWith("Despesa lançada.");
    expect($("[data-modal-despesa]")).toBeTruthy(); // o formulário fica, preenchido, para tocar de novo
    expect(salvar().disabled).toBe(false);
    (avisos.toast as any).mockClear();
    await clicar($("[role=dialog] [aria-label='Fechar']"));
    await clicar($("[data-excluir-despesa=a]"));
    expect(avisos.toast).toHaveBeenCalledWith(MSG_SEM_ESPACO, "erro");
    expect(avisos.toast).not.toHaveBeenCalledWith("Despesa excluída.");
  });
});

describe("aba Despesas da OS: o que a despesa virou no financeiro", () => {
  it("pendente, recusada, reembolso com a conta e paga pela empresa", async () => {
    const { noFinanceiro } = await import("@/components/os/despesas-campo-os");
    const base = { reembolso: null, contaPagar: null } as const;
    expect(noFinanceiro({ ...base, status: "PENDENTE", pagamento: "PROPRIO" })).toMatch(/vira conta a pagar/);
    expect(noFinanceiro({ ...base, status: "PENDENTE", pagamento: "EMPRESA" })).toBe("Ao aprovar, vira conta a pagar já paga na conta ou no cartão da empresa.");
    expect(noFinanceiro({ ...base, status: "RECUSADA", pagamento: "PROPRIO" })).toMatch(/não entra/);
    const reembolso = { id: "c1", numero: "CP-12", status: "PENDENTE", tipo: "AGRUPADO", dia: null, dadosPendentes: false };
    expect(noFinanceiro({ ...base, status: "APROVADA", pagamento: "PROPRIO", reembolso })).toBe("Reembolso na conta a pagar CP-12 · a pagar.");
    expect(noFinanceiro({ ...base, status: "APROVADA", pagamento: "PROPRIO", reembolso: { ...reembolso, status: "PAGO_TOTAL" } })).toMatch(/· paga\.$/);
    // Decisão de 12/12: a paga pela empresa vira conta a pagar JÁ PAGA na conta ou no cartão; a aprovada antes, sem conta
    expect(noFinanceiro({ ...base, status: "APROVADA", pagamento: "EMPRESA", contaPagar: { id: "c9", numero: "CP-30", status: "PAGO_TOTAL" }, contaQuePagou: "Cartão Visa" }))
      .toBe("Conta a pagar CP-30 · paga em Cartão Visa.");
    expect(noFinanceiro({ ...base, status: "APROVADA", pagamento: "EMPRESA" })).toMatch(/aprovada antes da conta automática/);
  });
});
