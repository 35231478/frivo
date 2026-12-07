/**
 * A26 — CONTINUIDADE ENTRE EQUIPES NA MESMA OS: as regras PURAS (lib/os/continuidade.ts) e as peças sem banco da
 * conversa da OS (a chave no app, a fila, o envio, o formato da mensagem e o aviso).
 */
import { describe, expect, it } from "vitest";
import {
  atividadeAnterior, conflitosAoVincular, conversaOsSomenteLeitura, DIAS_LEITURA_MAX, DIAS_LEITURA_PADRAO, mensagemConflito, normalizarDiasLeitura,
  normalizarRecado, pendentesDaOs, RECADO_MAX, tituloAvisoConversaOs, type AtividadeContinuidade, type VinculoContinuidade,
} from "@/lib/os/continuidade";
import { daConversaOs, FORA_A_CONVERSA_OS, lerChaveConversa, nomeConversaOs, osDaChave, setorDaChave, membroDaChave } from "@/lib/chat/canais";
import { destinoDoEnvio, filaDaConversa } from "@/lib/tecnico/chat";
import { comentarioSchema } from "@/lib/tecnico/comentarios";
import { msgConversaOs } from "@/lib/push/tipos";
import type { OperacaoFila } from "@/lib/tecnico/offline/tipos";

const d = (s: string) => new Date(s);
const atv = (id: string, status: string, concluidaEm: string | null, criadoEm = "2026-01-01T08:00:00Z"): AtividadeContinuidade =>
  ({ id, titulo: `Atividade ${id}`, status, concluidaEm: concluidaEm ? d(concluidaEm) : null, criadoEm: d(criadoEm) });

describe("a atividade anterior", () => {
  it("é a última CONCLUÍDA pela hora da conclusão, fora a própria; sem concluída, nenhuma", () => {
    const xs = [atv("a", "CONCLUIDA", "2026-01-02T10:00:00Z"), atv("b", "CONCLUIDA", "2026-01-03T10:00:00Z"), atv("c", "EM_ANDAMENTO", null), atv("d", "CANCELADA", null)];
    expect(atividadeAnterior(xs)?.id).toBe("b");
    expect(atividadeAnterior(xs, "b")?.id).toBe("a");
    expect(atividadeAnterior([atv("c", "AGENDADA", null)])).toBeNull();
  });
});

describe("os equipamentos pendentes da OS", () => {
  const atividades = [atv("a1", "CONCLUIDA", "2026-01-02T10:00:00Z"), atv("a2", "CONCLUIDA", "2026-01-03T10:00:00Z"), atv("a3", "EM_ANDAMENTO", null), atv("a4", "CANCELADA", null)];
  const v = (atividadeId: string, equipamentoId: string, feito: boolean, extra: Partial<VinculoContinuidade> = {}): VinculoContinuidade => ({ atividadeId, equipamentoId, feito, ...extra });

  it("vinculados, nunca atendidos e fora de uma atividade em aberto; o motivo é o da última atividade em que esteve", () => {
    const vinculos = [
      v("a1", "e1", true),
      v("a1", "e2", false, { observacao: "Sem acesso" }),
      v("a2", "e2", false, { necessidade: "Trocar capacitor", observacao: "Peça em falta" }),
      v("a2", "e3", false),
      v("a3", "e3", false), // e3 já tem quem atenda (a3 em aberto)
      v("a4", "e4", false), // só numa cancelada: não conta
    ];
    expect(pendentesDaOs(atividades, vinculos)).toEqual([{ equipamentoId: "e2", atividadeId: "a2", motivo: "Trocar capacitor · Peça em falta" }]);
  });

  it("o equipamento principal da OS entra se nunca foi vinculado; já atendido, não", () => {
    expect(pendentesDaOs(atividades, [], "eP")).toEqual([{ equipamentoId: "eP", atividadeId: null, motivo: null }]);
    expect(pendentesDaOs(atividades, [v("a1", "eP", true)], "eP")).toEqual([]);
  });
});

describe("cada equipamento conta para uma atividade só", () => {
  const atividades = [atv("a1", "CONCLUIDA", "2026-01-02T10:00:00Z"), atv("a2", "EM_ANDAMENTO", null), atv("a3", "CANCELADA", null), atv("nova", "AGENDADA", null)];
  const vinculos: VinculoContinuidade[] = [
    { atividadeId: "a1", equipamentoId: "e1", feito: true },
    { atividadeId: "a2", equipamentoId: "e2", feito: false },
    { atividadeId: "a3", equipamentoId: "e3", feito: true },
    { atividadeId: "nova", equipamentoId: "e4", feito: false },
  ];

  it("recusa o já atendido e o que está noutra atividade em aberto; a cancelada e o que já está no destino não contam", () => {
    expect(conflitosAoVincular("nova", ["e1", "e2", "e3", "e4", "e5"], atividades, vinculos)).toEqual([
      { equipamentoId: "e1", atividadeId: "a1", tipo: "ATENDIDO" },
      { equipamentoId: "e2", atividadeId: "a2", tipo: "EM_ABERTO" },
    ]);
  });

  it("\"Atender de novo (refazer)\" deixa entrar de propósito", () => {
    expect(conflitosAoVincular("nova", ["e1", "e2"], atividades, vinculos, new Set(["e1", "e2"]))).toEqual([]);
  });

  it("a mensagem diz onde está e como seguir", () => {
    expect(mensagemConflito({ equipamentoId: "e1", atividadeId: "a1", tipo: "ATENDIDO" }, "Split Sala", "Preventiva"))
      .toBe("Split Sala já foi atendido na atividade \"Preventiva\". Para atender de novo, use Refazer.");
    expect(mensagemConflito({ equipamentoId: "e2", atividadeId: "a2", tipo: "EM_ABERTO" }, "Split Sala", "Corretiva")).toContain("ainda em aberto");
  });
});

describe("o recado e os dias de leitura", () => {
  it("o recado sem espaços nas pontas, até o máximo; vazio é sem recado", () => {
    expect(normalizarRecado("  Levar escada  ")).toBe("Levar escada");
    expect(normalizarRecado("   ")).toBeNull();
    expect(normalizarRecado(null)).toBeNull();
    expect(normalizarRecado("x".repeat(RECADO_MAX + 50))).toHaveLength(RECADO_MAX);
  });

  it("os dias vão de 0 a 365; inválido volta ao padrão de fábrica", () => {
    expect(normalizarDiasLeitura(10)).toBe(10);
    expect(normalizarDiasLeitura(-3)).toBe(0);
    expect(normalizarDiasLeitura(9999)).toBe(DIAS_LEITURA_MAX);
    expect(normalizarDiasLeitura("abc")).toBe(DIAS_LEITURA_PADRAO);
    expect(DIAS_LEITURA_PADRAO).toBe(30);
  });
});

describe("a conversa da OS fica só para leitura", () => {
  const agora = d("2026-03-31T12:00:00Z");
  it("concluída há mais dos dias configurados, ou cancelada; aberta e 0 dias, nunca", () => {
    expect(conversaOsSomenteLeitura({ status: "CONCLUIDA", dataConclusao: d("2026-03-01T12:00:00Z") }, 30, agora)).toBe(false);
    expect(conversaOsSomenteLeitura({ status: "CONCLUIDA", dataConclusao: d("2026-02-27T12:00:00Z") }, 30, agora)).toBe(true);
    expect(conversaOsSomenteLeitura({ status: "CONCLUIDA", dataConclusao: d("2025-01-01T12:00:00Z") }, 0, agora)).toBe(false);
    expect(conversaOsSomenteLeitura({ status: "EM_EXECUCAO", dataConclusao: null }, 30, agora)).toBe(false);
    expect(conversaOsSomenteLeitura({ status: "CANCELADA", dataConclusao: null }, 0, agora)).toBe(true);
  });
});

describe("o aviso da conversa da OS", () => {
  it("\"Pergunta da Equipe 3 sobre a OS-4475\" (com ?); senão, mensagem; pessoa sem equipe e escritório", () => {
    expect(tituloAvisoConversaOs({ equipe: "Equipe 3", autor: "Ana", escritorio: false, osNumero: "OS-4475", texto: "O disjuntor foi trocado?" })).toBe("Pergunta da Equipe 3 sobre a OS-4475");
    expect(tituloAvisoConversaOs({ equipe: null, autor: "Ana", escritorio: false, osNumero: "OS-4475", texto: "Deixei a escada" })).toBe("Mensagem de Ana sobre a OS-4475");
    expect(tituloAvisoConversaOs({ equipe: "Equipe 3", autor: "Bia", escritorio: true, osNumero: "OS-4475", texto: "Alguém passou lá?" })).toBe("Pergunta do escritório sobre a OS-4475");
    const m = msgConversaOs({ titulo: "Pergunta da Equipe 3 sobre a OS-4475", autor: "Ana", texto: "O disjuntor foi trocado?", osId: "os1" }, "/tecnico?ver=chat&c=os%3Aos1");
    expect(m).toMatchObject({ titulo: "Pergunta da Equipe 3 sobre a OS-4475", corpo: "Ana: O disjuntor foi trocado?", tag: "conversa-os-os1" });
  });
});

describe("a conversa da OS no chat (canal OS)", () => {
  it("a chave os:<OS> no app; as outras chaves continuam como eram", () => {
    expect(lerChaveConversa("os:abc")).toBe("os:abc");
    expect(lerChaveConversa("os:")).toBe("principal");
    expect(osDaChave("os:abc")).toBe("abc");
    expect(osDaChave("setor:s1")).toBeNull();
    expect(setorDaChave("os:abc")).toBeNull();
    expect(membroDaChave("os:abc")).toBeNull();
    expect(nomeConversaOs("OS-4475")).toBe("Conversa da OS-4475");
    expect(daConversaOs("o1")).toEqual({ canal: "OS", ordemServicoId: "o1" });
    expect(FORA_A_CONVERSA_OS).toEqual({ canal: { not: "OS" } });
  });

  it("o envio vai sem destinatário; a fila mostra só as da conversa da OS", () => {
    expect(destinoDoEnvio("os:o1")).toEqual({ canal: "OS" });
    const op = (dados: Record<string, unknown>) => ({ seq: 1, tipo: "comentario", atividadeId: "a1", dados: { clientId: "x", texto: "t", ...dados }, estado: "pendente", criadoEm: "" }) as unknown as OperacaoFila;
    const fila = [op({ clientId: "p" }), op({ clientId: "o", canal: "OS" }), op({ clientId: "e", canal: "ENCARREGADO" })];
    const ids = (f: OperacaoFila[]) => f.map((o) => (o.tipo === "comentario" ? o.dados.clientId : o.tipo));
    expect(ids(filaDaConversa(fila, "os:o1"))).toEqual(["o"]);
    expect(ids(filaDaConversa(fila, "principal"))).toEqual(["p"]);
    expect(ids(filaDaConversa(fila, "encarregado"))).toEqual(["e"]);
  });

  it("o formato aceita o canal OS, sem destinatário nem setor", () => {
    const base = { clientId: "c1", texto: "Oi" };
    expect(comentarioSchema.safeParse({ ...base, canal: "OS" }).success).toBe(true);
    expect(comentarioSchema.safeParse({ ...base, canal: "OS", paraUsuarioId: "u1" }).success).toBe(false);
    expect(comentarioSchema.safeParse({ ...base, canal: "OS", setorId: "s1" }).success).toBe(false);
  });
});
