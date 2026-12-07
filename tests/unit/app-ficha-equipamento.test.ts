/**
 * Item 7 (2ª rodada, A14+A32) — a ficha do equipamento no app: as regras PURAS (aparelho e servidor).
 * Dados fictícios.
 */
import { describe, expect, it } from "vitest";
import {
  alvoDoQrGrande, anoDeFabricacao, blocoUnidadeExterna, dataCurtaFicha, faltando, idadeDoEquipamento, linhasDaFicha, linhasDadosTecnicos,
  medicaoAnteriorDoItem, rotuloPendencia, seloPmoc, textoCorrigir, textoMedicaoAnterior, textoQuantidade, TEXTO_FALTA, type FichaRetrato, type MedicaoAnterior,
} from "@/lib/tecnico/ficha-equipamento";
import { enderecoDaCapa, rotaFotoApp } from "@/lib/execucao/ficha-equipamento";
import { NAO_TRAVAM } from "@/lib/tecnico/offline/trava";
import { operacaoSchema } from "@/lib/tecnico/sync";
import { estadoDaAtividade } from "@/lib/tecnico/offline/estado";
import { preCarregarFotosDaFicha, travaAtividade } from "@/lib/tecnico/offline/motor";
import type { EquipamentoInfo, OperacaoFila, RetratoAtividade } from "@/lib/tecnico/offline/tipos";

const eq = (id: string, extra: Partial<EquipamentoInfo> = {}): EquipamentoInfo => ({
  id, titulo: `Eq ${id}`, descricao: "", fabricante: "", tag: null, numeroSerie: null, local: null, unidade: null, ativo: true, tipo: null, ...extra,
});
const tecnicosVazios = { fluido: null, tensao: null, potencia: null, fase: null, corrente: null, anoFabricacao: null, dataFabricacao: null, dataInstalacao: null };
const ficha = (extra: Partial<FichaRetrato> = {}): FichaRetrato => ({ foto: null, tecnicos: tecnicosVazios, historico: true, pmoc: null, pendencias: [], atendimentos: [], medicoes: [], pecas: [], ...extra });
const HOJE = new Date("2026-12-07T15:00:00.000Z");

describe("dados técnicos: o campo vazio aparece como 'falta'", () => {
  const completo = eq("a", { tipo: { id: "t", nome: "Split" }, marca: "Marca X", modelo: "M-1", capacidade: "12000", numeroSerie: "S-1", tag: "AC-01", ambiente: "Sala 1", setor: null, unidade: "Matriz" });

  it("sem o retrato da ficha: as mesmas linhas da ficha de sempre (sem a garantia, que vira selo)", () => {
    const l = linhasDadosTecnicos({ ...completo, garantiaAte: "2099-01-01T00:00:00.000Z" }, null, "QR-1");
    expect(l.map((x) => [x.chave, x.valor])).toEqual([["tipo", "Split"], ["marca", "Marca X"], ["modelo", "M-1"], ["capacidade", "12.000 BTU/h"], ["serie", "S-1"], ["tag", "AC-01"], ["qr", "QR-1"], ["ambiente", "Sala 1"], ["unidade", "Matriz"]]);
    expect(faltando(l)).toEqual([]);
    // a ficha de sempre segue igual (com a garantia)
    expect(linhasDaFicha({ ...completo, garantiaAte: "2099-01-01T00:00:00.000Z" }).some((x) => x.chave === "garantia")).toBe(true);
  });

  it("identidade vazia (conhecida) vira 'falta'; retrato antigo (campo ausente) não inventa", () => {
    const l = linhasDadosTecnicos(eq("b", { marca: null, modelo: "", capacidade: null, tipo: null }));
    expect(l.filter((x) => x.falta).map((x) => x.chave)).toEqual(["tipo", "marca", "modelo", "capacidade", "serie"]);
    expect(l.every((x) => !x.falta || x.valor === TEXTO_FALTA)).toBe(true);
    const antigo = linhasDadosTecnicos(eq("c", { numeroSerie: "S" }));
    expect(antigo.filter((x) => x.falta).map((x) => x.chave)).toEqual(["tipo"]); // marca/modelo/capacidade ausentes: nada
  });

  it("com o retrato da ficha: fluido, tensão, potência, fase, corrente, fabricação e instalação (o que falta, 'falta')", () => {
    const l = linhasDadosTecnicos(completo, ficha({ tecnicos: { ...tecnicosVazios, fluido: "R-410A", potencia: "3,5", corrente: "8", anoFabricacao: "2017", dataInstalacao: "2019-03-12T00:00:00.000Z" } }));
    const v = Object.fromEntries(l.map((x) => [x.chave, x.valor]));
    expect(v).toMatchObject({ fluido: "R-410A", potencia: "3,5 kW", corrente: "8 A", fabricacao: "2017", instalacao: "12/03/2019", tensao: TEXTO_FALTA, fase: TEXTO_FALTA });
    expect(faltando(l)).toEqual(["tensao", "fase"]);
    // unidade já digitada não é repetida
    expect(linhasDadosTecnicos(completo, ficha({ tecnicos: { ...tecnicosVazios, potencia: "3 kW", corrente: "8A" } })).find((x) => x.chave === "potencia")?.valor).toBe("3 kW");
  });
});

describe("selos: garantia (de sempre), PMOC e idade", () => {
  it("PMOC: o plano vigente, com a data", () => {
    expect(seloPmoc({ nome: "Plano", ate: "2027-12-31T00:00:00.000Z" })).toBe("PMOC até 31/12/2027");
    expect(seloPmoc(null)).toBeNull();
  });

  it("idade: pela fabricação (data, senão o ano digitado), senão pela instalação; sem nada, nenhum selo", () => {
    expect(idadeDoEquipamento({ anoFabricacao: null, dataFabricacao: "2018-12-08T00:00:00.000Z", dataInstalacao: null }, HOJE)).toEqual({ anos: 7, texto: "7 anos", base: "Fabricado em 08/12/2018" });
    expect(idadeDoEquipamento({ anoFabricacao: "fab. 2017", dataFabricacao: null, dataInstalacao: "2020-01-01T00:00:00.000Z" }, HOJE)?.texto).toBe("9 anos");
    expect(idadeDoEquipamento({ anoFabricacao: null, dataFabricacao: null, dataInstalacao: "2025-12-07T00:00:00.000Z" }, HOJE)).toEqual({ anos: 1, texto: "1 ano", base: "Instalado em 07/12/2025" });
    expect(idadeDoEquipamento({ anoFabricacao: null, dataFabricacao: null, dataInstalacao: "2026-06-01T00:00:00.000Z" }, HOJE)?.texto).toBe("Menos de 1 ano");
    expect(idadeDoEquipamento({ anoFabricacao: "sem", dataFabricacao: null, dataInstalacao: null }, HOJE)).toBeNull();
    expect(idadeDoEquipamento({ anoFabricacao: null, dataFabricacao: null, dataInstalacao: "2030-01-01T00:00:00.000Z" }, HOJE)).toBeNull(); // data futura: nada
    expect(anoDeFabricacao({ anoFabricacao: "2015", dataFabricacao: null })).toBe(2015);
  });
});

describe("última medição de cada item", () => {
  const m = (itemId: string, texto: string, valor: number, data: string, unidade: string | null = "psi"): MedicaoAnterior => ({ itemId, texto, valor, unidade, data });

  it("pelo item; se o modelo mudou, pelo texto do item (o mais recente)", () => {
    const lista = [m("i1", "Pressão de sucção", 132.5, "2026-11-03T13:00:00.000Z"), m("velho", "Corrente  do compressor", 7, "2026-06-01T13:00:00.000Z", "A"), m("velho2", "corrente do compressor", 7.4, "2026-09-01T13:00:00.000Z", "A")];
    expect(medicaoAnteriorDoItem(lista, { id: "i1", texto: "outro" })?.valor).toBe(132.5);
    expect(medicaoAnteriorDoItem(lista, { id: "novo", texto: "Corrente do compressor" })?.valor).toBe(7.4);
    expect(medicaoAnteriorDoItem(lista, { id: "x", texto: "Nada" })).toBeNull();
    expect(medicaoAnteriorDoItem(undefined, { id: "i1", texto: "x" })).toBeNull();
  });

  it("o texto ao lado do campo: 'Última 132,5 psi em 03/11' (de outro ano, com o ano)", () => {
    expect(textoMedicaoAnterior(m("i", "t", 132.5, "2026-11-03T13:00:00.000Z"), HOJE)).toBe("Última 132,5 psi em 03/11");
    expect(textoMedicaoAnterior(m("i", "t", 24, "2025-11-03T13:00:00.000Z", null), HOJE)).toBe("Última 24 em 03/11/2025");
    expect(dataCurtaFicha("2026-11-04T01:00:00.000Z", HOJE)).toBe("03/11"); // fuso de Brasília
  });
});

describe("pendências, peças, corrigir e QR grande", () => {
  it("rótulos no vocabulário do app (Parado/Atenção) e a não conformidade do PMOC", () => {
    expect(rotuloPendencia({ tipo: "PARADO" })).toBe("Parado");
    expect(rotuloPendencia({ tipo: "ATENCAO" })).toBe("Atenção");
    expect(rotuloPendencia({ tipo: null })).toBe("Não conformidade do PMOC");
    expect(textoQuantidade({ quantidade: 0.5, unidade: "kg" })).toBe("0,5 kg");
  });

  it("Corrigir: a mensagem já começa com o equipamento (QR, senão a TAG)", () => {
    expect(textoCorrigir("Sala 1", "QR-2026-0001", "AC-01")).toBe("Corrigir o cadastro de Sala 1 (QR-2026-0001): ");
    expect(textoCorrigir("Sala 1", null, "AC-01")).toBe("Corrigir o cadastro de Sala 1 (TAG AC-01): ");
    expect(textoCorrigir("Sala 1")).toBe("Corrigir o cadastro de Sala 1: ");
  });

  it("QR grande: o link da etiqueta; só o código, o código; sem QR, a TAG; sem nada, nenhum", () => {
    expect(alvoDoQrGrande({ tokenPublico: "tok1", codigo: "QR-1" }, null, "https://app.exemplo/")).toEqual({ tipo: "qr", url: "https://app.exemplo/qr/tok1", codigo: "QR-1" });
    expect(alvoDoQrGrande({ codigo: "QR-9" }, "AC-01", "https://x")).toEqual({ tipo: "qr", url: "QR-9", codigo: "QR-9" });
    expect(alvoDoQrGrande(null, "AC-01", "https://x")).toEqual({ tipo: "tag", tag: "AC-01" });
    expect(alvoDoQrGrande(null, " ", "https://x")).toBeNull();
  });
});

describe("bloco Unidade externa completo", () => {
  it("split 1 para 1: o resumo e cada campo que falta", () => {
    const b = blocoUnidadeExterna(eq("s", { externa: { marca: "LG", modelo: "ABUW12", numeroSerie: null, local: "Fachada" } }));
    expect(b.linhas.map((l) => [l.chave, l.valor])).toEqual([["externa", "LG ABUW12, Fachada"], ["externa-serie", TEXTO_FALTA]]);
    expect(b.vazio).toBe(false);
    expect(b.condensadora).toBeNull();
    const semLocal = blocoUnidadeExterna(eq("s", { externa: { marca: "LG", modelo: null, numeroSerie: "X", local: null } }));
    expect(faltando(semLocal.linhas)).toEqual(["externa-modelo", "externa-local"]);
  });

  it("ligado a uma condensadora conhecida: a marca, o modelo e a série DELA; o rodapé abre a ficha dela", () => {
    const cond = eq("c1", { titulo: "Condensadora VRF", local: "Telhado", marca: "Marca C", modelo: null, numeroSerie: "CS-1" });
    const b = blocoUnidadeExterna(eq("i1", { ligadaAId: "c1" }), [cond]);
    expect(b.linhas.map((l) => [l.chave, l.valor])).toEqual([["ligadaA", "Condensadora VRF, Telhado"], ["ligada-marca", "Marca C"], ["ligada-modelo", TEXTO_FALTA], ["ligada-serie", "CS-1"]]);
    expect(b.condensadora).toBe("c1");
    // desconhecida no aparelho: diz que existe, sem o rodapé
    expect(blocoUnidadeExterna(eq("i1", { ligadaAId: "c9" }), [cond])).toMatchObject({ condensadora: null, linhas: [{ chave: "ligadaA", valor: "Unidade externa cadastrada" }] });
  });

  it("sem nada de unidade externa: vazio", () => {
    expect(blocoUnidadeExterna(eq("x"))).toEqual({ linhas: [], vazio: true, condensadora: null });
  });
});

describe("a foto do cadastro: a rota do app, a operação e o aparelho", () => {
  it("o endereço da capa: a foto 'arquivo:' pelo id; a data URL pela posição com a versão; sem foto, nada", () => {
    expect(rotaFotoApp("eq 1")).toBe("/api/tecnico/equipamentos/eq%201/foto");
    expect(enderecoDaCapa("e1", { arquivo: null, dataUrl: true, versao: "0123456789abcdef" })).toBe("/api/tecnico/equipamentos/e1/foto?i=0&v=0123456789ab");
    expect(enderecoDaCapa("e1", { arquivo: null, dataUrl: false, versao: null })).toBeNull();
  });

  it("a operação 'fotoCadastroEquipamento' é aceita e não trava a OS se for recusada", () => {
    const op = { id: "11111111-1111-4111-8111-111111111111", atividadeId: "a1", tipo: "fotoCadastroEquipamento", equipamentoId: "e1", dados: { dataUrl: "data:image/jpeg;base64,AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" } };
    expect(operacaoSchema.safeParse(op).success).toBe(true);
    expect(operacaoSchema.safeParse({ ...op, dados: { dataUrl: "data:image/jpeg;base64,AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA", extra: 1 } }).success).toBe(false);
    expect(NAO_TRAVAM.has("fotoCadastroEquipamento")).toBe(true);
    expect(travaAtividade({ estado: "erro", tipo: "fotoCadastroEquipamento" })).toBe(false);
  });

  it("na fila, a foto aparece na hora no cadastro do aparelho (a primeira vale)", () => {
    const retrato = {
      atividadeId: "a1",
      execucao: { atividade: { id: "a1", status: "EM_ANDAMENTO" }, os: { id: "o1", numero: "OS-1", status: "EM_EXECUCAO" }, equipamentos: [{ vinculoId: "v1", feito: false, observacao: null, equipamento: eq("e1"), itens: [], respostas: {}, fotos: [], formulario: null, faltas: { semResposta: [], semFoto: [], semObservacao: [], formulario: null }, completo: false }], adicionais: [] },
      equipamentosUnidade: [], checklistsPorTipo: {},
    } as unknown as RetratoAtividade;
    const op = (seq: number, dataUrl: string) => ({ seq, id: `op${seq}`, estado: "pendente", atividadeId: "a1", tipo: "fotoCadastroEquipamento", equipamentoId: "e1", dados: { dataUrl } }) as unknown as OperacaoFila;
    const x = estadoDaAtividade(retrato, [op(1, "data:image/jpeg;base64,PRIMEIRA"), op(2, "data:image/jpeg;base64,SEGUNDA")]);
    expect(x.equipamentos[0].equipamento.fotoCadastroLocal).toBe("data:image/jpeg;base64,PRIMEIRA");
  });

  it("pré-carregar as fotos só acontece com o service worker no controle (nos testes, nada)", () => {
    expect(preCarregarFotosDaFicha({ fichas: { e1: { foto: "/api/tecnico/equipamentos/e1/foto?f=x" } as FichaRetrato } })).toBe(0);
  });
});
