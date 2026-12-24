/**
 * Relatório da OS grande (24/12): o PDF de 18 equipamentos tinha 76 folhas, cada uma com um terço em branco (a terceira
 * fileira de fotos passava por poucos pontos). Agora cabem três fileiras com título por folha, a tabela do resumo leva
 * ao equipamento, e o resumo da OS e os não atendidos saem no PDF como na página.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { PDFDict, PDFDocument, PDFName } from "pdf-lib";
import { gerarRelatorioOsPdf, type DadosRelatorioAtividadePdf, type FechoRelatorioOs } from "@/lib/relatorio-atividade-pdf";
import { montarConteudoAtividade } from "@/lib/relatorio-os/conteudo-atividade";
import type { BlocoEquipamento, FotoRelatorio } from "@/lib/relatorio-os/dados";
import { comoDataUrl, fotoFicticia, pecasPorPagina, type Peca } from "./r1-pdf-util";

vi.setConfig({ testTimeout: 60_000 });
let FOTO = "";
beforeAll(async () => { FOTO = comoDataUrl(await fotoFicticia(300, 400, 3)); });

const fotos = (): FotoRelatorio[] => ["Filtros", "Bandeja", "Dreno", "Turbina", "Serpentina", "Gabinete"].flatMap((item) => Array.from({ length: 3 }, () => ({ url: FOTO, legenda: "", item })));
const bloco = (id: string, f: FotoRelatorio[] = []): BlocoEquipamento => ({
  id, local: { principal: `Sala ${id}`, complemento: null, unidade: null }, titulo: `Split ${id}`, descricao: `Split ${id}`, fabricante: "Elgin", tag: null, numeroSerie: null,
  checklist: [], observacoes: [], fotos: f, resumoChecklist: { ok: 0, atencao: 0, naoSeAplica: 0, medicoes: 0, foraDaFaixa: 0 }, checklistTipo: [], situacao: "FUNCIONANDO",
});
const parte = (blocos: BlocoEquipamento[]): DadosRelatorioAtividadePdf => {
  const { blocos: equipamentos, ...conteudo } = montarConteudoAtividade({ tipoOs: { nome: "Higienização", modeloRelatorio: null }, atividade: { observacao: null, resumo: null } as never, cliente: { cpfCnpj: null, endereco: null } as never, unidade: null, blocos });
  return {
    empresa: { nome: "Polar Ltda" }, os: { numero: "OS-5000", criadoEm: "2026-12-20T12:00:00Z", cliente: { nome: "Colégio Exemplo" } }, atividade: { titulo: "Higienização" },
    equipamentos, conteudo, adicionais: [], fotosServico: [], materiais: [], aceite: null, numero: "OS-5000", geradoEm: new Date("2026-12-20T18:00:00Z"),
  };
};
const fecho = (x: Partial<FechoRelatorioOs> = {}): FechoRelatorioOs => ({ numero: "OS-5000", aceite: null, verificacao: null, ...x });
const texto = (p: Peca[]) => p.flatMap((x) => ("texto" in x ? [x.texto] : [])).join(" ");
const nFotos = (p: Peca[]) => p.filter((x) => "imagem" in x).length;

/** Os links para dentro do documento: de que folha para que folha */
async function internos(bytes: Uint8Array) {
  const doc = await PDFDocument.load(bytes), pags = doc.getPages();
  return pags.flatMap((p, de) => (p.node.Annots()?.asArray() ?? []).flatMap((r) => {
    const dest = (doc.context.lookup(r) as PDFDict).get(PDFName.of("Dest")) as { asArray(): unknown[] } | undefined;
    return dest ? [{ de, para: pags.findIndex((x) => x.ref === dest.asArray()[0]) }] : [];
  }));
}

describe("PDF da OS grande", () => {
  it("três fileiras de fotos com título cabem numa folha", async () => {
    const { bytes } = await gerarRelatorioOsPdf([parte([bloco("1", fotos()), bloco("2", fotos())])], fecho());
    const porFolha = (await pecasPorPagina(bytes)).map(nFotos);
    expect(porFolha.reduce((a, b) => a + b, 0)).toBe(36); // nenhuma foto some
    expect(Math.max(...porFolha)).toBe(9);
  });

  it("faixas curtas dividem a linha, cada título em cima das suas fotos, na mesma ordem", async () => {
    const f = [["Filtros", 1], ["Serpentina condensadora e evaporadora", 1], ["Dreno", 1], ["Turbina", 2], ["Gabinete", 3], ["Bandeja", 1]].flatMap(([item, n]) => Array.from({ length: n as number }, () => ({ url: FOTO, legenda: "", item: item as string })));
    const paginas = await pecasPorPagina((await gerarRelatorioOsPdf([parte([bloco("1", f)])], fecho())).bytes), pecas = paginas.flat();
    // As linhas de fotos (por folha e altura) e em que coluna cada uma está
    const linhas = new Map<string, number[]>();
    paginas.forEach((p, i) => p.forEach((x) => { if ("imagem" in x) { const k = `${i}:${Math.round(x.y)}`; linhas.set(k, [...(linhas.get(k) ?? []), Math.round(x.x)]); } }));
    expect([...linhas.values()].map((l) => l.length)).toEqual([3, 2, 3, 1]);
    const [primeira, segunda, , ultima] = [...linhas.values()];
    expect([...primeira].sort((a, b) => a - b)).toEqual(primeira);
    expect([segunda[0], ultima[0]]).toEqual([primeira[0], primeira[0]]);
    // Cada título vem logo antes das suas fotos, e o comprido quebra em vez de cortar
    const ordem = pecas.flatMap((x) => ("imagem" in x ? ["foto"] : /^(Filtros|Serpentina|Dreno|Turbina|Gabinete|Bandeja)/.test(x.texto) ? [x.texto.split(" ")[0]] : []));
    expect(ordem).toEqual(["Filtros", "foto", "Serpentina", "foto", "Dreno", "foto", "Turbina", "foto", "foto", "Gabinete", "foto", "foto", "foto", "Bandeja", "foto"]);
    expect(texto(pecas)).toMatch(/Serpentina condensadora e.*evaporadora/);
  });

  it("na tabela do resumo, cada sala leva à folha do equipamento", async () => {
    const { bytes } = await gerarRelatorioOsPdf([parte([bloco("1", fotos()), bloco("2", fotos())])], fecho());
    const paginas = await pecasPorPagina(bytes), l = await internos(bytes);
    expect(l).toHaveLength(2);
    expect(l.every((x) => x.de === 0)).toBe(true);
    expect(l[1].para).toBeGreaterThan(l[0].para);
    expect(texto(paginas[l[1].para])).toContain("Sala 2");
  });

  it("o mesmo equipamento em duas visitas: cada tabela leva ao da sua visita; com um equipamento só, sem link", async () => {
    const { bytes } = await gerarRelatorioOsPdf([parte([bloco("1"), bloco("2", fotos())]), parte([bloco("1"), bloco("2")])], fecho({ secoes: { numeros: [1, 2], total: 2 } }));
    const l = await internos(bytes);
    expect(l).toHaveLength(4);
    expect(l[2].para).toBeGreaterThan(l[0].para);
    expect(await internos((await gerarRelatorioOsPdf([parte([bloco("1")])], fecho())).bytes)).toEqual([]);
  });

  it("o resumo da OS no alto e os não atendidos no fim, uma vez, também com duas visitas", async () => {
    const { bytes } = await gerarRelatorioOsPdf([parte([bloco("1")]), parte([bloco("2")])],
      fecho({ secoes: { numeros: [1, 2], total: 2 }, resumoOs: "Catorze ficaram funcionando normalmente.", naoAtendidos: ["Split, Sala 19"] }));
    const t = (await pecasPorPagina(bytes)).map(texto).join(" ");
    expect(t.split("Catorze ficaram funcionando").length - 1).toBe(1);
    expect(t.split("Equipamentos não atendidos (1)").length - 1).toBe(1);
    expect(t.indexOf("Catorze")).toBeLessThan(t.indexOf("Sala 2"));
    expect(t.indexOf("Split, Sala 19")).toBeGreaterThan(t.indexOf("Sala 2"));
  });

  it("OS sem equipamento: a descrição, as respostas do formulário e as observações; sem a seção de equipamentos vazia", async () => {
    const x = { ...parte([]), formulario: [{ formulario: "Levantamento técnico", atividade: "Visita", itens: [{ label: "Área a climatizar", tipo: "TEXTO", valor: "180 m²" }] }] };
    const paginas = await pecasPorPagina((await gerarRelatorioOsPdf([x], fecho({ descricao: "Visita para levantamento do bloco D.", observacoes: ["Acesso pela portaria 2."] }))).bytes);
    const t = paginas.map(texto).join(" ");
    for (const s of ["Descrição do serviço", "Visita para levantamento do bloco D.", "Formulário da atividade", "Área a climatizar", "180 m²", "Acesso pela portaria 2."]) expect(t).toContain(s);
    expect(t).not.toContain("Equipamentos atendidos");
    expect(paginas).toHaveLength(1);
  });

  it("o título do serviço extra desce junto com o primeiro serviço, em qualquer altura da folha", async () => {
    for (let n = 1; n <= 40; n += 3) {
      const x = { ...parte([{ ...bloco("1"), checklist: [{ formulario: "Itens", atividade: "", itens: Array.from({ length: n }, (_, i) => ({ label: `Item ${i}`, tipo: "TEXTO", valor: "ok" })) }] }]), adicionais: [{ descricao: "Troca do controle", equipamento: null, fotos: fotos().slice(0, 1) }] as never };
      const p = (await pecasPorPagina((await gerarRelatorioOsPdf([x], fecho())).bytes)).map(texto).find((s) => s.includes("Serviço extra pedido na visita"))!;
      expect(p, `${n} itens`).toContain("Troca do controle");
    }
  });

  it("sem resumo e sem não atendidos, nada a mais", async () => {
    const t = (await pecasPorPagina((await gerarRelatorioOsPdf([parte([bloco("1")])], fecho())).bytes)).map(texto).join(" ");
    expect(t).not.toContain("não atendidos");
  });
});
