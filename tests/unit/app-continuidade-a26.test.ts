/**
 * Item 15 (A26 no app) — as regras do aparelho e a fila (fake-indexeddb, a mesma API do navegador):
 *  - onde cada equipamento já conta fora da atividade (ondeJaConta: atendido vale mais que em aberto; a vez mais recente);
 *  - o selo ("Feito em 05/12 por Equipe B"), o bloco "Atendimento anterior" (a anterior e o recado de uma visita anterior
 *    desta atividade, só com ela aberta de novo) e o botão da conversa da OS;
 *  - o recado pela fila (vazio não vai) e quando o Concluir o pede (com equipamento não atendido);
 *  - o vínculo recusado com 409: a fila guarda os conflitos; "Atender de novo (refazer)" fica no lugar da recusada (o QR
 *    vira o vínculo com refazer) e "Deixar de fora" tira os equipamentos e o que estava no aparelho para eles;
 *  - a op `recado` não trava a atividade (NAO_TRAVAM) e não muda a tela.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it } from "vitest";
import { ondeJaConta } from "@/lib/os/continuidade";
import {
  atendeuSoEu, blocoAnterior, conflitosDaFila, dataCurta, feitosPorEquipamento, opsDoRecado, pedeRecadoNoConcluir, precisamRefazer, rotuloConversaOs, textoConflito, textoSelo,
  type ContinuidadeRetrato,
} from "@/lib/tecnico/continuidade";
import { NAO_TRAVAM } from "@/lib/tecnico/offline/trava";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MotorSync, travaAtividade } from "@/lib/tecnico/offline/motor";
import { estadoDaAtividade } from "@/lib/tecnico/offline/estado";
import { operacaoSchema } from "@/lib/tecnico/sync";
import type { OperacaoFila, RetratoAtividade } from "@/lib/tecnico/offline/tipos";

const d = (iso: string) => new Date(iso);
const atv = (id: string, status: string, concluidaEm: string | null = null, criadoEm = "2026-12-01T12:00:00.000Z") => ({ id, titulo: id, status, concluidaEm: concluidaEm ? d(concluidaEm) : null, criadoEm: d(criadoEm) });

describe("onde cada equipamento já conta (ondeJaConta)", () => {
  it("fora da própria e da cancelada; atendido vale mais que em aberto; entre atendidos, o mais recente", () => {
    const atividades = [atv("A", "CONCLUIDA", "2026-12-05T15:00:00.000Z"), atv("B", "CONCLUIDA", "2026-12-06T15:00:00.000Z"), atv("C", "EM_ANDAMENTO"), atv("X", "CANCELADA"), atv("EU", "AGENDADA")];
    const v = (atividadeId: string, equipamentoId: string, feito: boolean, feitoEm?: string) => ({ atividadeId, equipamentoId, feito, feitoEm: feitoEm ? d(feitoEm) : null });
    const r = ondeJaConta("EU", atividades, [
      v("A", "e1", true, "2026-12-05T14:00:00.000Z"), v("B", "e1", true, "2026-12-06T14:00:00.000Z"), v("C", "e1", false), // e1: o da B (mais recente)
      v("C", "e2", false), v("A", "e2", true, "2026-12-05T13:00:00.000Z"), // e2: atendido na A vence o em aberto na C
      v("C", "e3", false), // e3: só em aberto
      v("X", "e4", true), // e4: só na cancelada
      v("A", "e5", false), // e5: não feito numa concluída (pendente): não conta
      v("EU", "e6", true), // e6: só na própria
    ]);
    expect(r.sort((a, b) => a.equipamentoId.localeCompare(b.equipamentoId))).toEqual([
      { equipamentoId: "e1", atividadeId: "B", tipo: "ATENDIDO" },
      { equipamentoId: "e2", atividadeId: "A", tipo: "ATENDIDO" },
      { equipamentoId: "e3", atividadeId: "C", tipo: "EM_ABERTO" },
    ]);
  });
});

describe("textos e regras do aparelho", () => {
  const f = (o: Partial<Parameters<typeof textoSelo>[0]> = {}) => ({ tipo: "ATENDIDO" as const, em: "2026-12-05T13:00:00.000Z", por: "Equipe B", ...o });
  it("o selo: curto, com o que se sabe", () => {
    expect(dataCurta("2026-12-05T13:00:00.000Z")).toBe("05/12");
    // 01:00 UTC ainda é o dia anterior em Brasília
    expect(dataCurta("2026-12-06T01:00:00.000Z")).toBe("05/12");
    expect(textoSelo(f())).toBe("Feito em 05/12 por Equipe B");
    expect(textoSelo(f({ por: null }))).toBe("Feito em 05/12");
    expect(textoSelo(f({ em: null }))).toBe("Feito por Equipe B");
    expect(textoSelo(f({ em: null, por: null }))).toBe("Feito em outra atividade");
    expect(textoSelo(f({ tipo: "EM_ABERTO", em: null, por: "Ana Lima" }))).toBe("Em aberto com Ana Lima");
    expect(textoSelo(f({ tipo: "EM_ABERTO", em: null, por: null }))).toBe("Em aberto em outra atividade");
    expect(textoConflito({ tipo: "ATENDIDO" }, "Preventiva")).toBe("Já atendido em Preventiva");
    expect(textoConflito({ tipo: "EM_ABERTO" }, null)).toBe("Em aberto em outra atividade");
  });

  it("feitos por equipamento e os que precisam do refazer; retrato antigo (sem feitos) = nenhum", () => {
    const m = feitosPorEquipamento({ feitos: [{ equipamentoId: "e1", atividadeId: "A", atividade: "Preventiva", tipo: "ATENDIDO", em: null, por: null }] });
    expect(precisamRefazer(["e1", "e2"], m)).toEqual(["e1"]);
    expect(feitosPorEquipamento(undefined).size).toBe(0);
    expect(feitosPorEquipamento({} as ContinuidadeRetrato).size).toBe(0);
  });

  it("o bloco: a anterior; o recado desta atividade só com ela aberta de novo; a conversa (só leitura muda o rótulo)", () => {
    const anterior = { id: "A", titulo: "Preventiva", concluidaEm: "2026-12-05T18:00:00.000Z", executores: "Equipe B: Ana Lima", resumo: "Limpeza feita.", recado: "Falta o Split Copa", recadoPor: "Ana Lima", recadoEm: "2026-12-05T18:00:00.000Z" };
    const semRecado = { recado: null, recadoPor: null, recadoEm: null };
    const c = (o: Partial<ContinuidadeRetrato> = {}): ContinuidadeRetrato => ({ anterior, recado: semRecado, conversaOs: { chave: "os:osA", somenteLeitura: false }, ...o });
    const x = (status = "AGENDADA", naoConcluida: { motivo: string; em: string } | null = null) => ({ atividade: { id: "aB", titulo: "Retorno", status, tipoOs: null }, naoConcluida });
    expect(blocoAnterior(undefined, x())).toBeNull();
    expect(blocoAnterior(c({ anterior: null }), x())).toBeNull();
    expect(blocoAnterior(c(), x())).toMatchObject({ quem: "Equipe B: Ana Lima", quando: anterior.concluidaEm, texto: { rotulo: "Recado", valor: "Falta o Split Copa" }, conversa: { chave: "os:osA", somenteLeitura: false }, visita: null });
    // sem recado: o resumo; sem os dois: só quem e quando
    expect(blocoAnterior(c({ anterior: { ...anterior, recado: null } }), x())!.texto).toEqual({ rotulo: "Resumo", valor: "Limpeza feita." });
    expect(blocoAnterior(c({ anterior: { ...anterior, recado: null, resumo: null } }), x())!.texto).toBeNull();
    // conversa desligada: sem botão
    expect(blocoAnterior(c({ conversaOs: null }), x())!.conversa).toBeNull();
    expect([rotuloConversaOs(false), rotuloConversaOs(true)]).toEqual(["Falar com quem atendeu", "Ver conversa da OS"]);
    // o recado desta atividade (visita anterior dela, encerrada sem concluir e reagendada): o mais recente vai na frente
    const visita = { recado: "Chave com o zelador", recadoPor: "Caio Reis", recadoEm: "2026-12-06T12:00:00.000Z" };
    expect(blocoAnterior(c({ recado: visita }), x())).toMatchObject({ visita, quem: "Caio Reis", quando: visita.recadoEm, texto: { rotulo: "Recado", valor: "Chave com o zelador" } });
    expect(blocoAnterior(c({ anterior: null, recado: visita }), x())).toMatchObject({ anterior: null, visita });
    // concluída, ou a visita encerrada agora (o recado é de quem está com o aparelho): não é "anterior"
    expect(blocoAnterior(c({ anterior: null, recado: visita }), x("CONCLUIDA"))).toBeNull();
    expect(blocoAnterior(c({ anterior: null, recado: visita }), x("AGENDADA", { motivo: "Falta de peça", em: "2026-12-06T12:00:00.000Z" }))).toBeNull();
    expect(blocoAnterior(c({ recado: visita }), x("CONCLUIDA"))!.visita).toBeNull();
  });

  it("g2-59: sem 'Falar com quem atendeu' quando tudo o que o bloco mostra foi do próprio técnico; campo ausente = como antes", () => {
    const anterior = { id: "A", titulo: "Preventiva", concluidaEm: "2026-12-05T18:00:00.000Z", executores: "Carlos", resumo: null, recado: null, recadoPor: null, recadoEm: null };
    const semRecado = { recado: null, recadoPor: null, recadoEm: null };
    const conversaOs = { chave: "os:osA", somenteLeitura: false };
    const x = (status = "AGENDADA") => ({ atividade: { id: "aB", titulo: "Retorno", status, tipoOs: null }, naoConcluida: null });
    const conversa = (c: Partial<ContinuidadeRetrato>) => blocoAnterior({ anterior: null, recado: semRecado, conversaOs, ...c }, x())!.conversa;
    expect(conversa({ anterior: { ...anterior, souEu: true } })).toBeNull();
    expect(conversa({ anterior: { ...anterior, souEu: false } })).not.toBeNull();
    expect(conversa({ anterior })).not.toBeNull(); // retrato antigo guardado no aparelho
    const visita = { recado: "Voltar com a escada", recadoPor: "Carlos", recadoEm: "2026-12-06T12:00:00.000Z" };
    expect(conversa({ recado: { ...visita, souEu: true } })).toBeNull();
    expect(conversa({ anterior: { ...anterior, souEu: true }, recado: { ...visita, souEu: true } })).toBeNull();
    // um dos dois de outra pessoa (ou sem saber): há com quem falar
    expect(conversa({ anterior: { ...anterior, souEu: true }, recado: { ...visita, souEu: false } })).not.toBeNull();
    expect(conversa({ anterior: { ...anterior, souEu: false }, recado: { ...visita, souEu: true } })).not.toBeNull();
    expect(conversa({ anterior: { ...anterior, souEu: true }, recado: visita })).not.toBeNull();
    expect([atendeuSoEu(null, null), atendeuSoEu({ souEu: true }, null), atendeuSoEu({}, null)]).toEqual([false, true, false]);
  });

  it("P-08: a anterior de outra OS leva o número dela; a conversa é a desta OS, então só fica com o recado da visita desta atividade", () => {
    const anterior = { id: "A", titulo: "Preventiva", concluidaEm: "2026-12-05T18:00:00.000Z", executores: "Ana Lima", resumo: "Limpeza feita.", recado: "Trocar o capacitor", recadoPor: "Ana Lima", recadoEm: "2026-12-05T18:00:00.000Z" };
    const semRecado = { recado: null, recadoPor: null, recadoEm: null };
    const conversaOs = { chave: "os:osB", somenteLeitura: false };
    const x = { atividade: { id: "aB", titulo: "Retorno", status: "AGENDADA", tipoOs: null }, naoConcluida: null };
    const b = blocoAnterior({ anterior: { ...anterior, outraOs: "OS-0907", souEu: false }, recado: semRecado, conversaOs }, x)!;
    expect(b).toMatchObject({ outraOs: "OS-0907", quem: "Ana Lima", quando: anterior.concluidaEm, texto: { rotulo: "Recado", valor: "Trocar o capacitor" }, conversa: null, visita: null });
    // a mesma OS (sem o campo, como o retrato antigo): sem número e com a conversa, como antes
    expect(blocoAnterior({ anterior, recado: semRecado, conversaOs }, x)).toMatchObject({ outraOs: null, conversa: { chave: "os:osB", somenteLeitura: false } });
    // com o recado da visita anterior desta atividade (de outra pessoa): a conversa desta OS volta a fazer sentido
    const visita = { recado: "Voltar com a escada", recadoPor: "Caio Reis", recadoEm: "2026-12-06T12:00:00.000Z", souEu: false };
    expect(blocoAnterior({ anterior: { ...anterior, outraOs: "OS-0907" }, recado: visita, conversaOs }, x)).toMatchObject({ outraOs: "OS-0907", quem: "Caio Reis", conversa: { chave: "os:osB" } });
  });

  it("o recado pela fila: vazio não vai; o Concluir pede com equipamento não atendido", () => {
    expect(opsDoRecado("a1", "   ")).toEqual([]);
    expect(opsDoRecado("a1", "  Levar escada  ")).toEqual([{ tipo: "recado", atividadeId: "a1", dados: { texto: "Levar escada" } }]);
    const conclusao = (naoAtendidos: number) => ({ conclusao: { ok: true, semEquipamento: false, pendencias: [], atendidos: 1, naoAtendidos, mensagem: null } as any });
    expect([pedeRecadoNoConcluir(conclusao(0)), pedeRecadoNoConcluir(conclusao(2))]).toEqual([false, true]);
    // a op é aceita pelo servidor (o mesmo esquema da fila) e o limite é o da rota
    expect(operacaoSchema.safeParse({ id: crypto.randomUUID(), atividadeId: "a1", tipo: "recado", dados: { texto: "x".repeat(1000) } }).success).toBe(true);
    expect(operacaoSchema.safeParse({ id: crypto.randomUUID(), atividadeId: "a1", tipo: "recado", dados: { texto: "x".repeat(1001) } }).success).toBe(false);
    expect(operacaoSchema.safeParse({ id: crypto.randomUUID(), atividadeId: "a1", tipo: "recado", dados: { texto: "x", extra: 1 } }).success).toBe(false);
    // recusada, não trava a atividade
    expect(NAO_TRAVAM.has("recado")).toBe(true);
    expect(travaAtividade({ estado: "erro", tipo: "recado" })).toBe(false);
    // o vínculo recusado continua travando (o que vem depois depende dele): a saída é o cartão da OS
    expect(travaAtividade({ estado: "erro", tipo: "vincular" })).toBe(true);
  });

  it("conflitosDaFila: só o vínculo (ou o QR) recusado com 409 e conflitos", () => {
    const conflitos = [{ equipamentoId: "e1", atividadeId: "A", tipo: "ATENDIDO" as const, mensagem: "..." }];
    const o = (x: Partial<OperacaoFila>) => ({ estado: "erro", tipo: "vincular", status: 409, conflitos, ...x }) as OperacaoFila;
    expect(conflitosDaFila(o({}))).toEqual(conflitos);
    expect(conflitosDaFila(o({ tipo: "scan" } as any))).toEqual(conflitos);
    expect(conflitosDaFila(o({ estado: "pendente" }))).toBeNull();
    expect(conflitosDaFila(o({ status: 400 }))).toBeNull();
    expect(conflitosDaFila(o({ conflitos: [] }))).toBeNull();
    expect(conflitosDaFila(o({ tipo: "foto" } as any))).toBeNull();
  });
});

const ITENS = [{ id: "i1", texto: "Limpeza", pedirFoto: false, pedirObservacao: false, ativo: true, ordem: 1, tipoResposta: "OK_ATENCAO_NA" as const, unidade: null }];
const vazio = { semResposta: [], semFoto: [], semObservacao: [], formulario: null };
const info = (id: string, titulo: string) => ({ id, titulo, descricao: titulo, fabricante: "Marca", tag: null, numeroSerie: null, local: null, unidade: "Matriz", ativo: true, tipo: { id: "te1", nome: "Split" } });
function retrato(): RetratoAtividade {
  return {
    cartao: { atividadeId: "aB", osId: "osA", osNumero: "OS-0001" } as any,
    execucao: {
      atividade: { id: "aB", titulo: "Retorno", status: "EM_ANDAMENTO", tipoOs: null },
      os: { id: "osA", numero: "OS-0001", status: "ABERTA", clienteId: "c1", unidadeId: "un1" },
      bloqueada: false,
      equipamentos: [{ vinculoId: "v1", feito: false, observacao: null, equipamento: info("eqA", "Split Sala 1"), itens: ITENS, respostas: {}, fotos: [], formulario: null, faltas: vazio, completo: false }],
      adicionais: [],
      conclusao: { ok: false, semEquipamento: false, dispensa: null, pendencias: [], atendidos: 0, naoAtendidos: 1, mensagem: null },
    },
    equipamentosUnidade: [{ ...info("eqA", "Split Sala 1"), tipoEquipamentoId: "te1", qr: null }, { ...info("eqF", "Split Feito"), tipoEquipamentoId: "te1", qr: { tokenPublico: "tok-eqF", codigo: "QR-1" } }, { ...info("eqN", "Split Novo"), tipoEquipamentoId: "te1", qr: null }],
    checklistsPorTipo: { te1: ITENS },
    geradoEm: new Date().toISOString(),
  };
}

describe("a fila: o vínculo recusado (409) e a decisão do técnico", () => {
  let banco: BancoTecnico;
  let motor: MotorSync;
  let enviados: any[][];
  let responder: (o: any) => any;
  beforeEach(async () => {
    (globalThis as any).indexedDB = new IDBFactory();
    banco = await BancoTecnico.abrir("uT");
    enviados = [];
    responder = (o) => ({ id: o.id, ok: true, status: 200 });
    const fetch = (async (url: string, init?: RequestInit) => {
      if (url === "/api/tecnico/sync") {
        const { operacoes } = JSON.parse(String(init!.body));
        enviados.push(operacoes);
        let travou = false;
        const resultados = operacoes.map((o: any) => {
          if (travou) return { id: o.id, ok: false, status: 0, adiada: true };
          const r = responder(o);
          if (!r.ok) travou = true;
          return r;
        });
        return new Response(JSON.stringify({ resultados }), { status: 200, headers: { "content-type": "application/json" } });
      }
      throw new TypeError("sem retrato aqui");
    }) as unknown as typeof globalThis.fetch;
    motor = new MotorSync(banco, { fetch, online: () => true, agora: () => Date.now() });
  });
  const conflito409 = (ids: string[]) => (o: any) => ((o.tipo === "vincular" || o.tipo === "scan") && !o.refazer
    ? { id: o.id, ok: false, status: 409, erro: "Split Feito já foi atendido na atividade \"Preventiva\". Para atender de novo, use Refazer.", extra: { conflitos: ids.map((equipamentoId) => ({ equipamentoId, atividadeId: "aA", tipo: "ATENDIDO", mensagem: "..." })) } }
    : { id: o.id, ok: true, status: 200 });

  it("recusado: a fila guarda os conflitos (não sobem) e segura o que veio depois; 'refazer' entra no lugar e tudo sobe", async () => {
    responder = conflito409(["eqF"]);
    await motor.registrar([
      { tipo: "vincular", atividadeId: "aB", equipamentoIds: ["eqF", "eqN"] },
      { tipo: "tudoOk", atividadeId: "aB", equipamentoId: "eqF" },
    ]);
    await motor.aguardar();
    let fila = await banco.fila();
    expect(fila.map((o) => [o.tipo, o.estado, o.status ?? null])).toEqual([["vincular", "erro", 409], ["tudoOk", "pendente", null]]);
    expect(fila[0].conflitos).toEqual([expect.objectContaining({ equipamentoId: "eqF", tipo: "ATENDIDO" })]);
    // a tela continua mostrando os dois (o técnico decide) e o cartão sabe o porquê
    expect(estadoDaAtividade(retrato(), fila).equipamentos.map((e) => e.equipamento.id)).toEqual(["eqA", "eqF", "eqN"]);
    expect(conflitosDaFila(fila[0])).toHaveLength(1);
    const seq = fila[0].seq!;
    enviados = [];
    expect(await motor.resolverConflito(seq, "refazer")).toBe(true);
    await motor.aguardar();
    // a mesma posição e o mesmo id; os conflitos não vão para o servidor
    expect(enviados.flat().map((o) => o.tipo)).toEqual(["vincular", "tudoOk"]);
    expect(enviados[0][0]).toEqual(expect.objectContaining({ id: fila[0].id, equipamentoIds: ["eqF", "eqN"], refazer: ["eqF"] }));
    expect(enviados[0][0]).not.toHaveProperty("conflitos");
    fila = await banco.fila();
    expect(fila.map((o) => [o.seq === seq ? "mesma" : "outra", o.tipo, o.estado])).toEqual([["mesma", "vincular", "enviada"], ["outra", "tudoOk", "enviada"]]);
    // a recusada já resolvida: o segundo toque não faz nada
    expect(await motor.resolverConflito(seq, "refazer")).toBe(false);
  });

  it("o QR recusado vira o vínculo da lista com refazer (origem QR)", async () => {
    responder = conflito409(["eqF"]);
    await motor.registrar([{ tipo: "scan", atividadeId: "aB", valor: "QR-1" }]);
    await motor.aguardar();
    const [o] = await banco.fila();
    expect([o.tipo, o.estado]).toEqual(["scan", "erro"]);
    enviados = [];
    await motor.resolverConflito(o.seq!, "refazer");
    await motor.aguardar();
    expect(enviados[0][0]).toEqual({ id: o.id, em: o.em, atividadeId: "aB", tipo: "vincular", equipamentoIds: ["eqF"], origem: "qr", refazer: ["eqF"] });
  });

  it("'Deixar de fora': o equipamento sai do vínculo (o resto sobe) e o que estava no aparelho para ele também", async () => {
    responder = conflito409(["eqF"]);
    await motor.registrar([
      { tipo: "vincular", atividadeId: "aB", equipamentoIds: ["eqF", "eqN"] },
      { tipo: "tudoOk", atividadeId: "aB", equipamentoId: "eqF" },
      { tipo: "tudoOk", atividadeId: "aB", equipamentoId: "eqN" },
    ]);
    await motor.aguardar();
    const [v] = await banco.fila();
    enviados = [];
    responder = (o) => ({ id: o.id, ok: true, status: 200 });
    expect(await motor.resolverConflito(v.seq!, "deixar")).toBe(true);
    await motor.aguardar();
    expect(enviados.flat().map((o) => [o.tipo, o.equipamentoIds ?? o.equipamentoId])).toEqual([["vincular", ["eqN"]], ["tudoOk", "eqN"]]);
    expect(estadoDaAtividade(retrato(), await banco.fila()).equipamentos.map((e) => e.equipamento.id)).toEqual(["eqA", "eqN"]);
  });

  it("'Deixar de fora' com todos em conflito: o vínculo sai da fila", async () => {
    responder = conflito409(["eqF"]);
    await motor.registrar([{ tipo: "vincular", atividadeId: "aB", equipamentoIds: ["eqF"] }]);
    await motor.aguardar();
    const [v] = await banco.fila();
    await motor.resolverConflito(v.seq!, "deixar");
    await motor.aguardar();
    expect(await banco.fila()).toEqual([]);
  });

  it("outra recusa (sem conflitos) não se resolve por aqui; o recado não muda a tela", async () => {
    responder = (o) => ({ id: o.id, ok: false, status: 400, erro: "Equipamento inválido." });
    await motor.registrar([{ tipo: "vincular", atividadeId: "aB", equipamentoIds: ["eqN"] }]);
    await motor.aguardar();
    const [v] = await banco.fila();
    expect(v.conflitos).toBeUndefined();
    expect(await motor.resolverConflito(v.seq!, "refazer")).toBe(false);
    const r = retrato();
    const op = { id: "r1", seq: 9, criadoEm: "", estado: "pendente", tentativas: 0, tipo: "recado", atividadeId: "aB", dados: { texto: "x" } } as OperacaoFila;
    expect(estadoDaAtividade(r, [op])).toEqual(estadoDaAtividade(r, []));
  });
});
