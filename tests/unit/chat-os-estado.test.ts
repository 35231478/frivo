// @vitest-environment happy-dom
/**
 * D2 + A29 + A28 (sessão Chat do app, teste de campo) — as regras e a tela:
 *  - D2: o selo diz o estado REAL da OS escolhida; pausar (ou retomar, iniciar, concluir) sem sinal muda na hora, pela
 *    fila do aparelho; o ponto de "em andamento" fica em UMA OS;
 *  - A29: o chip em duas linhas ("OS-4477 · Colégio Militar" / "Higienização · Conselho…"), a ordem em andamento ›
 *    pausadas › a fazer, e a OS de origem (o chat aberto de dentro dela) já escolhida;
 *  - A28: a conversa em trechos (dia e OS) com o título numa linha ("Hoje · OS-4475 · Henrique Santillo"), preso no topo
 *    (sticky, nada fixo); o toque abre a OS e o toque longo filtra a conversa por ela.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  estadoDaOpcao, estadoOsChat, filtrarPorOs, intercalarAvisos, linhasDoChipOs, ordenarOsDoSeletor, TOQUE_LONGO_MS, tituloDoTrecho, trechosDaConversa, type OsDoDia,
} from "@/lib/chat/regras";
import { estadoComFila, opcoesDoSeletor, osDaOrigem, osDoSeletor, semCliente } from "@/lib/tecnico/chat";
import type { OperacaoFila } from "@/lib/tecnico/offline/tipos";
import type { ComentarioTela } from "@/lib/tecnico/comentarios";

const os = (osId: string, x: Partial<OsDoDia> = {}): OsDoDia => ({ osId, numero: `OS-${osId}`, cliente: "Conselho da Coord. Regional", emAndamento: false, atividadeId: `a-${osId}`, estadoOs: "A_FAZER", ...x });
let seq = 0;
const op = (tipo: string, atividadeId: string, estado: OperacaoFila["estado"] = "pendente", dados: Record<string, unknown> = {}) =>
  ({ id: `op${++seq}`, seq, tipo, atividadeId, dados, criadoEm: "2026-12-06T12:00:00Z", estado, tentativas: 0 }) as unknown as OperacaoFila;

describe("D2: o estado real da OS", () => {
  it("a pausa aberta manda sobre o 'em andamento'; concluída e cancelada no fim", () => {
    expect(estadoOsChat("EM_ANDAMENTO", false)).toBe("EM_ANDAMENTO");
    expect(estadoOsChat("EM_ANDAMENTO", true)).toBe("PAUSADA");
    expect(estadoOsChat("AGENDADA", false)).toBe("A_FAZER");
    expect(estadoOsChat("CONCLUIDA", false)).toBe("CONCLUIDA");
    // A conversa guardada de antes (sem `estadoOs`): o ponto dizia em andamento
    expect(estadoDaOpcao({ emAndamento: true })).toBe("EM_ANDAMENTO");
    expect(estadoDaOpcao({ emAndamento: false })).toBe("A_FAZER");
  });

  it("pausou SEM SINAL: a OS fica 'Pausada' na hora e o ponto sai dela; retomar devolve", () => {
    const doServidor = [os("1", { emAndamento: true, estadoOs: "EM_ANDAMENTO" }), os("2")];
    const pausada = estadoComFila(doServidor, [op("pausar", "a-1", "pendente", { clientId: "p1", motivo: "Almoço" })]);
    expect(pausada.find((o) => o.osId === "1")).toMatchObject({ estadoOs: "PAUSADA", emAndamento: false });
    expect(pausada.filter((o) => o.emAndamento)).toEqual([]);
    const retomada = estadoComFila(doServidor, [op("pausar", "a-1"), op("retomar", "a-1", "pendente", { pausaClientId: "p1" })]);
    expect(retomada.find((o) => o.osId === "1")).toMatchObject({ estadoOs: "EM_ANDAMENTO", emAndamento: true });
  });

  it("o servidor já sabe da pausa (outro aparelho, ou subiu): a OS chega pausada e o retomar da fila vale", () => {
    const doServidor = [os("1", { estadoOs: "PAUSADA" }), os("2", { emAndamento: true, estadoOs: "EM_ANDAMENTO" })];
    expect(estadoComFila(doServidor, []).map((o) => [o.osId, o.estadoOs, o.emAndamento])).toEqual([["2", "EM_ANDAMENTO", true], ["1", "PAUSADA", false]]);
    // Retomou aqui: as duas em andamento, o ponto fica na do servidor (uma só)
    const r = estadoComFila(doServidor, [op("retomar", "a-1")]);
    expect(r.filter((o) => o.emAndamento).map((o) => o.osId)).toEqual(["2"]);
    expect(r.find((o) => o.osId === "1")!.estadoOs).toBe("EM_ANDAMENTO");
  });

  it("iniciou outra e pausou a primeira sem sinal: o ponto vai para a iniciada; concluir tira do 'em andamento'; a recusada não vale", () => {
    const doServidor = [os("1", { emAndamento: true, estadoOs: "EM_ANDAMENTO" }), os("2"), os("3")];
    const r = estadoComFila(doServidor, [op("pausar", "a-1"), op("iniciar", "a-2"), op("iniciar", "a-3", "erro")]);
    expect(r.map((o) => [o.osId, o.estadoOs, o.emAndamento])).toEqual([["2", "EM_ANDAMENTO", true], ["1", "PAUSADA", false], ["3", "A_FAZER", false]]);
    expect(estadoComFila(doServidor, [op("concluir", "a-1")]).find((o) => o.osId === "1")).toMatchObject({ estadoOs: "CONCLUIDA", emAndamento: false });
    // A mensagem do chat na fila não muda estado nenhum
    expect(estadoComFila(doServidor, [op("comentario", "a-2")]).find((o) => o.osId === "2")!.estadoOs).toBe("A_FAZER");
  });
});

describe("A29: o chip em duas linhas, a ordem e a OS de origem", () => {
  it("linha 1: número e local; linha 2: tipo e cliente (o cliente só quando não é o local)", () => {
    expect(linhasDoChipOs({ numero: "OS-4477", local: "Colégio Militar", tipo: "Higienização", cliente: "Conselho da Coord.reg." }))
      .toEqual({ linha1: "OS-4477 · Colégio Militar", linha2: "Higienização · Conselho da Coord.reg." });
    // Sem unidade: o local é o cliente (não repete embaixo)
    expect(linhasDoChipOs({ numero: "OS-1", local: "Padaria Sol", tipo: "Corretiva", cliente: "Padaria Sol" })).toEqual({ linha1: "OS-1 · Padaria Sol", linha2: "Corretiva" });
    // Sem dados do cliente (config do app): só o número e o tipo
    expect(linhasDoChipOs({ numero: "OS-1", local: "", tipo: "Corretiva", cliente: "" })).toEqual({ linha1: "OS-1", linha2: "Corretiva" });
    // A guardada de antes (sem local/tipo): o número e o cliente
    // 23/12: local que não diz o lugar dá a vez ao cliente
    expect(linhasDoChipOs({ numero: "OS-1", local: "Principal", tipo: "Corretiva", cliente: "Padaria Sol" })).toEqual({ linha1: "OS-1 · Padaria Sol", linha2: "Corretiva" });
    expect(linhasDoChipOs({ numero: "OS-1", cliente: "Padaria Sol" })).toEqual({ linha1: "OS-1 · Padaria Sol", linha2: "" });
  });

  it("a ordem: a do ponto, as outras em andamento, as pausadas, as a fazer e as concluídas; no grupo, a ordem que veio", () => {
    const lista = [os("af1"), os("conc", { estadoOs: "CONCLUIDA" }), os("pau", { estadoOs: "PAUSADA" }), os("af2"), os("and", { estadoOs: "EM_ANDAMENTO" }), os("pto", { estadoOs: "EM_ANDAMENTO", emAndamento: true })];
    expect(ordenarOsDoSeletor(lista).map((o) => o.osId)).toEqual(["pto", "and", "pau", "af1", "af2", "conc"]);
  });

  it("aberto de dentro da OS: a OS daquela atividade (do dia ou de um retrato guardado) já vem escolhida", () => {
    const doDia = [os("1", { emAndamento: true, estadoOs: "EM_ANDAMENTO" }), os("2")];
    const retratos = new Map([["a-velha", { id: "osV", numero: "OS-9", cliente: "Escola" }]]);
    const daOrigem = osDaOrigem("a-2", doDia, retratos);
    expect(daOrigem).toMatchObject({ id: "2" });
    // A escolha do técnico ainda não existe: vale a de origem, não a padrão do servidor
    const opcoes = opcoesDoSeletor(doDia, null, retratos, daOrigem);
    expect(osDoSeletor(daOrigem!.id, "1", opcoes)).toBe("2");
    // De outro dia (retrato no aparelho): a OS entra no seletor e é a escolhida
    const velha = osDaOrigem("a-velha", doDia, retratos);
    const comVelha = opcoesDoSeletor(doDia, null, retratos, velha);
    expect(comVelha.map((o) => o.osId)).toEqual(["1", "2", "osV"]);
    expect(osDoSeletor(velha!.id, "1", comVelha)).toBe("osV");
    // Atividade desconhecida: nada (vale a padrão)
    expect(osDaOrigem("a-nada", doDia, retratos)).toBeNull();
    expect(osDaOrigem(undefined, doDia, retratos)).toBeNull();
  });

  it("sem 'Exibir dados do cliente', o local (a unidade) some com o cliente — também da guardada", () => {
    const r = semCliente({ mensagens: [{ os: { id: "1", numero: "OS-1", cliente: "C", local: "Unidade X" } } as ComentarioTela], osDoDia: [os("1", { local: "Unidade X" })], osPadrao: null }, false);
    expect(JSON.stringify(r)).not.toMatch(/Unidade X|Conselho/);
  });
});

const msg = (id: string, criadoEm: string, o: ComentarioTela["os"]): ComentarioTela =>
  ({ id, clientId: id, texto: id, autor: "Ana", origem: "ESCRITORIO", criadoEm, meu: false, os: o } as ComentarioTela);
const OS5 = { id: "os5", numero: "OS-4475", cliente: "Conselho", local: "Henrique Santillo" };
const OS6 = { id: "os6", numero: "OS-4476", cliente: "Padaria Sol" };

describe("A28: os trechos e o título numa linha", () => {
  const agora = new Date("2026-12-06T15:00:00Z");
  const lista = [
    msg("v1", "2026-12-05T13:00:00Z", OS5),
    msg("h1", "2026-12-06T12:00:00Z", OS5), msg("h2", "2026-12-06T12:01:00Z", OS5),
    msg("h3", "2026-12-06T12:02:00Z", null), msg("h4", "2026-12-06T12:03:00Z", OS6),
  ];

  it("um trecho por dia e por OS; o título: o dia, o número e o local (sem unidade, o cliente)", () => {
    const t = trechosDaConversa(intercalarAvisos(lista), lista, true, agora);
    expect(t.map((x) => [tituloDoTrecho(x), x.itens.length])).toEqual([
      ["Ontem · OS-4475 · Henrique Santillo", 1], ["Hoje · OS-4475 · Henrique Santillo", 2], ["Hoje · Sem OS", 1], ["Hoje · OS-4476 · Padaria Sol", 1],
    ]);
    // Na conversa de UMA OS (o escritório dentro da OS): só o dia
    expect(trechosDaConversa(intercalarAvisos(lista), lista, false, agora).map((x) => tituloDoTrecho(x))).toEqual(["Ontem", "Hoje"]);
  });

  it("o aviso de transferência fica no trecho em que caiu; antes da 1ª mensagem, ganha o título do dia dela", () => {
    const avisos = [{ id: "x", criadoEm: "2026-12-06T11:00:00Z", texto: "Conversa passada para Financeiro" }];
    const hoje = lista.slice(1, 3);
    const t = trechosDaConversa(intercalarAvisos(hoje, avisos), hoje, true, agora);
    expect(t).toHaveLength(1);
    expect(tituloDoTrecho(t[0])).toBe("Hoje · OS-4475 · Henrique Santillo");
    expect(t[0].itens.map((i) => i.tipo)).toEqual(["aviso", "mensagem", "mensagem"]);
  });

  it("o filtro por OS: só as dela (null = as sem OS)", () => {
    expect(filtrarPorOs(lista, "os5").map((m) => m.id)).toEqual(["v1", "h1", "h2"]);
    expect(filtrarPorOs(lista, null).map((m) => m.id)).toEqual(["h3"]);
  });
});

/* ───────── telas ───────── */
let root: Root | undefined;
afterEach(() => { if (root) act(() => root!.unmount()); root = undefined; document.body.innerHTML = ""; vi.useRealTimers(); });
async function montar(el: React.ReactElement) {
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => { root!.render(el); });
}
const $ = (s: string) => document.querySelector(s) as HTMLElement | null;
const $$ = (s: string) => [...document.querySelectorAll(s)] as HTMLElement[];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { await act(async () => { (el as HTMLElement).click(); }); };

describe("A29 + D2 na tela: o seletor", () => {
  it("chips em duas linhas na ordem dada; o selo diz o estado da ESCOLHIDA (a pausada diz 'Pausada', nunca 'em andamento')", async () => {
    const { SeletorOs } = await import("@/components/chat/seletor-os");
    const opcoes = [
      os("and", { numero: "OS-4475", local: "Henrique Santillo", tipo: "Corretiva", estadoOs: "EM_ANDAMENTO", emAndamento: true }),
      os("pau", { numero: "OS-4477", local: "Colégio Militar", tipo: "Higienização", estadoOs: "PAUSADA" }),
      os("af", { numero: "OS-4478", local: "Conselho da Coord. Regional", tipo: "Preventiva" }),
    ];
    const el = (valor: string | null) => createElement(SeletorOs, { opcoes, valor, onValor: () => {} });
    await montar(el("pau"));
    expect($$("[data-os-opcao]").map((b) => b.getAttribute("data-os-opcao"))).toEqual(["and", "pau", "af", "sem-os"]);
    expect(txt($("[data-os-opcao='pau'] [data-chip-linha1]"))).toBe("OS-4477 · Colégio Militar");
    expect(txt($("[data-os-opcao='pau'] [data-chip-linha2]"))).toBe("Higienização · Conselho da Coord. Regional");
    // Sem repetir o cliente quando ele é o próprio local
    expect($("[data-os-opcao='af'] [data-chip-linha2]")!.textContent).toBe("Preventiva");
    expect(txt($("[data-selo-estado-os]"))).toBe("Pausada");
    expect(txt(document.body)).not.toMatch(/em andamento/i);
    expect($("[data-os-opcao='pau'] [data-ponto-os]")!.getAttribute("data-ponto-os")).toBe("PAUSADA");
    expect($("[data-os-opcao='af'] [data-ponto-os]")).toBeNull();
    await act(async () => { root!.render(el("and")); });
    expect(txt($("[data-selo-estado-os]"))).toBe("Em andamento");
    // A fazer e "Sem OS": sem selo
    await act(async () => { root!.render(el("af")); });
    expect($("[data-selo-estado-os]")).toBeNull();
    await act(async () => { root!.render(el(null)); });
    expect($("[data-selo-estado-os]")).toBeNull();
    // Cada linha corta no fim (o nome inteiro fica no nome acessível)
    expect($("[data-os-opcao='af'] [data-chip-linha1]")!.className).toContain("truncate");
    expect($("[data-os-opcao='af']")!.getAttribute("aria-label")).toBe("OS-4478 · Conselho da Coord. Regional · Preventiva · a fazer");
  });
});

describe("A28 na tela: o título do trecho", () => {
  const mensagens = [msg("h1", new Date().toISOString(), OS5), msg("h2", new Date().toISOString(), OS6), msg("h3", new Date().toISOString(), OS5)];
  async function conversa(props: Record<string, unknown> = {}) {
    const { ConversaChat } = await import("@/components/chat/conversa");
    await montar(createElement(ConversaChat, { mensagens, onEnviar: async () => null, urlFoto: () => "", mostrarOs: true, ...props }));
  }

  it("preso no topo (sticky dentro do trecho, nada fixo) e numa linha só", async () => {
    await conversa();
    const titulos = $$("[data-titulo-trecho]");
    expect(titulos.map(txt)).toEqual(["Hoje · OS-4475 · Henrique Santillo", "Hoje · OS-4476 · Padaria Sol", "Hoje · OS-4475 · Henrique Santillo"]);
    for (const t of titulos) {
      expect(t.className).toContain("sticky");
      expect(t.className).not.toMatch(/\bfixed\b/);
      // O pai é o trecho: o título seguinte empurra o anterior
      expect(t.parentElement!.hasAttribute("data-trecho")).toBe(true);
    }
    expect(document.body.innerHTML).not.toMatch(/\bfixed\b|backdrop-blur/);
  });

  it("o toque abre a OS; segurar filtra a conversa por ela; o X volta à conversa inteira", async () => {
    vi.useFakeTimers();
    const abrirOs = vi.fn();
    await conversa({ abrirOs });
    const botao = () => $("[data-abrir-os-trecho='os5']")!;
    await clicar(botao());
    expect(abrirOs).toHaveBeenCalledWith("os5");
    abrirOs.mockClear();
    // Toque longo: o filtro; o clique que vem ao soltar NÃO abre a OS
    await act(async () => { botao().dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, clientX: 5, clientY: 5 })); });
    await act(async () => { vi.advanceTimersByTime(TOQUE_LONGO_MS + 10); });
    await act(async () => { botao().dispatchEvent(new PointerEvent("pointerup", { bubbles: true })); });
    await clicar(botao());
    expect(abrirOs).not.toHaveBeenCalled();
    expect(txt($("[data-filtro-os-rotulo]"))).toBe("OS-4475 · Henrique Santillo");
    expect($$("[data-mensagem]").map((m) => m.getAttribute("data-mensagem"))).toEqual(["h1", "h3"]);
    expect($$("[data-titulo-trecho]")).toHaveLength(1);
    await clicar($("[data-limpar-filtro-os]"));
    expect($("[data-filtro-os]")).toBeNull();
    expect($$("[data-mensagem]")).toHaveLength(3);
  });

  it("arrastar (rolar a conversa) não filtra; o botão direito do mouse filtra", async () => {
    vi.useFakeTimers();
    await conversa({ abrirOs: () => {} });
    const botao = () => $("[data-abrir-os-trecho='os6']")!;
    await act(async () => { botao().dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, clientX: 5, clientY: 5 })); });
    await act(async () => { botao().dispatchEvent(new PointerEvent("pointermove", { bubbles: true, clientX: 5, clientY: 60 })); });
    await act(async () => { vi.advanceTimersByTime(TOQUE_LONGO_MS + 10); });
    expect($("[data-filtro-os]")).toBeNull();
    await act(async () => { botao().dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true })); });
    expect(txt($("[data-filtro-os-rotulo]"))).toBe("OS-4476 · Padaria Sol");
  });
});
