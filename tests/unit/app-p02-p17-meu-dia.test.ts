/**
 * P-02 e P-17 (varredura do app, g1-30 e g1-04) — as regras puras:
 *  - P-17: com uma OS em andamento (sem pausa), a seguinte deixa de ser a "próxima" do Meu dia (e perde o "Cheguei" da
 *    linha). Pausou, concluiu ou encerrou a outra como não concluída: tudo volta. A OS em andamento que é a primeira
 *    por concluir continua a próxima (como hoje). Conta também a "Começada antes" em andamento;
 *  - P-02: o primeiro acesso continua com o padrão de fábrica de hoje (notificações e instalar, Recomendados).
 * Dados fictícios.
 */
import { describe, expect, it, vi } from "vitest";
import type { CartaoTela, OperacaoFila } from "@/lib/tecnico/offline/tipos";

vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/prisma", () => ({ prisma: {} }));

const { resumoDoDia, emAndamentoAgora } = await import("@/components/tecnico/meu-dia");

const PAUSA = { clientId: "p1", motivo: "Aguardando peça", inicio: "2027-01-04T12:00:00.000Z", impedimento: false };
const cartao = (atividadeId: string, status: string, extra: Partial<CartaoTela> = {}): CartaoTela => ({
  atividadeId, osId: `os-${atividadeId}`, osNumero: `OS-${atividadeId}`, titulo: "Preventiva", tipoOs: null, status, prioridade: "NORMAL", dataAgendada: null,
  dia: "2027-01-04", hora: null, duracaoMin: null, cliente: "Mercado Exemplo", telefone: null, unidade: "Loja Centro", endereco: "Rua Exemplo, 1", rota: null,
  descricao: "", equipamentos: 0, atendidos: 0, adicionais: 0, pausa: null, local: { chave: `e:${atividadeId}`, nome: "Loja" }, ...extra,
} as CartaoTela);
const op = (o: { tipo: string; atividadeId: string; dados?: object; estado?: string }, seq: number) =>
  ({ seq, criadoEm: `2027-01-04T13:0${seq}:00.000Z`, estado: "pendente", tentativas: 0, dados: {}, ...o }) as unknown as OperacaoFila;

describe("P-17: a próxima do Meu dia com outra OS em andamento", () => {
  const dia = [cartao("a1", "AGENDADA"), cartao("a2", "EM_ANDAMENTO"), cartao("a3", "AGENDADA")];

  it("com a2 em andamento, a1 (a primeira por fazer) não é a próxima; o contador não muda", () => {
    expect(resumoDoDia(dia, [])).toEqual({ total: 3, concluidas: 0, proxima: null });
  });

  it("sem OS em andamento, tudo como antes: a primeira que não está concluída nem cancelada", () => {
    expect(resumoDoDia([cartao("a1", "AGENDADA"), cartao("a2", "AGENDADA")], []).proxima).toBe("a1");
    expect(resumoDoDia([cartao("a1", "CONCLUIDA"), cartao("a2", "CANCELADA"), cartao("a3", "AGENDADA")], []).proxima).toBe("a3");
  });

  it("a OS em andamento que é a primeira por concluir continua a próxima (como hoje, sem Cheguei porque já entrou)", () => {
    expect(resumoDoDia([cartao("a1", "CONCLUIDA"), cartao("a2", "EM_ANDAMENTO"), cartao("a3", "AGENDADA")], []).proxima).toBe("a2");
    // duas em andamento no mesmo local: a primeira continua a próxima
    expect(resumoDoDia([cartao("a1", "EM_ANDAMENTO"), cartao("a2", "EM_ANDAMENTO"), cartao("a3", "AGENDADA")], []).proxima).toBe("a1");
  });

  it("a em andamento terminou (concluída no aparelho, ainda na fila): tudo volta", () => {
    expect(resumoDoDia(dia, [op({ tipo: "concluir", atividadeId: "a2" }, 1)])).toEqual({ total: 3, concluidas: 1, proxima: "a1" });
  });

  it("pausada não está em andamento: a próxima volta (do servidor ou pausada no aparelho); retomou, sai de novo", () => {
    expect(resumoDoDia([cartao("a1", "AGENDADA"), cartao("a2", "EM_ANDAMENTO", { pausa: PAUSA })], []).proxima).toBe("a1");
    const pausou = op({ tipo: "pausar", atividadeId: "a2", dados: { clientId: "p9", motivo: "Almoço", impedimento: false } }, 1);
    expect(resumoDoDia(dia, [pausou]).proxima).toBe("a1");
    const retomou = op({ tipo: "retomar", atividadeId: "a2", dados: { pausaClientId: "p9" } }, 2);
    expect(resumoDoDia(dia, [pausou, retomou]).proxima).toBeNull();
  });

  it("encerrada como não concluída (ainda na fila) não ocupa: a próxima volta", () => {
    expect(resumoDoDia(dia, [op({ tipo: "naoConcluida", atividadeId: "a2" }, 1)]).proxima).toBe("a1");
    // já subiu: vale o que a lista e a cópia guardada disserem
    expect(resumoDoDia(dia, [op({ tipo: "naoConcluida", atividadeId: "a2", estado: "enviada" }, 1)]).proxima).toBeNull();
  });

  it("iniciou no aparelho (sem sinal) ou a cópia guardada diz em andamento: a seguinte sai da próxima", () => {
    const agendadas = [cartao("a1", "AGENDADA"), cartao("a2", "AGENDADA")];
    expect(resumoDoDia(agendadas, [op({ tipo: "iniciar", atividadeId: "a2" }, 1)]).proxima).toBeNull();
    const guardados = new Map([["a2", { status: "EM_ANDAMENTO", salvoEm: 2_000 }]]);
    expect(resumoDoDia(agendadas, [], [], { guardados, listaEm: 1_000 }).proxima).toBeNull();
    // a cópia mais velha que a lista não vale
    expect(resumoDoDia(agendadas, [], [], { guardados, listaEm: 3_000 }).proxima).toBe("a1");
  });

  it("a Começada antes em andamento também tira a próxima de hoje; pausada, não", () => {
    const hoje = [cartao("a1", "AGENDADA"), cartao("a2", "AGENDADA")];
    expect(resumoDoDia(hoje, [], [cartao("v1", "EM_ANDAMENTO", { dia: "2027-01-03" })])).toEqual({ total: 3, concluidas: 0, proxima: null });
    expect(resumoDoDia(hoje, [], [cartao("v1", "EM_ANDAMENTO", { dia: "2027-01-03", pausa: PAUSA })]).proxima).toBe("a1");
  });

  it("emAndamentoAgora: só EM_ANDAMENTO sem pausa", () => {
    expect(emAndamentoAgora(cartao("a", "EM_ANDAMENTO"), [])).toBe(true);
    expect(emAndamentoAgora(cartao("a", "EM_ANDAMENTO", { pausa: PAUSA }), [])).toBe(false);
    for (const s of ["AGENDADA", "CONCLUIDA", "CANCELADA"]) expect(emAndamentoAgora(cartao("a", s), [])).toBe(false);
  });
});

describe("P-02: o primeiro acesso continua com o padrão de fábrica de hoje", () => {
  it("notificações e instalar seguem Recomendados (com 'Agora não'); o guia ligado", async () => {
    const { REGRAS_PRIMEIRO_ACESSO_PADRAO, lerRegrasPrimeiroAcesso } = await import("@/lib/tecnico/primeiro-acesso");
    expect(REGRAS_PRIMEIRO_ACESSO_PADRAO.ativo).toBe(true);
    expect([REGRAS_PRIMEIRO_ACESSO_PADRAO.itens.notificacoes, REGRAS_PRIMEIRO_ACESSO_PADRAO.itens.instalar]).toEqual(["RECOMENDADO", "RECOMENDADO"]);
    expect(lerRegrasPrimeiroAcesso(null)).toEqual(REGRAS_PRIMEIRO_ACESSO_PADRAO);
  });
});
