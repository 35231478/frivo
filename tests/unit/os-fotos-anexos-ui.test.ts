// @vitest-environment happy-dom
/**
 * "Fotos & Anexos do serviço" (aba Relatórios & Anexos da OS) num DOM de verdade (happy-dom), API simulada:
 *  - uma seção por equipamento da OS + "Geral da OS", com as fotos de TODAS as origens (execução,
 *    serviço adicional, enviadas), legenda, atividade e quem/quando; documentos à parte;
 *  - lightbox: abre na foto, passa com as setas, baixa, fecha no Esc;
 *  - foto nova exige a foto, a referência e a legenda (sem isso nem chama o servidor); comprime no
 *    navegador; entra na seção certa com toast;
 *  - excluir: confirmação da casa, rota certa por origem, foto de atividade concluída travada;
 *  - sem permissão de editar: só olha.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais, permissoesVazias } from "@/lib/permissoes";
import type { Galeria } from "@/lib/os/galeria";

const avisos = vi.hoisted(() => ({ toast: vi.fn(), confirmar: vi.fn(async () => true) }));
// pronto-janeiro-3: excluir e editar a legenda atualizam a página (o Histórico da OS mostra na hora)
const roteador = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: roteador.refresh, push: vi.fn(), replace: vi.fn() }), usePathname: () => "/ordens/os1", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/ui/avisos", () => ({ toast: avisos.toast, confirmar: avisos.confirmar }));
// O mock nasce UMA vez (hoisted): se a fábrica do vi.mock rodar 2× ao mesmo tempo (import dinâmico da tela + o do
// teste, num CI lento), as duas cópias do módulo usam a mesma função — o teste confere as chamadas certas.
const reduzirImagemMock = vi.hoisted(() => vi.fn(async (..._a: unknown[]) => ({ imagem: { dataUrl: "data:image/jpeg;base64,/9j/RkFLRQ==", largura: 10, altura: 10, bytes: 9 }, qualidade: {} })));
vi.mock("@/lib/imagem-cliente", async (original) => ({
  ...(await original<typeof import("@/lib/imagem-cliente")>()),
  FOTO_GALERIA: { ladoMax: 1280, qualidade: 0.8 },
  reduzirImagem: reduzirImagemMock,
}));

let root: Root;
let caixa: HTMLDivElement;
let excluidos: unknown[] = [];
let respostas: Record<string, { status: number; corpo: unknown }>;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];

beforeAll(async () => {
  // Um de cada vez, com os avisos primeiro: importar em paralelo cria duas cópias do módulo
  // simulado e o teste passaria a ler um `toast` que não é o da tela
  await import("@/components/ui/avisos");
  for (const m of [
    () => import("@/components/os/os-fotos-anexos"),
    () => import("@/components/providers/permissoes-provider"),
  ]) await m();
}, 120_000);
beforeEach(() => {
  chamadas.length = 0;
  avisos.toast.mockClear(); avisos.confirmar.mockClear(); avisos.confirmar.mockImplementation(async () => true); roteador.refresh.mockClear();
  respostas = {}; excluidos = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    // A lista de "Excluídos" se lê sozinha ao abrir: não é ação da pessoa
    if (metodo === "GET" && url.startsWith("/api/anexos-excluidos")) return new Response(JSON.stringify(excluidos), { status: 200 });
    chamadas.push({ url, metodo, corpo: init.body });
    const r = respostas[`${metodo} ${url}`] ?? { status: 200, corpo: { ok: true } };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); });

const foto = (chave: string, extra: Record<string, unknown>) => {
  const [origem, id] = chave.split(":");
  return {
    chave, origem, id, src: `/img/${id}`, baixar: `/baixar/${id}`, legenda: "Foto", equipamentoId: null, atividade: null, item: null, momento: null,
    enviadoPor: "Ana Souza", enviadoEm: "2026-10-20T13:00:00.000Z", ...extra,
  };
};
const GALERIA = (): Galeria => ({
  equipamentos: [{ id: "eqA", titulo: "Split Recepção", detalhe: "Daikin FTXS · TAG AC-01" }, { id: "eqB", titulo: "Split Sala 2", detalhe: null }],
  fotos: [
    foto("EXECUCAO:f2", { legenda: "Checklist: Limpeza dos filtros", equipamentoId: "eqA", item: "Limpeza dos filtros", atividade: { id: "a2", titulo: "Visita anterior", aberta: false }, enviadoPor: "João Silva", enviadoEm: "2026-10-21T10:00:00.000Z" }),
    foto("EXECUCAO:f1", { legenda: "Antes do serviço", equipamentoId: "eqA", momento: "ANTES", atividade: { id: "a1", titulo: "Preventiva mensal", aberta: true }, enviadoPor: "João Silva" }),
    foto("ANEXO:an1", { legenda: "Fachada do prédio", enviadoEm: "2026-10-22T10:00:00.000Z" }),
    foto("ANEXO:an0", { legenda: "Foto enviada (sem legenda)", semReferencia: true, enviadoPor: null, enviadoEm: "2026-10-01T10:00:00.000Z" }),
  ] as Galeria["fotos"],
  documentos: [{ id: "d1", nome: "laudo-art.pdf", tipo: "application/pdf", tamanho: 2048, legenda: null, enviadoPor: "Ana Souza", enviadoEm: "2026-10-22T10:00:00.000Z", src: "/doc/d1?inline=1", baixar: "/doc/d1" }],
});

async function montar(galeria = GALERIA(), permissoes = permissoesTotais(), onMudou = vi.fn()) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const { OsFotosAnexos } = await import("@/components/os/os-fotos-anexos");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: createElement(OsFotosAnexos, { osId: "os1", galeria, onMudou }) })); });
  await esperar();
  return onMudou;
}
const esperar = () => act(async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(sel: string, base: ParentNode = document) => base.querySelector(sel) as T | null;
const $$ = (sel: string, base: ParentNode = document) => [...base.querySelectorAll(sel)];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/ /g, " ").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { expect(el).not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const secao = (chave: string) => $(`[data-secao-fotos="${chave}"]`)!;
const fotosDa = (chave: string) => $$("[data-foto]", secao(chave)).map((f) => f.getAttribute("data-foto"));
async function tecla(key: string) { await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })); }); await esperar(); }
async function digitar(el: Element | null, v: string) {
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
}
async function escolher(el: Element | null, v: string) {
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("change", { bubbles: true })); });
  await esperar();
}
async function anexar(input: Element | null, arquivo: File) {
  expect(input).not.toBeNull();
  await act(async () => {
    Object.defineProperty(input, "files", { value: [arquivo], configurable: true });
    input!.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await esperar(); await esperar();
}

describe("galeria por equipamento", () => {
  it("uma seção por equipamento da OS (inclusive o sem foto) + Geral da OS por último; fotos da mais antiga para a mais nova", async () => {
    await montar();
    expect($$("[data-secao-fotos]").map((s) => s.getAttribute("data-secao-fotos"))).toEqual(["eqA", "eqB", "GERAL"]);
    expect(txt($("h4", secao("eqA")))).toBe("Split Recepção");
    expect(txt(secao("eqA"))).toContain("Daikin FTXS · TAG AC-01");
    expect(fotosDa("eqA")).toEqual(["EXECUCAO:f1", "EXECUCAO:f2"]);
    expect(fotosDa("eqB")).toEqual([]);
    expect(txt($("[data-secao-vazia]", secao("eqB")))).toBe("Nenhuma foto deste equipamento.");
    expect(fotosDa("GERAL")).toEqual(["ANEXO:an0", "ANEXO:an1"]);
    expect(txt($("[data-resumo-fotos]"))).toBe("4 fotos em 1 equipamento · 1 documento");
  });

  it("cada foto: miniatura, legenda, de onde veio, atividade e quem/quando", async () => {
    await montar();
    const f2 = $('[data-foto="EXECUCAO:f2"]')!;
    expect(txt($("[data-legenda]", f2))).toBe("Checklist: Limpeza dos filtros");
    expect(txt(f2)).toContain("Execução");
    expect(txt(f2)).toContain("Visita anterior");
    expect(txt(f2)).toContain("João Silva · 21/10/2026 às 07:00"); // horário de Brasília
    expect($("img", f2)!.getAttribute("src")).toBe("/img/f2");
    expect(txt($('[data-foto="ANEXO:an0"]'))).toContain("Sem referência");
    expect(txt($('[data-foto="ANEXO:an0"]'))).toContain("Autor não registrado");
    expect(txt($('[data-foto="ANEXO:an1"]'))).toContain("Escritório");
  });

  it("T2 (20): a foto escolhida da galeria do celular aparece marcada, com a data em que foi tirada", async () => {
    const g = GALERIA();
    g.fotos.push(foto("ANEXO:an9", { legenda: "Foto do serviço", atividade: { id: "a1", titulo: "Preventiva mensal", aberta: true }, enviadoPor: "João Silva", galeria: { tiradaEm: "2026-10-19T17:30:00.000Z" } }) as Galeria["fotos"][number]);
    g.fotos.push(foto("ANEXO:an8", { legenda: "Foto do serviço", atividade: { id: "a1", titulo: "Preventiva mensal", aberta: true }, galeria: { tiradaEm: null } }) as Galeria["fotos"][number]);
    await montar(g);
    expect(txt($('[data-foto="ANEXO:an9"] [data-foto-da-galeria]'))).toBe("Da galeria · tirada em 19/10/2026 às 14:30");
    expect(txt($('[data-foto="ANEXO:an8"] [data-foto-da-galeria]'))).toBe("Da galeria");
    expect($('[data-foto="ANEXO:an1"] [data-foto-da-galeria]')).toBeNull();
    // A data aparece inteira a 390 px: a linha quebra antes dela, nunca a corta (sem truncate/ellipsis)
    const linha = $('[data-foto="ANEXO:an9"] [data-foto-da-galeria]')!;
    expect(linha.className).not.toMatch(/truncate|line-clamp|text-ellipsis|overflow-hidden|whitespace-nowrap/);
    const data = $("[data-data-galeria]", linha)!;
    expect(txt(data)).toBe("19/10/2026 às 14:30");
    expect(data.className).toMatch(/\bwhitespace-nowrap\b/);
    expect(data.className).not.toMatch(/truncate|line-clamp|text-ellipsis|overflow-hidden/);
    expect($('[data-foto="ANEXO:an8"] [data-data-galeria]')).toBeNull();
  });

  it("documentos ficam à parte, com ver/baixar/excluir", async () => {
    await montar();
    const d = $('[data-documento="d1"]')!;
    expect(txt(d)).toContain("laudo-art.pdf");
    expect(txt(d)).toContain("2 KB");
    expect($('a[aria-label="Baixar laudo-art.pdf"]', d)!.getAttribute("href")).toBe("/doc/d1");
    expect($('a[aria-label="Ver laudo-art.pdf"]', d)!.getAttribute("href")).toBe("/doc/d1?inline=1");
  });

  it("estado vazio: sem fotos nem documentos explica de onde as fotos vêm", async () => {
    await montar({ equipamentos: [], fotos: [], documentos: [] });
    expect(txt($("[data-resumo-fotos]"))).toContain("As da execução (checklist, antes e depois) entram aqui sozinhas");
    expect($$("[data-secao-fotos]").map((s) => s.getAttribute("data-secao-fotos"))).toEqual(["GERAL"]);
    expect($("[data-documentos-vazio]")).not.toBeNull();
  });
});

describe("lightbox", () => {
  it("abre na foto clicada, passa com as setas (dentro do equipamento), baixa e fecha no Esc", async () => {
    await montar();
    await clicar($('[data-foto="EXECUCAO:f1"] button[aria-label^="Ampliar"]'));
    const lb = () => $("[data-lightbox]");
    expect(lb()!.getAttribute("role")).toBe("dialog");
    expect(txt($("[data-lightbox-legenda]"))).toBe("Antes do serviço");
    expect(txt(lb())).toContain("Split Recepção");
    expect(txt(lb())).toContain("Atividade: Preventiva mensal");
    expect(txt(lb())).toContain("1 de 2");
    const baixar = $<HTMLAnchorElement>("[data-lightbox-baixar]")!;
    expect(baixar.getAttribute("href")).toBe("/baixar/f1");
    expect(baixar.getAttribute("download")).toMatch(/^antes-do-servico-.+\.jpg$/);
    await tecla("ArrowRight");
    expect(txt($("[data-lightbox-legenda]"))).toBe("Checklist: Limpeza dos filtros");
    await tecla("ArrowRight"); // volta ao começo
    expect(txt($("[data-lightbox-legenda]"))).toBe("Antes do serviço");
    await clicar($('[data-lightbox] button[aria-label="Foto anterior"]'));
    expect(txt($("[data-lightbox-legenda]"))).toBe("Checklist: Limpeza dos filtros");
    await tecla("Escape");
    expect(lb()).toBeNull();
  });
});

describe("excluir", () => {
  it("foto da execução: confirma, chama a rota da origem, some e avisa; anexo vai pela rota do anexo", async () => {
    const onMudou = await montar();
    await clicar($('[data-foto="EXECUCAO:f1"] [data-excluir-foto]'));
    expect(avisos.confirmar).toHaveBeenCalledWith(expect.objectContaining({ perigo: true, titulo: "Excluir foto?" }));
    expect(chamadas.map((c) => `${c.metodo} ${c.url}`)).toEqual(["DELETE /api/ordens/os1/fotos/f1?origem=EXECUCAO"]);
    expect(fotosDa("eqA")).toEqual(["EXECUCAO:f2"]);
    expect(avisos.toast).toHaveBeenCalledWith("Foto excluída.");
    expect(roteador.refresh).toHaveBeenCalledTimes(1);
    expect(onMudou).toHaveBeenLastCalledWith(expect.objectContaining({ fotos: expect.not.arrayContaining([expect.objectContaining({ chave: "EXECUCAO:f1" })]) }));

    await clicar($('[data-foto="ANEXO:an1"] [data-excluir-foto]'));
    expect(chamadas.at(-1)).toMatchObject({ metodo: "DELETE", url: "/api/ordens/os1/anexos/an1" });
    expect(fotosDa("GERAL")).toEqual(["ANEXO:an0"]);
  });

  it("foto de atividade concluída: botão travado dizendo por quê; cancelar a confirmação não exclui; erro do servidor mantém a foto", async () => {
    await montar();
    const travado = $<HTMLButtonElement>('[data-foto="EXECUCAO:f2"] [data-excluir-foto]')!;
    expect(travado.disabled).toBe(true);
    expect(travado.getAttribute("aria-label")).toContain("Atividade concluída: reabra a atividade");

    avisos.confirmar.mockImplementationOnce(async () => false);
    await clicar($('[data-foto="EXECUCAO:f1"] [data-excluir-foto]'));
    expect(chamadas).toEqual([]);

    respostas["DELETE /api/ordens/os1/fotos/f1?origem=EXECUCAO"] = { status: 409, corpo: { erro: "Atividade concluída: reabra a atividade para alterar a execução." } };
    await clicar($('[data-foto="EXECUCAO:f1"] [data-excluir-foto]'));
    expect(fotosDa("eqA")).toEqual(["EXECUCAO:f1", "EXECUCAO:f2"]);
    expect(avisos.toast).toHaveBeenCalledWith("Atividade concluída: reabra a atividade para alterar a execução.", "erro");
  });

  it("documento: confirma e exclui", async () => {
    await montar();
    await clicar($('button[aria-label="Excluir laudo-art.pdf"]'));
    expect(chamadas.at(-1)).toMatchObject({ metodo: "DELETE", url: "/api/ordens/os1/anexos/d1" });
    expect($('[data-documento="d1"]')).toBeNull();
    expect($("[data-documentos-vazio]")).not.toBeNull();
  });
});

describe("adicionar foto", () => {
  /** 24/12: "Adicionar foto" abre direto a escolha do arquivo; a janela vem depois, já com as fotos */
  async function escolher(gatilho: Element | null, arquivos: File[]) {
    const input = $("[data-escolher-foto]") as HTMLInputElement;
    const clique = vi.spyOn(input, "click").mockImplementation(() => {});
    await clicar(gatilho);
    expect(clique).toHaveBeenCalledTimes(1);
    expect($("[data-modal-foto]")).toBeNull();
    clique.mockRestore();
    await act(async () => { Object.defineProperty(input, "files", { value: arquivos, configurable: true }); input.dispatchEvent(new Event("change", { bubbles: true })); });
    await vi.waitFor(() => expect($("[data-modal-foto]")).not.toBeNull());
  }
  const jpg = (nome = "IMG_1.jpg") => new File([new Uint8Array([0xff, 0xd8, 0xff])], nome, { type: "image/jpeg" });

  it("exige referência e legenda (sem isso não chama o servidor); aberto pela seção, já vem com o equipamento", async () => {
    await montar();
    await escolher($("[data-adicionar-foto]"), [jpg()]);
    const modal = $("[data-modal-foto]")!;
    expect($<HTMLSelectElement>("[data-referencia-foto]", modal)!.value).toBe("");
    // opções: equipamentos da OS + Geral
    expect([...$<HTMLSelectElement>("[data-referencia-foto]", modal)!.options].map((o) => o.value)).toEqual(["", "eqA", "eqB", "GERAL"]);
    await vi.waitFor(() => expect($("[data-previa-foto]")).not.toBeNull(), { timeout: 3000 });
    await clicar($("[data-enviar-foto]", modal));
    expect(txt($("[data-erro-foto]"))).toContain("Escolha a que a foto se refere");
    expect(txt($("[data-erro-foto]"))).toContain("Escreva uma legenda");
    expect($("[data-erro-foto]")!.getAttribute("role")).toBe("alert");
    expect(chamadas).toEqual([]);
    await clicar($('button[aria-label="Fechar"]'));

    await escolher($("[data-adicionar-foto-secao]", secao("eqB")), [jpg()]);
    expect($<HTMLSelectElement>("[data-referencia-foto]")!.value).toBe("eqB");
  });

  it("OS sem equipamento: a referência já vem “Geral da OS” e o cursor vai à legenda", async () => {
    await montar({ ...GALERIA(), equipamentos: [], fotos: [] });
    await escolher($("[data-adicionar-foto]"), [jpg()]);
    expect($<HTMLSelectElement>("[data-referencia-foto]")!.value).toBe("GERAL");
    await vi.waitFor(() => expect(document.activeElement).toBe($("[data-legenda-foto]")), { timeout: 3000 });
  });

  it("comprime no navegador, envia com a referência e a legenda e a foto entra na seção certa com toast", async () => {
    const onMudou = await montar();
    respostas["POST /api/ordens/os1/anexos"] = { status: 201, corpo: { tipo: "foto", foto: foto("ANEXO:novo", { legenda: "Placa da condensadora", equipamentoId: "eqB", enviadoEm: "2026-10-26T12:00:00.000Z" }) } };
    reduzirImagemMock.mockClear();
    await escolher($("[data-adicionar-foto-secao]", secao("eqB")), [jpg("IMG_9999.jpg")]);
    // A tela carrega a compressão com import() dinâmico: a 1ª carga pode levar mais que alguns ticks (CI lento).
    // Espera a chamada de verdade e a prévia que vem dela, em vez de um número fixo de ticks.
    await vi.waitFor(() => expect(reduzirImagemMock).toHaveBeenCalled(), { timeout: 3000 });
    await vi.waitFor(() => expect($("[data-previa-foto]")).not.toBeNull(), { timeout: 3000 });
    await esperar();
    expect(reduzirImagemMock.mock.calls.map((c) => [(c[0] as File).name, c[1], c[2]])).toEqual([["IMG_9999.jpg", 1280, 0.8]]);
    expect($("[data-previa-foto]")!.getAttribute("src")).toBe("data:image/jpeg;base64,/9j/RkFLRQ==");
    await digitar($("[data-legenda-foto]"), "Placa da condensadora");
    await clicar($("[data-enviar-foto]"));

    const post = chamadas.find((c) => c.metodo === "POST")!;
    expect(post.url).toBe("/api/ordens/os1/anexos");
    const fd = post.corpo as FormData;
    expect(fd.get("referencia")).toBe("eqB");
    expect(fd.get("legenda")).toBe("Placa da condensadora");
    const arquivo = fd.get("arquivo") as File;
    expect(arquivo.type).toBe("image/jpeg");
    expect(arquivo.name).toMatch(/^placa-da-condensadora-.+\.jpg$/);
    expect(new Uint8Array(await arquivo.arrayBuffer())).toEqual(new Uint8Array([0xff, 0xd8, 0xff, ...new TextEncoder().encode("FAKE")]));

    expect($("[data-modal-foto]")).toBeNull();
    expect(fotosDa("eqB")).toEqual(["ANEXO:novo"]);
    expect(avisos.toast).toHaveBeenCalledWith("Foto adicionada em “Split Sala 2”.");
    expect(onMudou).toHaveBeenCalled();
  });

  it("30 fotos de uma vez: uma por pedido, com a mesma referência e legenda; as que falham ficam na janela para enviar de novo", async () => {
    await montar();
    expect($("[data-escolher-foto]")!.hasAttribute("multiple")).toBe(true);
    const trinta = Array.from({ length: 30 }, (_, i) => new File([new Uint8Array([0xff, 0xd8, 0xff, i])], `IMG_${i}.HEIC`, { type: i % 2 ? "" : "image/heic" })); // no Windows, sem tipo
    await escolher($("[data-adicionar-foto-secao]", secao("eqB")), trinta);
    await vi.waitFor(() => expect($$("[data-previa-foto]")).toHaveLength(30), { timeout: 5000 });
    await digitar($("[data-legenda-foto]"), "Dutos do 3º andar");
    let n = 0;
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
      if (init.method !== "POST") return new Response("[]");
      n++; chamadas.push({ url, metodo: "POST", corpo: init.body });
      if (n === 3) throw new TypeError("sem rede");
      return new Response(JSON.stringify({ tipo: "foto", foto: foto(`ANEXO:n${n}`, { equipamentoId: "eqB" }) }), { status: 201 });
    }));
    await act(async () => { ($("[data-enviar-foto]") as HTMLElement).click(); });
    // Caiu na 3ª: as que faltavam não são tentadas às cegas; ficam na janela, com o que já foi digitado
    await vi.waitFor(() => expect(txt($("[data-erro-foto]"))).toBe("28 fotos não enviadas. Sem conexão: não foi enviado. Tente de novo."), { timeout: 5000 });
    expect($$("[data-previa-foto]")).toHaveLength(28);
    expect(fotosDa("eqB")).toHaveLength(2);
    await act(async () => { ($("[data-enviar-foto]") as HTMLElement).click(); });
    await vi.waitFor(() => expect($("[data-modal-foto]")).toBeNull(), { timeout: 5000 });
    expect(fotosDa("eqB")).toHaveLength(30);
    expect(new Set(chamadas.map((c) => (c.corpo as FormData).get("legenda")))).toEqual(new Set(["Dutos do 3º andar"]));
  });

  it("vídeo no lugar da foto: recusado na hora, dizendo o que fazer; as fotos boas entram na janela", async () => {
    await montar();
    const mp4 = new File([new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d])], "obra.mp4", { type: "video/mp4" });
    await escolher($("[data-adicionar-foto]"), [mp4, jpg("ok.jpg")]);
    await vi.waitFor(() => expect($$("[data-previa-foto]")).toHaveLength(1), { timeout: 5000 });
    expect(txt($("[data-erro-foto]"))).toContain("“obra.mp4”: ");
    expect(txt($("[data-erro-foto]"))).toMatch(/[Vv]ídeo/);
  });

  it("excluído recupera: a lista abre, volta para a seção e a contagem some", async () => {
    excluidos = [{ id: "an5", nome: "split.jpg", tipo: "image/jpeg", tamanho: 9, excluidoEm: "2026-10-22T12:00:00.000Z", excluidoPor: "Ana Souza" }];
    respostas["POST /api/anexos-excluidos?origem=OS&dono=os1"] = { status: 200, corpo: { tipo: "foto", foto: foto("ANEXO:an5", { equipamentoId: "eqB" }) } };
    await montar();
    expect(txt($("[data-anexos-excluidos]"))).toBe("Excluídos (1)");
    await clicar($("[data-anexos-excluidos]"));
    expect(txt($("[data-anexo-excluido]"))).toContain("Excluído em 22/10/2026 às 09:00 por Ana Souza");
    await clicar($("[data-recuperar-anexo]"));
    expect(JSON.parse(chamadas.at(-1)!.corpo)).toEqual({ id: "an5" });
    expect(fotosDa("eqB")).toEqual(["ANEXO:an5"]);
    expect($("[data-anexos-excluidos]")).toBeNull();
  });

  it("documento: o servidor recusa → toast de erro; aceita → entra em Documentos", async () => {
    await montar();
    await anexar($('input[aria-label="Arquivo do documento"]'), new File(["x"], "virus.exe", { type: "application/octet-stream" }));
    expect(chamadas).toEqual([]); // recusado antes de enviar
    expect(txt($("[data-envio-falha]"))).toBe("“virus.exe”: Tipo de arquivo não permitido. Envie PDF, DOC, XLS ou imagem (JPG, PNG, WEBP).");
    respostas["POST /api/ordens/os1/anexos"] = { status: 400, corpo: { erro: "Tipo de arquivo não permitido." } };
    await anexar($('input[aria-label="Arquivo do documento"]'), new File(["%PDF-1.7"], "laudo.pdf", { type: "application/pdf" }));
    expect($$("[data-envio-falha]").map(txt)).toEqual(["“laudo.pdf”: Tipo de arquivo não permitido."]);
    respostas["POST /api/ordens/os1/anexos"] = { status: 201, corpo: { tipo: "documento", documento: { id: "d2", nome: "orcamento.xlsx", tipo: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", tamanho: 4096, legenda: null, enviadoPor: "Ana Souza", enviadoEm: "2026-10-26T12:00:00.000Z", src: "/doc/d2?inline=1", baixar: "/doc/d2" } } };
    await anexar($('input[aria-label="Arquivo do documento"]'), new File([new Uint8Array([0x50, 0x4b, 3, 4, 0, 0])], "orcamento.xlsx"));
    expect($$("[data-documento]").map((d) => d.getAttribute("data-documento"))).toEqual(["d2", "d1"]);
    expect(avisos.toast).toHaveBeenCalledWith("“orcamento.xlsx” adicionado.");
  });
});

describe("permissão", () => {
  it("sem editar a OS: vê tudo, sem adicionar nem excluir", async () => {
    const p = permissoesVazias() as any;
    p.ordens = { ...p.ordens, visualizar: true };
    await montar(GALERIA(), p);
    expect($$("[data-foto]")).toHaveLength(4);
    expect($("[data-adicionar-foto]")).toBeNull();
    expect($("[data-adicionar-documento]")).toBeNull();
    expect($("[data-adicionar-foto-secao]")).toBeNull();
    expect($("[data-excluir-foto]")).toBeNull();
    expect($("[data-editar-legenda]")).toBeNull();
    expect($('button[aria-label="Excluir laudo-art.pdf"]')).toBeNull();
  });
});

describe("editar a legenda (Leva F)", () => {
  const lapis = (chave: string) => $(`[data-foto="${chave}"] [data-editar-legenda]`);
  it("em toda foto (também de atividade concluída); abre com a legenda atual e salva pela rota da origem; a galeria mostra a nova", async () => {
    respostas["PATCH /api/ordens/os1/fotos/f2?origem=EXECUCAO"] = { status: 200, corpo: { legenda: "Filtros lavados e secos" } };
    const onMudou = await montar();
    expect($$("[data-editar-legenda]")).toHaveLength(4);
    expect(lapis("EXECUCAO:f2")?.getAttribute("title")).toBe("Editar legenda");
    await clicar(lapis("EXECUCAO:f2"));
    const campo = $<HTMLInputElement>("[data-legenda-nova]")!;
    expect(campo.value).toBe("Checklist: Limpeza dos filtros");
    await digitar(campo, "  Filtros lavados   e secos ");
    await clicar($("[data-salvar-legenda]"));
    expect(chamadas.map((c) => [c.metodo, c.url, c.corpo && JSON.parse(c.corpo)])).toEqual([["PATCH", "/api/ordens/os1/fotos/f2?origem=EXECUCAO", { legenda: "Filtros lavados e secos" }]]);
    expect($("[data-modal-legenda]")).toBeNull();
    expect(txt($('[data-foto="EXECUCAO:f2"] [data-legenda]'))).toBe("Filtros lavados e secos");
    expect(avisos.toast).toHaveBeenCalledWith("Legenda atualizada.");
    expect(onMudou).toHaveBeenCalled();
    expect(roteador.refresh).toHaveBeenCalledTimes(1);
  });
  it("anexo antigo sem legenda abre vazio; legenda inválida não chama o servidor; o erro do servidor aparece no modal", async () => {
    respostas["PATCH /api/ordens/os1/fotos/an1?origem=ANEXO"] = { status: 403, corpo: { erro: "Sem permissão para editar a OS. Fale com o administrador." } };
    await montar();
    await clicar(lapis("ANEXO:an0"));
    expect($<HTMLInputElement>("[data-legenda-nova]")!.value).toBe("");
    await clicar($("[data-salvar-legenda]"));
    expect(chamadas).toEqual([]);
    expect(txt($("[data-erro-legenda]"))).toBe("Escreva uma legenda para a foto (de 2 a 200 caracteres).");
    await clicar([...document.querySelectorAll("[data-modal-legenda] button")].find((b) => txt(b) === "Cancelar") ?? null);
    await clicar(lapis("ANEXO:an1"));
    await digitar($("[data-legenda-nova]"), "Fachada da loja");
    await clicar($("[data-salvar-legenda]"));
    expect(txt($("[data-erro-legenda]"))).toBe("Sem permissão para editar a OS. Fale com o administrador.");
    expect(txt($('[data-foto="ANEXO:an1"] [data-legenda]'))).toBe("Fachada do prédio");
  });
  it("a mesma legenda: fecha sem chamar o servidor", async () => {
    await montar();
    await clicar(lapis("ANEXO:an1"));
    await clicar($("[data-salvar-legenda]"));
    expect([chamadas, $("[data-modal-legenda]")]).toEqual([[], null]);
  });
});

/* ───────── Leva I.2 (11): Restaurar legenda do sistema ───────── */
describe("restaurar a legenda do sistema (Leva I.2)", () => {
  const lapis = (chave: string) => $(`[data-foto="${chave}"] [data-editar-legenda]`);
  const galeria = (): Galeria => {
    const g = GALERIA();
    g.fotos = g.fotos.map((f) => (f.chave === "EXECUCAO:f1" ? { ...f, legenda: "Evaporadora suja", legendaSistema: "Antes do serviço" }
      : f.chave === "EXECUCAO:f2" ? { ...f, legendaSistema: "Checklist: Limpeza dos filtros" } : f));
    return g;
  };
  it("só na foto com legenda do sistema diferente da atual; volta pela mesma rota, com aviso, e a galeria mostra a automática", async () => {
    respostas["PATCH /api/ordens/os1/fotos/f1?origem=EXECUCAO"] = { status: 200, corpo: { legenda: "Antes do serviço" } };
    await montar(galeria());
    // já na automática: sem o botão
    await clicar(lapis("EXECUCAO:f2"));
    expect($("[data-restaurar-legenda]")).toBeNull();
    await clicar([...document.querySelectorAll("[data-modal-legenda] button")].find((b) => txt(b) === "Cancelar") ?? null);
    // anexo: não tem legenda do sistema
    await clicar(lapis("ANEXO:an1"));
    expect($("[data-restaurar-legenda]")).toBeNull();
    await clicar([...document.querySelectorAll("[data-modal-legenda] button")].find((b) => txt(b) === "Cancelar") ?? null);

    await clicar(lapis("EXECUCAO:f1"));
    const b = $("[data-restaurar-legenda]")!;
    expect(txt(b)).toBe("Restaurar legenda do sistema");
    expect(b.getAttribute("title")).toContain("“Antes do serviço”");
    await clicar(b);
    expect(chamadas.map((c) => [c.metodo, c.url, c.corpo && JSON.parse(c.corpo)])).toEqual([["PATCH", "/api/ordens/os1/fotos/f1?origem=EXECUCAO", { restaurar: true }]]);
    expect($("[data-modal-legenda]")).toBeNull();
    expect(txt($('[data-foto="EXECUCAO:f1"] [data-legenda]'))).toBe("Antes do serviço");
    expect(avisos.toast).toHaveBeenCalledWith("Legenda do sistema restaurada.");
    expect(roteador.refresh).toHaveBeenCalledTimes(1);
  });
  it("o servidor recusa: o motivo aparece no modal e a legenda fica", async () => {
    respostas["PATCH /api/ordens/os1/fotos/f1?origem=EXECUCAO"] = { status: 403, corpo: { erro: "Sem permissão para editar a OS. Fale com o administrador." } };
    await montar(galeria());
    await clicar(lapis("EXECUCAO:f1"));
    await clicar($("[data-restaurar-legenda]"));
    expect(txt($("[data-erro-legenda]"))).toBe("Sem permissão para editar a OS. Fale com o administrador.");
    expect(txt($('[data-foto="EXECUCAO:f1"] [data-legenda]'))).toBe("Evaporadora suja");
  });
});
