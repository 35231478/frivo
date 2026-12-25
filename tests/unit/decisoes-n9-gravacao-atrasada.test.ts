/**
 * Decisão N9 (app do técnico) — gravação ATRASADA do colega: a atividade foi concluída por outro técnico (ou pelo
 * escritório) enquanto este aparelho estava sem sinal. No servidor, as FOTOS do equipamento e as RESPOSTAS do checklist
 * entram; o resto volta recusado (STATUS_JA_CONCLUIDA) dizendo quem concluiu e quando. No aparelho (a fila), a recusa do
 * "resto" não segura as fotos e as respostas gravadas depois dela — o resto segue esperando (como sempre).
 * As regras puras e o motor de sincronização com IndexedDB de verdade (fake-indexeddb) contra um servidor de mentira.
 * O servidor de verdade (PostgreSQL) está em decisoes-n9-pg.test.ts.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it } from "vitest";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MotorSync, queEsperam } from "@/lib/tecnico/offline/motor";
import { ENTRAM_DEPOIS_DE_CONCLUIDA, STATUS_JA_CONCLUIDA, STATUS_TECNICO_TROCADO, esperaRecusada } from "@/lib/tecnico/offline/trava";
import { MSG_ENTRAM_DEPOIS, textoConcluidaAntes } from "@/lib/execucao/contexto";
import type { NovaOperacao, OperacaoFila } from "@/lib/tecnico/offline/tipos";

const MSG = "Atividade concluída por Maria às 14:32: a marcação do equipamento não entra mais. Fotos e respostas do checklist entram.";

describe("N9 — regras puras", () => {
  it("o que entra depois de concluída: as fotos e o registro do equipamento (24/12: também “Tudo normal”, situação e início)", () => {
    // A1: a correção do grupo da foto (Antes/Depois) entra como a própria foto
    expect([...ENTRAM_DEPOIS_DE_CONCLUIDA].sort()).toEqual(["audio", "formulario", "formularioAtividade", "foto", "fotoMomento", "fotoOs", "iniciarLimpeza", "resposta", "situacaoEquipamento", "tudoOk"]);
    // a recusa por "já concluída" não segura a foto e a resposta; segura o resto
    expect(esperaRecusada("foto", STATUS_JA_CONCLUIDA)).toBe(false);
    expect(esperaRecusada("resposta", STATUS_JA_CONCLUIDA)).toBe(false);
    for (const t of ["equipamento", "adicional", "material", "pausar", "concluir"]) expect(esperaRecusada(t, STATUS_JA_CONCLUIDA)).toBe(true);
    // outra recusa qualquer (ex.: 422) segura também a foto e a resposta, como antes; o chat nunca espera
    expect(esperaRecusada("foto", 422)).toBe(true);
    expect(esperaRecusada("resposta")).toBe(true);
    expect(esperaRecusada("comentario", STATUS_JA_CONCLUIDA)).toBe(false);
  });

  it("a mensagem diz quem concluiu e quando, o que não entrou e o que ainda entra (curta)", () => {
    const em = new Date("2026-12-05T17:32:00Z"); // 14:32 em Brasília
    expect(textoConcluidaAntes({ quem: "Maria", em, oque: "a marcação do equipamento", agora: new Date("2026-12-05T20:00:00Z") })).toBe(MSG);
    // outro dia: com a data
    expect(textoConcluidaAntes({ quem: "Maria", em, oque: "o serviço extra", agora: new Date("2026-12-07T12:00:00Z") }))
      .toBe(`Atividade concluída por Maria em 05/12 às 14:32: o serviço extra não entra mais. ${MSG_ENTRAM_DEPOIS}`);
    // sem o registro de quem foi (atividade antiga): só a hora
    expect(textoConcluidaAntes({ quem: null, em, oque: "a pausa", agora: em })).toBe(`Atividade concluída às 14:32: a pausa não entra mais. ${MSG_ENTRAM_DEPOIS}`);
    expect(MSG.length).toBeLessThan(140);
  });

  it("'Descartar todas desta OS' (B6) não leva a foto e a resposta que não esperam a recusa por 'já concluída'", () => {
    const o = (seq: number, tipo: OperacaoFila["tipo"], estado: OperacaoFila["estado"] = "pendente", status?: number) => ({ seq, tipo, estado, atividadeId: "aA", status });
    const fila = [o(1, "equipamento", "erro", STATUS_JA_CONCLUIDA), o(2, "foto"), o(3, "adicional"), o(4, "resposta"), o(5, "concluir")];
    expect(queEsperam(fila, fila[0]).map((x) => x.tipo)).toEqual(["adicional", "concluir"]);
    // recusa comum: tudo espera, como antes
    const comum = [o(1, "equipamento", "erro", 422), o(2, "foto"), o(3, "resposta")];
    expect(queEsperam(comum, comum[0]).map((x) => x.tipo)).toEqual(["foto", "resposta"]);
  });
});

/**
 * Servidor de mentira com a regra do lote do servidor real (lib/tecnico/sync › processarLote): a recusa por "já
 * concluída" adia o resto da atividade no mesmo envio, menos a foto e a resposta.
 */
function servidor() {
  const s = {
    online: true,
    lotes: [] as string[][],
    aplicadas: [] as string[],
    /** Tipos que o servidor recusa como gravação atrasada (a atividade já foi concluída por outra pessoa) */
    atrasadas: new Set<string>(),
    fetch: (async (url: string, init?: RequestInit) => {
      if (!s.online) throw new TypeError("Failed to fetch");
      if (url.startsWith("/api/tecnico/atividades/")) {
        const id = decodeURIComponent(url.split("/").pop()!);
        return new Response(JSON.stringify({ execucao: { atividade: { id, status: "CONCLUIDA" } } }), { status: 200, headers: { "content-type": "application/json" } });
      }
      if (url === "/api/tecnico/sync") {
        const { operacoes } = JSON.parse(String(init!.body));
        s.lotes.push(operacoes.map((o: any) => o.tipo));
        const concluidas = new Set<string>();
        const resultados = operacoes.map((o: any) => {
          if (concluidas.has(o.atividadeId) && esperaRecusada(o.tipo, STATUS_JA_CONCLUIDA)) return { id: o.id, ok: false, status: 0, adiada: true };
          if (s.atrasadas.has(o.tipo)) { concluidas.add(o.atividadeId); return { id: o.id, ok: false, status: STATUS_JA_CONCLUIDA, erro: MSG }; }
          s.aplicadas.push(o.tipo);
          return { id: o.id, ok: true, status: 200 };
        });
        return new Response(JSON.stringify({ resultados }), { status: 200, headers: { "content-type": "application/json" } });
      }
      return new Response("{}", { status: 404 });
    }) as unknown as typeof fetch,
  };
  return s;
}

describe("N9 — a fila do aparelho: a recusa por 'já concluída' não segura fotos e respostas", () => {
  let banco: BancoTecnico;
  let s: ReturnType<typeof servidor>;
  let motor: MotorSync;
  let relogio = 1_000;
  beforeEach(async () => {
    (globalThis as any).indexedDB = new IDBFactory();
    banco = await BancoTecnico.abrir("uT");
    s = servidor();
    relogio = 1_000;
    motor = new MotorSync(banco, { fetch: s.fetch, online: () => s.online, agora: () => (relogio += 10) });
  });
  const fila = () => banco.fila();
  const FOTO = "data:image/jpeg;base64,/9j/AAAA";
  const foto = (clientId: string): NovaOperacao => ({ tipo: "foto", atividadeId: "aA", equipamentoId: "eqB", dados: { dataUrl: FOTO, clientId } });
  const resposta: NovaOperacao = { tipo: "resposta", atividadeId: "aA", equipamentoId: "eqB", itemId: "i1", dados: { status: "OK" } };
  const marcar: NovaOperacao = { tipo: "equipamento", atividadeId: "aA", equipamentoId: "eqB", dados: { feito: true } } as NovaOperacao;
  const extra: NovaOperacao = { tipo: "adicional", atividadeId: "aA", dados: { clientId: "extra-0001", descricao: "Troca do controle", equipamentoId: null } } as NovaOperacao;

  it("técnico trocado (23/12): a chegada recusada não segura o que ele registrou no equipamento", async () => {
    const daTroca: NovaOperacao[] = [foto("foto-n9-0009"), { tipo: "tudoOk", atividadeId: "aA", equipamentoId: "eqB" } as NovaOperacao, resposta,
      { tipo: "situacaoEquipamento", atividadeId: "aA", equipamentoId: "eqB", dados: { situacao: "FUNCIONANDO" } } as NovaOperacao];
    s.online = false;
    await motor.registrar([marcar, ...daTroca, extra]);
    const [primeira] = await fila();
    await banco.atualizar([{ ...primeira, estado: "erro", status: STATUS_TECNICO_TROCADO, erro: MSG }]);
    s.online = true;
    // a primeira volta a pendente só no envio forçado; aqui, a rodada comum
    await motor.sincronizar();
    expect(s.aplicadas).toEqual(["foto", "tudoOk", "resposta", "situacaoEquipamento"]);
    expect((await fila()).filter((o) => o.estado !== "enviada").map((o) => [o.tipo, o.estado])).toEqual([["equipamento", "erro"], ["adicional", "pendente"]]);
  });

  it("rodada seguinte: a foto e a resposta gravadas DEPOIS da recusada sobem; o resto segue esperando", async () => {
    s.atrasadas = new Set(["equipamento", "adicional"]);
    s.online = false;
    await motor.registrar([marcar, extra]);
    s.online = true;
    await motor.sincronizar(true);
    expect((await fila()).map((o) => [o.tipo, o.estado, o.status ?? null])).toEqual([["equipamento", "erro", STATUS_JA_CONCLUIDA], ["adicional", "pendente", null]]);
    // o técnico (ainda com a cópia antiga) tira a foto e responde: sobem, mesmo atrás da recusada
    s.lotes = [];
    await motor.registrar([foto("foto-n9-0001"), resposta]);
    await motor.sincronizar(true);
    expect(s.lotes.flat()).toEqual(["foto", "resposta"]); // o "adicional" (o resto) continua esperando a recusada
    expect(s.aplicadas).toEqual(["foto", "resposta"]);
    expect((await fila()).filter((o) => o.estado !== "enviada").map((o) => [o.tipo, o.estado])).toEqual([["equipamento", "erro"], ["adicional", "pendente"]]);
  });

  it("no MESMO envio e entre lotes de um envio (rede ruim: uma por vez), a recusa por 'já concluída' não segura a foto e a resposta", async () => {
    s.atrasadas = new Set(["equipamento"]);
    // rede caiu uma vez: o motor passa a mandar UMA gravação por lote
    s.online = false;
    await motor.registrar([marcar, foto("foto-n9-0002"), extra, resposta]);
    s.online = true;
    (motor as any).umPorVez = true;
    await motor.sincronizar(true);
    expect(s.lotes).toEqual([["equipamento"], ["foto"], ["resposta"]]); // o "adicional" fica: espera a recusada
    expect((await fila()).filter((o) => o.estado !== "enviada").map((o) => [o.tipo, o.estado])).toEqual([["equipamento", "erro"], ["adicional", "pendente"]]);
    // tudo num envio só: o servidor aplica a foto e a resposta e adia o resto
    (globalThis as any).indexedDB = new IDBFactory();
    banco = await BancoTecnico.abrir("uT");
    motor = new MotorSync(banco, { fetch: s.fetch, online: () => s.online, agora: () => (relogio += 10) });
    s.lotes = []; s.aplicadas = [];
    s.online = false;
    await motor.registrar([marcar, foto("foto-n9-0003"), extra, resposta]);
    s.online = true;
    await motor.sincronizar(true);
    expect(s.lotes).toEqual([["equipamento", "foto", "adicional", "resposta"]]);
    expect(s.aplicadas).toEqual(["foto", "resposta"]);
    // próxima rodada: o adiado não sobe sozinho (espera o técnico descartar a recusada)
    s.lotes = [];
    await motor.sincronizar(true);
    expect(s.lotes).toEqual([]);
  });

  it("recusa comum (não é 'já concluída') continua segurando a foto e a resposta, como antes", async () => {
    s.atrasadas = new Set();
    const fetch0 = s.fetch;
    (motor as any).fetch = (async (url: string, init?: RequestInit) => {
      if (url !== "/api/tecnico/sync") return fetch0(url, init);
      const { operacoes } = JSON.parse(String(init!.body));
      s.lotes.push(operacoes.map((o: any) => o.tipo));
      const resultados = operacoes.map((o: any, i: number) => (i === 0 ? { id: o.id, ok: false, status: 422, erro: "Falta algo." } : { id: o.id, ok: false, status: 0, adiada: true }));
      return new Response(JSON.stringify({ resultados }), { status: 200, headers: { "content-type": "application/json" } });
    }) as typeof fetch;
    s.online = false;
    await motor.registrar([marcar]);
    s.online = true;
    await motor.sincronizar(true);
    s.lotes = [];
    await motor.registrar([foto("foto-n9-0004"), resposta]);
    await motor.sincronizar(true);
    expect(s.lotes).toEqual([]);
  });
});
