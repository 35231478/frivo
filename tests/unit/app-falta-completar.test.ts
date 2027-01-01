/**
 * A OS registrada depois de feita (Serviço já feito) que ainda não pôde ser concluída: o serviço terminou, então ela não
 * segura a próxima OS, não é a OS de agora e fica no Meu dia como "Falta completar". Regras puras. Dados fictícios.
 */
import { describe, expect, it, vi } from "vitest";
import type { CartaoTela, OperacaoFila, RetratoAtividade } from "@/lib/tecnico/offline/tipos";
import { gruposDoInicio } from "@/lib/tecnico/inicio-dia";
import { estadoDaLinha } from "@/lib/tecnico/linha-os";
import { ocupadasNoAparelho } from "@/lib/tecnico/simultaneas-aparelho";
import { resumoDoEnvio } from "@/lib/os/ja-feita/fila";
import type { JaFeitaGuardada } from "@/lib/os/ja-feita/guardadas";

vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
const { resumoDoDia, emAndamentoAgora } = await import("@/components/tecnico/meu-dia");
const { situacaoNoInicio } = await import("@/components/tecnico/inicio-dia");

const cartao = (atividadeId: string, status: string, extra: Partial<CartaoTela> = {}) => ({
  atividadeId, osId: `os-${atividadeId}`, osNumero: `OS-${atividadeId}`, titulo: "Corretiva", tipoOs: null, status, prioridade: "NORMAL", dataAgendada: null, dia: "2027-01-05", hora: "13:00",
  cliente: "Mercado Exemplo", telefone: null, unidade: null, endereco: "", rota: null, descricao: "", equipamentos: 1, atendidos: 0, adicionais: 0, pausa: null, local: { chave: `e:${atividadeId}`, nome: "Loja" }, ...extra,
} as CartaoTela);
const feita = cartao("feita", "EM_ANDAMENTO", { faltaCompletar: true, iniciadaEm: null }), proxima = cartao("prox", "AGENDADA", { hora: "15:30" });
const op = (tipo: string, dados: object = {}) => ({ seq: 1, id: tipo, tipo, atividadeId: "feita", dados, criadoEm: "2027-01-05T17:00:00.000Z", estado: "pendente", tentativas: 0 }) as unknown as OperacaoFila;
const grupos = (hoje: CartaoTela[], anteriores: CartaoTela[] = [], fila: OperacaoFila[] = []) => gruposDoInicio(hoje, anteriores, (c) => situacaoNoInicio(c, fila, {}), () => true);

describe("a OS registrada depois não segura a próxima", () => {
  it("não ocupa o técnico; a visita comum em andamento continua ocupando", () => {
    expect(ocupadasNoAparelho([feita, proxima], [], new Map(), 1)).toEqual([]);
    expect(ocupadasNoAparelho([cartao("comum", "EM_ANDAMENTO"), feita], [], new Map(), 1).map((o) => o.atividadeId)).toEqual(["comum"]);
    // Aberta fora do Meu dia: vale a cópia guardada da OS
    const guardada = new Map([["feita", { salvoEm: 5, retrato: { cartao: feita, execucao: { atividade: { status: "EM_ANDAMENTO" } } } as unknown as RetratoAtividade }]]);
    expect(ocupadasNoAparelho([cartao("feita", "AGENDADA")], [], guardada, 1)).toEqual([]);
  });

  it("no Meu dia, a próxima vem em destaque com o Cheguei, e a registrada fica no grupo dela, de hoje ou de outro dia", () => {
    const ontem = cartao("ontem", "EM_ANDAMENTO", { faltaCompletar: true, dia: "2027-01-04" });
    const g = grupos([feita, proxima], [ontem]);
    expect(g).toMatchObject({ destaque: proxima, destaqueEmAndamento: false, parados: [], depois: [], encerradas: [] });
    expect(g.completar).toEqual([ontem, feita]);
    expect(emAndamentoAgora(feita, [])).toBe(false);
    expect(resumoDoDia([feita, proxima], [], [ontem])).toEqual({ total: 3, concluidas: 0, proxima: "prox" });
  });

  it("concluída, sai do grupo, sem sinal também; pausada antes desta regra, segue em Parado com o Retomar", () => {
    expect(grupos([feita, proxima], [], [op("concluir")])).toMatchObject({ completar: [], encerradas: [feita] });
    const pausou = op("pausar", { clientId: "p1", motivo: "Outro", impedimento: false });
    expect(grupos([feita, proxima], [], [pausou])).toMatchObject({ completar: [], parados: [feita], destaque: proxima });
  });

  it("o rótulo na Agenda, no topo da OS e no resultado do registro", () => {
    const linha = (extra: object) => estadoDaLinha({ estado: "em-andamento", status: "EM_ANDAMENTO", pausada: false, agora: 0, ...extra });
    expect(linha({ faltaCompletar: true })).toEqual({ tom: "neutra", rotulo: "Falta completar", pulsa: false });
    expect(linha({})).toMatchObject({ rotulo: "Em andamento", pulsa: true });
    expect(linha({ faltaCompletar: true, pausada: true }).rotulo).toBe("Pausada");
    expect(linha({ faltaCompletar: true, estado: "concluida" }).rotulo).toBe("Concluída");
    const g = { os: { id: "o", numero: "OS-7", atividadeId: "a" } } as JaFeitaGuardada;
    expect(resumoDoEnvio({ ...g, app: true })).toBe("OS-7 registrada. Falta completar.");
    expect(resumoDoEnvio(g)).toBe("OS-7 registrada, em andamento.");
    expect(resumoDoEnvio({ ...g, app: true, concluida: true })).toBe("OS-7 registrada.");
  });
});
