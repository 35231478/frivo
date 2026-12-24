/**
 * Pontas do R1 no PDF do relatório (dados fictícios):
 *  (a) a grade de fotos: as fotos de uma linha alinhadas PELO TOPO; a deitada ao lado de uma em pé não ganha vão em
 *      branco em cima, e a moldura é do tamanho de cada foto;
 *  (b) o fecho ("Executado por", ou a linha do técnico) nunca cai sozinho na última folha: a "Execução técnica" desce
 *      junto quando cabe numa folha; com um relato longo, as últimas linhas dele descem junto.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { ALTURA_MAX_FOTO, alturaLinha, gerarRelatorioAtividadePdf, tamanhoNaGrade, type DadosRelatorioAtividadePdf } from "@/lib/relatorio-atividade-pdf";
import type { BlocoEquipamento, FotoRelatorio } from "@/lib/relatorio-os/dados";
import type { ExecutorRelatorio } from "@/lib/relatorio-os/executado-por";
import { comoDataUrl, fotoFicticia, pecasPorPagina, type Peca } from "./r1-pdf-util";

vi.setConfig({ testTimeout: 120_000 });

let PAISAGEM: string, RETRATO: string;
beforeAll(async () => {
  PAISAGEM = comoDataUrl(await fotoFicticia(1600, 1200, 3));
  RETRATO = comoDataUrl(await fotoFicticia(1200, 1600, 5));
});

const bloco = (fotos: FotoRelatorio[]): BlocoEquipamento => ({
  id: "eq1", local: { principal: "Sala", complemento: null, unidade: "Matriz" }, titulo: "Split recepção", descricao: "Split recepção",
  fabricante: "Daikin FTKP 12", tag: null, numeroSerie: null, checklist: [], observacoes: [], fotos,
  resumoChecklist: { ok: 0, atencao: 0, naoSeAplica: 0, medicoes: 0, foraDaFaixa: 0 }, checklistTipo: [],
});
const executor: ExecutorRelatorio = { tecnicoId: "t1", nome: "Rafael Moura", funcao: "Técnico de refrigeração", registro: null, concluidoEm: new Date("2026-12-05T17:42:00Z"), assinatura: null };
const dados = (x: Partial<DadosRelatorioAtividadePdf> = {}): DadosRelatorioAtividadePdf => ({
  empresa: { nome: "Polar Clima Ltda", nomeFantasia: "Polar Clima" },
  os: { numero: "OS-4471", criadoEm: new Date("2026-12-01T12:00:00Z"), dataConclusao: new Date("2026-12-05T18:00:00Z"), cliente: { nome: "Clínica Exemplo" }, unidade: { nome: "Matriz" } },
  atividade: { titulo: "Preventiva", tecnico: { nome: "Rafael Moura" }, dataAgendada: new Date("2026-12-05T11:00:00Z"), duracaoMin: 120 },
  equipamentos: [], adicionais: [], fotosServico: [], materiais: [], aceite: null, numero: "REL-31", geradoEm: new Date("2026-12-05T18:05:00Z"),
  ...x,
});
const imagens = (pag: Peca[]) => pag.filter((p): p is Extract<Peca, { imagem: string }> => "imagem" in p);
const textos = (pag: Peca[]) => pag.filter((p): p is { texto: string } => "texto" in p).map((p) => p.texto);

describe("(a) a grade de fotos alinhada pelo topo", () => {
  it("o tamanho de cada foto: a largura da coluna, a altura proporcional (até 3:4); a linha mede a mais alta", () => {
    expect(tamanhoNaGrade(150, { width: 1600, height: 1200 })).toEqual({ w: 150, h: 112.5 });
    expect(tamanhoNaGrade(150, { width: 1200, height: 1600 })).toEqual({ w: 150, h: 200 });
    // mais alta que 3:4 (revisão do relatório ao cliente): a célula é a mesma 3:4, PREENCHIDA (a sobra é recortada em
    // cima; a marca d'água fica embaixo), sem faixas nas laterais
    expect(tamanhoNaGrade(150, { width: 500, height: 2000 })).toEqual({ w: 150, h: 200 });
    expect(alturaLinha(150, [{ img: { width: 1600, height: 1200 }, legenda: null }, { img: { width: 1200, height: 1600 }, legenda: null }])).toBe(208);
    expect(alturaLinha(150, [{ img: { width: 1600, height: 1200 }, legenda: "Dreno" }])).toBe(112.5 + 14 + 8);
    // a legenda comprida quebra na largura da foto (antes terminava em "..."): a linha cresce com ela
    expect(alturaLinha(150, [{ img: { width: 1600, height: 1200 }, legenda: "Serpentina após a higienização", linhas: 3 }])).toBe(112.5 + 34 + 8);
  });

  it("no PDF: a deitada ao lado da em pé começa no mesmo topo, sem vão em cima", async () => {
    const fotos: FotoRelatorio[] = [
      { url: RETRATO, legenda: "", momento: null },
      { url: PAISAGEM, legenda: "", momento: null },
      { url: PAISAGEM, legenda: "Dreno desobstruído", momento: null },
    ];
    const { bytes } = await gerarRelatorioAtividadePdf(dados({ equipamentos: [bloco(fotos)] }));
    const fotosNaFolha = (await pecasPorPagina(bytes)).flatMap(imagens);
    expect(fotosNaFolha).toHaveLength(3);
    // a foto em pé passa da célula em cima e o que passa é recortado (24/12: três fileiras por folha)
    const topos = fotosNaFolha.map((f) => Math.round((f.y + Math.min(f.h, ALTURA_MAX_FOTO)) * 100) / 100);
    expect(new Set(topos).size).toBe(1); // o mesmo topo (no PDF o y cresce para cima: topo = y + h)
    const [emPe, deitada] = fotosNaFolha;
    expect(emPe.h).toBeGreaterThan(emPe.w);
    expect(deitada.w).toBeGreaterThan(deitada.h);
    expect(deitada.w / deitada.h).toBeCloseTo(4 / 3, 2); // inteira e proporcional
  });
});

describe("(b) o fecho nunca cai sozinho na última folha", () => {
  /** A folha onde está o texto e o que mais ela tem do conteúdo anterior (o relato ou o título da seção) */
  async function folhaDoFecho(x: Partial<DadosRelatorioAtividadePdf>, marca: string) {
    const paginas = await pecasPorPagina((await gerarRelatorioAtividadePdf(dados(x))).bytes);
    const i = paginas.findIndex((p) => textos(p).some((t) => t.includes(marca)));
    expect(i).toBeGreaterThanOrEqual(0);
    const t = textos(paginas[i]);
    return { naFolha: t, comConteudo: t.some((s) => /^Relato linha \d+$/.test(s) || s.includes("Execução técnica")) };
  }

  // R18 (REL-4453): o fecho do relatório da atividade é o "Responsável técnico"
  it("em qualquer tamanho de relato, o 'Responsável técnico' sai na mesma folha que o fim do relato", async () => {
    for (let n = 1; n <= 90; n += 1) {
      const observacao = Array.from({ length: n }, (_, i) => `Relato linha ${i + 1}`).join("\n");
      const r = await folhaDoFecho({ atividade: { ...dados().atividade, observacao }, executadoPor: [executor] }, "RESPONSÁVEL TÉCNICO");
      expect(r.comConteudo, `relato de ${n} linhas`).toBe(true);
      // a última linha do relato fica na folha do fecho
      expect(r.naFolha, `relato de ${n} linhas`).toContain(`Relato linha ${n}`);
    }
  });

  it("o mesmo sem o 'Executado por' (o técnico da atividade) e com o cliente ao lado", async () => {
    for (let n = 1; n <= 90; n += 3) {
      const observacao = Array.from({ length: n }, (_, i) => `Relato linha ${i + 1}`).join("\n");
      const semExecutado = await folhaDoFecho({ atividade: { ...dados().atividade, observacao } }, "RESPONSÁVEL TÉCNICO");
      expect(semExecutado.naFolha, `relato de ${n} linhas`).toContain(`Relato linha ${n}`);
      const aceite = { nome: "Marina Alves", assinatura: null, confirmadoEm: new Date("2026-12-05T18:00:00Z"), noLocal: true };
      const comCliente = await folhaDoFecho({ atividade: { ...dados().atividade, observacao }, executadoPor: [executor], aceite }, "Marina Alves");
      expect(comCliente.comConteudo, `relato de ${n} linhas`).toBe(true);
    }
  });

  it("sem relato: a seção 'Execução técnica' desce junto (o fecho nunca abre a folha sozinho)", async () => {
    // fotos que enchem a folha até perto do fim, para a seção cair na virada
    for (const qtd of [3, 6, 9, 12]) {
      const fotos: FotoRelatorio[] = Array.from({ length: qtd }, () => ({ url: PAISAGEM, legenda: "", momento: null }));
      const r = await folhaDoFecho({ equipamentos: [bloco(fotos)], executadoPor: [executor] }, "RESPONSÁVEL TÉCNICO");
      expect(r.naFolha.some((s) => s.includes("Execução técnica")), `${qtd} fotos`).toBe(true);
    }
  });
});
