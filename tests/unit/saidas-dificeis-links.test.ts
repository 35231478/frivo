/**
 * Os links que recebem arquivo (ART nova e admissão) e o corpo dos arquivos grandes (SAI-45 em diante).
 */
import { describe, expect, it, vi } from "vitest";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { arquivoLeve } from "@/lib/arquivo-leve";
import { prepararArquivoArt } from "@/lib/arts/arquivo-cliente";
import { MSG_ARQUIVO_ART_GRANDE, TAMANHO_MAX_ARQUIVO_ART } from "@/lib/arts/art";
import {
  avisoSalarioVazio, cpfBateComConvite, faltaNaEtapa, formVazio, rotulosDosDocs, DOCUMENTOS_PADRAO, obrigatoriosDa,
} from "@/lib/admissao/admissao";
import { corpoDoArquivo } from "@/lib/pdf/fluxo";
import { respostaArquivo } from "@/lib/pdf/resposta";
import { C, Desenho } from "@/lib/pdf/desenho";
import { escreverEmpresa } from "@/lib/projetos/cabecalho-documento";
import { paginaIndisponivel } from "@/lib/publico/indisponivel";
import { timbreEmpresa } from "@/lib/orcamentos/proposta";
import { textoRodape } from "@/components/documento/timbre-empresa";

const MB = 1024 * 1024;
const arquivo = (nome: string, tipo: string, tamanho: number) => new File([new Uint8Array(tamanho)], nome, { type: tipo });
const redutor = (bytes: number) => vi.fn(async () => ({
  imagem: { dataUrl: `data:image/jpeg;base64,${btoa("x".repeat(bytes))}`, largura: 1, altura: 1, bytes }, qualidade: {} as never,
}));

describe("arquivo grande antes do envio", () => {
  it("a foto do celular vai reduzida, em JPG e com o nome dela", async () => {
    const r = await arquivoLeve(arquivo("rg.frente.png", "image/png", 6 * MB), 2000, redutor(300) as never);
    expect([r.name, r.type, r.size]).toEqual(["rg.frente.jpg", "image/jpeg", 300]);
  });
  it("PDF, foto já leve e imagem que não abre seguem como vieram", async () => {
    const reduz = redutor(10);
    for (const a of [arquivo("a.pdf", "application/pdf", 6 * MB), arquivo("a.jpg", "image/jpeg", 1000)]) expect(await arquivoLeve(a, 2000, reduz as never)).toBe(a);
    expect(reduz).not.toHaveBeenCalled();
    const ruim = arquivo("a.heic", "image/heic", 2 * MB);
    expect(await arquivoLeve(ruim, 2000, vi.fn(async () => { throw new Error("não abre"); }) as never)).toBe(ruim);
  });
  it("ART: o PDF acima de 4 MB é recusado na tela, com o limite na mensagem", async () => {
    expect(MSG_ARQUIVO_ART_GRANDE).toContain(`${TAMANHO_MAX_ARQUIVO_ART / MB} MB`);
    expect(await prepararArquivoArt(arquivo("art.pdf", "application/pdf", TAMANHO_MAX_ARQUIVO_ART + 1))).toEqual({ erro: MSG_ARQUIVO_ART_GRANDE });
    expect((await prepararArquivoArt(arquivo("art.pdf", "application/pdf", TAMANHO_MAX_ARQUIVO_ART))).erro).toBeUndefined();
    expect(await prepararArquivoArt(null)).toEqual({ arquivo: null });
  });
});

describe("admissão pelo link", () => {
  it("a pendência de documento sai com o nome dele, nunca com o código", () => {
    const falta = faltaNaEtapa("DOCUMENTOS", formVazio(), { enviados: [], obrigatorios: obrigatoriosDa(DOCUMENTOS_PADRAO), rotulos: rotulosDosDocs(DOCUMENTOS_PADRAO) });
    expect(falta).toContain("Comprovante de residência");
    expect(falta.join()).not.toMatch(/_/);
  });
  it("o CPF de outra pessoa é apontado já na primeira etapa", () => {
    expect(cpfBateComConvite("529.982.247-25", "***.982.247-**")).toBe(true);
    expect(cpfBateComConvite("111.444.777-35", "***.982.247-**")).toBe(false);
    expect(cpfBateComConvite("111.444.777-35", "")).toBe(true);
  });
  it("contrato com {{salario}} e ficha sem salário: avisa antes da assinatura", () => {
    expect(avisoSalarioVazio("Salário: {{salario}}", "PREENCHENDO", false)).toBe(true);
    expect(avisoSalarioVazio("Salário: {{salario}}", "PREENCHENDO", true)).toBe(false);
    expect(avisoSalarioVazio("Salário: {{salario}}", "ASSINADO", false)).toBe(false);
    expect(avisoSalarioVazio("Contrato de {{nome}}", "PREENCHENDO", false)).toBe(false);
  });
});

describe("arquivo grande na resposta", () => {
  it("acima de 4 MB sai em fluxo, inteiro; abaixo, na resposta comum", async () => {
    const grande = new Uint8Array(4 * MB + 7).map((_, i) => i % 251);
    expect(corpoDoArquivo(grande)).toBeInstanceOf(ReadableStream);
    expect(corpoDoArquivo(new Uint8Array(10))).not.toBeInstanceOf(ReadableStream);
    const r = respostaArquivo({ bytes: grande, nomeArquivo: "Admissão.zip" }, "application/zip");
    expect(Buffer.from(await r.arrayBuffer()).equals(Buffer.from(grande))).toBe(true);
  });
});

describe("parágrafo entre duas folhas", () => {
  it("nunca deixa uma linha sozinha no fim nem no começo da folha", async () => {
    const doc = await PDFDocument.create();
    for (const sobra of [16, 31, 46, 61, 76]) for (const n of [2, 3, 4, 5, 8]) {
      const d = new Desenho(doc, await doc.embedFont(StandardFonts.Helvetica), await doc.embedFont(StandardFonts.HelveticaBold), { empresa: "E", titulo: "T", geradoEm: "" });
      d.novaPagina();
      d.y = (d as unknown as { fim: number }).fim - sobra;
      const folhas: number[] = [];
      const original = d.escrever.bind(d);
      d.escrever = ((t: string, ...r: never[]) => { if (t.startsWith("L")) folhas.push(d.paginas.length); return (original as (...a: unknown[]) => unknown)(t, ...r); }) as never;
      d.paragrafo(Array.from({ length: n }, (_, i) => `L${i}`).join("\n"), { tamanho: 10, entrelinha: 15 });
      const porFolha = [...new Set(folhas)].map((f) => folhas.filter((x) => x === f).length);
      expect(folhas).toHaveLength(n);
      expect(porFolha.length === 1 || porFolha.every((q) => q >= 2), `sobra ${sobra}, ${n} linhas: ${porFolha}`).toBe(true);
    }
  });
});

describe("empresa nos documentos", () => {
  const nova = async () => {
    const doc = await PDFDocument.create();
    const d = new Desenho(doc, await doc.embedFont(StandardFonts.Helvetica), await doc.embedFont(StandardFonts.HelveticaBold), { empresa: "E", titulo: "T", geradoEm: "" });
    d.novaPagina();
    const escritas: { t: string; y: number }[] = [];
    d.escrever = ((t: string, _x: number, y: number) => { escritas.push({ t, y }); }) as never;
    return { d, escritas };
  };
  const contato = { cnpj: "90.341.722/0001-01", telefone: "(62) 90000-1001", email: "contato@polarclima.exemplo", endereco: "Av. das Acácias, 1200 — Setor Bueno — Goiânia/GO" };
  const op = { x: 150, y: 26, largura: 170, tamanho: 11, apoio: 7.5, cor: C.branco, faixa: 104 };

  it("nome comprido sai em linhas, sem corte, e nada passa da faixa do topo", async () => {
    const { d, escritas } = await nova();
    const nome = "Araguaia & Conceição Refrigeração, Climatização e Automação Predial Ltda.";
    escreverEmpresa(d, { ...contato, nome }, op);
    const texto = escritas.map((e) => e.t).join(" ");
    expect(texto).toContain(nome);
    expect(texto).toContain(contato.cnpj);
    expect(Math.max(...escritas.map((e) => e.y))).toBeLessThan(op.faixa - 6);
  });
  it("nome curto continua no lugar de sempre", async () => {
    const { d, escritas } = await nova();
    escreverEmpresa(d, { ...contato, nome: "Polar" }, op);
    expect(escritas.slice(0, 2)).toEqual([{ t: "Polar", y: 26 }, { t: `CNPJ ${contato.cnpj}`, y: 42 }]);
  });
  it("empresa sem CNPJ: o rótulo não fica sozinho", () => {
    expect(timbreEmpresa({ nome: "Polar", cnpj: "" } as never).documentos).toBe("");
    expect(textoRodape({ nome: "Polar", nomeFantasia: null, cnpj: "" })).toBe("Polar");
  });
});

describe("link de PDF que não abre mais", () => {
  it("responde uma página legível no celular, sem indexar", async () => {
    const r = paginaIndisponivel("Documento indisponível", "Peça um novo link a quem enviou.");
    expect([r.status, r.headers.get("content-type"), r.headers.get("x-robots-tag")]).toEqual([404, "text/html; charset=utf-8", "noindex, nofollow"]);
    expect(await r.text()).toMatch(/name="viewport"[\s\S]*<h1[^>]*>Documento indisponível<\/h1>/);
  });
});
