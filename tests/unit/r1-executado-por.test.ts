/**
 * R1 "EXECUTADO POR" — as regras puras e o PDF (dados fictícios):
 *  - quem executou: o responsável e a equipe, sem repetir; atividade cancelada ou só agendada não conta; o momento de
 *    cada um é a conclusão mais recente dele (a da OS para a atividade antiga sem concluida_em);
 *  - a assinatura CONGELADA: a do histórico vigente na conclusão; trocar depois não muda; concluído antes de existir
 *    assinatura sai sem ela (rubrica); a remoção vale a partir dali; a de outro técnico nunca entra;
 *  - função (cargo do cadastro, senão a função), registro (CREA/CFT) e "Concluído em" em hora de Brasília;
 *  - a configuração: "Executado por" é uma seção de Impressão da OS, ligada por padrão (configuração salva antes dela
 *    também sai ligada);
 *  - o PDF: dois técnicos, dois blocos; a assinatura entra como imagem; sem ela, o nome na letra de rubrica EMBUTIDA
 *    (Allura); a linha "Técnico responsável" sai no lugar; sem a lista (desligado), a linha antiga volta; o bloco do
 *    cliente continua.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { PDFDict, PDFDocument, PDFName } from "pdf-lib";
import {
  assinaturaVigente, executoresDe, funcaoDoTecnico, registroDoTecnico, textoConclusaoExecutor, textoFuncaoRegistro,
  type AtividadeExecutada, type ExecutorRelatorio, type LinhaHistoricoAssinatura,
} from "@/lib/relatorio-os/executado-por";
import { CONFIG_RELATORIO_PADRAO, SECOES_RELATORIO, mesclarConfigRelatorio, mostraSecao } from "@/lib/relatorio-os/config";
import { ALTURA_BLOCO, ARQUIVO_RUBRICA, desenharExecutadoPor, fonteRubrica } from "@/lib/pdf/executado-por";
import { gerarRelatorioAtividadePdf, type DadosRelatorioAtividadePdf } from "@/lib/relatorio-atividade-pdf";
import { assinaturaTecnicoSchema } from "@/lib/colaborador/assinatura";
import { textoDoPdf } from "./pmoc-pdf-util";

const RAFAEL = { id: "t1", nome: "Rafael Moura da Silva", crea: "SP-506", tipo: "TECNICO_CAMPO", cargo: { nome: "Técnico de refrigeração" } };
const JOANA = { id: "t2", nome: "Joana Prado Lima", crea: null, tipo: "TECNICO_CAMPO", cargo: null };
const BRUNO = { id: "t3", nome: "Bruno Teixeira", crea: "CFT 0123456", tipo: "RESPONSAVEL_TECNICO", cargo: null };
const d = (iso: string) => new Date(iso);

/** Uma assinatura desenhada de verdade (PNG com traço), como o quadro exporta */
async function assinaturaPng(cor = "#1f2937"): Promise<string> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="110"><path d="M10 80 C 60 10, 90 100, 140 40 S 220 90, 300 30" stroke="${cor}" stroke-width="5" fill="none"/></svg>`;
  return `data:image/png;base64,${(await sharp(Buffer.from(svg)).png().toBuffer()).toString("base64")}`;
}

describe("quem executou", () => {
  it("o responsável e a equipe, sem repetir; o momento é a conclusão mais recente de cada um", () => {
    const ativs: AtividadeExecutada[] = [
      { status: "CONCLUIDA", concluidaEm: d("2026-12-01T13:00:00Z"), tecnico: RAFAEL, tecnicosEquipe: [{ tecnico: JOANA }] },
      { status: "CONCLUIDA", concluidaEm: d("2026-12-03T18:30:00Z"), tecnico: JOANA, tecnicosEquipe: [{ tecnico: RAFAEL }] },
    ];
    const e = executoresDe(ativs);
    expect(e.map((x) => x.tecnico.id)).toEqual(["t1", "t2"]);
    expect(e.map((x) => x.momento?.toISOString())).toEqual(["2026-12-03T18:30:00.000Z", "2026-12-03T18:30:00.000Z"]);
  });

  it("atividade cancelada ou só agendada não executou nada; em andamento entra sem data", () => {
    const e = executoresDe([
      { status: "CANCELADA", concluidaEm: null, tecnico: BRUNO },
      { status: "AGENDADA", concluidaEm: null, tecnico: JOANA },
      { status: "EM_ANDAMENTO", concluidaEm: null, tecnico: RAFAEL },
    ]);
    expect(e).toEqual([{ tecnico: RAFAEL, momento: null }]);
  });

  it("atividade concluída antes de existir concluida_em: vale a conclusão da OS", () => {
    const e = executoresDe([{ status: "CONCLUIDA", concluidaEm: null, tecnico: RAFAEL }], d("2025-05-10T15:00:00Z"));
    expect(e[0].momento?.toISOString()).toBe("2025-05-10T15:00:00.000Z");
  });

  it("função: o cargo do cadastro; sem cargo, a função; 'Outro' fica sem. Registro: CREA/CFT como escrito", () => {
    expect(funcaoDoTecnico(RAFAEL)).toBe("Técnico de refrigeração");
    expect(funcaoDoTecnico(JOANA)).toBe("Técnico de campo");
    expect(funcaoDoTecnico(BRUNO)).toBe("Responsável técnico");
    expect(funcaoDoTecnico({ tipo: "OUTRO", cargo: { nome: "  " } })).toBeNull();
    expect(registroDoTecnico("SP-506")).toBe("CREA SP-506");
    expect(registroDoTecnico("CFT 0123456")).toBe("CFT 0123456");
    expect(registroDoTecnico("  ")).toBeNull();
    expect(textoFuncaoRegistro({ funcao: "Técnico de campo", registro: "CREA SP-506" })).toBe("Técnico de campo · CREA SP-506");
    expect(textoFuncaoRegistro({ funcao: null, registro: null })).toBe("");
  });

  it("'Concluído em' na hora de Brasília; sem conclusão, 'Em execução'", () => {
    expect(textoConclusaoExecutor(d("2026-12-05T17:42:00Z"))).toBe("Concluído em 05/12/2026 às 14:42");
    expect(textoConclusaoExecutor(null)).toBe("Em execução");
  });
});

describe("a assinatura fica congelada na conclusão", () => {
  const H: LinhaHistoricoAssinatura[] = [
    { tecnicoId: "t1", criadoEm: d("2026-11-01T10:00:00Z"), url: "data:image/png;base64,PRIMEIRA", chave: null },
    { tecnicoId: "t1", criadoEm: d("2026-12-02T10:00:00Z"), url: null, chave: "e1/assinatura-tecnico/2026/12/aa.png" },
    { tecnicoId: "t2", criadoEm: d("2026-10-01T10:00:00Z"), url: "data:image/png;base64,JOANA", chave: null },
  ];

  it("vale a vigente no momento: trocar depois não muda o relatório antigo", () => {
    expect(assinaturaVigente(H, "t1", d("2026-11-20T12:00:00Z"))).toEqual({ url: "data:image/png;base64,PRIMEIRA", chave: null });
    expect(assinaturaVigente(H, "t1", d("2026-12-03T12:00:00Z"))).toEqual({ url: null, chave: "e1/assinatura-tecnico/2026/12/aa.png" });
    // no mesmo instante da troca, já vale a nova
    expect(assinaturaVigente(H, "t1", d("2026-12-02T10:00:00Z"))?.chave).toBe("e1/assinatura-tecnico/2026/12/aa.png");
  });

  it("concluído antes de existir assinatura: nenhuma (sai a rubrica), nunca uma desenhada depois", () => {
    expect(assinaturaVigente(H, "t1", d("2026-10-15T12:00:00Z"))).toBeNull();
  });

  it("a remoção vale a partir dali; sem conclusão, nenhuma; a de outro técnico nunca entra", () => {
    const comRemocao = [...H, { tecnicoId: "t1", criadoEm: d("2026-12-04T10:00:00Z"), url: null, chave: null }];
    expect(assinaturaVigente(comRemocao, "t1", d("2026-12-05T10:00:00Z"))).toBeNull();
    expect(assinaturaVigente(comRemocao, "t1", d("2026-12-03T10:00:00Z"))?.chave).toBeTruthy();
    expect(assinaturaVigente(H, "t1", null)).toBeNull();
    expect(assinaturaVigente(H, "t3", d("2027-01-01T00:00:00Z"))).toBeNull();
  });
});

describe("a assinatura que se grava: PNG do quadro, até 300 KB", () => {
  it("PNG em data URL passa; outro tipo, vazio, campo a mais ou grande demais, não", async () => {
    const png = await assinaturaPng();
    expect(assinaturaTecnicoSchema.safeParse({ assinatura: png }).success).toBe(true);
    expect(assinaturaTecnicoSchema.safeParse({ assinatura: png.replace("image/png", "image/jpeg") }).success).toBe(false);
    expect(assinaturaTecnicoSchema.safeParse({ assinatura: "" }).success).toBe(false);
    expect(assinaturaTecnicoSchema.safeParse({ assinatura: png, tecnicoId: "outro" }).success).toBe(false);
    expect(assinaturaTecnicoSchema.safeParse({ assinatura: `data:image/png;base64,${"A".repeat(420_000)}` }).success).toBe(false);
  });
});

describe("configuração por empresa (Impressão da OS/relatório)", () => {
  it("'Executado por' é uma seção, ligada e visível ao cliente por padrão", () => {
    expect(SECOES_RELATORIO.find((s) => s.id === "executadoPor")?.label).toBe("Executado por");
    expect(CONFIG_RELATORIO_PADRAO.executadoPor).toEqual({ ativo: true, cliente: true });
  });
  it("configuração salva antes da seção existir: sai ligada; desligada some nas duas versões", () => {
    const antiga = mesclarConfigRelatorio({ fotos: { ativo: false, cliente: false } });
    expect(mostraSecao(antiga, "executadoPor", "cliente")).toBe(true);
    const desligada = mesclarConfigRelatorio({ executadoPor: { ativo: false, cliente: true } });
    expect(mostraSecao(desligada, "executadoPor", "cliente")).toBe(false);
    expect(mostraSecao(desligada, "executadoPor", "interna")).toBe(false);
  });
});

/* ───────── PDF ───────── */

const dadosPdf = (x: Partial<DadosRelatorioAtividadePdf> = {}): DadosRelatorioAtividadePdf => ({
  empresa: { nome: "Polar Clima Ltda", nomeFantasia: "Polar Clima" },
  os: { numero: "OS-1301", criadoEm: d("2026-11-20T12:00:00Z"), dataConclusao: d("2026-12-05T17:42:00Z"), cliente: { nome: "Clínica Exemplo" }, unidade: { nome: "Matriz" } },
  atividade: { titulo: "Preventiva mensal", tecnico: { nome: "Rafael Moura da Silva" }, tecnicosEquipe: [{ tecnico: { nome: "Joana Prado Lima" } }] },
  equipamentos: [], adicionais: [], fotosServico: [], materiais: [], aceite: null, numero: "REL-7", geradoEm: d("2026-12-05T18:00:00Z"),
  ...x,
});
const executor = (x: Partial<ExecutorRelatorio>): ExecutorRelatorio => ({
  tecnicoId: "t1", nome: "Rafael Moura da Silva", funcao: "Técnico de refrigeração", registro: "CREA SP-506", concluidoEm: d("2026-12-05T17:42:00Z"), assinatura: null, ...x,
});

/** As fontes embutidas no PDF (nome de cada uma) e quantas imagens ele tem (a máscara de transparência do PNG não conta) */
async function fontesEImagens(bytes: Uint8Array) {
  const doc = await PDFDocument.load(bytes);
  const fontes: string[] = []; const imagens = new Set<string>(); const mascaras = new Set<string>();
  for (const [ref, obj] of doc.context.enumerateIndirectObjects()) {
    const dict = obj instanceof PDFDict ? obj : (obj as { dict?: PDFDict }).dict;
    if (!(dict instanceof PDFDict)) continue;
    const base = dict.get(PDFName.of("BaseFont"));
    if (base && dict.get(PDFName.of("Type"))?.toString() === "/Font") fontes.push(base.toString());
    if (dict.get(PDFName.of("Subtype"))?.toString() === "/Image") imagens.add(ref.toString());
    const smask = dict.get(PDFName.of("SMask"));
    if (smask) mascaras.add(smask.toString());
  }
  return { fontes, imagens: [...imagens].filter((r) => !mascaras.has(r)).length, paginas: doc.getPageCount() };
}

describe("o PDF do relatório da atividade", () => {
  // REL-4453 (R18): no relatório da ATIVIDADE o fecho virou "Responsável técnico" + código de verificação; a rubrica
  // (o nome em letra cursiva que parecia assinatura) saiu. O "Executado por" segue no relatório da OS
  it("R18: o fecho é o Responsável técnico (o primeiro que executou): a assinatura capturada como imagem; sem ela, nada no lugar", async () => {
    const com = await assinaturaPng();
    const { bytes } = await gerarRelatorioAtividadePdf(dadosPdf({ executadoPor: [
      executor({ assinatura: com }),
      executor({ tecnicoId: "t2", nome: "Joana Prado Lima", funcao: "Técnico de campo", registro: null }),
    ] }));
    const t = await textoDoPdf(bytes);
    expect(t).toContain("RESPONSÁVEL TÉCNICO");
    expect(t).not.toContain("EXECUTADO POR");
    expect(t).toContain("Técnico de refrigeração · CREA SP-506");
    // uma hora de conclusão só
    expect(t.match(/Concluído em 05\/12\/2026 às 14:42/g)).toHaveLength(1);
    expect(t).not.toContain("Técnico responsável");
    const f = await fontesEImagens(bytes);
    expect(f.imagens).toBe(1); // só a assinatura do Rafael
    expect(f.fontes.some((n) => n.includes("Allura"))).toBe(false); // sem rubrica

    const sem = await gerarRelatorioAtividadePdf(dadosPdf({ executadoPor: [executor({})] }));
    expect(await textoDoPdf(sem.bytes)).toContain("RESPONSÁVEL TÉCNICO");
    expect(await fontesEImagens(sem.bytes)).toMatchObject({ imagens: 0 });
    expect((await fontesEImagens(sem.bytes)).fontes.some((n) => n.includes("Allura"))).toBe(false);
  });

  it("R18: desligado (lista vazia ou ausente): o Responsável técnico é o técnico da atividade, sem assinatura", async () => {
    for (const executadoPor of [undefined, []]) {
      const { bytes } = await gerarRelatorioAtividadePdf(dadosPdf({ executadoPor }));
      const t = await textoDoPdf(bytes);
      expect(t).not.toContain("EXECUTADO POR");
      expect(t).toContain("RESPONSÁVEL TÉCNICO");
      expect(t.match(/Rafael Moura da Silva/g)?.length).toBeGreaterThanOrEqual(1);
      expect((await fontesEImagens(bytes)).imagens).toBe(0);
    }
  });

  it("o bloco do cliente (aceite) continua como está, ao lado do Responsável técnico", async () => {
    const aceite = { nome: "Marina Alves", assinatura: await assinaturaPng("#0f172a"), confirmadoEm: d("2026-12-05T18:00:00Z"), noLocal: true };
    const { bytes } = await gerarRelatorioAtividadePdf(dadosPdf({ aceite, executadoPor: [executor({})] }));
    const t = await textoDoPdf(bytes);
    expect(t).toContain("Marina Alves");
    expect(t).toContain("Cliente · assinou no local em 05/12/2026 às 15:00");
    expect(t).toContain("RESPONSÁVEL TÉCNICO");
    expect((await fontesEImagens(bytes)).imagens).toBe(1); // a do cliente
  });

  it("o título nunca fica sozinho no pé da folha, e uma linha de blocos nunca é partida entre folhas", async () => {
    const { Desenho } = await import("@/lib/pdf/desenho");
    const folha = async (yInicial: (fim: number) => number) => {
      const doc = await PDFDocument.create();
      const des = new Desenho(doc, await doc.embedFont("Helvetica"), await doc.embedFont("Helvetica-Bold"), { empresa: "Polar", titulo: "Teste", geradoEm: "hoje" });
      des.novaPagina();
      des.y = yInicial(des.fim);
      await desenharExecutadoPor(des, Array.from({ length: 5 }, (_, i) => executor({ tecnicoId: `t${i}`, nome: `Técnico ${i + 1}` })));
      return des;
    };
    // sem lugar para o título + uma linha: tudo vai para a folha seguinte (título, 3 linhas de 2 blocos)
    const a = await folha((fim) => fim - 60);
    expect(a.paginas.length).toBe(2);
    expect(a.y).toBe(58 + 16 + 3 * ALTURA_BLOCO);
    // cabe o título + uma linha: a 2ª e a 3ª linhas vão inteiras para a folha seguinte
    const b = await folha((fim) => fim - 16 - ALTURA_BLOCO - 20);
    expect(b.paginas.length).toBe(2);
    expect(b.y).toBe(58 + 2 * ALTURA_BLOCO);
  });

  it("a letra de rubrica é um arquivo do projeto, com a licença OFL ao lado, e abre no PDF", async () => {
    expect(path.relative(process.cwd(), ARQUIVO_RUBRICA)).toBe("lib/pdf/fontes/allura-latim.ttf");
    const ttf = readFileSync(ARQUIVO_RUBRICA);
    expect(ttf.subarray(0, 4).toString("hex")).toBe("00010000"); // TrueType
    expect(readFileSync(path.join(path.dirname(ARQUIVO_RUBRICA), "OFL-allura.txt"), "utf8")).toContain("SIL Open Font License, Version 1.1");
    const doc = await PDFDocument.create();
    const f = await fonteRubrica(doc);
    expect(f.name).toContain("Allura");
    expect(f.widthOfTextAtSize("Conceição Araújo", 20)).toBeGreaterThan(50); // cobre os acentos do português
  });
});
