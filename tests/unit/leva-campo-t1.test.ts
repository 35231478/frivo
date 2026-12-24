/**
 * Leva "teste de campo 05/12" — T1 (telas e navegação do app do técnico): as regras puras de cada item.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null }) }));

import { localizacaoNoTopo } from "@/lib/tecnico/localizacao-topo";
import { corDoTipo, identidadeDaOs, progressoDaOs, progressoDoDia, textoPrazoApp, textoQr } from "@/lib/tecnico/linha-os";
import { equipamentosResolvidos } from "@/lib/tecnico/chegada";
import { barraDoDia } from "@/components/tecnico/meu-dia";
import { CHAVE_DE, estadoAoEmpilhar, estadoAoTrocar, passosAte, pilhaDoEstado, PILHA_MAX } from "@/lib/tecnico/historico-app";
import { CHAVE_VISTA_DE_BAIXO } from "@/components/tecnico/voltar-raiz";
import { tituloDaBarra } from "@/components/tecnico/barra-interna";
import { rotaNoTopo } from "@/components/tecnico/os-moldura";
import { ordemDaLista, situacao } from "@/components/tecnico/execucao";
import { naoAtendido } from "@/lib/tecnico/offline/estado";
import { contagemDoEquipamento, textoFaltam } from "@/lib/tecnico/contagem-equipamento";
import { acaoPrincipalDaOs, type EntradaAcaoOs } from "@/lib/tecnico/acao-os";
import type { CartaoTela, EquipamentoTela } from "@/lib/tecnico/offline/tipos";

describe("T1 (4): a barra do dia conta de verdade (antes: só as concluídas, vazia com 2 OS em andamento)", () => {
  it("cada OS é uma sequência: chegar, cada equipamento resolvido e concluir", () => {
    expect(progressoDaOs({ estado: "antes", equipamentos: 3, resolvidos: 0 })).toBe(0);
    expect(progressoDaOs({ estado: "a-caminho", equipamentos: 3, resolvidos: 0 })).toBe(0);
    expect(progressoDaOs({ estado: "chegou", equipamentos: 3, resolvidos: 0 })).toBe(1 / 5);
    expect(progressoDaOs({ estado: "em-andamento", equipamentos: 3, resolvidos: 2 })).toBe(3 / 5);
    // todos os equipamentos prontos não é 100%: falta concluir
    expect(progressoDaOs({ estado: "em-andamento", equipamentos: 1, resolvidos: 1 })).toBe(2 / 3);
    // sem equipamento, em andamento: meia
    expect(progressoDaOs({ estado: "em-andamento", equipamentos: 0, resolvidos: 0 })).toBe(1 / 2);
    expect(progressoDaOs({ estado: "concluida", equipamentos: 3, resolvidos: 1 })).toBe(1);
    expect(progressoDaOs({ estado: "cancelada", equipamentos: 3, resolvidos: 0 })).toBeNull();
  });

  it("o dia: a média das OS (cancelada fora); sem nada começado, a barra não aparece", () => {
    expect(progressoDoDia([])).toEqual({ fracao: 0, mostrar: false });
    expect(progressoDoDia([{ estado: "antes", equipamentos: 3, resolvidos: 0 }, { estado: "antes", equipamentos: 1, resolvidos: 0 }])).toEqual({ fracao: 0, mostrar: false });
    // o caso do campo: 2 OS em andamento (3 e 1 equipamentos), nada pronto ainda — a barra já não fica vazia
    const dia = progressoDoDia([{ estado: "em-andamento", equipamentos: 3, resolvidos: 0 }, { estado: "em-andamento", equipamentos: 1, resolvidos: 0 }]);
    expect(dia.mostrar).toBe(true);
    expect(dia.fracao).toBeCloseTo((1 / 5 + 1 / 3) / 2);
    expect(progressoDoDia([{ estado: "concluida", equipamentos: 1, resolvidos: 1 }, { estado: "cancelada", equipamentos: 1, resolvidos: 0 }])).toEqual({ fracao: 1, mostrar: true });
  });

  it("equipamento resolvido = atendido e completo, ou marcado como não atendido", () => {
    const eq = (feito: boolean, completo: boolean, observacao: string | null = null) => ({ feito, completo, observacao, fotos: [], respostas: {} }) as unknown as EquipamentoTela;
    expect(equipamentosResolvidos([eq(true, true), eq(true, false), eq(false, false), eq(false, false, "cliente fechado")])).toEqual({ total: 4, resolvidos: 2 });
  });

  it("barraDoDia: usa a fila do aparelho (iniciar ainda a enviar já conta) e os equipamentos do retrato guardado", () => {
    const c = (atividadeId: string, status: string, equipamentos: number, atendidos = 0) => ({ atividadeId, status, equipamentos, atendidos, avisos: {} }) as unknown as CartaoTela;
    const fila = [{ tipo: "iniciar", atividadeId: "a1", estado: "pendente", criadoEm: "", tentativas: 0, seq: 1 }] as never;
    const g = new Map([
      ["a1", { status: "AGENDADA", salvoEm: 1, equipamentos: { total: 3, resolvidos: 0 } }],
      ["a2", { status: "EM_ANDAMENTO", salvoEm: 1, equipamentos: { total: 2, resolvidos: 1 } }],
    ]);
    const b = barraDoDia([c("a1", "AGENDADA", 3), c("a2", "EM_ANDAMENTO", 2, 1)], fila, g as never, 0);
    expect(b.mostrar).toBe(true);
    expect(b.fracao).toBeCloseTo((1 / 5 + 2 / 4) / 2);
  });

  it("prints 05/12 (13% logo após o login, 20% depois, com os mesmos dados): sem o retrato de uma OS em andamento, a barra espera — o 'atendidos' da lista não entra na conta", () => {
    const c = (atividadeId: string, status: string, equipamentos: number, atendidos = 0) => ({ atividadeId, status, equipamentos, atendidos, avisos: {} }) as unknown as CartaoTela;
    const dia = [c("a1", "EM_ANDAMENTO", 3, 2), c("a2", "AGENDADA", 2), c("a3", "CONCLUIDA", 1, 1)];
    // logo após o login: o retrato da OS em andamento ainda não desceu
    expect(barraDoDia(dia, [], new Map(), 0).mostrar).toBe(false);
    // com o retrato: a conta é a dele (1 resolvido de 3), não os 2 "atendidos" da lista
    const g = new Map([["a1", { status: "EM_ANDAMENTO", salvoEm: 1, equipamentos: { total: 3, resolvidos: 1 } }]]);
    const b = barraDoDia(dia, [], g as never, 0);
    expect(b.mostrar).toBe(true);
    expect(b.fracao).toBeCloseTo((2 / 5 + 0 + 1) / 3);
    // a agendada e a concluída não precisam do retrato (a conta delas não depende dos equipamentos)
    expect(barraDoDia([c("a2", "AGENDADA", 2), c("a3", "CONCLUIDA", 1, 1)], [], new Map(), 0)).toEqual({ fracao: 0.5, mostrar: true });
  });
});

describe("T1 (3): localização vira ícone no topo; a faixa só volta com problema", () => {
  it("rastreamento desligado (ou a empresa desligou): nem ícone nem faixa", () => {
    expect(localizacaoNoTopo(null)).toEqual({ icone: false, faixa: null });
    expect(localizacaoNoTopo({ desligado: true, leitura: "sem-permissao" })).toEqual({ icone: false, faixa: null });
  });
  it("lendo normalmente (ou ainda sem a primeira leitura): só o ícone, sem faixa", () => {
    expect(localizacaoNoTopo({ desligado: false, leitura: "ok" })).toEqual({ icone: true, faixa: null });
    expect(localizacaoNoTopo({ desligado: false, leitura: "nunca" })).toEqual({ icone: true, faixa: null });
  });
  it("permissão negada ou GPS sem posição: a faixa volta", () => {
    expect(localizacaoNoTopo({ desligado: false, leitura: "sem-permissao" })).toEqual({ icone: true, faixa: "bloqueada" });
    expect(localizacaoNoTopo({ desligado: false, leitura: "sem-gps" })).toEqual({ icone: true, faixa: "sem-gps" });
  });
});

describe("T1 (14): a identidade da OS — tipo com a cor do cadastro, o local inteiro, o cliente e os equipamentos", () => {
  const base = { tipoOs: { nome: "Preventiva", cor: "#16a34a" }, titulo: "Manutenção mensal", cliente: "Secretaria de Educação", unidade: "Colegio Estadual Professor Joao Batista de Oliveira", endereco: "Rua A, 10", equipamentos: 3 };
  it("1ª linha o tipo (sem tipo, o título); 2ª o local inteiro; 3ª o cliente e a quantidade", () => {
    // P-14: o verde do cadastro (#16a34a) é cor de estado no app; sai na cor do de-para (Petróleo). Cor permitida, como está.
    expect(identidadeDaOs(base, { verDados: true })).toEqual({
      tipo: "Preventiva", cor: "#0E7490", local: "Colegio Estadual Professor Joao Batista de Oliveira", cliente: "Secretaria de Educação", equip: "3 equip.",
    });
    expect(identidadeDaOs({ ...base, tipoOs: { nome: "Preventiva", cor: "#6D28D9" } }, { verDados: true }).cor).toBe("#6D28D9");
    expect(identidadeDaOs({ ...base, tipoOs: null }, { verDados: true }).tipo).toBe("Manutenção mensal");
  });
  it("sem unidade, o endereço é o local; cliente igual ao local não repete; sem os dados do cliente, nem local nem cliente", () => {
    expect(identidadeDaOs({ ...base, unidade: null, endereco: "Av. Brasil — 500" }, { verDados: true }).local).toBe("Av. Brasil, 500");
    expect(identidadeDaOs({ ...base, cliente: base.unidade }, { verDados: true }).cliente).toBeNull();
    // 23/12: unidade que não diz o lugar dá a vez ao cliente; com mais de uma, fica
    expect(identidadeDaOs({ ...base, unidade: "Principal" }, { verDados: true })).toMatchObject({ local: "Secretaria de Educação", cliente: null });
    expect(identidadeDaOs({ ...base, unidade: "Unidade 2", variasUnidades: true }, { verDados: true })).toMatchObject({ local: "Unidade 2", cliente: "Secretaria de Educação" });
    expect(identidadeDaOs(base, { verDados: false })).toMatchObject({ local: null, cliente: null, tipo: "Preventiva" });
  });
  it("a cor do tipo só vale em hexadecimal (o cadastro é texto livre)", () => {
    expect(corDoTipo("#3B82F6")).toBe("#3B82F6");
    expect(corDoTipo("#abc")).toBe("#abc");
    expect(corDoTipo("red; background:url(x)")).toBeNull();
    expect(corDoTipo(null)).toBeNull();
  });
});

describe("T1 (defeito): o prazo escrito de um jeito só", () => {
  it("com folga, a data ('Prazo dd/mm'); no dia e depois, só o rótulo (sem a data repetida)", () => {
    expect(textoPrazoApp({ dia: "2026-12-07", situacao: "NO_PRAZO", texto: "No prazo" })).toBe("Prazo 07/12");
    expect(textoPrazoApp({ dia: "2026-12-05", situacao: "VENCE_HOJE", texto: "Vence hoje" })).toBe("Vence hoje");
    expect(textoPrazoApp({ dia: "2026-12-03", situacao: "ATRASADO", texto: "Atrasada 2 dias" })).toBe("Atrasada 2 dias");
  });
});

describe("T1 (1) e P-19: a Rota antes de começar e com a OS em andamento", () => {
  it("agendada e em andamento têm Rota; concluída ou cancelada, não", () => {
    expect(rotaNoTopo("AGENDADA")).toBe(true);
    expect(rotaNoTopo("EM_ANDAMENTO")).toBe(true);
    for (const s of ["CONCLUIDA", "CANCELADA"]) expect(rotaNoTopo(s), s).toBe(false);
  });
});

describe("T1 (19): o histórico do app — cada tela interna empilha uma entrada e sabe as de baixo", () => {
  it("empilhar guarda a vista de baixo (a mesma chave do voltar da raiz) e a pilha inteira", () => {
    expect(CHAVE_DE).toBe(CHAVE_VISTA_DE_BAIXO);
    const naOs = estadoAoEmpilhar("/tecnico", { frivoRaiz: true });
    expect(naOs).toEqual({ frivoDe: "/tecnico", frivoPilha: ["/tecnico"] });
    const noEquip = estadoAoEmpilhar("/tecnico?ver=os&a=a1", naOs);
    expect(pilhaDoEstado(noEquip)).toEqual(["/tecnico", "/tecnico?ver=os&a=a1"]);
    // "Meu dia" de um equipamento: dois passos para trás (o equipamento e a OS), sem empilhar o Meu dia por cima
    expect(passosAte(pilhaDoEstado(noEquip), "/tecnico")).toBe(2);
    expect(passosAte(pilhaDoEstado(noEquip), "/tecnico?ver=os&a=a1")).toBe(1);
    expect(passosAte(pilhaDoEstado(noEquip), "/tecnico?ver=agenda")).toBeNull();
  });
  it("trocar (o app ajustando o endereço) mantém o lugar na pilha; entrada antiga só com o 'de' ainda funciona", () => {
    const noEquip = { frivoDe: "/tecnico?ver=os&a=a1", frivoPilha: ["/tecnico", "/tecnico?ver=os&a=a1"] };
    expect(estadoAoTrocar(noEquip)).toEqual(noEquip);
    expect(estadoAoTrocar(null)).toBeNull();
    expect(pilhaDoEstado({ frivoDe: "/tecnico" })).toEqual(["/tecnico"]);
    expect(pilhaDoEstado({ frivoPilha: [1, 2] })).toEqual([]);
  });
  it("a pilha não cresce sem fim", () => {
    let s: Record<string, unknown> | null = null;
    for (let i = 0; i < PILHA_MAX + 10; i++) s = estadoAoEmpilhar(`/tecnico?ver=os&a=${i}`, s);
    expect(pilhaDoEstado(s)).toHaveLength(PILHA_MAX);
  });
  it("o meio da barra fina: 'Tipo de OS · OS-0000' (sem tipo, só o número)", () => {
    expect(tituloDaBarra("Preventiva", "OS-0412")).toBe("Preventiva · OS-0412");
    expect(tituloDaBarra("  ", "OS-0412")).toBe("OS-0412");
  });
});

/** Um equipamento da tela com as faltas dadas (o resto mínimo) */
type ItemLeve = { id?: string; texto: string; ativo?: boolean; tipoResposta?: string; grandeza?: string | null; pedirFoto?: boolean };
function equip(id: string, o: Omit<Partial<EquipamentoTela>, "itens"> & { itens?: ItemLeve[] } = {}): EquipamentoTela {
  const itens = (o.itens ?? []).map((it, i) => Object.assign({ id: `${id}-i${i}`, pedirFoto: false, pedirObservacao: false, unidade: null, ativo: true, tipoResposta: "OK_ATENCAO_NA" }, it));
  return {
    vinculoId: id, feito: false, observacao: null, equipamento: { id, titulo: `Equip ${id}` }, respostas: {}, fotos: [], formulario: null,
    faltas: { semResposta: [], semFoto: [], semObservacao: [], formulario: null }, completo: false, ...o, itens,
  } as unknown as EquipamentoTela;
}

describe("T1 (defeito): UMA conta do que falta no equipamento", () => {
  it("o caso do campo: 4 itens respondidos, um em Atenção sem foto e sem observação — 3 de 4, Falta 1 (antes: '4 de 4', 'Tudo respondido' e 'Faltam 2')", () => {
    const e = equip("e1", {
      feito: true, itens: [{ texto: "Filtro" }, { texto: "Dreno" }, { texto: "Pressão", tipoResposta: "MEDICAO" }, { texto: "Ruído" }],
      faltas: { semResposta: [], semFoto: ["Dreno"], semObservacao: ["Dreno"], formulario: null },
    });
    const c = contagemDoEquipamento(e);
    expect(c).toMatchObject({ total: 4, prontos: 3, faltam: 1 });
    expect(c.pendencias.map((p) => p.rotulo)).toEqual(["Foto e observação: Dreno"]);
    expect(textoFaltam(c.faltam)).toBe("Falta 1");
    // a lista da OS diz o mesmo número
    expect(situacao(e).rotulo).toBe("Falta 1");
  });
  it("uma linha por item, na ordem do checklist; o calculado (ΔT) e o inativo não contam; o formulário obrigatório conta um", () => {
    const e = equip("e2", {
      feito: true,
      itens: [{ texto: "A" }, { texto: "B" }, { texto: "ΔT", tipoResposta: "MEDICAO", grandeza: "DELTA_T" }, { texto: "Velho", ativo: false }, { texto: "C" }],
      formulario: { obrigatorioConcluir: true } as never,
      faltas: { semResposta: ["C"], semFoto: ["A"], semObservacao: [], formulario: { nome: "PMOC", campos: ["Assinatura"] } },
    });
    const c = contagemDoEquipamento(e);
    expect(c).toMatchObject({ total: 4, prontos: 1, faltam: 3 });
    // g3-18: o item sem resposta é só o nome
    expect(c.pendencias.map((p) => p.rotulo)).toEqual(["Foto: A", "C", "Formulário “PMOC”: “Assinatura”"]);
    expect(c.pendencias.map((p) => p.item)).toEqual(["A", "C", null]);
  });
  it("g3-19: o item sem resposta que pede foto (e ainda não tem) já diz 'Responder e foto'; com a foto tirada, só o nome", () => {
    const base = {
      feito: true,
      itens: [{ id: "iA", texto: "A", pedirFoto: true }, { id: "iB", texto: "B" }],
      faltas: { semResposta: ["A", "B"], semFoto: [], semObservacao: [], formulario: null },
    };
    const sem = contagemDoEquipamento({ ...equip("e3", base), fotos: [] });
    expect(sem.pendencias.map((p) => p.rotulo)).toEqual(["Responder e foto: A", "B"]);
    expect(sem.faltam).toBe(2);
    const com = contagemDoEquipamento({ ...equip("e3", base), fotos: [{ itemId: "iA" }] as never });
    expect(com.pendencias.map((p) => p.rotulo)).toEqual(["A", "B"]);
  });
  it("g3-18/19: os rótulos das combinações", async () => {
    const { rotuloDoItem } = await import("@/lib/tecnico/contagem-equipamento");
    const m = (resposta: boolean, foto: boolean, observacao: boolean) => rotuloDoItem("Dreno", { resposta, foto, observacao });
    expect([m(true, false, false), m(true, true, false), m(true, false, true), m(true, true, true), m(false, true, false), m(false, false, true), m(false, true, true)]).toEqual([
      "Dreno", "Responder e foto: Dreno", "Responder e observação: Dreno", "Responder, foto e observação: Dreno", "Foto: Dreno", "Observação: Dreno", "Foto e observação: Dreno",
    ]);
  });
});

describe("T1 (10): a lista de equipamentos — 'Concluído', pendentes em cima, concluídos no fim", () => {
  it("o estado pronto se chama 'Concluído' (antes 'Completo')", () => {
    expect(situacao(equip("x", { feito: true, completo: true }))).toMatchObject({ chave: "completo", rotulo: "Concluído", tom: "concluida" });
  });
  it("A18 (pedido do Edione): a ordem é a do relatório (bloco, sala, nome) — o estado não muda o lugar do equipamento", () => {
    const lista = [
      equip("pronto1", { feito: true, completo: true }),
      equip("afazer", {}),
      equip("naoAtendido", { observacao: "cliente fechado" }),
      equip("falta", { feito: true, faltas: { semResposta: ["X"], semFoto: [], semObservacao: [], formulario: null }, itens: [{ texto: "X" }] }),
      equip("pronto2", { feito: true, completo: true }),
    ];
    // sem sala nem bloco: o nome ("Equip afazer", "Equip falta"…), em ordem natural
    expect(ordemDaLista(lista).map((e) => e.equipamento.id)).toEqual(["afazer", "falta", "naoAtendido", "pronto1", "pronto2"]);
    const comSala = (id: string, setor: string | null, ambiente: string | null) =>
      ({ ...equip(id), equipamento: { id, titulo: "Split", setor, ambiente } }) as unknown as EquipamentoTela;
    const salas = [comSala("b10", "Bloco B", "Sala 10"), comSala("semBloco", null, "Copa"), comSala("b2", "Bloco B", "Sala 2"), comSala("a1", "Bloco A", "Sala 1")];
    // por bloco e sala (ordem natural: Sala 2 antes de Sala 10); sem bloco no fim, como o grupo "Sem setor"
    expect(ordemDaLista(salas).map((e) => e.equipamento.id)).toEqual(["a1", "b2", "b10", "semBloco"]);
  });
  it("prints 05/12: a resposta 'Atenção' sem foto/observação (mexido, sem o 'atendido') é 'Falta 1' em âmbar entre os pendentes — 'Não atendido' só com a marca (o motivo)", () => {
    const mexidoSemAtendido = equip("sala2", {
      itens: [{ texto: "Dreno" }], respostas: { "sala2-i0": { status: "ATENCAO", observacao: null, valor: null } } as never,
      faltas: { semResposta: [], semFoto: ["Dreno"], semObservacao: ["Dreno"], formulario: null },
    });
    expect(naoAtendido(mexidoSemAtendido)).toBe(false);
    // A18: "Falta 1" em texto escuro (o âmbar é só do prazo)
    expect(situacao(mexidoSemAtendido)).toMatchObject({ chave: "pendente", rotulo: "Falta 1", tom: "pendente" });
    const comFoto = equip("sala4", { fotos: [{ id: "f1" }] as never, faltas: { semResposta: ["Filtro"], semFoto: [], semObservacao: [], formulario: null }, itens: [{ texto: "Filtro" }] });
    expect(situacao(comFoto).chave).toBe("pendente");
    const marcado = equip("sala5", { observacao: "Casa de máquinas trancada", respostas: { "sala5-i0": { status: "OK", observacao: null, valor: null } } as never });
    expect(naoAtendido(marcado)).toBe(true);
    expect(situacao(marcado).rotulo).toBe("Não atendido");
    const lista = [equip("sala1", { feito: true, completo: true }), mexidoSemAtendido, equip("sala3", {}), marcado];
    expect(ordemDaLista(lista).map((e) => e.equipamento.id)).toEqual(["sala1", "sala2", "sala3", "sala5"]); // A18: a ordem do relatório
    // o "próximo" e a barra do dia seguem a mesma regra: o mexido sem o "atendido" ainda é trabalho
    expect(equipamentosResolvidos([equip("a", { feito: true, completo: true }), mexidoSemAtendido, marcado])).toEqual({ total: 3, resolvidos: 2 });
  });
});

describe("T1 (defeito): 'Próximo equipamento' só na aba Equipamentos", () => {
  const entrada: EntradaAcaoOs = { previa: false, aCaminho: false, avisarCliente: false, aguardandoPedido: false, encerrada: false, naoConcluida: false, pausada: false, aConferir: 0, proximoEquipamento: "e2", podeConcluir: false };
  it("na aba Equipamentos (ou sem aba), o próximo; em Materiais, Fotos e Extras, nenhum botão principal", () => {
    expect(acaoPrincipalDaOs(entrada)).toEqual({ tipo: "proximo", equipamentoId: "e2" });
    expect(acaoPrincipalDaOs({ ...entrada, aba: "equipamentos" })).toEqual({ tipo: "proximo", equipamentoId: "e2" });
    for (const aba of ["materiais", "fotos", "extras"] as const) expect(acaoPrincipalDaOs({ ...entrada, aba }), aba).toEqual({ tipo: "nenhuma" });
    // as outras ações não dependem da aba
    expect(acaoPrincipalDaOs({ ...entrada, aba: "fotos", proximoEquipamento: null, podeConcluir: true })).toEqual({ tipo: "concluir", pronto: true });
    expect(acaoPrincipalDaOs({ ...entrada, aba: "materiais", pausada: true })).toEqual({ tipo: "retomar" });
  });
});

describe("T1 (defeito): o QR sem o rótulo repetido", () => {
  it("'QR-0012' fica como está; só o número ganha o 'QR'", () => {
    expect(textoQr("QR-0012")).toBe("QR-0012");
    expect(textoQr("qr 77")).toBe("qr 77");
    expect(textoQr("0012")).toBe("QR 0012");
  });
});
