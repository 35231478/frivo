/**
 * OS igual ao Field, parte 3 — as regras puras das abas Formulários e Anexos:
 *  - a chave de cada formulário (e a leitura dela, que vem do navegador);
 *  - as perguntas do checklist (OK/Atenção/Não se aplica com "(0 pts.)", medição com a faixa, texto) e do formulário
 *    (Sim/Não, escolha com os pontos de cada opção), a situação e a soma dos pontos;
 *  - o filtro "Tipo de formulário", a busca e os arquivados;
 *  - os pontos que o construtor grava;
 *  - a lista de anexos: "Lista de anexos (n/20)", a assinatura como cartão, "Sem título", a busca.
 */
import { describe, expect, it } from "vitest";
import {
  TIPO_CHECKLIST, chaveChecklist, chaveFormularioAtividade, chaveFormularioEquipamento, filtrarFormularios, lerChave,
  perguntaDoChecklist, perguntaDoFormulario, pontosDoCampo, pontosParaGravar, situacaoDoFormulario, somaDosPontos,
  textoPontos, tiposDeFormulario, tituloRespostas, type FormularioDaOs,
} from "@/lib/os/ficha/formularios-field";
import { cartoesDeAnexos, filtrarAnexos, tituloAnexos, totalDeAnexos } from "@/lib/os/ficha/anexos-field";

describe("a chave do formulário", () => {
  it("as três origens, ida e volta; o que não é chave é recusado", () => {
    expect(lerChave(chaveChecklist("a1", "e1"))).toEqual({ origem: "checklist", atividadeId: "a1", equipamentoId: "e1", formularioId: null });
    expect(lerChave(chaveFormularioEquipamento("a1", "e1", "f1"))).toEqual({ origem: "formulario_equipamento", atividadeId: "a1", equipamentoId: "e1", formularioId: "f1" });
    expect(lerChave(chaveFormularioAtividade("a1", "f1"))).toEqual({ origem: "formulario_atividade", atividadeId: "a1", equipamentoId: null, formularioId: "f1" });
    for (const ruim of ["", "chk:a1", "chk:a1:e1:x", "xyz:a1:e1", "chk:a 1:e1", "fat:a1:f1:z", 12, null, `chk:${"a".repeat(300)}:e`])
      expect(lerChave(ruim)).toBeNull();
  });
});

describe("as perguntas", () => {
  const item = { id: "i1", texto: "Filtro limpo", tipoResposta: "OK_ATENCAO_NA", unidade: null };
  it("checklist: as três respostas do app, com (0 pts.), a marcada e a Atenção em alerta", () => {
    const p = perguntaDoChecklist(item, { status: "ATENCAO", observacao: " sujo ", valor: null, unidade: null }, ["f1"]);
    expect(p.resposta).toBe("Atenção");
    expect(p.opcoes).toEqual([{ texto: "OK", pontos: 0, marcada: false }, { texto: "Atenção", pontos: 0, marcada: true }, { texto: "Não se aplica", pontos: 0, marcada: false }]);
    expect(p).toMatchObject({ observacao: "sujo", fotos: ["f1"], alerta: true });
    expect(perguntaDoChecklist(item, undefined, []).resposta).toBeNull();
    expect(textoPontos(0)).toBe("(0 pts.)");
    expect(textoPontos(1)).toBe("(1 pt.)");
  });
  it("medição: o número com vírgula e a unidade; fora da faixa vira alerta", () => {
    const med = { id: "m", texto: "Pressão", tipoResposta: "MEDICAO", unidade: "psi", valorMin: 100, valorMax: 140 };
    expect(perguntaDoChecklist(med, { status: null, observacao: null, valor: 120.5, unidade: null }, [])).toMatchObject({ resposta: "120,5 psi", opcoes: null, alerta: false });
    expect(perguntaDoChecklist(med, { status: null, observacao: null, valor: 90, unidade: "psi" }, []).alerta).toBe(true);
    expect(perguntaDoChecklist({ ...med, tipoResposta: "TEXTO_LONGO" }, { status: null, observacao: "Tudo certo", valor: null, unidade: null }, []).resposta).toBe("Tudo certo");
  });
  it("medição em outra unidade: a faixa do item vai para a unidade medida antes de comparar", () => {
    const camara = { id: "m", texto: "Temperatura medida na câmara", tipoResposta: "MEDICAO", unidade: "°C", valorMin: -22, valorMax: -18 };
    expect(perguntaDoChecklist(camara, { status: null, observacao: null, valor: -4, unidade: "°F" }, []).alerta).toBe(false);
    expect(perguntaDoChecklist(camara, { status: null, observacao: null, valor: -20, unidade: "°F" }, []).alerta).toBe(true);
    expect(perguntaDoChecklist(camara, { status: null, observacao: null, valor: -12, unidade: "°C" }, []).alerta).toBe(true);
  });
  it("formulário: a escolha com os pontos de cada opção; Sim/Não com Atenção; a soma e a situação", () => {
    const escolha = perguntaDoFormulario({ id: "c1", label: "Estado", tipo: "MULTIPLA_ESCOLHA", opcoes: ["Bom", "Ruim"], pontos: { Bom: 5, Ruim: 0, Lixo: "x" } }, { resposta: "Bom", arquivoUrl: null });
    expect(escolha.opcoes).toEqual([{ texto: "Bom", pontos: 5, marcada: true }, { texto: "Ruim", pontos: 0, marcada: false }]);
    const simNao = perguntaDoFormulario({ id: "c2", label: "Ligou?", tipo: "SIM_NAO", opcoes: { atencao: true }, pontos: { Sim: 2 } }, { resposta: "Sim", arquivoUrl: null });
    expect(simNao.opcoes!.map((o) => o.texto)).toEqual(["Sim", "Não", "Atenção"]);
    const texto = perguntaDoFormulario({ id: "c3", label: "Obs", tipo: "TEXTO_CURTO", opcoes: null }, undefined);
    expect(texto).toMatchObject({ resposta: null, opcoes: null });
    expect(somaDosPontos([escolha, simNao, texto])).toBe(7);
    expect(situacaoDoFormulario([escolha, simNao, texto])).toBe("EM_ANDAMENTO");
    expect(situacaoDoFormulario([escolha, simNao])).toBe("RESPONDIDO");
    expect(situacaoDoFormulario([texto])).toBe("NAO_RESPONDIDO");
    expect(situacaoDoFormulario([])).toBe("NAO_RESPONDIDO");
    // equipamento sem checklist nem formulário: atendido, está concluído; com pergunta, o que vale é a resposta
    expect(situacaoDoFormulario([], true)).toBe("RESPONDIDO");
    expect(situacaoDoFormulario([texto], true)).toBe("NAO_RESPONDIDO");
    expect(perguntaDoFormulario({ id: "c4", label: "Foto", tipo: "FOTO", opcoes: null }, { resposta: null, arquivoUrl: "data:image/png;base64,AA" })).toMatchObject({ resposta: "Enviado", arquivo: "data:image/png;base64,AA" });
  });
});

describe("os pontos gravados", () => {
  it("lê só números inteiros; o construtor grava só as opções que existem, sem os zeros", () => {
    expect(pontosDoCampo({ A: 1, B: 1.5, C: "2" })).toEqual({ A: 1 });
    expect(pontosDoCampo(null)).toEqual({});
    expect(pontosDoCampo([1, 2])).toEqual({});
    expect(pontosParaGravar(["A", "B", "C"], { A: "3", B: 0, C: "", Velha: 9 })).toEqual({ A: 3 });
    expect(pontosParaGravar(["A"], { A: "" })).toBeNull();
    expect(pontosParaGravar(["A"], { A: 5000 })).toBeNull();
    expect(pontosParaGravar(["A"], null)).toBeNull();
  });
});

describe("a lista da aba Formulários", () => {
  const f = (chave: string, tipo: string, nome: string, extra: Partial<FormularioDaOs> = {}): FormularioDaOs => ({
    chave, origem: "checklist", tipo, nome, detalhe: "Preventiva", atividade: { id: "a1", titulo: "Preventiva" }, equipamentoId: "e1",
    situacao: "RESPONDIDO", pontos: 0, privado: false, arquivado: false, respondido: null, editado: null, perguntas: [], ...extra,
  });
  const lista = [f("1", TIPO_CHECKLIST, "Split sala 2"), f("2", "Vistoria", "Split biblioteca"), f("3", TIPO_CHECKLIST, "Piso-teto auditório", { arquivado: true })];
  it("tipos na ordem em que aparecem; filtro, busca sem acento e arquivados à parte", () => {
    expect(tiposDeFormulario(lista)).toEqual([TIPO_CHECKLIST, "Vistoria"]);
    expect(filtrarFormularios(lista, { tipo: "", busca: "", arquivados: false }).map((x) => x.chave)).toEqual(["1", "2"]);
    expect(filtrarFormularios(lista, { tipo: "Vistoria", busca: "", arquivados: false }).map((x) => x.chave)).toEqual(["2"]);
    expect(filtrarFormularios(lista, { tipo: "", busca: "BIBLIOTÉCA", arquivados: false }).map((x) => x.chave)).toEqual(["2"]);
    expect(filtrarFormularios(lista, { tipo: "", busca: "", arquivados: true }).map((x) => x.chave)).toEqual(["3"]);
    expect(tituloRespostas({ perguntas: [perguntaDoChecklist({ id: "i", texto: "x", tipoResposta: "OK_ATENCAO_NA", unidade: null }, undefined, [])] })).toBe("Respostas (1)");
  });
});

describe("a aba Anexos", () => {
  const galeria = {
    fotos: [
      { chave: "EXECUCAO:f1", origem: "EXECUCAO", id: "f1", src: "/f1", mini: "/f1m", baixar: "/b", legenda: "Antes do serviço", equipamentoId: null, atividade: null, item: null, momento: null, enviadoPor: "Ana", enviadoEm: "2026-10-20T10:00:00.000Z" },
      { chave: "ANEXO:a1", origem: "ANEXO", id: "a1", src: "/a1", baixar: "/b", legenda: "  ", equipamentoId: null, atividade: null, item: null, momento: null, enviadoPor: "Ana", enviadoEm: "2026-10-22T10:00:00.000Z" },
    ] as any[],
    documentos: [{ id: "d1", nome: "laudo.pdf", tipo: "application/pdf", tamanho: 10, legenda: null, enviadoPor: null, enviadoEm: "2026-10-21T10:00:00.000Z", src: "/d1", baixar: "/d1" }],
  };
  it("o contador conta fotos, documentos e a assinatura; não trava em 20", () => {
    expect(tituloAnexos(3)).toBe("Lista de anexos (3/20)");
    expect(tituloAnexos(25)).toBe("Lista de anexos (25)"); // passou de 20 (fotos da execução): só o total
    expect(totalDeAnexos(galeria, { assinatura: "data:image/png;base64,AA" })).toBe(4);
    expect(totalDeAnexos(galeria, null)).toBe(3);
    expect(totalDeAnexos(null, null)).toBe(0);
  });
  it("os cartões do mais novo para o mais antigo, a assinatura no fim; sem título vazio; a busca", () => {
    const c = cartoesDeAnexos(galeria, { assinatura: "data:image/png;base64,AA", nome: "Carla", confirmadoEm: "2026-10-23T10:00:00.000Z" });
    expect(c.map((x) => [x.tipo, x.titulo])).toEqual([["foto", ""], ["documento", "laudo.pdf"], ["foto", "Antes do serviço"], ["assinatura", "Assinatura de Carla"]]);
    expect(c[2].imagem).toBe("/f1m");
    expect(filtrarAnexos(c, "laudo").map((x) => x.chave)).toEqual(["doc:d1"]);
    expect(filtrarAnexos(c, "assinatura").map((x) => x.tipo)).toEqual(["assinatura"]);
    expect(filtrarAnexos(c, "  ")).toHaveLength(4);
  });
});

describe("formularioAvaliado: o formulário pontua?", () => {
  const p = (pontos: number[]) => ({ id: "x", texto: "x", resposta: null, opcoes: pontos.map((n, i) => ({ texto: `o${i}`, pontos: n, marcada: false })), observacao: null, fotos: [], alerta: false, arquivo: null });
  it("checklist e formulário sem pontos: não; qualquer opção com ponto: sim", async () => {
    const { formularioAvaliado } = await import("@/lib/os/ficha/formularios-field");
    expect(formularioAvaliado([p([0, 0, 0])])).toBe(false);
    expect(formularioAvaliado([{ ...p([]), opcoes: null }])).toBe(false);
    expect(formularioAvaliado([])).toBe(false);
    expect(formularioAvaliado([p([0, 0]), p([0, 5])])).toBe(true);
    expect(formularioAvaliado([p([-2, 0])])).toBe(true);
  });
});
