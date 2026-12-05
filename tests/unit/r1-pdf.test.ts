/**
 * Teste de campo 05/12, PR R1 — o PDF do relatório da atividade SEMPRE COMPLETO (e o mesmo corte no diário de obra):
 *  - a visita real: 99 fotos de celular em 11 equipamentos, com foto em pé e foto com EXIF de rotação. Todas entram,
 *    reduzidas (lado maior até 800 px, orientação aplicada), todo equipamento tem foto e o arquivo fica razoável;
 *  - faixas "Antes do serviço" / "Depois do serviço" / demais, a legenda que só repete a faixa não aparece;
 *  - nenhuma imagem passa do rodapé; nenhum título (equipamento ou faixa) fica sozinho no fim da folha;
 *  - passou do teto (quantidade ou bytes): divisão justa (todo equipamento com antes e depois) e o aviso NO TOPO da
 *    primeira página com quantas ficaram de fora; foto que não abre entra na conta e não derruba o PDF;
 *  - diário de obra: as fotos reduzidas, a divisão justa entre as atividades e o aviso no topo da seção.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { gerarRelatorioAtividadePdf, textoAvisoFotos, type DadosRelatorioAtividadePdf } from "@/lib/relatorio-atividade-pdf";
import { escolherNoTeto, emParalelo } from "@/lib/pdf/fotos-pdf";
import { Desenho } from "@/lib/pdf/desenho";
import { MAX_BYTES_FOTOS_DIARIO, MAX_FOTOS_PDF as MAX_DIARIO, secaoDiarioPdf, textoAvisoFotosDiario } from "@/lib/projetos/diario-pdf";
import type { DiaCliente } from "@/lib/projetos/diario";
import type { BlocoEquipamento, FotoRelatorio } from "@/lib/relatorio-os/dados";
import { comoDataUrl, fotoFicticia, imagensDoPdf, pecasPorPagina, type Peca } from "./r1-pdf-util";
import { textoDoPdf } from "./pmoc-pdf-util";

vi.setConfig({ testTimeout: 120_000 });

const NOMES = Array.from({ length: 11 }, (_, i) => `Split sala ${i + 1}`);
const RODAPE_Y = 42 + 34; // MARGEM + RODAPE: nenhuma imagem desce daqui
const TOPO_Y = 841.89 - 38; // a linha do cabeçalho corrido

let FOTOS: { paisagem: string[]; retrato: string; exif: string };
beforeAll(async () => {
  const paisagem = await Promise.all([1, 2, 3, 4].map((s) => fotoFicticia(1600, 1200, s * 11)));
  FOTOS = {
    paisagem: paisagem.map((b) => comoDataUrl(b)),
    retrato: comoDataUrl(await fotoFicticia(1200, 1600, 7)),
    // gravada deitada (1600×1200) com a orientação 6 no EXIF: no celular aparece EM PÉ
    exif: comoDataUrl(await fotoFicticia(1600, 1200, 9, { orientacao: 6 })),
  };
});

/** 9 fotos por equipamento: 4 de antes (uma em pé), 4 de depois (uma com EXIF de rotação) e 1 de item */
function fotosDoEquipamento(): FotoRelatorio[] {
  const p = (i: number) => FOTOS.paisagem[i % 4];
  return [
    ...[0, 1, 2].map((i) => ({ url: p(i), legenda: "Antes do serviço", momento: "ANTES" as const })),
    { url: FOTOS.retrato, legenda: "Antes do serviço", momento: "ANTES" as const },
    ...[3, 4, 5].map((i) => ({ url: p(i), legenda: "Depois do serviço", momento: "DEPOIS" as const })),
    { url: FOTOS.exif, legenda: "Depois do serviço", momento: "DEPOIS" as const },
    { url: p(6), legenda: "Dreno desobstruído", momento: null },
  ];
}

const bloco = (titulo: string, fotos: FotoRelatorio[], x: Partial<BlocoEquipamento> = {}): BlocoEquipamento => ({
  // R4: o título do bloco é a sala; aqui cada equipamento numa sala com o nome dele
  id: titulo, local: { principal: titulo, complemento: null, unidade: "Matriz" }, titulo, descricao: titulo, fabricante: "Daikin FTXS",
  tag: null, numeroSerie: null, checklist: [], observacoes: [], fotos,
  resumoChecklist: { ok: 2, atencao: 0, naoSeAplica: 0, medicoes: 0, foraDaFaixa: 0 },
  checklistTipo: [{ atividade: "a1", itens: [
    { texto: "Limpeza dos filtros de ar", status: "OK", observacao: null, medicao: null, audio: false },
    { texto: "Limpeza da bandeja", status: "OK", observacao: null, medicao: null, audio: false },
  ] }],
  ...x,
});

const dados = (x: Partial<DadosRelatorioAtividadePdf> = {}): DadosRelatorioAtividadePdf => ({
  empresa: { nome: "Polar Clima Ltda", nomeFantasia: "Polar Clima" },
  os: { numero: "OS-4471", criadoEm: new Date("2026-12-01T12:00:00Z"), dataConclusao: new Date("2026-12-05T18:00:00Z"), cliente: { nome: "Clínica Exemplo" }, unidade: { nome: "Matriz" } },
  atividade: { titulo: "Preventiva", tecnico: { nome: "Rafael Moura" }, dataAgendada: new Date("2026-12-05T11:00:00Z"), duracaoMin: 480 },
  equipamentos: NOMES.map((n) => bloco(n, fotosDoEquipamento())), adicionais: [], fotosServico: [], materiais: [], aceite: null,
  numero: "REL-31", geradoEm: new Date("2026-12-05T18:05:00Z"),
  ...x,
});

const ehTexto = (p: Peca): p is { texto: string } => "texto" in p;

/** Por equipamento: quantas imagens, e quantas sob "Antes do serviço" e sob "Depois do serviço" */
function fotosPorEquipamento(paginas: Peca[][]) {
  const conta = new Map<string, { total: number; antes: number; depois: number }>();
  let atual: string | null = null, faixa: string | null = null;
  for (const pag of paginas) {
    for (const p of pag.slice(0, -3)) { // as 3 últimas são o rodapé
      if (ehTexto(p)) {
        if (NOMES.includes(p.texto)) { atual = p.texto; faixa = null; conta.set(atual, { total: 0, antes: 0, depois: 0 }); }
        else if (/^\d+\. /.test(p.texto)) atual = null; // outra seção
        else if (["Antes do serviço", "Depois do serviço", "Outras fotos"].includes(p.texto)) faixa = p.texto;
      } else if (atual) {
        const c = conta.get(atual)!;
        c.total++;
        if (faixa === "Antes do serviço") c.antes++;
        if (faixa === "Depois do serviço") c.depois++;
      }
    }
  }
  return conta;
}

function conferirLayout(paginas: Peca[][]) {
  for (const pag of paginas) {
    for (const p of pag) {
      if (ehTexto(p)) continue;
      expect(p.y, "imagem abaixo do rodapé").toBeGreaterThanOrEqual(RODAPE_Y - 0.5);
      expect(p.y + p.h, "imagem acima do cabeçalho").toBeLessThanOrEqual(TOPO_Y + 0.5);
    }
    // O que vem por último na folha (antes do rodapé) nunca é um título sozinho
    const ultimo = pag.slice(0, -3).at(-1)!;
    if (ehTexto(ultimo)) expect([...NOMES, "Antes do serviço", "Depois do serviço", "Outras fotos"]).not.toContain(ultimo.texto);
  }
}

describe("o PDF da visita grande (99 fotos em 11 equipamentos)", () => {
  it("todas as fotos entram, reduzidas, com a orientação certa; todo equipamento tem foto; arquivo razoável", async () => {
    const r = await gerarRelatorioAtividadePdf(dados());
    expect(r.fotos).toEqual({ total: 99, noPdf: 99, foraDoPdf: 0, naoAbriram: 0 });
    expect(r.bytes.length).toBeLessThan(10 * 1024 * 1024);
    const imgs = await imagensDoPdf(r.bytes);
    expect(imgs).toHaveLength(99);
    for (const i of imgs) expect(Math.max(i.largura, i.altura)).toBeLessThanOrEqual(800);
    // em pé: a foto em pé e a deitada com EXIF de rotação 6 (as duas por equipamento)
    expect(imgs.filter((i) => i.altura > i.largura)).toHaveLength(22);

    const paginas = await pecasPorPagina(r.bytes);
    const conta = fotosPorEquipamento(paginas);
    expect([...conta.keys()]).toEqual(NOMES);
    for (const [n, c] of conta) expect(c, n).toEqual({ total: 9, antes: 4, depois: 4 });
    conferirLayout(paginas);

    const t = await textoDoPdf(r.bytes);
    expect(t).not.toContain("ficaram de fora");
    expect(t).not.toContain("não couberam");
    // a faixa tem título uma vez por equipamento; a legenda que só repete a faixa não aparece embaixo de cada foto
    expect(t.split("\n").filter((l) => l === "Antes do serviço")).toHaveLength(11);
    expect(t.split("\n").filter((l) => l === "Depois do serviço")).toHaveLength(11);
    expect(t.split("\n").filter((l) => l === "Outras fotos")).toHaveLength(11);
    expect(t.split("\n").filter((l) => l === "Dreno desobstruído")).toHaveLength(11);
  });

  it("teto por quantidade: divisão justa (todo equipamento com antes e depois) e o aviso no topo da primeira página", async () => {
    const r = await gerarRelatorioAtividadePdf(dados(), { maxFotos: 30 });
    expect(r.fotos).toEqual({ total: 99, noPdf: 30, foraDoPdf: 69, naoAbriram: 0 });
    expect(await imagensDoPdf(r.bytes)).toHaveLength(30);
    const paginas = await pecasPorPagina(r.bytes);
    const primeira = paginas[0].filter(ehTexto).map((p) => p.texto);
    const aviso = primeira.indexOf("69 fotos ficaram de fora deste PDF.");
    expect(aviso).toBeGreaterThanOrEqual(0);
    expect(primeira[aviso + 1]).toBe("O PDF traz 30 de 99. Todas as fotos estão no link do relatório.");
    expect(aviso).toBeLessThan(primeira.indexOf("RELATÓRIO DE ATIVIDADE")); // em cima de tudo
    for (const [n, c] of fotosPorEquipamento(paginas)) {
      expect(c.antes, n).toBeGreaterThanOrEqual(1);
      expect(c.depois, n).toBeGreaterThanOrEqual(1);
    }
    conferirLayout(paginas);
  });

  it("teto em bytes das fotos reduzidas (entrega direta): cabe no teto, todo equipamento com antes e depois, e avisa", async () => {
    const reduzidas = new Map<FotoRelatorio, Uint8Array | null>();
    const r = await gerarRelatorioAtividadePdf(dados(), { maxBytesFotos: 1_200_000, reduzidas });
    const imgs = await imagensDoPdf(r.bytes);
    expect(imgs.reduce((s, i) => s + i.bytes, 0)).toBeLessThanOrEqual(1_200_000);
    expect(r.fotos.noPdf).toBe(imgs.length);
    expect(r.fotos.foraDoPdf).toBe(99 - imgs.length);
    expect(r.fotos.foraDoPdf).toBeGreaterThan(0);
    for (const [n, c] of fotosPorEquipamento(await pecasPorPagina(r.bytes))) {
      expect(c.antes, n).toBeGreaterThanOrEqual(1);
      expect(c.depois, n).toBeGreaterThanOrEqual(1);
    }
    expect(await textoDoPdf(r.bytes)).toContain(`${99 - imgs.length} fotos ficaram de fora deste PDF.`);
    // gerar de novo com as mesmas reduzidas não reduz outra vez (nenhuma leitura nova)
    const d = dados();
    const cache = new Map<FotoRelatorio, Uint8Array | null>();
    await gerarRelatorioAtividadePdf(d, { reduzidas: cache, maxFotos: 5 });
    const ler2 = vi.fn(() => null);
    const r2 = await gerarRelatorioAtividadePdf(d, { reduzidas: cache, lerFoto: ler2, maxFotos: 5 });
    expect(ler2).not.toHaveBeenCalled();
    expect(r2.fotos.noPdf).toBe(5);
  });

  it("foto que não abre (corrompida, link externo, HEIC que o servidor não lê) fica de fora, entra na conta e não derruba o PDF", async () => {
    const ruins = [
      { url: "data:image/jpeg;base64,AAAAAAAAAAAAAAAA", legenda: "Corrompida", momento: "ANTES" as const },
      { url: "https://exemplo.invalid/f.jpg", legenda: "Externa", momento: null },
    ];
    const r = await gerarRelatorioAtividadePdf(dados({ equipamentos: [bloco("Split sala 1", [...ruins, { url: FOTOS.paisagem[0], legenda: "Boa", momento: "DEPOIS" }])] }));
    expect(r.fotos).toEqual({ total: 3, noPdf: 1, foraDoPdf: 2, naoAbriram: 2 });
    const t = await textoDoPdf(r.bytes);
    expect(t).toContain("2 fotos ficaram de fora deste PDF.");
    expect(t).toContain("O PDF traz 1 de 3. Todas as fotos estão no link do relatório.");
    expect(t).not.toContain("Corrompida");
    expect(await imagensDoPdf(r.bytes)).toHaveLength(1);
  });

  it("serviço extra e fotos do serviço também entram reduzidos; sem antes/depois, sem título de faixa", async () => {
    const r = await gerarRelatorioAtividadePdf(dados({
      equipamentos: [bloco("Split sala 1", [{ url: FOTOS.paisagem[1], legenda: "Bandeja" }])],
      adicionais: [{ id: "ad1", descricao: "Troca do capacitor", atividade: "Preventiva", equipamento: "Split sala 1", statusCobranca: "A_AVALIAR", criadoPor: null, fotos: [{ url: FOTOS.retrato, legenda: "Capacitor" }] }],
      fotosServico: [{ url: FOTOS.exif, legenda: "Quadro elétrico" }],
    }));
    expect(r.fotos).toEqual({ total: 3, noPdf: 3, foraDoPdf: 0, naoAbriram: 0 });
    const t = await textoDoPdf(r.bytes);
    for (const s of ["Fotos", "Bandeja", "Troca do capacitor · Split sala 1", "Capacitor", "Fotos gerais da OS (1)", "Quadro elétrico"]) expect(t, s).toContain(s);
    expect(t).not.toContain("Antes do serviço");
  });

  it("R4: as 60 fotos gerais da OS entram todas, em grade pequena de 6 por linha", async () => {
    const gerais = Array.from({ length: 60 }, (_, i) => ({ url: FOTOS.paisagem[i % 4], legenda: "Foto do serviço" }));
    const r = await gerarRelatorioAtividadePdf(dados({ equipamentos: [], fotosServico: gerais }));
    expect(r.fotos).toEqual({ total: 60, noPdf: 60, foraDoPdf: 0, naoAbriram: 0 });
    expect(await textoDoPdf(r.bytes)).toContain("Fotos gerais da OS (60)");
    const imgs = (await pecasPorPagina(r.bytes)).flat().filter((p): p is Extract<Peca, { imagem: string }> => "imagem" in p);
    expect(imgs).toHaveLength(60);
    const largura = (595.28 - 2 * 42 - 5 * 8) / 6;
    expect(imgs.every((f) => Math.abs(f.w - largura) < 0.5)).toBe(true);
    // 6 por linha: 10 alturas de linha diferentes, no máximo 6 fotos em cada
    const porLinha = new Map<string, number>();
    (await pecasPorPagina(r.bytes)).forEach((pag, p) => pag.forEach((x) => { if ("imagem" in x) { const k = `${p}:${Math.round(x.y)}`; porLinha.set(k, (porLinha.get(k) ?? 0) + 1); } }));
    expect(porLinha.size).toBe(10);
    expect([...porLinha.values()].every((n) => n === 6)).toBe(true);
  });
});

describe("as regras do aviso e da escolha", () => {
  it("o aviso só aparece quando falta foto, no singular e no plural", () => {
    expect(textoAvisoFotos({ total: 10, noPdf: 10, foraDoPdf: 0, naoAbriram: 0 })).toBeNull();
    expect(textoAvisoFotos({ total: 10, noPdf: 9, foraDoPdf: 1, naoAbriram: 1 })).toEqual(["1 foto ficou de fora deste PDF.", "O PDF traz 9 de 10. Todas as fotos estão no link do relatório."]);
    expect(textoAvisoFotosDiario(0, 4)).toBeNull();
    expect(textoAvisoFotosDiario(1, 61)).toBe("1 foto do diário ficou de fora deste PDF (entraram 60 de 61). Todas estão no link.");
  });

  it("teto em bytes: diminui a quantidade até caber, mantendo antes e depois de cada grupo", () => {
    const f = (m: "ANTES" | "DEPOIS" | null): FotoRelatorio => ({ url: "x", legenda: "", momento: m });
    const grupos = [0, 1, 2].map(() => [f("ANTES"), f("ANTES"), f("DEPOIS"), f("DEPOIS"), f(null)]);
    const r = escolherNoTeto(grupos, () => 100, 400, 650);
    expect(r.grupos.flat()).toHaveLength(6);
    expect(r.foraDoPdf).toBe(9);
    for (const g of r.grupos) expect(g.map((x) => x.momento).sort()).toEqual(["ANTES", "DEPOIS"]);
    expect(escolherNoTeto(grupos, () => 100, 400).foraDoPdf).toBe(0);
    expect(escolherNoTeto(grupos, () => 100, 400, 50).grupos.flat()).toHaveLength(0);
  });

  it("em paralelo com limite: nunca mais que o limite ao mesmo tempo, e o resultado na ordem", async () => {
    let agora = 0, pico = 0;
    const r = await emParalelo(Array.from({ length: 20 }, (_, i) => i), 4, async (i) => {
      agora++; pico = Math.max(pico, agora);
      await new Promise((ok) => setTimeout(ok, 2 + (i % 3)));
      agora--;
      return i * 2;
    });
    expect(pico).toBeLessThanOrEqual(4);
    expect(r).toEqual(Array.from({ length: 20 }, (_, i) => i * 2));
  });
});

describe("diário de obra: o mesmo corte", () => {
  it("fotos reduzidas, divisão justa entre as atividades e o aviso no topo da seção", async () => {
    // 20 atividades × 4 fotos = 80 (teto 60): cada atividade leva pelo menos uma
    const porId = new Map<string, string>();
    const dias: DiaCliente[] = Array.from({ length: 5 }, (_, d) => ({
      dia: `2026-12-0${d + 1}`, titulo: `Dia ${d + 1}`, pessoas: ["Rafael"], nota: null,
      itens: Array.from({ length: 4 }, (_, i) => ({
        osNumero: `OS-${d}${i}`, etapa: null, titulo: `Atividade ${d}-${i}`, situacao: "Concluída" as const, feito: null, quantidade: null, unidade: null, pausas: [],
        fotos: Array.from({ length: 4 }, (_, k) => {
          const id = `f${d}${i}${k}`;
          porId.set(id, k === 3 ? FOTOS.exif : FOTOS.paisagem[k]);
          return { id, src: `https://app.teste/foto/${id}` };
        }),
      })),
    }));
    const doc = await PDFDocument.create();
    const d = new Desenho(doc, await doc.embedFont(StandardFonts.Helvetica), await doc.embedFont(StandardFonts.HelveticaBold), { empresa: "Polar", titulo: "Obra", geradoEm: "05/12/2026" });
    d.novaPagina();
    await secaoDiarioPdf(d, 1, dias, async (id) => porId.get(id) ?? null);
    d.rodapes(d.paginas.length);
    const bytes = await doc.save();

    const imgs = await imagensDoPdf(bytes);
    // teto de quantidade (60) e de bytes das reduzidas (o PDF da obra vai direto na resposta)
    expect(imgs.length).toBeLessThanOrEqual(MAX_DIARIO);
    expect(imgs.length).toBeGreaterThanOrEqual(40);
    expect(imgs.reduce((s, i) => s + i.bytes, 0)).toBeLessThanOrEqual(MAX_BYTES_FOTOS_DIARIO);
    for (const i of imgs) expect(Math.max(i.largura, i.altura)).toBeLessThanOrEqual(800);
    const t = await textoDoPdf(bytes);
    expect(t).toContain(`${80 - imgs.length} fotos do diário ficaram de fora deste PDF (entraram ${imgs.length} de 80). Todas estão no link.`);
    // cada atividade com pelo menos uma foto (a divisão justa antes do rodízio)
    const paginas = await pecasPorPagina(bytes);
    const conta = new Map<string, number>();
    let atual: string | null = null;
    for (const pag of paginas) for (const p of pag.slice(0, -3)) {
      if (ehTexto(p)) { const m = /Atividade \d-\d/.exec(p.texto); if (m) { atual = m[0]; conta.set(atual, 0); } }
      else if (atual) conta.set(atual, conta.get(atual)! + 1);
    }
    expect(conta.size).toBe(20);
    for (const [a, n] of conta) expect(n, a).toBeGreaterThanOrEqual(1);
  });

  it("todas cabem: nenhum aviso; foto que não abre entra na conta", async () => {
    const doc = await PDFDocument.create();
    const d = new Desenho(doc, await doc.embedFont(StandardFonts.Helvetica), await doc.embedFont(StandardFonts.HelveticaBold), { empresa: "Polar", titulo: "Obra", geradoEm: "05/12/2026" });
    d.novaPagina();
    const dia = (fotos: { id: string; src: string }[]): DiaCliente => ({ dia: "2026-12-01", titulo: "Dia 1", pessoas: [], nota: null, itens: [{ osNumero: "OS-1", etapa: null, titulo: "Atividade", situacao: null, feito: null, quantidade: null, unidade: null, pausas: [], fotos }] });
    await secaoDiarioPdf(d, 1, [dia([{ id: "a", src: "https://x.teste/a" }, { id: "b", src: "https://x.teste/b" }])], async (id) => (id === "a" ? FOTOS.paisagem[0] : "data:image/jpeg;base64,AAAA"));
    d.rodapes(d.paginas.length);
    const bytes = await doc.save();
    expect(await imagensDoPdf(bytes)).toHaveLength(1);
    expect(await textoDoPdf(bytes)).toContain("1 foto do diário ficou de fora deste PDF (entraram 1 de 2). Todas estão no link.");
  });
});
