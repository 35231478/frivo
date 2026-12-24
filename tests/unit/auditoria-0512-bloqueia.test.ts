// @vitest-environment happy-dom
/**
 * Auditoria das pontas soltas do app do técnico (05/12) — PR 1, o que BLOQUEIA (docs/auditoria-pontas-soltas-app-05-12.md).
 * Motor de verdade (IndexedDB de mentira), servidor fingido; e as regras puras da tela.
 *  - B2: OS cancelada é só leitura também no retrato que já estava no aparelho;
 *  - B3: o servidor recusou o ENVIO (403/500): "Não enviado" com o motivo, não "Offline";
 *  - B4: a recusa num lote segura o resto da atividade nos lotes seguintes (o concluir não passa por cima);
 *  - B5: a despesa recusada não segura o serviço da OS;
 *  - B6: "Descartar todas desta OS" leva a recusada e o que espera por ela — o chat não, e sem OS nada além dela;
 *  - B7: a conclusão recusada não vale na tela; a faixa da OS diz o motivo e leva a Sincronização;
 *  - B8: o modal do serviço extra lê o extra como está agora;
 *  - B12: depois da 1ª posição, só a permissão negada trava o app.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MAX_LOTE, MotorSync, motivoRecusaEnvio, queEsperam } from "@/lib/tecnico/offline/motor";
import { FECHAM_ATIVIDADE, NAO_TRAVAM, seguraOFechamento } from "@/lib/tecnico/offline/trava";
import { adicionalAtual, estadoDaAtividade, NAO_VALEM_RECUSADAS } from "@/lib/tecnico/offline/estado";
import { faixaDaOs, textoRecusada } from "@/lib/tecnico/acao-os";
import { rotuloSync } from "@/components/tecnico/indicador-sync";
import { estadoAposErroGps } from "@/components/tecnico/localizacao-gate";
import { SEM_OS } from "@/lib/tecnico/despesas";
import type { AdicionalTela, NovaOperacao, OperacaoFila, RetratoAtividade } from "@/lib/tecnico/offline/tipos";

/* ───────── servidor fingido ───────── */
function servidor() {
  const s = {
    online: true,
    /** O envio inteiro volta com este status (403, 500…); null = responde normal */
    statusEnvio: null as number | null,
    erroEnvio: "Sem permissão para esta ação. Fale com o administrador.",
    aplicadas: [] as { tipo: string; atividadeId: string; itemId?: string }[],
    envios: 0,
    /** Recusa uma operação (por tipo ou item) */
    recusar: (_o: any): { status: number; erro: string } | null => null,
    fetch: (async (url: string, init?: RequestInit) => {
      if (!s.online) throw new TypeError("Failed to fetch");
      if (url.startsWith("/api/tecnico/atividades/")) return new Response("{}", { status: 404 });
      if (url === "/api/tecnico/sync") {
        s.envios += 1;
        if (s.statusEnvio) return new Response(JSON.stringify({ erro: s.erroEnvio }), { status: s.statusEnvio, headers: { "content-type": "application/json" } });
        const { operacoes } = JSON.parse(String(init!.body));
        const travadas = new Set<string>(), seguram = new Set<string>();
        const resultados = operacoes.map((o: any) => {
          if (FECHAM_ATIVIDADE.has(o.tipo) && seguram.has(o.atividadeId)) travadas.add(o.atividadeId); // a regra do servidor de verdade
          if (travadas.has(o.atividadeId) && o.tipo !== "comentario") return { id: o.id, ok: false, status: 0, adiada: true };
          const rec = s.recusar(o);
          if (rec) { if (seguraOFechamento(o.tipo, rec.status)) seguram.add(o.atividadeId); if (!NAO_TRAVAM.has(o.tipo)) travadas.add(o.atividadeId); return { id: o.id, ok: false, ...rec }; }
          s.aplicadas.push({ tipo: o.tipo, atividadeId: o.atividadeId, ...(o.itemId ? { itemId: o.itemId } : {}) });
          return { id: o.id, ok: true, status: 200 };
        });
        return new Response(JSON.stringify({ resultados }), { status: 200, headers: { "content-type": "application/json" } });
      }
      return new Response("{}", { status: 404 });
    }) as unknown as typeof fetch,
  };
  return s;
}

let banco: BancoTecnico;
let s: ReturnType<typeof servidor>;
let motor: MotorSync;
let relogio = 1_000;
const resposta = (atividadeId: string, itemId: string): NovaOperacao => ({ tipo: "resposta", atividadeId, equipamentoId: "eqA", itemId, dados: { status: "OK" } } as NovaOperacao);
const naoSubiu = async () => (await banco.fila()).filter((o) => o.estado !== "enviada");

beforeEach(async () => {
  (globalThis as any).indexedDB = new IDBFactory();
  banco = await BancoTecnico.abrir(`u-${Math.random()}`);
  s = servidor();
  relogio = 1_000;
  motor = new MotorSync(banco, { fetch: s.fetch, online: () => s.online, agora: () => relogio });
});
afterEach(() => { motor.parar(); banco.fechar(); });

describe("B3: o servidor recusou o envio inteiro — não é 'Offline'", () => {
  it("403 (o acesso não permite enviar): 'Não enviado' com o motivo; nada se perde; liberado, sobe", async () => {
    s.statusEnvio = 403;
    await motor.registrar([{ tipo: "despesa", atividadeId: SEM_OS, dados: { clientId: "d1" } } as NovaOperacao]);
    await motor.aguardar();
    expect(motor.atual.situacao).toBe("recusado");
    expect(motor.atual.recusaEnvio).toContain("Sem permissão para esta ação: o acesso");
    expect(motor.atual.recusaEnvio).toContain("fale com o escritório");
    const r = rotuloSync(motor.atual);
    expect(r.texto).toBe("Não enviado (1)"); // g4-34: sem a corrente com "·"
    expect(r.detalhe).not.toMatch(/sinal/i);
    expect(await naoSubiu()).toHaveLength(1);
    // o escritório liberou: "Sincronizar agora" sobe e o aviso some
    s.statusEnvio = null;
    await motor.tentarDeNovo();
    expect(motor.atual.situacao).not.toBe("recusado");
    expect(motor.atual.recusaEnvio).toBeNull();
    expect(s.aplicadas.map((a) => a.tipo)).toEqual(["despesa"]);
  });

  it("500: o servidor com problema, não falta de sinal; tenta de novo sozinho (com espera)", async () => {
    s.statusEnvio = 500;
    await motor.registrar([resposta("aA", "i1")]);
    await motor.aguardar();
    expect(motor.atual.situacao).toBe("recusado");
    expect(motor.atual.recusaEnvio).toContain("erro 500");
    const envios = s.envios;
    await motor.sincronizar(); // dentro da espera: não insiste
    expect(s.envios).toBe(envios);
  });

  it("os textos: 403 com o motivo do servidor; 413 uma por vez; 4xx; 5xx; o resto segue como rede", () => {
    expect(motivoRecusaEnvio(403, "Sem permissão para esta ação. Fale com o administrador.")).toBe("Sem permissão para esta ação: o acesso não permite enviar o que foi gravado. Nada foi perdido; fale com o escritório.");
    expect(motivoRecusaEnvio(413)).toContain("uma gravação por vez");
    expect(motivoRecusaEnvio(400, "Dados inválidos. Confira os campos e tente de novo.")).toContain("(Dados inválidos)");
    expect(motivoRecusaEnvio(503)).toContain("erro 503");
    for (const st of [401, 408, 429, 302, 200]) expect(motivoRecusaEnvio(st)).toBeNull();
  });

  it("sem sinal de verdade continua 'Offline'", async () => {
    s.online = false;
    await motor.registrar([resposta("aA", "i1")]);
    await motor.aguardar();
    expect(motor.atual.situacao).toBe("offline");
  });
});

describe("B4: a ordem por atividade vale entre lotes", () => {
  it("resposta recusada no 1º lote: o 'concluir' do 2º lote NÃO sobe (não conclui por cima)", async () => {
    s.online = false;
    const ops: NovaOperacao[] = [];
    for (let i = 0; i < MAX_LOTE; i++) ops.push(resposta("aA", `i${i}`));
    ops.push({ tipo: "concluir", atividadeId: "aA", dados: {} } as NovaOperacao);
    ops.push(resposta("aB", "x1")); // outra OS, no 2º lote: sobe
    await motor.registrar(ops);
    s.recusar = (o) => (o.itemId === "i0" ? { status: 422, erro: "O item saiu do checklist." } : null);
    s.online = true;
    await motor.sincronizar(true);
    expect(s.aplicadas.some((a) => a.tipo === "concluir")).toBe(false);
    expect(s.aplicadas).toEqual([{ tipo: "resposta", atividadeId: "aB", itemId: "x1" }]);
    const fila = await naoSubiu();
    expect(fila.find((o) => o.tipo === "concluir")!.estado).toBe("pendente");
    expect(fila.find((o) => (o as any).itemId === "i0")!.estado).toBe("erro");
  });
});

describe("23/12 (um dia inteiro): a falha passageira do servidor não deixa o Concluir passar na frente", () => {
  const situacao = { tipo: "situacaoEquipamento", atividadeId: "aA", equipamentoId: "eqA", dados: { situacao: "FUNCIONANDO", antes: { situacao: null, necessidade: null } } } as unknown as NovaOperacao;
  const concluirEAssinar = [{ tipo: "concluir", atividadeId: "aA", dados: {} }, { tipo: "aceite", atividadeId: "aA", dados: { nome: "Maria" } }] as unknown as NovaOperacao[];
  /** A situação no 1º lote; o Concluir e a assinatura, no 2º */
  const emDoisLotes = () => [situacao, ...Array.from({ length: MAX_LOTE - 1 }, (_, i) => resposta("aA", `i${i}`)), ...concluirEAssinar];

  it("a situação falhou (500) no 1º lote: o Concluir e a assinatura esperam; na volta, tudo entra na ordem", async () => {
    s.online = false;
    await motor.registrar(emDoisLotes());
    s.recusar = (o) => (o.tipo === "situacaoEquipamento" ? { status: 500, erro: "Não foi possível gravar agora." } : null);
    s.online = true;
    await motor.sincronizar(true);
    expect(s.aplicadas.filter((a) => a.tipo !== "resposta")).toEqual([]);
    expect((await naoSubiu()).map((o) => [o.tipo, o.estado])).toEqual([["situacaoEquipamento", "pendente"], ["concluir", "pendente"], ["aceite", "pendente"]]);
    s.recusar = () => null;
    await motor.sincronizar(true);
    expect(s.aplicadas.filter((a) => a.tipo !== "resposta").map((a) => a.tipo)).toEqual(["situacaoEquipamento", "concluir", "aceite"]);
    expect(await naoSubiu()).toEqual([]);
  });

  it("falhando sem parar: na 8ª vira recusada, à vista, e o Concluir segue", async () => {
    s.online = false;
    await motor.registrar(emDoisLotes());
    s.recusar = (o) => (o.tipo === "situacaoEquipamento" ? { status: 500, erro: "Não foi possível gravar agora." } : null);
    s.online = true;
    for (let i = 0; i < 7; i++) await motor.sincronizar(true);
    expect((await naoSubiu()).map((o) => o.estado)).toEqual(["pendente", "pendente", "pendente"]);
    await motor.sincronizar(true);
    await motor.sincronizar(true);
    expect((await naoSubiu()).map((o) => [o.tipo, o.estado])).toEqual([["situacaoEquipamento", "erro"]]);
  });

  it("recusada de vez (4xx) continua sem travar o Concluir", async () => {
    s.online = false;
    await motor.registrar(emDoisLotes());
    s.recusar = (o) => (o.tipo === "situacaoEquipamento" ? { status: 404, erro: "Fora da atividade." } : null);
    s.online = true;
    await motor.sincronizar(true);
    expect(s.aplicadas.filter((a) => a.tipo !== "resposta").map((a) => a.tipo)).toEqual(["concluir", "aceite"]);
  });
});

describe("B5: a despesa recusada não segura o serviço", () => {
  it("despesa da OS recusada (o escritório desligou despesas): a conclusão gravada depois sobe", async () => {
    s.recusar = (o) => (o.tipo === "despesa" ? { status: 403, erro: "Despesas desligadas pela empresa." } : null);
    await motor.registrar([{ tipo: "despesa", atividadeId: "aA", dados: { clientId: "d1" } } as NovaOperacao]);
    await motor.aguardar();
    await motor.registrar([{ tipo: "concluir", atividadeId: "aA", dados: {} } as NovaOperacao]);
    await motor.aguardar();
    expect(s.aplicadas.map((a) => a.tipo)).toEqual(["concluir"]);
    expect(NAO_TRAVAM.has("despesa")).toBe(true);
  });
});

describe("B6: o que 'Descartar todas desta OS' leva", () => {
  const op = (seq: number, tipo: string, atividadeId: string, estado: OperacaoFila["estado"]) => ({ seq, tipo, atividadeId, estado }) as OperacaoFila;
  it("a recusada trava: leva as seguintes da OS que não subiram — não o chat, não as anteriores, não outra OS", () => {
    const fila = [
      op(1, "resposta", "aA", "pendente"), op(2, "concluir", "aA", "erro"), op(3, "foto", "aA", "pendente"),
      op(4, "comentario", "aA", "pendente"), op(5, "material", "aA", "erro"), op(6, "resposta", "aB", "pendente"), op(7, "fotoOs", "aA", "enviada"),
    ];
    expect(queEsperam(fila, fila[1]).map((o) => o.seq)).toEqual([3, 5]);
  });
  it("sem OS, ou recusa que não trava (despesa, QR, chat): nada além dela", () => {
    const fila = [op(1, "despesa", SEM_OS, "erro"), op(2, "despesa", SEM_OS, "pendente"), op(3, "comentario", SEM_OS, "pendente")];
    expect(queEsperam(fila, fila[0])).toEqual([]);
    const naOs = [op(1, "despesa", "aA", "erro"), op(2, "resposta", "aA", "pendente")];
    expect(queEsperam(naOs, naOs[0])).toEqual([]);
  });
  it("no motor: descarta a partir da recusada e deixa a mensagem do chat", async () => {
    s.online = false;
    await motor.registrar([{ tipo: "iniciar", atividadeId: "aA" } as NovaOperacao, resposta("aA", "i1"), { tipo: "comentario", atividadeId: "aA", dados: { clientId: "c1", texto: "cheguei" } } as NovaOperacao]);
    // o servidor ainda não respondeu a mensagem (erro dele): ela continua pendente
    s.recusar = (o) => (o.tipo === "iniciar" ? { status: 409, erro: "Atividade cancelada." } : o.tipo === "comentario" ? { status: 503, erro: "tente de novo" } : null);
    s.online = true;
    await motor.sincronizar(true);
    const recusada = (await naoSubiu()).find((o) => o.estado === "erro")!;
    expect(await motor.descartarDaAtividade(recusada.seq!)).toBe(2);
    expect((await naoSubiu()).map((o) => o.tipo)).toEqual(["comentario"]);
  });
});

/* ───────── retrato mínimo para as regras da tela ───────── */
const retrato = (extra: Record<string, unknown> = {}) => ({
  cartao: {}, execucao: {
    atividade: { id: "aA", titulo: "x", status: "EM_ANDAMENTO", tipoOs: null }, os: { id: "os1", numero: "OS-1", status: "ABERTA", clienteId: "c", unidadeId: null },
    bloqueada: false, adicionais: [], conclusao: { ok: true, semEquipamento: false, pendencias: [], atendidos: 0, naoAtendidos: 0, mensagem: null }, equipamentos: [],
    ...extra,
  }, equipamentosUnidade: [], checklistsPorTipo: {}, geradoEm: "",
}) as unknown as RetratoAtividade;
const naFila = (seq: number, tipo: string, estado: OperacaoFila["estado"], erro: string | null = null) =>
  ({ seq, id: `o${seq}`, tipo, atividadeId: "aA", dados: {}, em: "2026-12-05T12:00:00Z", criadoEm: "2026-12-05T12:00:00Z", estado, erro, tentativas: 1 }) as unknown as OperacaoFila;

describe("B2: OS cancelada é só leitura no aparelho", () => {
  it("o retrato antigo (sem a trava da rota) já sai só leitura", () => {
    const x = estadoDaAtividade(retrato({ atividade: { id: "aA", titulo: "x", status: "CANCELADA", tipoOs: null } }), []);
    expect(x.bloqueada).toBe(true);
    expect(estadoDaAtividade(retrato(), []).bloqueada).toBe(false);
  });
});

describe("B7: a conclusão recusada", () => {
  it("não vale na tela (a OS não fica 'concluída no aparelho'); a pendente vale", () => {
    expect(NAO_VALEM_RECUSADAS.has("concluir")).toBe(true);
    const recusada = estadoDaAtividade(retrato(), [naFila(1, "concluir", "erro", "Preencha o resumo.")]);
    expect([recusada.atividade.status, recusada.bloqueada]).toEqual(["EM_ANDAMENTO", false]);
    const pendente = estadoDaAtividade(retrato(), [naFila(1, "concluir", "pendente")]);
    expect([pendente.atividade.status, pendente.bloqueada]).toEqual(["CONCLUIDA", true]);
  });
  it("a faixa da recusa vem antes de todas e diz o motivo", () => {
    const base = { previa: false, aguardandoPedido: false, naoConcluida: false, pausada: true, esquecida: true, encerrada: true, aEnviar: 3 };
    expect(faixaDaOs({ ...base, recusadas: 1 })).toBe("recusada");
    expect(faixaDaOs({ ...base, recusadas: 0 })).not.toBe("recusada");
    expect(faixaDaOs(base)).not.toBe("recusada");
    expect(textoRecusada(1, "Preencha o resumo.", true)).toBe("A conclusão não foi aceita: Preencha o resumo. As próximas gravações desta OS aguardam a solução.");
    expect(textoRecusada(2, null, false)).toBe("2 gravações desta OS não foram aceitas. As próximas gravações desta OS aguardam a solução.");
  });
});

describe("B8: o serviço extra como está agora", () => {
  const extra = (o: Partial<AdicionalTela>): AdicionalTela => ({ id: null, clientId: null, descricao: "Troca", equipamentoId: null, fotos: [], criadoPor: null, ...o });
  it("acha pelo id do aparelho ou do servidor; tirado, null", () => {
    const lista = [extra({ clientId: "c1", fotos: [] }), extra({ id: "s2", fotos: [{ id: "f9", clientId: null }] })];
    expect(adicionalAtual(lista, { id: null, clientId: "c1" })).toBe(lista[0]);
    expect(adicionalAtual(lista, { id: "s2", clientId: null })!.fotos).toHaveLength(1);
    expect(adicionalAtual(lista, { id: "s3", clientId: null })).toBeNull();
  });
  it("a foto apagada sai do extra na tela (o modal relê daqui)", () => {
    const r = retrato({ adicionais: [extra({ id: "s1", fotos: [{ id: "f1", clientId: null }, { id: "f2", clientId: null }] })] });
    const x = estadoDaAtividade(r, [{ ...naFila(1, "adicionalFotoRemover", "pendente"), dados: { id: "f1" } } as OperacaoFila]);
    expect(adicionalAtual(x.adicionais, { id: "s1", clientId: null })!.fotos.map((f) => f.id)).toEqual(["f2"]);
  });
});

describe("B12: 'Exigir localização' não trava no meio do serviço por falta de GPS", () => {
  it("antes da 1ª posição: procurando; depois: só a permissão negada trava", () => {
    expect(estadoAposErroGps(false, false)).toBe("verificando");
    expect(estadoAposErroGps(false, true)).toBe("ok");
    expect(estadoAposErroGps(true, true)).toBe("negada");
    expect(estadoAposErroGps(true, false)).toBe("negada");
  });
});
