// @vitest-environment happy-dom
/**
 * A27 — escolher o equipamento da foto PELA SALA:
 *  - o rótulo em todo lugar do chat: a sala primeiro, depois o tipo curto e a capacidade ("Diretoria · Split 9.000"),
 *    sem travessão e sem "(parede)";
 *  - o seletor (um só, para o app): busca por sala, TAG, QR ou marca; agrupado por bloco com a sala grande e a
 *    miniatura do cadastro; as sugestões no topo (execução, último do chat, QR da foto); "Sem equipamento" à parte;
 *    o leitor de QR; em portal no body;
 *  - o chip embaixo da foto: o equipamento atual pela sala; "Automático" no lugar da frase (o porquê no (i));
 *    "Desfazer" depois de trocar.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { capacidadeCurta, equipamentoCurto, rotuloPorSala, tipoCurto } from "@/lib/equipamento/rotulo-sala";
import { bateBusca, gruposPorBloco, sugestoesDoSeletor, type OpcaoEquipamento } from "@/lib/equipamento/seletor";
import { MOTIVO_EQUIPAMENTO } from "@/lib/chat/equipamento-foto";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
// O leitor de QR de mentira: "Ler" entrega o valor que o teste mandar
const qr = vi.hoisted(() => ({ valor: "tok-eS" }));
vi.mock("@/components/os/scanner-qr", async () => {
  const { createElement: h } = await import("react");
  return { ScannerQR: ({ onLer }: { onLer: (v: string) => void }) => h("button", { type: "button", "data-scanner-falso": "", onClick: () => onLer(qr.valor) }) };
});
vi.mock("@/lib/chat/foto-cliente", () => ({ prepararFoto: vi.fn(async () => ({ ok: true, foto: "data:image/jpeg;base64,Rg==", miniatura: "data:image/jpeg;base64,TQ==" })) }));
vi.mock("@/components/chat/use-novidades", () => ({ useNovidades: () => {}, avisarNovidades: vi.fn() }));

describe("o rótulo pela sala", () => {
  it("o tipo curto (sem parênteses nem Hi-Wall) e a capacidade sem BTU/h", () => {
    expect(tipoCurto("Split Hi-Wall (parede)")).toBe("Split");
    expect(tipoCurto("Piso-Teto")).toBe("Piso-Teto");
    expect(tipoCurto("Câmara Fria/Refrigeração")).toBe("Câmara Fria/Refrigeração");
    expect([capacidadeCurta("9000"), capacidadeCurta("12.000 BTU/h"), capacidadeCurta("5 TR"), capacidadeCurta(""), capacidadeCurta("alta")]).toEqual(["9.000", "12.000", "5 TR", null, "alta"]);
  });

  it("a sala primeiro, depois o tipo curto e a capacidade; sem sala, o setor; sem nenhum, o nome; nunca travessão", () => {
    const split = { tipo: "AR_CONDICIONADO_SPLIT", capacidade: "9000" };
    expect(rotuloPorSala({ ...split, localizacao: "Diretoria", setor: "Bloco A" })).toBe("Diretoria · Split 9.000");
    expect(rotuloPorSala({ ...split, setor: "Bloco A" })).toBe("Bloco A · Split 9.000");
    expect(rotuloPorSala({ ...split, nome: "Split da recepção" })).toBe("Split da recepção");
    expect(rotuloPorSala(split)).toBe("Split 9.000");
    expect(rotuloPorSala({ tipo: "CASSETE", tipoEquipamento: { nome: "Cassete 4 vias (teto)" }, localizacao: "Auditório", capacidade: "5 TR" })).toBe("Auditório · Cassete 4 vias 5 TR");
    expect(rotuloPorSala({})).toBe("Equipamento");
    expect(equipamentoCurto(split)).toBe("Split 9.000");
    expect(rotuloPorSala({ ...split, localizacao: "Diretoria" })).not.toMatch(/—|\(parede\)/);
  });
});

const O = (id: string, sala: string | null, extra: Partial<OpcaoEquipamento> = {}): OpcaoEquipamento => ({ id, titulo: sala ? `${sala} · Split 9.000` : "Split 9.000", sala, equipamento: "Split 9.000", ...extra });
const LISTA = [
  O("eD", "Diretoria", { bloco: "Bloco 10", tag: "0042", marca: "Marca Fria", codigos: ["QR-0042"], temFoto: true }),
  O("eS", "Secretaria", { bloco: "Bloco 2", marca: "Outra Marca" }),
  O("eR", "Recepção", { bloco: "Bloco 2" }),
  O("eX", "Almoxarifado"),
];

describe("o seletor: as regras", () => {
  it("a busca: sala sem acento, TAG, marca, o código do QR, várias palavras", () => {
    const achar = (b: string) => LISTA.filter((o) => bateBusca(o, b)).map((o) => o.id);
    expect(achar("recepcao")).toEqual(["eR"]);
    expect(achar("0042")).toEqual(["eD"]);
    expect(achar("tag 0042")).toEqual(["eD"]);
    expect(achar("outra")).toEqual(["eS"]);
    expect(achar("qr-0042")).toEqual(["eD"]);
    expect(achar("bloco 2 secre")).toEqual(["eS"]);
    expect(achar("  ")).toHaveLength(4);
  });

  it("por bloco (ordem natural; sem bloco no fim) e, dentro dele, pela sala", () => {
    expect(gruposPorBloco(LISTA).map((g) => [g.bloco, g.itens.map((o) => o.id)])).toEqual([["Bloco 2", ["eR", "eS"]], ["Bloco 10", ["eD"]], [null, ["eX"]]]);
  });

  it("as sugestões: execução, último do chat, QR da foto; sem repetir; só as da lista", () => {
    expect(sugestoesDoSeletor(LISTA, { execucao: "eS", chat: "eD", qr: "eS" }).map((s) => [s.opcao.id, s.motivo])).toEqual([["eS", "EXECUCAO"], ["eD", "CHAT"]]);
    expect(sugestoesDoSeletor(LISTA, { execucao: "fora", qr: "eR" }).map((s) => s.motivo)).toEqual(["QR"]);
    expect(sugestoesDoSeletor(LISTA, {})).toEqual([]);
  });
});

/* ───────── na tela ───────── */
let root: Root | undefined;
afterEach(() => { if (root) act(() => root!.unmount()); root = undefined; document.body.innerHTML = ""; });
const esperar = () => act(async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); await new Promise((r) => setTimeout(r, 0)); });
const $ = (s: string) => document.querySelector(s) as HTMLElement | null;
const $$ = (s: string) => [...document.querySelectorAll(s)] as HTMLElement[];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
async function clicar(el: Element | null) { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); }
async function montar(el: React.ReactElement) {
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => { root!.render(el); });
  await esperar();
}
async function digitarBusca(valor: string) {
  const el = $("[data-busca-equipamento]") as HTMLInputElement;
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, valor); el.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
}

describe("o seletor na tela", () => {
  async function seletor(props: Record<string, unknown> = {}) {
    const { SeletorEquipamento } = await import("@/components/equipamento/seletor-equipamento");
    const onEscolher = vi.fn(); const onFechar = vi.fn();
    await montar(createElement(SeletorEquipamento, { opcoes: LISTA, valor: "eS", onEscolher, onFechar, urlFoto: (id: string) => `/capa/${id}`, ...props }));
    return { onEscolher, onFechar };
  }

  it("em portal no body; sugestões no topo; agrupado por bloco com a sala grande e o equipamento pequeno; a miniatura do cadastro; \"Sem equipamento\" no fim", async () => {
    await seletor({ sugestoes: { execucao: "eD", chat: "eR" } });
    expect($("[data-seletor-equipamento]")!.parentElement).toBe(document.body);
    expect($$("[data-sugestoes-equipamento] [data-opcao-equipamento]").map((b) => [b.getAttribute("data-opcao-equipamento"), b.getAttribute("data-sugestao")]))
      .toEqual([["eD", "Em execução"], ["eR", "Último no chat"]]);
    expect($$("[data-bloco]").map((s) => [s.getAttribute("data-bloco"), txt(s.querySelector("h3"))])).toEqual([["Bloco 2", "Bloco 2"], ["Bloco 10", "Bloco 10"], ["", "Sem bloco"]]);
    const d = $("[data-bloco='Bloco 10'] [data-opcao-equipamento='eD']")!;
    expect(txt(d.querySelector("[data-sala]"))).toBe("Diretoria");
    expect(d.querySelector("[data-sala]")!.className).toMatch(/text-base/);
    expect(txt(d.querySelector("[data-detalhe-equipamento]"))).toBe("Split 9.000 · TAG 0042 · Marca Fria");
    expect(d.querySelector("[data-miniatura-cadastro]")!.getAttribute("src")).toBe("/capa/eD");
    expect($("[data-bloco='Bloco 2'] [data-opcao-equipamento='eS'] [data-miniatura-cadastro]")).toBeNull(); // sem foto: o ícone
    expect($("[data-bloco='Bloco 2'] [data-opcao-equipamento='eS'] [data-icone-equipamento]")).not.toBeNull();
    expect($("[data-bloco='Bloco 2'] [data-opcao-equipamento='eS']")!.getAttribute("aria-checked")).toBe("true");
    const todas = $$("[data-opcao-equipamento]");
    expect(todas.at(-1)!.getAttribute("data-opcao-equipamento")).toBe("sem");
    expect(txt(todas.at(-1)!)).toBe("Sem equipamento");
  });

  it("a miniatura que não carrega vira o ícone", async () => {
    await seletor();
    const img = $("[data-opcao-equipamento='eD'] [data-miniatura-cadastro]")!;
    await act(async () => { img.dispatchEvent(new Event("error")); });
    expect($("[data-opcao-equipamento='eD'] [data-miniatura-cadastro]")).toBeNull();
    expect($("[data-opcao-equipamento='eD'] [data-icone-equipamento]")).not.toBeNull();
  });

  it("a busca filtra (as sugestões saem); nada achado: o aviso, e \"Sem equipamento\" continua", async () => {
    await seletor({ sugestoes: { execucao: "eD" } });
    await digitarBusca("recepcao");
    expect($("[data-sugestoes-equipamento]")).toBeNull();
    expect($$("[data-opcao-equipamento]").map((b) => b.getAttribute("data-opcao-equipamento"))).toEqual(["eR", "sem"]);
    await digitarBusca("cozinha");
    expect(txt($("[data-busca-vazia]"))).toBe("Nenhum resultado para “cozinha”.Limpar pesquisa");
    expect($("[data-opcao-equipamento='sem']")).not.toBeNull();
  });

  it("escolher (ou \"Sem equipamento\") entrega e fecha", async () => {
    const { onEscolher, onFechar } = await seletor();
    await clicar($("[data-opcao-equipamento='eR']"));
    expect(onEscolher).toHaveBeenCalledWith("eR");
    expect(onFechar).toHaveBeenCalled();
    await clicar($("[data-opcao-equipamento='sem']"));
    expect(onEscolher).toHaveBeenLastCalledWith(null);
  });

  it("o leitor de QR: o QR de um equipamento da lista escolhe; de fora, o aviso; sem quem resolva, sem o botão", async () => {
    const resolverQr = vi.fn((v: string) => (v === "tok-eS" ? "eS" : null));
    const { onEscolher } = await seletor({ resolverQr });
    qr.valor = "tok-eS";
    await clicar($("[data-ler-qr-seletor]"));
    await clicar($("[data-scanner-falso]"));
    expect(onEscolher).toHaveBeenCalledWith("eS");
    qr.valor = "tok-outro";
    await clicar($("[data-ler-qr-seletor]"));
    await clicar($("[data-scanner-falso]"));
    expect(txt($("[data-aviso-seletor]"))).toBe("Este QR não é de um equipamento desta OS.");
    act(() => root!.unmount()); root = undefined; document.body.innerHTML = "";
    await seletor();
    expect($("[data-ler-qr-seletor]")).toBeNull();
  });
});

describe("o chip embaixo da foto", () => {
  const A = { id: "eA", titulo: "Diretoria · Split 9.000", sala: "Diretoria", equipamento: "Split 9.000" };
  const B = { id: "eB", titulo: "Secretaria · Split 12.000", sala: "Secretaria", equipamento: "Split 12.000" };
  async function caixa(props: Record<string, unknown>) {
    const { ConversaChat } = await import("@/components/chat/conversa");
    const onEnviar = vi.fn(async () => null as string | null);
    await montar(createElement(ConversaChat, { mensagens: [], onEnviar, urlFoto: () => "", osDaMensagem: "os1", ...props }));
    const input = $("[data-input-foto]") as HTMLInputElement;
    Object.defineProperty(input, "files", { configurable: true, value: [new File(["x"], "f.jpg", { type: "image/jpeg" })] });
    await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
    await esperar();
    return onEnviar;
  }
  const chip = () => txt($("[data-equipamento-da-foto] [data-rotulo-chip]"));

  it("automático: o rótulo pela sala, o selo \"Automático\" e o porquê no (i), sem a frase na tela", async () => {
    await caixa({ equipamentosDaOs: () => ({ equipamentos: [A], emAndamento: null }) });
    expect(chip()).toBe("Diretoria · Split 9.000");
    expect(txt($("[data-selo-automatico]"))).toBe("Automático");
    expect(txt($("[data-escrever]"))).not.toContain(MOTIVO_EQUIPAMENTO.UNICO);
    await clicar($("[data-equipamento-da-foto] [data-dica]"));
    expect(txt($("[data-dica-texto]"))).toBe(MOTIVO_EQUIPAMENTO.UNICO);
  });

  it("tocar abre o seletor com as sugestões (execução e último do chat); trocar tira o \"Automático\"; \"Desfazer\" volta", async () => {
    const anterior = { id: "m1", clientId: "m1", texto: "", autor: "João", origem: "APP", criadoEm: new Date().toISOString(), meu: true, os: { id: "os1", numero: "OS-1", cliente: "" },
      foto: { id: "f1", miniatura: "data:image/jpeg;base64,TQ==", equipamento: { id: "eB", titulo: B.titulo } } };
    const onEnviar = await caixa({ origem: "APP", mensagens: [anterior], equipamentosDaOs: () => ({ equipamentos: [A, B], emAndamento: "eA" }) });
    expect(chip()).toBe("Diretoria · Split 9.000"); // a atividade em andamento
    await clicar($("[data-abrir-seletor-equipamento]"));
    expect($$("[data-sugestoes-equipamento] [data-opcao-equipamento]").map((b) => [b.getAttribute("data-opcao-equipamento"), b.getAttribute("data-sugestao")]))
      .toEqual([["eA", "Em execução"], ["eB", "Último no chat"]]);
    await clicar($("[data-sugestoes-equipamento] [data-opcao-equipamento='eB']"));
    expect(chip()).toBe("Secretaria · Split 12.000");
    expect($("[data-selo-automatico]")).toBeNull();
    await clicar($("[data-desfazer-equipamento]"));
    expect(chip()).toBe("Diretoria · Split 9.000");
    expect(txt($("[data-selo-automatico]"))).toBe("Automático");
    expect($("[data-desfazer-equipamento]")).toBeNull();
    await clicar($("[data-enviar-mensagem]"));
    expect((onEnviar.mock.calls[0] as unknown[])[0]).not.toHaveProperty("equipamentoId"); // desfeito: as regras decidem
  });
});
