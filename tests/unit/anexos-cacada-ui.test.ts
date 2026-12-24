// @vitest-environment happy-dom
/**
 * Caçada de anexos e fotos, no navegador: o que acontece com o arquivo antes de sair e quando o envio falha.
 *  - grande demais, vídeo, compactado, vazio: recusado antes do envio, com o motivo; a foto grande é reduzida;
 *  - HEIC: vira JPG quando o navegador abre; quando não abre, segue como arquivo no cadastro e é recusada, com a saída,
 *    onde a imagem precisa aparecer;
 *  - 30 de uma vez: um por pedido; a queda no meio guarda os que faltam e eles saem sozinhos quando a internet volta;
 *  - excluir e recuperar.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { identificarTipo, LIMITE_ENVIO_ANEXO, motivoEspecifico, nomeSeguro } from "@/lib/anexos";
import { ehFoto, enviarArquivo, prepararArquivo, prepararDataUrl } from "@/lib/anexos-enviar";
import { AnexosManager } from "@/components/forms/anexos-manager";
import { AnexosLocal, type AnexoLocal } from "@/components/forms/anexos-local";
import { motivoAnexoRecusado } from "@/lib/financeiro/anexos-receber";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {}, push: () => {} }) }));
vi.mock("@/components/ui/avisos", () => ({ toast: vi.fn(), confirmar: vi.fn(async () => true) }));
const reduzir = vi.hoisted(() => ({ falha: false, bytes: 900_000, chamadas: [] as number[] }));
vi.mock("@/lib/imagem-cliente", async (o) => ({
  ...(await o<typeof import("@/lib/imagem-cliente")>()),
  reduzirImagem: vi.fn(async (_f: File, lado: number) => {
    reduzir.chamadas.push(lado);
    if (reduzir.falha) throw new Error("não abriu");
    return { imagem: { dataUrl: "data:image/jpeg;base64,/9j/AAAA", bytes: reduzir.bytes, largura: 1, altura: 1 }, qualidade: {} };
  }),
}));

const JPG = [0xff, 0xd8, 0xff], HEIC = [0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63], MP4 = [0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d];
const ZIP = [0x50, 0x4b, 3, 4, 0, 0], OLE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
const arq = (nome: string, inicio: number[] | string, tipo = "", total = 0) => {
  const b = typeof inicio === "string" ? new TextEncoder().encode(inicio) : new Uint8Array(inicio);
  const u = new Uint8Array(Math.max(total, b.length)); u.set(b);
  return new File([u], nome, { type: tipo });
};
const MB = 1024 * 1024;
const erroDe = async (f: File, op = {}) => { const p = await prepararArquivo(f, op); return p.ok ? null : p.erro; };

beforeEach(() => { reduzir.falha = false; reduzir.bytes = 900_000; reduzir.chamadas = []; });

describe("nome e tipo do arquivo", () => {
  it("nome estranho: acento do iPhone, emoji, caminho, inversão de leitura e nome comprido sem perder a extensão", () => {
    expect(nomeSeguro("Orc\u0327amento Sa\u0303o.pdf")).toBe("Orçamento São.pdf");
    expect(nomeSeguro("C:\\fotos\\split.jpg")).toBe("split.jpg");
    expect(nomeSeguro("foto\u202egpj.exe")).toBe("fotogpj.exe");
    expect(nomeSeguro("\u0000\u0007")).toBe("arquivo");
    const longo = nomeSeguro(`${"😀".repeat(150)}.xlsx`);
    expect(longo.length).toBeLessThanOrEqual(200);
    expect(longo.endsWith(".xlsx")).toBe(true);
    expect(() => encodeURIComponent(longo)).not.toThrow(); // meio emoji derrubava o download
  });
  it("planilha: com senha, xlsx salvo com nome .xls; e o que não é", () => {
    expect(identificarTipo(new Uint8Array(OLE), "custos.xlsx")).toContain("sheet");
    expect(identificarTipo(new Uint8Array(ZIP), "custos.xls")).toContain("sheet");
    expect(identificarTipo(new Uint8Array(ZIP), "fotos.zip")).toBeNull();
    expect(motivoEspecifico(new Uint8Array(ZIP))).toContain("compactado");
    expect(motivoEspecifico(new Uint8Array(MP4))).toContain("Vídeo");
    expect(motivoEspecifico(new Uint8Array(HEIC))).toBeNull();
  });
});

describe("antes de enviar", () => {
  it("PDF de 6 MB: recusado com o tamanho e o limite, sem gastar o envio; PDF com senha entra (é arquivo guardado)", async () => {
    expect(await erroDe(arq("manual.pdf", "%PDF-1.7", "application/pdf", 6 * MB))).toBe("Arquivo de 6,0 MB: o limite é 4 MB. Reduza o arquivo e envie de novo.");
    expect(await erroDe(arq("senha.pdf", "%PDF-1.7 /Encrypt 5 0 R", "application/pdf"))).toBeNull();
  });
  it("vídeo, compactado, vazio e texto: cada um com o seu motivo", async () => {
    expect(await erroDe(arq("obra.mp4", MP4, "video/mp4"))).toContain("Vídeo");
    expect(await erroDe(arq("fotos.zip", ZIP, "application/zip"))).toContain("compactado");
    expect(await erroDe(arq("vazio.pdf", ""))).toBe("Arquivo vazio. Envie outro.");
    expect(await erroDe(arq("nota.txt", "oi", "text/plain"))).toContain("não permitido");
  });
  it("foto de 9 MB: reduzida até caber, com nome .jpg; a pequena vai como veio", async () => {
    const p = await prepararArquivo(arq("DSC_1.PNG", [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], "image/png", 9 * MB));
    expect(p.ok && [p.arquivo.name, p.arquivo.type, p.arquivo.size < LIMITE_ENVIO_ANEXO]).toEqual(["DSC_1.jpg", "image/jpeg", true]);
    const original = arq("p.jpg", JPG, "image/jpeg", MB), q = await prepararArquivo(original);
    expect(q.ok && q.arquivo).toBe(original);
    reduzir.bytes = 5 * MB; reduzir.chamadas = [];
    expect(await erroDe(arq("g.jpg", JPG, "image/jpeg", 9 * MB))).toContain("9,0 MB");
    expect(reduzir.chamadas).toEqual([2560, 2048, 1600]);
  });
  it("foto só para ver (proposta): a do celular vai leve mesmo cabendo no envio; pequena, PNG e a que não encolhe vão como vieram", async () => {
    const foto = () => arq("IMG_0042.JPG", JPG, "image/jpeg", 2 * MB);
    const leve = await prepararArquivo(foto(), { fotoLeve: true });
    expect(leve.ok && [leve.arquivo.name, leve.arquivo.type]).toEqual(["IMG_0042.jpg", "image/jpeg"]);
    expect(reduzir.chamadas).toEqual([1600]);
    const igual = async (f: File, op = {}) => { const p = await prepararArquivo(f, op); return p.ok && p.arquivo === f; };
    reduzir.chamadas = [];
    expect(await igual(foto()), "sem pedir, o arquivo é guardado como veio").toBe(true);
    expect(await igual(arq("a.jpg", JPG, "image/jpeg", MB / 2), { fotoLeve: true })).toBe(true);
    expect(await igual(arq("planta.png", [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], "image/png", 2 * MB), { fotoLeve: true })).toBe(true);
    expect(reduzir.chamadas).toEqual([]);
    reduzir.bytes = 3 * MB;
    expect(await igual(foto(), { fotoLeve: true })).toBe(true);
    reduzir.falha = true;
    expect(await igual(foto(), { fotoLeve: true })).toBe(true);
  });

  it("HEIC: abre → JPG; não abre → guarda como veio no cadastro, recusa com a saída onde a foto precisa aparecer", async () => {
    const heic = arq("IMG_1.HEIC", HEIC); // no Windows, sem tipo
    expect(await ehFoto(heic)).toBe(true);
    const p = await prepararArquivo(heic);
    expect(p.ok && p.arquivo.name).toBe("IMG_1.jpg");
    reduzir.falha = true;
    const q = await prepararArquivo(heic);
    expect(q.ok && q.arquivo).toBe(heic);
    expect(await erroDe(heic, { imagemPrecisaAbrir: true })).toContain("Envie em JPG");
  });
  it("arquivo que vai dentro do cadastro: até 3 MB, com o tipo lido dos bytes", async () => {
    const p = await prepararDataUrl(arq("t.xlsx", ZIP));
    expect(p.ok && p.dataUrl).toMatch(/^data:application\/vnd\.openxmlformats-officedocument\.spreadsheetml\.sheet;base64,UEsDB/);
    const g = await prepararDataUrl(arq("t.pdf", "%PDF-1.7", "", 3.5 * MB));
    expect(!g.ok && g.erro).toBe("Arquivo de 3,5 MB: o limite é 3 MB. Reduza o arquivo e envie de novo.");
  });
  it("conta a pagar e a receber: a foto grande passa (é reduzida no envio); o PDF grande e o vídeo não", () => {
    expect(motivoAnexoRecusado({ name: "a.jpg", type: "image/jpeg", size: 9 * MB })).toBeNull();
    expect(motivoAnexoRecusado({ name: "a.pdf", type: "application/pdf", size: 9 * MB })).toContain("limite é 4 MB");
    expect(motivoAnexoRecusado({ name: "a.mp4", type: "video/mp4", size: MB })).toContain("Vídeo");
  });
  it("a hospedagem recusa pelo tamanho com uma página: a mensagem fala do tamanho, não de conexão", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("<html>Request Entity Too Large</html>", { status: 413 })));
    expect(await enviarArquivo("/x", arq("a.pdf", "%PDF-1.7"))).toMatchObject({ ok: false, tentarDeNovo: false, erro: expect.stringContaining("o limite é 4 MB") });
    vi.stubGlobal("fetch", vi.fn(async () => new Response("<html>erro</html>", { status: 502 })));
    expect(await enviarArquivo("/x", arq("a.pdf", "%PDF-1.7"))).toMatchObject({ ok: false, tentarDeNovo: true });
    vi.unstubAllGlobals();
  });
});

describe("na tela", () => {
  let caixa: HTMLDivElement, root: Root, servidor: { nomes: string[]; excluidos: any[]; sem: boolean; pedidos: number; chamadas: string[] };
  const $ = (s: string) => document.querySelector(s) as HTMLElement | null;
  const $$ = (s: string) => [...document.querySelectorAll(s)];
  const txt = (e: Element | null) => (e?.textContent ?? "").replace(/\s+/g, " ").trim();
  const tique = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
  const soltar = async (fs: File[]) => {
    const i = $("[data-input-anexos]")!;
    await act(async () => { Object.defineProperty(i, "files", { value: fs, configurable: true }); i.dispatchEvent(new Event("change", { bubbles: true })); });
  };
  const montar = async (el: any) => { caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa); await act(async () => root.render(el)); await tique(); };
  const j = (c: unknown, status = 200) => new Response(JSON.stringify(c), { status });
  const linha = (nome: string) => ({ id: nome, nome, tipo: "application/pdf", tamanho: 9, criadoEm: "2027-01-01T12:00:00.000Z" });
  beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    servidor = { nomes: [], excluidos: [], sem: false, pedidos: 0, chamadas: [] };
    vi.stubGlobal("fetch", vi.fn(async (url: string, op: RequestInit = {}) => {
      const m = op.method ?? "GET"; servidor.chamadas.push(`${m} ${url}`);
      if (servidor.sem) throw new TypeError("Failed to fetch");
      if (url.startsWith("/api/anexos-excluidos")) {
        if (m === "GET") return j(servidor.excluidos);
        const { id } = JSON.parse(String(op.body)); servidor.excluidos = servidor.excluidos.filter((x) => x.id !== id); servidor.nomes.push(id); return j({ id });
      }
      if (m === "DELETE") { const id = decodeURIComponent(url.split("/").pop()!); servidor.nomes = servidor.nomes.filter((n) => n !== id); servidor.excluidos.push({ ...linha(id), excluidoEm: "2027-01-02T12:00:00.000Z", excluidoPor: "Ana" }); return j({ ok: true }); }
      if (m === "GET") return j(servidor.nomes.map(linha));
      servidor.pedidos++;
      if (servidor.pedidos === 11 && (servidor as any).cairNo11) { servidor.sem = true; throw new TypeError("Failed to fetch"); }
      const nome = ((op.body as FormData).get("arquivo") as File).name;
      if (servidor.nomes.includes(nome)) return j({ ...linha(nome), repetido: true });
      servidor.nomes.push(nome); return j(linha(nome), 201);
    }));
  });
  afterEach(() => { act(() => root.unmount()); caixa.remove(); document.body.innerHTML = ""; vi.unstubAllGlobals(); });
  const cadastro = () => montar(createElement(AnexosManager, { base: "/api/clientes/c1/anexos", anexosIniciais: [] } as any));
  const trinta = () => Array.from({ length: 30 }, (_, i) => arq(`laudo ${i + 1}.pdf`, `%PDF-1.7 ${i}`, "application/pdf"));

  it("30 de uma vez, a internet cai no 11º: os 10 ficam, os 20 esperam com o motivo e saem sozinhos quando ela volta", async () => {
    await cadastro();
    (servidor as any).cairNo11 = true;
    const rede = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    await soltar(trinta());
    await vi.waitFor(() => expect(txt($("[data-envio-falhas]"))).toContain("20 arquivos não enviados"), { timeout: 5000 });
    expect(servidor.nomes).toHaveLength(10);
    expect(servidor.pedidos, "sem internet, não insiste nos que faltam").toBe(11);
    expect(txt($("[data-envio-falha]"))).toBe("“laudo 11.pdf”: Sem conexão: não foi enviado. Tente de novo.");
    servidor.sem = false; rede.mockReturnValue(true);
    await act(async () => { window.dispatchEvent(new Event("online")); });
    await vi.waitFor(() => expect(servidor.nomes).toHaveLength(30), { timeout: 5000 });
    await tique();
    expect($("[data-envio-falhas]")).toBeNull();
    expect(new Set(servidor.nomes).size).toBe(30);
    rede.mockRestore();
  });

  it("um ruim no meio não derruba os outros; o repetido é avisado e não vira linha nova", async () => {
    await cadastro();
    await soltar([arq("a.pdf", "%PDF-1.7", "application/pdf"), arq("obra.mp4", MP4, "video/mp4"), arq("b.pdf", "%PDF-1.7 b", "application/pdf")]);
    await vi.waitFor(() => expect($$("[data-envio-falha]")).toHaveLength(1));
    expect(servidor.nomes).toEqual(["a.pdf", "b.pdf"]);
    expect(txt($("[data-envio-falha]"))).toContain("“obra.mp4”: Vídeo não é aceito");
    expect($("[data-envio-tentar]"), "recusado não tem o que tentar de novo").toBeNull();
    await soltar([arq("a.pdf", "%PDF-1.7", "application/pdf")]);
    await vi.waitFor(() => expect(txt($("[data-envio-repetidos]"))).toBe("“a.pdf” já estava anexado."));
    expect($$('button[title="Excluir"]')).toHaveLength(2);
  });

  it("excluir e recuperar: some da lista, aparece em Excluídos e volta", async () => {
    await cadastro();
    expect($("[data-anexos-excluidos]"), "sem excluído, nada na tela").toBeNull();
    await soltar([arq("a.pdf", "%PDF-1.7", "application/pdf")]);
    await vi.waitFor(() => expect($$('button[title="Excluir"]')).toHaveLength(1));
    await act(async () => $('button[title="Excluir"]')!.click()); await tique();
    expect($$('button[title="Excluir"]')).toHaveLength(0);
    expect(txt($("[data-anexos-excluidos]"))).toBe("Excluídos (1)");
    await act(async () => $("[data-anexos-excluidos]")!.click()); await tique();
    await act(async () => $("[data-recuperar-anexo]")!.click()); await tique();
    expect($$('button[title="Excluir"]')).toHaveLength(1);
    expect($("[data-anexos-excluidos]")).toBeNull();
  });

  it("cadastro novo: os anexos somam até 3 MB (vão num pedido só); o que não cabe é avisado, com a saída", async () => {
    let lista: AnexoLocal[] = [];
    const desenhar = () => createElement(AnexosLocal, { anexos: lista, onChange: (l: AnexoLocal[]) => { lista = l; root.render(desenhar()); } });
    await montar(desenhar());
    await soltar([arq("um.pdf", "%PDF-1.7 1", "application/pdf", 2 * MB), arq("dois.pdf", "%PDF-1.7 2", "application/pdf", 2 * MB), arq("tres.pdf", "%PDF-1.7 3", "application/pdf", 100)]);
    await vi.waitFor(() => expect(lista.map((a) => a.nome)).toEqual(["um.pdf", "tres.pdf"]), { timeout: 5000 });
    expect(txt($('[role="alert"]'))).toBe("“dois.pdf”: os anexos do cadastro novo somam até 3 MB. Anexe depois de salvar.");
  });
});
