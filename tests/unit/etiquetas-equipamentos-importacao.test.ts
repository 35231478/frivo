/**
 * Importação "Etiquetas QR dos equipamentos" e o que ela divide com a de fotos (lib/importacao/planilha-equipamentos),
 * sem banco. Dados fictícios. Prova:
 *  - a planilha exportada de outro sistema entra direto: os cabeçalhos dela e TODAS as abas; linha sem valor é pulada;
 *  - o número exato vence o parecido: "9000-01" e "9.000 01" são dois equipamentos;
 *  - as situações da etiqueta, e na dúvida não grava; UUID em minúsculas.
 */
import { describe, expect, it } from "vitest";
import { gerarXlsx, lerPlanilhaAbas, type Tabela } from "@/lib/folha/planilha";
import { analisarEtiquetas, lerEtiquetas, modeloEtiquetas, MOTIVO_EM_USO, uuidDaEtiqueta, type EquipamentoEtiqueta } from "@/lib/importacao/etiquetas-equipamentos";
import { analisarFotos } from "@/lib/importacao/fotos-equipamentos";
import { ABA_INSTRUCOES, type AbaPlanilha } from "@/lib/importacao/planilha-equipamentos";
import { COMPLEMENTOS, resumoContagens } from "@/lib/importacao/lotes-regras";
import { montarEtapas, type Contagens } from "@/lib/implantacao/etapas";

const U = (n: number) => `0a1b2c3d-1111-4222-8333-${String(n).padStart(12, "0")}`;
const LINK = (n: number) => `https://etiquetas.exemplo.test/publico/#/${U(n)}`;
const FOTO = (n: number) => `https://fotos.exemplo.test/${n}.jpg`;
const eq = (id: string, o: Partial<EquipamentoEtiqueta> = {}): EquipamentoEtiqueta => ({ id, numeroSerie: null, patrimonio: null, ativo: true, etiqueta: null, rotulo: `Equip ${id}`, ...o });
const abas = (t: Tabela, nome = "Etiquetas"): AbaPlanilha[] => [{ nome, tabela: t }];
const analisar = (a: AbaPlanilha[], equipamentos: EquipamentoEtiqueta[], emUso: string[] = []) => analisarEtiquetas(lerEtiquetas(a), { equipamentos, emUso: new Set(emUso) });
const situacoes = (r: ReturnType<typeof analisar>) => Object.fromEntries(r.linhas.map((l) => [l.linha, `${l.situacao}${l.equipamentoId ? `:${l.equipamentoId}` : ""}`]));

/** Como o outro sistema exporta: uma aba por tipo de equipamento, com colunas a mais e uma aba sem as colunas */
const CAB = ["Nome", "Número de Série", "Tag de identificação", "Url da Imagem", "QR Code"];
const EXPORTADA = () => lerPlanilhaAbas(gerarXlsx([
  { nome: "Resumo", linhas: [["Total", 5]] },
  { nome: "Split", linhas: [CAB, ["Sala 1", "9000-01", "", FOTO(1), LINK(1)], ["Sala 2", "SEM-NADA", "", "", ""], ["Sala 3", "NS-3", "", "", LINK(3)]] },
  { nome: "Cassete", linhas: [CAB, ["Loja", "9.000 01", "", FOTO(2), LINK(2)], ["Hall", "", "TAG 7", FOTO(7), ""]] },
]), "exportada.xlsx");
const DO_CADASTRO = [eq("a", { numeroSerie: " 9000-01 " }), eq("b", { numeroSerie: "9.000 01" }), eq("c", { numeroSerie: "NS3" }), eq("d", { patrimonio: "TAG-7" })];

describe("a planilha exportada do outro sistema, nos dois importadores", () => {
  it("etiquetas: todas as abas, o número exato primeiro e a linha sem QR Code pulada", () => {
    const r = analisar(EXPORTADA(), DO_CADASTRO);
    expect(r.linhas.map((l) => [l.aba, l.linhaAba, l.situacao, l.equipamentoId, l.uuid])).toEqual([
      ["Split", 2, "achado", "a", U(1)], ["Split", 4, "achado", "c", U(3)], ["Cassete", 2, "achado", "b", U(2)],
    ]);
    expect(new Set(r.linhas.map((l) => l.linha)).size).toBe(3); // única no arquivo, mesmo com a linha 2 em duas abas
    expect([r.puladas, r.abasIgnoradas, r.colunasIgnoradas]).toEqual([2, ["Resumo"], ["Nome", "Url da Imagem"]]);
  });

  it("fotos: idem, com a linha sem foto pulada", () => {
    const r = analisarFotos(EXPORTADA(), { equipamentos: DO_CADASTRO.map((e) => ({ ...e, nFotos: 0 })), jaImportadas: new Map() });
    expect(r.linhas.map((l) => [l.aba, l.linhaAba, l.situacao, l.equipamentoId])).toEqual([["Split", 2, "achado", "a"], ["Cassete", 2, "achado", "b"], ["Cassete", 3, "achado", "d"]]);
    expect(r.puladas).toBe(2);
  });

  it("o cabeçalho pode vir depois do título; a aba de instruções do modelo fica de fora sem aviso; falta de coluna diz qual", () => {
    const m = modeloEtiquetas();
    const r = analisar([{ nome: "Etiquetas", tabela: [["Relatório de equipamentos"], [], m.cabecalho, ["NS3", "", U(3)]] }, { nome: ABA_INSTRUCOES, tabela: m.instrucoes }], DO_CADASTRO);
    expect(situacoes(r)).toEqual({ 4: "achado:c" });
    expect([r.linhas[0].aba, r.abasIgnoradas]).toEqual([undefined, []]);
    expect(() => lerEtiquetas(abas([["numero_serie"], ["X"]]))).toThrow(/qr_code/);
    expect(() => lerEtiquetas(abas([["qr_code"], [LINK(1)]]))).toThrow(/numero_serie/);
    expect(() => lerEtiquetas(abas([]))).toThrow(/vazia/);
  });
});

describe("as situações da etiqueta", () => {
  it("cada linha na sua, com o motivo", () => {
    const r = analisar(abas([
      ["numero_serie", "patrimonio", "qr_code"],
      ["S1", "", LINK(1).toUpperCase()], // 2: achado, em minúsculas
      ["", "p 2", U(2)],                 // 3: UUID puro, pelo patrimônio
      ["NAO-TEM", "", U(3)],             // 4
      ["DUP", "", U(4)],                 // 5: dois equipamentos ativos
      ["COM", "", U(5)],                 // 6: já tem outra etiqueta
      ["COM", "", U(9)],                 // 7: já tem esta mesma
      ["S3", "", U(6)],                  // 8: token de outra etiqueta
      ["S4", "", "QR-2026-0003"],        // 9: não é UUID
      ["S4", "", "https://x.test/manual"], // 10
      ["-", "", U(7)],                   // 11: sem número
    ]), [
      eq("s1", { numeroSerie: "S1" }), eq("p2", { patrimonio: "P-2" }), eq("d1", { numeroSerie: "DUP" }), eq("d2", { numeroSerie: "DUP" }),
      eq("com", { numeroSerie: "COM", etiqueta: { codigo: "QR-9", token: U(9) } }), eq("s3", { numeroSerie: "S3" }), eq("s4", { numeroSerie: "S4" }), eq("t", { numeroSerie: "-" }),
    ], [U(6)]);
    expect(situacoes(r)).toEqual({ 2: "achado:s1", 3: "achado:p2", 4: "nao_achado", 5: "repetido", 6: "ja_tem:com", 7: "ja_tem:com", 8: "em_uso:s3", 9: "invalido:s4", 10: "invalido:s4", 11: "nao_achado" });
    expect(r.resumo).toEqual({ total: 10, achado: 2, nao_achado: 2, repetido: 1, ja_tem: 2, em_uso: 1, invalido: 2 });
    const l = (n: number) => r.linhas.find((x) => x.linha === n)!;
    expect(l(2).uuid).toBe(U(1));
    expect(l(5).motivo).toMatch(/2 equipamentos/);
    expect(l(6).motivo).toContain("QR-9");
    expect([l(6).jaImportada, l(7).jaImportada]).toEqual([undefined, true]);
    expect(l(8).motivo).toBe(MOTIVO_EM_USO);
  });

  it("na dúvida não grava: número em duas linhas com QR Codes diferentes, e o mesmo QR Code em dois equipamentos", () => {
    const cadastro = [eq("a", { numeroSerie: "S/N" }), eq("b", { numeroSerie: "B1" }), eq("c", { numeroSerie: "C1" }), eq("d", { numeroSerie: "9000-01" }), eq("e", { numeroSerie: "E1" })];
    const r = analisar(abas([
      ["serie", "qr"],
      ["S/N", U(1)], ["S/N", U(2)],       // 2 e 3
      ["B1", U(3)], ["C1", U(3)],         // 4 e 5
      ["9.000 01", U(4)], ["9000-01", U(5)], // 6 (só parecido, equipamento de outro cliente sem cadastro) e 7 (exato)
      ["E1", U(6)], ["E1", LINK(6)],      // 8 e 9: a mesma etiqueta duas vezes
    ]), cadastro);
    expect(situacoes(r)).toEqual({ 2: "repetido:a", 3: "repetido:a", 4: "em_uso:b", 5: "em_uso:c", 6: "repetido:d", 7: "achado:d", 8: "achado:e", 9: "repetido:e" });
    expect(r.linhas.find((l) => l.linha === 6)!.motivo).toMatch(/linha 7/);
  });

  it("mais de um equipamento com o número e só um ativo: é ele", () => {
    expect(situacoes(analisar(abas([["serie", "qr"], ["S1", U(1)]]), [eq("velho", { numeroSerie: "S1", ativo: false }), eq("novo", { numeroSerie: "S1" })]))).toEqual({ 2: "achado:novo" });
  });

  it("o UUID: puro, no fim de qualquer link ou no link /qr/ do Frivo", () => {
    for (const v of [U(1), ` ${U(1).toUpperCase()} `, LINK(1), `https://app.exemplo.test/qr/${U(1)}?x=1`]) expect(uuidDaEtiqueta(v), v).toBe(U(1));
    for (const v of ["QR-1", "https://app.exemplo.test/qr/abc", `${U(1)}0`, `https://x.test/veiculos/checklist?veiculoId=${U(1)}`]) expect(uuidDaEtiqueta(v), v).toBeNull();
  });
});

describe("na Implantação", () => {
  const C: Contagens = { dadosEmpresa: true, logo: true, tiposOs: 3, usuarios: 4, clientes: 10, unidades: 12, contatos: 8, equipamentos: 40, produtosEstoque: 20, produtosComSaldo: 15, colaboradores: 6, veiculos: 2, contratos: 1, pmocs: 1 };
  const etapa = (c: Contagens, tem: (m: string) => boolean) => montarEtapas(c, tem).find((e) => e.id === "etiquetasEquipamentos");
  it("etapa opcional, feita com alguma etiqueta; some sem o módulo QR Codes", () => {
    expect(etapa(C, () => true)).toMatchObject({ opcional: true, feita: false, planilhaEtiquetas: true, planilhaFotos: false });
    expect(etapa({ ...C, equipamentosComEtiqueta: 1 }, () => true)!.feita).toBe(true);
    expect(etapa(C, (m) => m !== "qrcodes")).toBeUndefined();
  });
  it("na lista de importações conta etiquetas, não cadastros", () => {
    expect(resumoContagens({ criados: 2, atualizados: 0, comErro: 1, avisos: 0, entidade: "etiquetasEquipamentos" })).toBe("2 etiquetas · 1 com erro");
    expect(COMPLEMENTOS.fotosEquipamentos.plural).toBe("fotos");
  });
});
