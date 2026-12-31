/**
 * ASSINATURA REFORÇADA — as regras puras e o PDF: as partes juntas são o texto inteiro, o que abre cláusula e anexo, a
 * localização de fora conferida, o representante exigido e o papel com negrito, rubrica em todas as folhas e prova.
 */
import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { TITULO_INICIO, TITULO_UNICO, abreParte, ehTituloEmMaiusculas, fimDoRotulo, negritoDaLinha, partesDoTexto } from "@/lib/assinatura-reforcada/partes";
import { SEM_LOCALIZACAO, errosDoRepresentante, lerLocalizacao, linkVale, textoDaLocalizacao, vencimentoDoLink } from "@/lib/assinatura-reforcada/regras";
import { fantasiaERazao, provaParaPdf, type ProvaNoPdf } from "@/lib/assinatura-reforcada/pdf";
import { gerarContratoPdf } from "@/lib/admissao/admissao-pdf";
import { gerarDocumentoPdf } from "@/lib/documentos/documento-pdf";
import { CAMPOS_CONTRATO } from "@/lib/admissao/admissao";
import { ID_CAMPOS_AUTOMATICOS } from "@/lib/documentos/modelos";
import { PNG, contratoComprido } from "./assinatura-reforcada-util";
import { textoDoPdf } from "./pmoc-pdf-util";

/** O texto de cada folha, separada num PDF só dela */
async function folhas(bytes: Uint8Array): Promise<string[]> {
  const doc = await PDFDocument.load(bytes), saida: string[] = [];
  for (const i of doc.getPageIndices()) {
    const uma = await PDFDocument.create();
    uma.addPage((await uma.copyPages(doc, [i]))[0]);
    saida.push(await textoDoPdf(await uma.save()));
  }
  return saida;
}

const titulos = (t: string) => partesDoTexto(t).map((p) => p.titulo);

describe("O texto por partes", () => {
  it.each([
    ["contrato comprido", contratoComprido()], ["sem cláusula", "Recebi o equipamento.\n\nAna"], ["vazio", ""], ["só espaços antes", "\n\n  \nCLÁUSULA 1\nx"],
    ["fim de linha do Windows", "A\r\nCLÁUSULA 1\r\ntexto\r\nANEXO I\r\nb"], ["títulos soltos no fim", "CLÁUSULA 1\ntexto\nANEXO I\nANEXO II"], ["só o título", "ANEXO I"],
  ])("juntas, as partes são o texto exato: %s", (_n, texto) => {
    const partes = partesDoTexto(texto);
    expect(partes.map((p) => p.texto).join("")).toBe(texto);
    expect(partes.map((p) => p.ordem)).toEqual(partes.map((_, i) => i + 1));
    expect(partes.length).toBeGreaterThan(0);
  });

  it("33 mil caracteres: início, 12 cláusulas e 2 anexos; a citação de cláusula no meio do texto não abre parte", () => {
    const t = contratoComprido();
    expect(t.length).toBeGreaterThan(30_000);
    const l = titulos(t);
    expect(l).toHaveLength(15);
    expect(l[0]).toBe(TITULO_INICIO);
    expect(l[1]).toBe("CLÁUSULA 1ª - DO OBJETO");
    expect(l.slice(-2)).toEqual(["ANEXO I - TERMO DE RESPONSABILIDADE", "ANEXO II - POLÍTICA DE USO DO CELULAR"]);
  });

  it.each([
    "CLÁUSULA PRIMEIRA - DO OBJETO", "CLAUSULA 1", "CLÁUSULA 3ª: texto na mesma linha.", "CLÁUSULA DÉCIMA SEGUNDA", "ANEXO I", "ANEXO A - EPI", "ANEXO", "ANEXO: TERMO", "CLÁUSULA Nº 4", "CLÁUSULA ÚNICA",
  ])("abre parte em maiúsculas, em qualquer lugar: %s", (l) => expect(abreParte(l, "texto antes")).toBe(true));
  it.each([["Cláusula 1ª - Do objeto", "", true], ["Cláusula primeira. O colaborador exerce a função.", "", true], ["Cláusula 2ª", "texto antes", true],
    ["cláusula 2ª deste contrato, e segue", "texto antes", false], ["Cláusula 2ª deste contrato, conforme o acordo.", "texto antes", false],
    ["Anexos deste contrato", "", false], ["ANEXOS", "", false], ["Cláusula de confidencialidade", "", false], ["As cláusulas acima", "", false]] as const)("%s (depois de %j): %s", (l, antes, sim) => expect(abreParte(l, antes)).toBe(sim));

  it("sem cláusula nem anexo, uma parte só; anexo com cláusulas dentro junta o título com a primeira", () => {
    expect(titulos("Recebi o equipamento.")).toEqual([TITULO_UNICO]);
    expect(titulos("Texto\nANEXO I\n\nCLÁUSULA 1\nabc\nCLÁUSULA 2\ndef")).toEqual([TITULO_INICIO, "ANEXO I · CLÁUSULA 1", "CLÁUSULA 2"]);
    expect(titulos("CLÁUSULA 1\nabc\n\nANEXO I\nANEXO II")).toEqual(["CLÁUSULA 1"]);
  });

  it("negrito: a linha curta inteira; na cláusula que segue com o texto, só o rótulo; o título em maiúsculas também", () => {
    const longa = `CLÁUSULA 1ª - DO OBJETO: ${"o colaborador exerce a função ".repeat(6)}.`;
    expect(longa.slice(0, fimDoRotulo(longa))).toBe("CLÁUSULA 1ª - DO OBJETO:");
    const semRotulo = `CLÁUSULA 1ª ${"o colaborador exerce a função ".repeat(6)}`;
    expect(semRotulo.slice(0, fimDoRotulo(semRotulo))).toBe("CLÁUSULA 1ª");
    expect(negritoDaLinha("ANEXO I", "")).toBe(7);
    expect(ehTituloEmMaiusculas("DAS PARTES")).toBe(true);
    for (const t of ["CPF", "EM 2 VIAS, ASSINAM.", "Das partes", "12.345.678/0001-90"]) expect(ehTituloEmMaiusculas(t), t).toBe(false);
  });
});

describe("Localização, representante e link", () => {
  it("a posição vem de fora: só vale completa e dentro do globo", () => {
    expect(lerLocalizacao({ latitude: -16.68, longitude: -49.26, precisao: 12.4 })).toEqual({ latitude: -16.68, longitude: -49.26, precisao: 12.4 });
    for (const v of [null, "x", {}, { latitude: 91, longitude: 0 }, { latitude: 1, longitude: 181 }, { latitude: "1", longitude: 2 }, { latitude: NaN, longitude: 2 }]) expect(lerLocalizacao(v)).toBeNull();
    expect(lerLocalizacao({ latitude: 0, longitude: 0, precisao: -1 })).toEqual({ latitude: 0, longitude: 0, precisao: null });
    expect(textoDaLocalizacao({ latitude: -16.68, longitude: -49.26, precisao: 12.4 })).toBe("-16,680000; -49,260000 (precisão de 12 m)");
    expect(textoDaLocalizacao({ latitude: null, longitude: null, precisao: null })).toBe(SEM_LOCALIZACAO);
  });
  it("ligar pede nome e cargo; desligada, nada", () => {
    expect(Object.keys(errosDoRepresentante({ assinaturaReforcada: true, representanteNome: " ", representanteCargo: "" }))).toEqual(["representanteNome", "representanteCargo"]);
    expect(errosDoRepresentante({ assinaturaReforcada: false, representanteNome: "", representanteCargo: "" })).toEqual({});
  });
  it("o link vale 7 dias e vence na hora", () => {
    const agora = new Date("2026-12-30T12:00:00Z"), fim = vencimentoDoLink(agora);
    expect(fim.toISOString()).toBe("2027-01-06T12:00:00.000Z");
    expect(linkVale(fim, agora)).toBe(true); expect(linkVale(fim, fim)).toBe(false); expect(linkVale(null, agora)).toBe(false);
  });
  it("{{razaoSocial}} no contrato e nos documentos", () => { expect(CAMPOS_CONTRATO).toContain("razaoSocial"); expect(ID_CAMPOS_AUTOMATICOS).toContain("razaoSocial"); });
});

/* ───────── o papel ───────── */

const EMPRESA = { nome: "Clima Modelo Refrigeração Ltda", nomeFantasia: "Clima Modelo", cnpj: "12.345.678/0001-90", endereco: null, numero: null, complemento: null, bairro: null, cidade: "Campinas", estado: "SP", cep: null, telefone: null, email: null, logo: null } as any;
const HASH = "a1".repeat(32);
const PROVA: ProvaNoPdf = {
  canal: "Link próprio", localizacao: "-16,680000; -49,260000 (precisão de 12 m), às 09:00:00 de 30/12/2026", hash: HASH, desenho: PNG,
  representante: { nome: "Paulo Modelo", cargo: "Diretor", em: "30/12/2026 às 09:00" }, vistos: partesDoTexto(contratoComprido()).map((p) => ({ titulo: p.titulo, em: "30/12/2026 08:50:00" })), sequencia: null,
};
const ASSINATURA = { nome: "Marina Exemplo", em: "30/12/2026 às 09:00", ip: "200.1.2.3", navegador: "Mozilla/5.0" };
const contrato = (reforcada: ProvaNoPdf | null) => gerarContratoPdf({ empresa: EMPRESA, colaborador: { nome: "Marina Exemplo", cpf: "529.982.247-25" }, geradoEm: "30/12/2026 às 09:01", texto: contratoComprido(), assinatura: ASSINATURA, selfie: PNG, reforcada } as any);

describe("O PDF da assinatura reforçada", () => {
  it("contrato de 33 mil caracteres: rubrica em todas as folhas, razão social, localização, código, representante e vistos", async () => {
    const pdf = await contrato(PROVA), texto = await textoDoPdf(pdf.bytes), junto = texto.replace(/\n/g, "");
    const porFolha = await folhas(pdf.bytes);
    expect(porFolha.length).toBeGreaterThan(8);
    porFolha.forEach((t, i) => expect(t, `folha ${i + 1}`).toContain("Rubrica: Marina Exemplo"));
    for (const t of ["Clima Modelo (Clima Modelo Refrigeração Ltda)", "precisão de 12 m", HASH, "Paulo Modelo", "Diretor", "ANEXO II - POLÍTICA DE USO DO CELULAR", "Visto em"]) expect(junto, t).toContain(t.replace(/\n/g, ""));
  });
  it("sem a prova, o contrato segue o de sempre: nem rubrica, nem código, nem vistos", async () => {
    const texto = await textoDoPdf((await contrato(null)).bytes);
    for (const t of ["Rubrica", "SHA-256", "Vistos", SEM_LOCALIZACAO]) expect(texto).not.toContain(t);
    expect(texto).toContain("Prova da assinatura");
  });
  it("documento gerado: a mesma prova; sem localização, o papel diz", async () => {
    const base = { empresa: EMPRESA, colaborador: { nome: "Marina Exemplo", cpf: "529.982.247-25" }, titulo: "Aditivo", geradoEm: "30/12/2026", texto: "ADITIVO CONTRATUAL\n\nCLÁUSULA 1 - DO CARGO\nPassa a líder.", itens: [], tipo: "OUTRO", valores: null, assinatura: ASSINATURA, selfie: PNG, exigeAssinatura: true } as any;
    const texto = await textoDoPdf((await gerarDocumentoPdf({ ...base, reforcada: { ...PROVA, localizacao: SEM_LOCALIZACAO, vistos: [{ titulo: "Início", em: "30/12/2026 08:50:00" }] } })).bytes);
    for (const t of ["Rubrica: Marina", SEM_LOCALIZACAO, HASH, "Paulo Modelo"]) expect(texto).toContain(t);
    expect(await textoDoPdf((await gerarDocumentoPdf(base)).bytes)).not.toContain("SHA-256");
  });
  it("prova só aberta (com vistos e sem assinatura) não muda o papel", () => {
    expect(provaParaPdf({ assinadaEm: null, hash: null, vistos: [] } as any)).toBeNull();
    expect(provaParaPdf(null)).toBeNull();
    expect(fantasiaERazao({ nome: "Clima Ltda", nomeFantasia: null })).toBe("Clima Ltda");
  });
});
