// @vitest-environment happy-dom
/**
 * REEMBOLSO PRONTO PARA PAGAR — a parte do COLABORADOR, num DOM de verdade:
 *  - ficha › "Dados de pagamento": só quem pode (Financeiro › Fluxo de caixa ou Custo de pessoal); o erro mora no campo
 *    (o da tela e o do servidor); a trilha mascarada com "Chave PIX trocada"; salvar; o aviso abre em ?secao=pagamento;
 *  - app › Minhas despesas: a previsão do reembolso ("previsto para … (com o salário)", "antecipado para …",
 *    "Reembolsado em …");
 *  - app › Perfil: os dados de pagamento, só leitura e fechados até o colaborador abrir (ou "sem dados: fale com o escritório");
 *  - app › Lançar despesa: o aviso de limite da categoria (por despesa e por dia, sem bloquear), a foto opcional quando a
 *    empresa libera e o "exige OS" que bloqueia a despesa fora de OS.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MotorSync } from "@/lib/tecnico/offline/motor";
import { CONFIG_APP_PADRAO, normalizarConfigApp, politicaDoApp, type ConfigApp } from "@/lib/tecnico/config-app";
import { SEM_OS, type DespesaTela } from "@/lib/tecnico/despesas";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";
import { podeVerDadosPagamento } from "@/lib/reembolso/pagamento";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));
const FOTO = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==";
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
const json = (c: unknown, s = 200) => new Response(JSON.stringify(c), { status: s, headers: { "content-type": "application/json" } });

/* ───── o "servidor" falso ───── */
let servidor: DespesaTela[] = [];
let enviadas: any[] = [];
let pagamentoApp: { destino: unknown; resumo: string | null } = { destino: null, resumo: null };
let ficha: { dados: Record<string, string | null>; trilha: any[] };
let putFicha: any[] = [];
let respostaPut: () => Response = () => json({ mudou: true, pixTrocado: false });
const fetchFalso = vi.fn(async (url: string, init?: RequestInit) => {
  if (url === "/api/tecnico/despesas") return json({ despesas: servidor });
  if (url === "/api/tecnico/meu-dia") return json({ tecnico: { id: "t1", nome: "João" }, dia: HOJE, atividades: [], anteriores: [] });
  if (url === "/api/tecnico/catalogo") return json({ produtos: [] });
  if (url === "/api/tecnico/pagamento") return json(pagamentoApp);
  if (url === "/api/tecnicos/t1/pagamento") {
    if (init?.method === "PUT") { putFicha.push(JSON.parse(String(init.body))); return respostaPut(); }
    return json(ficha);
  }
  if (url === "/api/tecnico/sync") {
    const corpo = JSON.parse(String(init!.body));
    enviadas.push(...corpo.operacoes);
    return json({ resultados: corpo.operacoes.map((o: any) => ({ id: o.id, ok: true, status: 201, dados: {} })) });
  }
  return json({}, 404);
});

let root: Root; let caixa: HTMLDivElement; let banco: BancoTecnico; let motor: MotorSync;
let toast: ReturnType<typeof vi.fn>;
beforeAll(async () => {
  await Promise.all([import("@/components/tecnico/contexto"), import("@/components/tecnico/despesas"), import("@/components/colaborador/dados-pagamento"), import("@/components/tecnico/dados-pagamento-app")]);
}, 120_000);
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(MEIO_DIA);
  (globalThis as any).indexedDB = new IDBFactory();
  servidor = []; enviadas = []; putFicha = []; pagamentoApp = { destino: null, resumo: null };
  respostaPut = () => json({ mudou: true, pixTrocado: false });
  ficha = {
    dados: { pixTipo: "CPF", pixChave: "52998224725", banco: null, agencia: null, conta: null, contaTipo: null, titularNome: null, titularDocumento: null },
    trilha: [
      { id: "e2", em: "2026-11-10T13:00:00.000Z", detalhes: "Chave PIX: jo***@frivo.test → ***.982.247-**", pixTrocado: true, por: "Ana Financeiro" },
      { id: "e1", em: "2026-10-01T13:00:00.000Z", detalhes: "Chave PIX: (sem) → jo***@frivo.test", pixTrocado: false, por: "Ana Financeiro" },
    ],
  };
  vi.stubGlobal("fetch", fetchFalso);
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => true });
  banco = await BancoTecnico.abrir("uT");
  motor = new MotorSync(banco, { fetch: fetchFalso as unknown as typeof fetch, online: () => true, agora: () => Date.now() });
  window.history.replaceState(null, "", "/tecnico");
  toast = vi.fn();
  vi.spyOn(await import("@/components/ui/avisos"), "toast").mockImplementation(toast as any);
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
const digitar = async (el: HTMLInputElement | HTMLSelectElement | null, valor: string) => {
  expect(el).toBeTruthy();
  const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  await act(async () => { Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, valor); el!.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true })); });
  await esperar();
};
const montar = async (no: any) => {
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(no); });
  await esperar();
};
async function abrirDespesas(config: ConfigApp = CONFIG_APP_PADRAO) {
  const { ProvedorTecnico } = await import("@/components/tecnico/contexto");
  const { VistaDespesas } = await import("@/components/tecnico/despesas");
  window.history.replaceState(null, "", "/tecnico?ver=despesas");
  await montar(createElement(ProvedorTecnico, { usuario: USUARIO, config, motorPronto: motor, children: createElement(VistaDespesas) }));
  await esperarAte(() => !!$("[data-vista]") && !$(".animate-spin"), "tela");
  await esperar();
}
const comPolitica = (p: Partial<ConfigApp["politicaDespesas"]>): ConfigApp => ({ ...CONFIG_APP_PADRAO, politicaDespesas: { ...CONFIG_APP_PADRAO.politicaDespesas, ...p } });
const salvar = () => $<HTMLButtonElement>("[data-salvar-despesa]")!;
/** A despesa lançada: na fila do aparelho ou já enviada (com sinal o motor sobe na hora) */
async function lancada(): Promise<any> {
  await esperarAte(() => enviadas.some((o) => o.tipo === "despesa"), "despesa enviada");
  return enviadas.find((o) => o.tipo === "despesa");
}
const despesa = (o: Partial<DespesaTela>): DespesaTela => ({
  id: "s1", clientId: "c1", categoria: "COMBUSTIVEL", valor: 50, data: HOJE, pagamento: "PROPRIO", descricao: null, osNumero: null, situacao: "PENDENTE", motivoRecusa: null, ...o,
});

/* ═════════════ a ficha do colaborador ═════════════ */

describe("ficha › Dados de pagamento", () => {
  async function abrirFicha() {
    const { DadosPagamento } = await import("@/components/colaborador/dados-pagamento");
    await montar(createElement(DadosPagamento, { colaboradorId: "t1" }));
    await esperarAte(() => !!$("[data-pix-chave]"), "formulário");
  }

  it("só quem pode: Financeiro › Fluxo de caixa ou Custo de pessoal (o administrador sempre); Equipes sozinho não", () => {
    expect(podeVerDadosPagamento(montarPermissoes({ financeiro: ["visualizar", "fluxoCaixa"] }))).toBe(true);
    expect(podeVerDadosPagamento(montarPermissoes({ financeiro: ["folha"] }))).toBe(true);
    expect(podeVerDadosPagamento(montarPermissoes({ equipes: ["visualizar", "gerenciar", "excluir"], financeiro: ["visualizar"] }))).toBe(false);
    expect(podeVerDadosPagamento(montarPermissoes({}), "ADMIN")).toBe(true);
    expect(podeVerDadosPagamento(permissoesTotais())).toBe(true);
  });

  it("carrega os dados; a trilha mostra quem, quando e o quê (mascarado), com o selo \"Chave PIX trocada\"", async () => {
    await abrirFicha();
    expect($<HTMLSelectElement>("[data-pix-tipo]")!.value).toBe("CPF");
    expect($<HTMLInputElement>("[data-pix-chave]")!.value).toBe("52998224725");
    const eventos = $$("[data-evento-pagamento]");
    expect(eventos.map((e) => e.getAttribute("data-evento-pagamento"))).toEqual(["pix", "dados"]);
    expect(texto(eventos[0])).toContain("Ana Financeiro");
    expect(texto(eventos[0].querySelector("[data-pix-trocado]"))).toBe("Chave PIX trocada");
    expect(texto(eventos[0])).toContain("***.982.247-**");
    expect(eventos[1].querySelector("[data-pix-trocado]")).toBeNull();
    // nada mudou: salvar fica apagado
    expect($<HTMLButtonElement>("[data-salvar-pagamento]")!.disabled).toBe(true);
  });

  it("o erro mora no campo: chave que não bate com o tipo e conta pela metade, sem ir ao servidor", async () => {
    await abrirFicha();
    await digitar($("[data-pix-chave]"), "123");
    await digitar($("[data-banco]"), "341");
    await clicar($("[data-salvar-pagamento]"));
    expect(putFicha).toHaveLength(0);
    const chave = $<HTMLInputElement>("[data-pix-chave]")!;
    expect(chave.getAttribute("aria-invalid")).toBe("true");
    expect(document.getElementById(chave.getAttribute("aria-describedby")!)!.textContent).toBe("CPF inválido: confira os dígitos.");
    expect($("[data-agencia]")!.getAttribute("aria-invalid")).toBe("true");
    expect($("[data-conta]")!.getAttribute("aria-invalid")).toBe("true");
    // corrigindo, o erro sai do campo
    await digitar($("[data-pix-chave]"), "529.982.247-25");
    expect($("[data-pix-chave]")!.getAttribute("aria-invalid")).toBeNull();
  });

  it("o erro do servidor (campos) cai no campo certo", async () => {
    respostaPut = () => json({ erro: "CPF ou CNPJ do titular inválido: confira os dígitos.", campos: { titularDocumento: "CPF ou CNPJ do titular inválido: confira os dígitos." } }, 400);
    await abrirFicha();
    await digitar($("[data-titular-nome]"), "Maria Souza");
    await digitar($("[data-titular-documento]"), "11144477735");
    await clicar($("[data-salvar-pagamento]"));
    expect(putFicha).toHaveLength(1);
    const doc = $<HTMLInputElement>("[data-titular-documento]")!;
    expect(doc.getAttribute("aria-invalid")).toBe("true");
    expect(document.getElementById(doc.getAttribute("aria-describedby")!)!.textContent).toBe("CPF ou CNPJ do titular inválido: confira os dígitos.");
    expect(toast).not.toHaveBeenCalled();
  });

  it("salvar manda os campos (vazio = nulo nos tipos), avisa e recarrega a trilha; troca de PIX diz que foi avisada", async () => {
    respostaPut = () => json({ mudou: true, pixTrocado: true });
    await abrirFicha();
    await digitar($("[data-pix-tipo]"), "EMAIL");
    await digitar($("[data-pix-chave]"), "joao@frivo.test");
    ficha = { ...ficha, dados: { ...ficha.dados, pixTipo: "EMAIL", pixChave: "joao@frivo.test" }, trilha: [{ id: "e3", em: "2026-11-12T15:00:00.000Z", detalhes: "Chave PIX: ***.982.247-** → jo***@frivo.test", pixTrocado: true, por: "Ana Financeiro" }, ...ficha.trilha] };
    await clicar($("[data-salvar-pagamento]"));
    expect(putFicha).toEqual([{ pixTipo: "EMAIL", pixChave: "joao@frivo.test", banco: "", agencia: "", conta: "", contaTipo: null, titularNome: "", titularDocumento: "" }]);
    expect(toast).toHaveBeenCalledWith("Dados de pagamento salvos. A troca da chave PIX foi registrada e avisada.");
    await esperarAte(() => $$("[data-evento-pagamento]").length === 3, "trilha recarregada");
    expect($<HTMLButtonElement>("[data-salvar-pagamento]")!.disabled).toBe(true);
  });

  it("o aviso de troca de PIX abre a ficha em ?secao=pagamento: a seção rola para a vista", async () => {
    const rolar = vi.fn();
    (HTMLElement.prototype as any).scrollIntoView = rolar;
    window.history.replaceState(null, "", "/colaboradores/t1/editar?secao=pagamento");
    await abrirFicha();
    await esperar();
    expect(rolar).toHaveBeenCalled();
    expect(rolar.mock.contexts.some((el: any) => el?.hasAttribute?.("data-dados-pagamento"))).toBe(true);
  });

  it("alvos de toque ≥ 44 px nos campos de texto e no salvar", async () => {
    await abrirFicha();
    for (const sel of ["[data-pix-chave]", "[data-banco]", "[data-agencia]", "[data-conta]", "[data-titular-nome]", "[data-titular-documento]", "[data-salvar-pagamento]"]) {
      expect($(sel)!.className, sel).toContain("min-h-[44px]");
    }
  });
});

/* ═════════════ app › Minhas despesas e Perfil ═════════════ */

describe("app › Minhas despesas: a previsão do reembolso", () => {
  it("mostra a previsão que o servidor manda (com o salário, antecipado, reembolsado); sem previsão, nada", async () => {
    servidor = [
      despesa({ id: "1", clientId: "a", situacao: "APROVADA", previsao: "Reembolso previsto para 05/12 (com o salário)" }),
      despesa({ id: "2", clientId: "b", situacao: "APROVADA", previsao: "Reembolso antecipado para 14/11" }),
      despesa({ id: "3", clientId: "c", situacao: "REEMBOLSADA", previsao: "Reembolsado em 10/11" }),
      despesa({ id: "4", clientId: "d", situacao: "PENDENTE" }),
    ];
    await abrirDespesas();
    await esperarAte(() => $$("[data-despesa]").length === 4, "lista");
    expect($$("[data-previsao-reembolso]").map(texto)).toEqual([
      "Reembolso previsto para 05/12 (com o salário)", "Reembolso antecipado para 14/11", "Reembolsado em 10/11",
    ]);
  });
});

// PR B (Perfil novo): "Dados de pagamento" é uma linha de "Meu dinheiro" que abre a sua tela (sem sanfona)
describe("app › Perfil: dados de pagamento só leitura", () => {
  async function abrirPerfil() {
    const { ProvedorTecnico } = await import("@/components/tecnico/contexto");
    const { PerfilTecnico } = await import("@/components/tecnico/perfil");
    window.history.replaceState(null, "", "/tecnico?ver=perfil");
    const perfilInicial = { nome: "João", email: "joao@clima.com", avatar: null, empresaNome: "Clima", perfilNome: null, cargo: "Técnico" } as any;
    await montar(createElement(ProvedorTecnico, { usuario: USUARIO, config: CONFIG_APP_PADRAO, motorPronto: motor, children: createElement(PerfilTecnico, { perfilInicial }) }));
    await esperarAte(() => !!$("[data-vista='perfil']"), "perfil");
  }
  afterEach(() => window.history.replaceState(null, "", "/"));

  it("com dados: a linha abre a tela; o resumo e \"Para mudar, fale com o escritório\"; nenhum campo nem botão", async () => {
    pagamentoApp = { destino: { forma: "PIX" }, resumo: "PIX (CPF) 52998224725 · titular João Silva" };
    await abrirPerfil();
    // na lista: só a linha — nada pedido ao servidor, a chave não vai à tela
    expect(texto($("[data-abrir-dados-pagamento] [data-rotulo-linha]"))).toBe("Dados de pagamento");
    expect($("[data-dados-pagamento-app]")).toBeNull();
    expect(fetchFalso.mock.calls.some(([u]) => u === "/api/tecnico/pagamento")).toBe(false);
    expect(texto(document.body)).not.toContain("52998224725");
    await clicar($("[data-abrir-dados-pagamento]"));
    expect(new URLSearchParams(window.location.search).get("sec")).toBe("pagamento");
    expect(texto($("[data-topo-subtela] h1"))).toBe("Dados de pagamento");
    await esperarAte(() => !!$("[data-dados-pagamento-resumo]"), "resumo");
    expect(texto($("[data-dados-pagamento-resumo]"))).toBe("PIX (CPF) 52998224725 · titular João Silva");
    // g4-37: o porquê ("Para mudar, fale com o escritório") vai para o (i), não no meio da tela
    expect(texto($("[data-dados-pagamento-app]"))).not.toContain("Para mudar");
    const { DICA_DADOS_PAGAMENTO } = await import("@/components/tecnico/dados-pagamento-app");
    expect(DICA_DADOS_PAGAMENTO).toBe("Para onde vão o reembolso das despesas e a comissão. Para mudar, fale com o escritório.");
    // só leitura: nenhum campo; o único botão é o (i) (o voltar fica no topo da tela, fora do cartão)
    expect($("[data-dados-pagamento-app] input")).toBeNull();
    expect($$("[data-dados-pagamento-app] button").map((b) => b.getAttribute("aria-label"))).toEqual([expect.stringContaining("Dados de pagamento")]);
    expect($("[data-dados-pagamento-app] svg.lucide-landmark")).toBeNull();
  });
  it("sem dados: \"Nenhum dado de pagamento\" e o caminho (Falar com o escritório abre o Chat)", async () => {
    await abrirPerfil();
    await clicar($("[data-abrir-dados-pagamento]"));
    await esperarAte(() => !!$("[data-sem-dados-pagamento]"), "sem dados");
    expect(texto($("[data-sem-dados-pagamento]"))).toBe("Nenhum dado de pagamento");
    await clicar($("[data-falar-escritorio-pagamento]"));
    expect(new URLSearchParams(window.location.search).get("ver")).toBe("chat");
  });
  it("a linha Despesas mostra o total pendente (só as PENDENTES; aprovadas e reembolsadas não contam) e abre Minhas despesas", async () => {
    servidor = [
      despesa({ id: "1", clientId: "a", valor: 18.5, situacao: "PENDENTE" }),
      despesa({ id: "2", clientId: "b", valor: 12, situacao: "PENDENTE" }),
      despesa({ id: "3", clientId: "c", valor: 40, situacao: "APROVADA" }),
      despesa({ id: "4", clientId: "d", valor: 99, situacao: "REEMBOLSADA" }),
    ];
    await abrirPerfil(); // aparelho novo: a lista vem do servidor ao abrir o Perfil
    await esperarAte(() => !!$("[data-minhas-despesas] [data-valor-linha]"), "pendente");
    expect(texto($("[data-minhas-despesas] [data-valor-linha]"))).toMatch(/^R\$\s30,50\s?aguardando aprovação$/);
    await clicar($("[data-minhas-despesas]"));
    expect(new URLSearchParams(window.location.search).get("ver")).toBe("despesas");
  });
  it("nada pendente: a linha Despesas fica sem valor (sem R$ 0,00)", async () => {
    servidor = [despesa({ id: "3", clientId: "c", valor: 40, situacao: "APROVADA" })];
    await abrirPerfil();
    await esperar();
    expect(texto($("[data-minhas-despesas] [data-rotulo-linha]"))).toBe("Despesas");
    expect($("[data-minhas-despesas] [data-valor-linha]")).toBeNull();
  });
});

/* ═════════════ app › lançar despesa com a política da empresa ═════════════ */

describe("app › lançar despesa: a política da empresa", () => {
  async function preencher(categoria: string, valor: string, pagamento = "PROPRIO") {
    await clicar($(`[data-lancar-despesa]`));
    await clicar($(`[data-categoria="${categoria}"]`));
    await digitar($("[data-valor-despesa-campo]"), valor);
    await clicar($(`[data-modal-despesa] [data-pagamento="${pagamento}"]`));
  }

  it("a política chega pela configuração do app (padrão: sem limites, foto obrigatória, sem exigir OS)", () => {
    expect(CONFIG_APP_PADRAO.politicaDespesas).toEqual({ limites: {}, exigeOs: false, exigeFoto: true });
    expect(normalizarConfigApp({ reembolsoConfig: { limites: { COMBUSTIVEL: { porDespesa: 100, porDia: null } }, exigeOs: true, exigeFoto: false } }).politicaDespesas)
      .toEqual({ limites: { COMBUSTIVEL: { porDespesa: 100, porDia: null } }, exigeOs: true, exigeFoto: false });
    expect(politicaDoApp("lixo")).toEqual(CONFIG_APP_PADRAO.politicaDespesas);
  });

  it("acima do limite POR DESPESA: avisa e deixa lançar", async () => {
    await abrirDespesas(comPolitica({ limites: { COMBUSTIVEL: { porDespesa: 100, porDia: null } } }));
    await preencher("COMBUSTIVEL", "90");
    expect($("[data-aviso-limite]")).toBeNull();
    await digitar($("[data-valor-despesa-campo]"), "150");
    expect(texto($("[data-aviso-limite]"))).toBe("Acima do limite de R$ 100,00.");
    await clicar($("[data-foto-falsa]"));
    expect(salvar().disabled).toBe(false);
    await clicar(salvar());
    expect((await lancada()).dados.valor).toBe(150);
  });

  it("acima do limite DO DIA: soma as do mesmo dia e categoria que o aparelho já conhece (a recusada não conta)", async () => {
    servidor = [
      despesa({ id: "1", clientId: "a", valor: 60 }),
      despesa({ id: "2", clientId: "b", valor: 500, situacao: "RECUSADA" }),
      despesa({ id: "3", clientId: "c", valor: 70, categoria: "ALIMENTACAO" }),
      despesa({ id: "4", clientId: "d", valor: 70, data: "2026-11-11" }),
    ];
    await abrirDespesas(comPolitica({ limites: { COMBUSTIVEL: { porDespesa: null, porDia: 100 } } }));
    await esperarAte(() => $$("[data-despesa]").length === 4, "lista");
    await preencher("COMBUSTIVEL", "40");
    expect($("[data-aviso-limite]")).toBeNull(); // 60 + 40 = 100: no limite
    await digitar($("[data-valor-despesa-campo]"), "40,01");
    expect(texto($("[data-aviso-limite]"))).toBe("Acima do limite do dia, de R$ 100,00.");
  });

  it("empresa liberou a foto: lança sem o cupom (a fila vai sem foto); com a foto exigida, não", async () => {
    await abrirDespesas(comPolitica({ exigeFoto: false }));
    await preencher("PEDAGIO", "12,50", "EMPRESA");
    expect(texto($("[data-foto-falsa]"))).toBe("Foto do cupom (opcional)");
    expect(salvar().disabled).toBe(false);
    await clicar(salvar());
    // "EMPRESA" toca a 1ª das escolhas da empresa: dinheiro
    expect((await lancada()).dados).toEqual({ clientId: expect.any(String), categoria: "PEDAGIO", valor: 12.5, data: HOJE, pagamento: "EMPRESA", meio: "DINHEIRO" });
    act(() => root.unmount()); caixa.remove(); document.body.innerHTML = "";
    await abrirDespesas();
    await preencher("PEDAGIO", "12,50", "EMPRESA");
    expect(salvar().disabled).toBe(true);
    expect(texto($("[data-falta-despesa]"))).toBe("Falta: foto do cupom.");
  });

  it("exige OS: fora de OS bloqueia, com o porquê; na correção (a despesa já existe) não bloqueia", async () => {
    servidor = [despesa({ id: "1", clientId: "a" })];
    await abrirDespesas(comPolitica({ exigeOs: true }));
    await esperarAte(() => $$("[data-despesa]").length === 1, "lista");
    // g4-16: fora de OS não há "Lançar despesa" (antes abria um aviso sem saída): só onde lançar, sem formulário
    expect($("[data-lancar-despesa]")).toBeNull();
    expect(texto($("[data-lance-pela-os] p"))).toBe("Lance a despesa pela OS.");
    expect($("[data-categoria]")).toBeNull();
    expect($("[data-salvar-despesa]")).toBeNull();
    expect($("[data-falta-despesa]")).toBeNull();
    act(() => root.unmount()); caixa.remove(); document.body.innerHTML = "";
    // A5: o lançamento fora de OS, se aberto por outro caminho, continua só com o porquê (a trava não saiu)
    const { ProvedorTecnico } = await import("@/components/tecnico/contexto");
    const { ModalDespesa } = await import("@/components/tecnico/despesas");
    await montar(createElement(ProvedorTecnico, { usuario: USUARIO, config: comPolitica({ exigeOs: true }), motorPronto: motor, children: createElement(ModalDespesa, { onFechar: () => {} }) }));
    expect(texto($("[data-exige-os]"))).toBe("A empresa pede a OS em toda despesa: lance de dentro da OS.");
    expect($("[data-categoria]")).toBeNull();
    act(() => root.unmount()); caixa.remove(); document.body.innerHTML = "";
    await abrirDespesas(comPolitica({ exigeOs: true }));
    await esperarAte(() => !!$('[data-corrigir-despesa="a"]'), "corrigir");
    await clicar($('[data-corrigir-despesa="a"]'));
    expect($("[data-exige-os]")).toBeNull();
    // g4-22: sem mudança, apagado; mudou o valor, salva (a falta da OS não bloqueia a correção)
    expect(salvar().disabled).toBe(true);
    await digitar($("[data-valor-despesa-campo]"), "99");
    expect(salvar().disabled).toBe(false);
  });

  it("o lançamento continua indo pela fila sem OS (SEM_OS) quando a empresa não exige", async () => {
    await abrirDespesas();
    await preencher("ESTACIONAMENTO", "18");
    await clicar($("[data-foto-falsa]"));
    await clicar(salvar());
    const op = await lancada();
    expect(op.atividadeId).toBe(SEM_OS);
    expect(op.dados.foto).toBe(FOTO);
  });
});
