// @vitest-environment happy-dom
/**
 * Item 4 (2ª rodada do app) — ACOMPANHANTE E ORÇAMENTO AUTOMÁTICOS NO CONCLUIR. Regras puras (aparelho e servidor):
 *  - a sugestão do "Acompanhado por" e a ordem de prioridade (última visita na unidade → contato que abriu a OS →
 *    contato operacional/técnico → principal → campo "Contato" do cliente);
 *  - o que sobe com o "concluir" (só o confirmado ou digitado; a sugestão sem toque nunca) e o mesmo nome na assinatura;
 *  - offline: o "concluir" da fila já mostra o acompanhante; a situação gravada sem sinal já marca o orçamento;
 *  - "Precisa de orçamento" já marcado com Atenção ou Parado, configurável no tipo de OS; desmarcado não volta sozinho;
 *  - a operação da fila e o cadastro do tipo de OS (padrão de fábrica).
 */
import { afterEach, describe, expect, it } from "vitest";
import {
  ACOMPANHANTE_MAX, acompanhanteDaConclusao, acompanhanteNaTela, acompanhanteSchema, cancelarTroca, confirmarAcompanhante, contatoPreferido,
  escolhaAoAbrir, escolhaInicialAcompanhante, guardarRascunhoAcompanhante, lerRascunhoAcompanhante, modoAcompanhante, mostraAcompanhante,
  nomeParaAceite, sugerirAcompanhante, textoAcompanhante, textoOrigem, trocarAcompanhante, type AcompanhanteTela,
} from "@/lib/tecnico/acompanhante";
import {
  defeitosDaAtividade, desmarcouOrcamento, guardarDesmarcouOrcamento, sugereOrcamento, textoDefeitos,
} from "@/lib/tecnico/orcamento-situacao";
import { orcamentoPelaSituacaoDoTipo } from "@/lib/tecnico/precisa-orcamento";
import { estadoDaAtividade } from "@/lib/tecnico/offline/estado";
import { operacaoSchema } from "@/lib/tecnico/sync";
import type { EquipamentoTela, ExecucaoTela, OperacaoFila, RetratoAtividade } from "@/lib/tecnico/offline/tipos";

const vazio = { semResposta: [], semFoto: [], semObservacao: [], formulario: null };
const item = (id: string) => ({ id, texto: `Item ${id}`, pedirFoto: false, pedirObservacao: false, ativo: true, ordem: 1, tipoResposta: "OK_ATENCAO_NA", unidade: null, grandeza: null, valorMin: null, valorMax: null });
function equip(id: string, o: Partial<EquipamentoTela> = {}): EquipamentoTela {
  return {
    vinculoId: `v-${id}`, feito: true, observacao: null, itens: [], respostas: {}, fotos: [], formulario: null, faltas: vazio, completo: true,
    equipamento: { id, titulo: `Split ${id}`, descricao: "Split", fabricante: "LG", tag: null, numeroSerie: null, local: null, unidade: null, ativo: true, tipo: null },
    ...o,
  } as EquipamentoTela;
}
const SEM = { precisa: false, observacao: null, aoConcluir: false, pelaSituacao: true };
function execucao(equipamentos: EquipamentoTela[], orcamento: ExecucaoTela["orcamento"] = SEM): ExecucaoTela {
  return {
    atividade: { id: "aA", titulo: "Preventiva", status: "EM_ANDAMENTO", tipoOs: null }, os: { id: "osA", numero: "OS-1", status: "ABERTA", clienteId: "c1", unidadeId: "un1" },
    bloqueada: false, equipamentos, adicionais: [], conclusao: { ok: true, semEquipamento: false, pendencias: [], atendidos: equipamentos.length, naoAtendidos: 0, mensagem: null, dispensa: null },
    ...(orcamento && { orcamento }),
  } as unknown as ExecucaoTela;
}
const retratoDe = (x: ExecucaoTela): RetratoAtividade => ({
  cartao: { atividadeId: "aA" }, execucao: x, equipamentosUnidade: [], checklistsPorTipo: {}, geradoEm: new Date().toISOString(),
} as unknown as RetratoAtividade);
const op = (o: Record<string, unknown>, estado: OperacaoFila["estado"] = "pendente") =>
  ({ atividadeId: "aA", id: crypto.randomUUID(), em: "2026-11-12T15:00:00.000Z", criadoEm: "2026-11-12T15:00:00.000Z", tentativas: 0, estado, ...o }) as unknown as OperacaoFila;

const TELA: AcompanhanteTela = { modo: "SUGERIDO", atual: null, sugestao: { nome: "Maria Souza", funcao: "Zeladora", origem: "ULTIMA_VISITA", em: "2026-11-05T17:00:00.000Z" } };

afterEach(() => { localStorage.clear(); guardarRascunhoAcompanhante("aA", null); guardarDesmarcouOrcamento("aA", false); });

describe("Acompanhado por: a sugestão e a ordem de prioridade", () => {
  it("a última visita na unidade vem antes de qualquer contato; a mais recente COM nome vale", () => {
    const s = sugerirAcompanhante({
      ultimasVisitas: [{ nome: "  ", funcao: "x", em: "2026-11-10T12:00:00Z" }, { nome: "Maria  Souza", funcao: " Zeladora ", em: "2026-11-05T17:00:00Z" }, { nome: "Antigo", funcao: null, em: "2026-10-01T12:00:00Z" }],
      contatoDaOs: { nome: "Pedro Abriu", cargo: "Gerente" },
      contatos: [{ nome: "Ana Operacional", cargo: "Manutenção", tipo: "OPERACIONAL", principal: false }],
      contatoDoCliente: "Recepção",
    });
    expect(s).toEqual({ nome: "Maria Souza", funcao: "Zeladora", origem: "ULTIMA_VISITA", em: "2026-11-05T17:00:00.000Z" });
  });

  it("sem visita: o contato que abriu a OS; depois o operacional/técnico; depois o principal; por último o campo Contato", () => {
    const contatos = [
      { nome: "Bia Financeiro", cargo: "Financeiro", tipo: "FINANCEIRO", principal: true },
      { nome: "Caio Técnico", cargo: "Supervisor", tipo: "TECNICO", principal: false },
    ];
    expect(sugerirAcompanhante({ ultimasVisitas: [], contatoDaOs: { nome: "Pedro Abriu", cargo: null }, contatos, contatoDoCliente: "Recepção" }))
      .toEqual({ nome: "Pedro Abriu", funcao: null, origem: "CONTATO" });
    expect(sugerirAcompanhante({ contatos, contatoDoCliente: "Recepção" })).toEqual({ nome: "Caio Técnico", funcao: "Supervisor", origem: "CONTATO" });
    expect(contatoPreferido([contatos[0], { nome: "Davi", cargo: null, tipo: "OUTRO", principal: false }])?.nome).toBe("Bia Financeiro");
    expect(sugerirAcompanhante({ contatos: [], contatoDoCliente: " Recepção " })).toEqual({ nome: "Recepção", funcao: null, origem: "CONTATO" });
    expect(sugerirAcompanhante({})).toBeNull();
  });

  it("o texto: espaços fora, até 120 letras; a origem em rótulo curto", () => {
    expect(textoAcompanhante("  Maria   Souza ")).toBe("Maria Souza");
    expect(textoAcompanhante("   ")).toBeNull();
    expect(textoAcompanhante("x".repeat(200))).toHaveLength(ACOMPANHANTE_MAX);
    expect(textoOrigem({ origem: "ULTIMA_VISITA", em: "2026-11-05T17:00:00.000Z" })).toBe("Última visita 05/11");
    expect(textoOrigem({ origem: "CONTATO" })).toBe("Contato do cliente");
    expect(textoOrigem({ origem: "ATIVIDADE" })).toBeNull();
  });

  it("o modo do tipo de OS: padrão de fábrica Sugerido (OS sem tipo, valor estranho)", () => {
    expect(modoAcompanhante(null)).toBe("SUGERIDO");
    expect(modoAcompanhante({ acompanhanteAoConcluir: "XYZ" })).toBe("SUGERIDO");
    expect(modoAcompanhante({ acompanhanteAoConcluir: "EM_BRANCO" })).toBe("EM_BRANCO");
    expect(modoAcompanhante({ acompanhanteAoConcluir: "NAO_USA" })).toBe("NAO_USA");
  });
});

describe("Acompanhado por: confirma num toque, nunca grava sozinho", () => {
  it("abre com a sugestão (Sugerido); sem tocar, nada sobe com o concluir", () => {
    const e = escolhaInicialAcompanhante(TELA);
    expect(e).toMatchObject({ fonte: "sugestao", nome: "Maria Souza", funcao: "Zeladora", origem: "ULTIMA_VISITA" });
    expect(acompanhanteDaConclusao(TELA, e)).toBeNull();
  });

  it("Confirmar (um toque) sobe o nome e a função; Trocar abre vazio e o digitado vale; Cancelar volta", () => {
    const confirmado = confirmarAcompanhante(escolhaInicialAcompanhante(TELA));
    expect(acompanhanteDaConclusao(TELA, confirmado)).toEqual({ nome: "Maria Souza", funcao: "Zeladora" });
    const trocando = trocarAcompanhante(confirmado);
    expect(trocando).toMatchObject({ fonte: "digitado", nome: "", funcao: "" });
    expect(acompanhanteDaConclusao(TELA, trocando)).toBeNull(); // vazio: nada
    expect(acompanhanteDaConclusao(TELA, { ...trocando, nome: " João ", funcao: "" })).toEqual({ nome: "João", funcao: null });
    expect(cancelarTroca(trocando)).toMatchObject({ fonte: "confirmado", nome: "Maria Souza", anterior: null });
  });

  it("o que a atividade já tem gravado (o escritório preencheu) abre confirmado e só sobe se mudar", () => {
    const tela: AcompanhanteTela = { modo: "SUGERIDO", atual: { nome: "Carlos", funcao: "Gerente" }, sugestao: null };
    const e = escolhaInicialAcompanhante(tela);
    expect(e).toMatchObject({ fonte: "confirmado", nome: "Carlos", funcao: "Gerente" });
    expect(acompanhanteDaConclusao(tela, e)).toBeNull();
    expect(acompanhanteDaConclusao(tela, { ...e, funcao: "Síndico" })).toEqual({ nome: "Carlos", funcao: "Síndico" });
  });

  it("Em branco: sem sugestão, o campo vazio; Não usa e retrato antigo: o campo não aparece e nada sobe", () => {
    const branco: AcompanhanteTela = { ...TELA, modo: "EM_BRANCO" };
    expect(escolhaInicialAcompanhante(branco)).toMatchObject({ fonte: "digitado", nome: "" });
    const naoUsa: AcompanhanteTela = { ...TELA, modo: "NAO_USA" };
    expect(mostraAcompanhante(naoUsa)).toBe(false);
    expect(mostraAcompanhante(undefined)).toBe(false);
    expect(acompanhanteDaConclusao(naoUsa, { fonte: "digitado", nome: "X", funcao: "" })).toBeNull();
    expect(acompanhanteDaConclusao(undefined, { fonte: "digitado", nome: "X", funcao: "" })).toBeNull();
  });

  it("a escolha fica no aparelho até concluir: reabrir mantém o toque; a sugestão sem toque não fica guardada", () => {
    const confirmado = confirmarAcompanhante(escolhaInicialAcompanhante(TELA));
    guardarRascunhoAcompanhante("aA", confirmado);
    expect(escolhaAoAbrir(TELA, lerRascunhoAcompanhante("aA"))).toMatchObject({ fonte: "confirmado", nome: "Maria Souza" });
    guardarRascunhoAcompanhante("aA", escolhaInicialAcompanhante(TELA));
    const outra: AcompanhanteTela = { ...TELA, sugestao: { nome: "Nova", funcao: null, origem: "CONTATO" } };
    expect(escolhaAoAbrir(outra, lerRascunhoAcompanhante("aA"))).toMatchObject({ fonte: "sugestao", nome: "Nova" });
    guardarRascunhoAcompanhante("aA", null);
    expect(lerRascunhoAcompanhante("aA")).toBeNull();
  });

  it("offline: o concluir na fila já mostra o acompanhante (e a assinatura abre com o mesmo nome); recusado, não vale", () => {
    const x = { ...execucao([equip("e1")]), acompanhante: TELA };
    const concluir = { tipo: "concluir", dados: { resumo: "ok", acompanhante: { nome: "Maria Souza", funcao: "Zeladora" } } };
    const tela = estadoDaAtividade(retratoDe(x), [op(concluir)]);
    expect(tela.atividade.status).toBe("CONCLUIDA");
    expect(tela.acompanhante).toEqual({ modo: "SUGERIDO", atual: { nome: "Maria Souza", funcao: "Zeladora" }, sugestao: null });
    expect(nomeParaAceite(tela.acompanhante)).toBe("Maria Souza");
    expect(estadoDaAtividade(retratoDe(x), [op(concluir, "erro")]).acompanhante).toEqual(TELA);
    // Concluir sem acompanhante: nada muda; Não usa: a assinatura abre vazia
    expect(estadoDaAtividade(retratoDe(x), [op({ tipo: "concluir", dados: {} })]).acompanhante).toEqual(TELA);
    expect(nomeParaAceite({ modo: "NAO_USA", atual: { nome: "Carlos", funcao: null }, sugestao: null })).toBe("");
    expect(acompanhanteNaTela(undefined, { nome: "X" })).toBeUndefined();
  });

  it("a operação da fila: o concluir leva o acompanhante (estrito; nome obrigatório e curto)", () => {
    const base = { id: "8a6e0b7e-4f1c-4d7a-9a52-2b1f0c3d4e5f", em: new Date().toISOString(), atividadeId: "aA", tipo: "concluir" };
    expect(operacaoSchema.safeParse({ ...base, dados: { resumo: "ok", acompanhante: { nome: "Maria", funcao: "Zeladora" } } }).success).toBe(true);
    expect(operacaoSchema.safeParse({ ...base, dados: { acompanhante: { nome: "Maria" } } }).success).toBe(true);
    expect(operacaoSchema.safeParse({ ...base, dados: { acompanhante: { nome: "  " } } }).success).toBe(false);
    expect(operacaoSchema.safeParse({ ...base, dados: { acompanhante: { nome: "x".repeat(ACOMPANHANTE_MAX + 1) } } }).success).toBe(false);
    expect(operacaoSchema.safeParse({ ...base, dados: { acompanhante: { nome: "Maria", cpf: "1" } } }).success).toBe(false);
    expect(acompanhanteSchema.parse({ nome: " Maria ", funcao: " " })).toEqual({ nome: "Maria", funcao: "" });
  });
});

describe("Precisa de orçamento já marcado pela situação", () => {
  it("conta Atenção e Parado (a informada; sem ela, o checklist), fora os não atendidos", () => {
    const x = execucao([
      equip("normal"),
      equip("informada", { situacao: "COM_RESTRICAO" }),
      equip("parado", { situacao: "PARADO" }),
      // sem situação informada: o checklist com um item em Atenção = Atenção (a regra do relatório)
      equip("checklist", { itens: [item("i1")] as never, respostas: { i1: { status: "ATENCAO", observacao: null, valor: null, unidade: null, audio: false, audioId: null } } as never }),
      // não atendido (com o motivo): não conta, mesmo informado
      equip("nao", { feito: false, observacao: "Sem acesso", situacao: "PARADO" }),
    ]);
    expect(defeitosDaAtividade(x)).toEqual({ atencao: 2, parados: 1 });
    expect(sugereOrcamento(x)).toBe(true);
    expect(textoDefeitos({ atencao: 2, parados: 1 })).toBe("2 em Atenção, 1 Parado");
    expect(textoDefeitos({ atencao: 0, parados: 2 })).toBe("2 Parados");
    expect(textoDefeitos({ atencao: 1, parados: 0 })).toBe("1 em Atenção");
  });

  it("tudo Normal: não sugere; tipo com a opção desligada, tipo que já pede ao concluir e retrato antigo: não sugere", () => {
    expect(sugereOrcamento(execucao([equip("a"), equip("b", { situacao: "FUNCIONANDO" })]))).toBe(false);
    const comDefeito = [equip("a", { situacao: "COM_RESTRICAO" })];
    expect(sugereOrcamento(execucao(comDefeito, { ...SEM, pelaSituacao: false }))).toBe(false);
    expect(sugereOrcamento(execucao(comDefeito, { ...SEM, aoConcluir: true }))).toBe(false);
    expect(sugereOrcamento(execucao(comDefeito, { precisa: false, observacao: null, aoConcluir: false }))).toBe(false);
    expect(sugereOrcamento({ ...execucao(comDefeito), orcamento: undefined })).toBe(false);
  });

  it("offline: a situação gravada sem sinal (ainda na fila) já conta; a recusada não", () => {
    const x = execucao([equip("e1")]);
    expect(sugereOrcamento(x)).toBe(false);
    const situacao = { tipo: "situacaoEquipamento", equipamentoId: "e1", dados: { situacao: "PARADO", antes: { situacao: null, necessidade: null } } };
    expect(sugereOrcamento(estadoDaAtividade(retratoDe(x), [op(situacao)]))).toBe(true);
    expect(sugereOrcamento(estadoDaAtividade(retratoDe(x), [op(situacao, "erro")]))).toBe(false);
  });

  it("o tipo de OS: padrão de fábrica ligado (OS sem tipo também); só false desliga", () => {
    expect(orcamentoPelaSituacaoDoTipo(null)).toBe(true);
    expect(orcamentoPelaSituacaoDoTipo({})).toBe(true);
    expect(orcamentoPelaSituacaoDoTipo({ orcamentoPelaSituacao: true })).toBe(true);
    expect(orcamentoPelaSituacaoDoTipo({ orcamentoPelaSituacao: false })).toBe(false);
  });

  it("o técnico desmarcou: fica guardado por atividade (não remarca); marcar de novo esquece", () => {
    expect(desmarcouOrcamento("aA")).toBe(false);
    guardarDesmarcouOrcamento("aA", true);
    expect(desmarcouOrcamento("aA")).toBe(true);
    expect(desmarcouOrcamento("outra")).toBe(false);
    guardarDesmarcouOrcamento("aA", false);
    expect(desmarcouOrcamento("aA")).toBe(false);
  });

  it("sem armazenamento no aparelho: a decisão vale enquanto o app está aberto", () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    Object.defineProperty(globalThis, "localStorage", { configurable: true, get: () => { throw new Error("bloqueado"); } });
    try {
      guardarDesmarcouOrcamento("aA", true);
      expect(desmarcouOrcamento("aA")).toBe(true);
      guardarRascunhoAcompanhante("aA", { fonte: "digitado", nome: "João", funcao: "" });
      expect(lerRascunhoAcompanhante("aA")).toMatchObject({ nome: "João" });
    } finally {
      if (original) Object.defineProperty(globalThis, "localStorage", original);
    }
  });
});

describe("Cadastro do tipo de OS: as duas opções no grupo 'App do técnico', com o padrão de fábrica", () => {
  it("Acompanhado por (Sugerido / Em branco / Não usa) e Orçamento pela situação (Sim); vazio = o padrão; valor estranho recusa", async () => {
    const { CADASTROS, GRUPO_APP_TIPO_OS, padraoAoCriar } = await import("@/lib/cadastros/registro");
    const tipo = CADASTROS["tipos-os"];
    const acomp = tipo.campos.find((c) => c.key === "acompanhanteAoConcluir")!;
    expect(acomp).toMatchObject({ tipo: "select", grupo: GRUPO_APP_TIPO_OS, label: "Acompanhado por, ao concluir" });
    expect(acomp.opcoes!.map((o) => o.label)).toEqual(["Sugerido", "Em branco", "Não usa"]);
    expect(tipo.campos.find((c) => c.key === "orcamentoPelaSituacao")).toMatchObject({ tipo: "booleano", grupo: GRUPO_APP_TIPO_OS });
    expect(padraoAoCriar(tipo, "acompanhanteAoConcluir")).toBe("SUGERIDO");
    expect(padraoAoCriar(tipo, "orcamentoPelaSituacao")).toBe(true);
    const editar = tipo.schemaEditar as import("zod").ZodTypeAny;
    expect(editar.safeParse({ acompanhanteAoConcluir: "NAO_USA", orcamentoPelaSituacao: "false" }).data).toEqual({ acompanhanteAoConcluir: "NAO_USA", orcamentoPelaSituacao: false });
    expect(editar.safeParse({ acompanhanteAoConcluir: "SEMPRE" }).success).toBe(false);
  });
});
