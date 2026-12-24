/**
 * P-04 (g4-47) — "Avisar o cliente" e "Exibir contatos do cliente" são chaves independentes, também no SERVIDOR:
 *  - o retrato da atividade leva o aviso (o nome da empresa) com a chave do aviso ligada, mesmo com os contatos
 *    escondidos; o número do WhatsApp do cliente só sai do servidor com os contatos à mostra (a OS nem é lida sem eles);
 *  - o toque "A caminho" com os contatos escondidos avisa o cliente pelo Frivo (o e-mail), como com eles à mostra.
 * O banco é simulado: só o que estas duas funções leem e gravam.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  empresa: { findUnique: vi.fn() },
  ordemServico: { findFirst: vi.fn() },
  atividadeOs: { findFirst: vi.fn() },
  atividadeAviso: { createMany: vi.fn(), findUnique: vi.fn(), findFirst: vi.fn(async () => null), update: vi.fn() },
  osHistorico: { create: vi.fn() },
  tecnico: { findFirst: vi.fn() },
}));
const email = vi.hoisted(() => ({ enviarEmail: vi.fn(), emailConfigAtiva: vi.fn(), getContatosComunicacao: vi.fn(), getEmailsComunicacao: vi.fn() }));
const config = vi.hoisted(() => ({ atual: { avisarCliente: true, exibirContatosCliente: false } }));
vi.mock("@/lib/prisma", () => ({ prisma: db }));
vi.mock("@/lib/email", async (original) => ({ ...(await original<object>()), ...email }));
vi.mock("@/lib/cliente/cobranca-destino", () => ({ whatsappContatoPrincipal: vi.fn(async () => null) }));
vi.mock("@/lib/tecnico/config-app-server", () => ({ carregarConfigApp: vi.fn(async () => config.atual) }));
vi.mock("@/lib/pedido-cliente/server", () => ({ travaIniciarAtividade: vi.fn(async () => null) }));
vi.mock("@/lib/atendimento/prazo-server", () => ({ marcarComparecimento: vi.fn(async () => {}) }));

const OS = {
  id: "os1", numero: "OS-1", status: "AGENDADA", clienteId: "c1",
  cliente: { id: "c1", nome: "Hospital", nomeFantasia: null, celular: null, emailReceberOs: true, emailsCopia: [] },
  contatoOrigem: { email: "marta@hospital.test", whatsapp: "11966665555", ativo: true },
};
const CTX = {
  ok: true, empresaId: "e1", usuarioId: "u1", escopo: {} as never, canal: "app",
  atividade: { id: "a1", titulo: "Preventiva", status: "AGENDADA", tipoOsId: null, tecnicoId: "t1", ordemServico: { id: "os1", clienteId: "c1", unidadeId: null } },
  vinculo: null,
} as const;

beforeEach(() => {
  for (const t of Object.values(db)) for (const f of Object.values(t)) f.mockReset();
  for (const f of Object.values(email)) f.mockReset();
  db.empresa.findUnique.mockResolvedValue({ nome: "Clima Total Ltda", nomeFantasia: "Clima Total" });
  db.ordemServico.findFirst.mockResolvedValue(OS);
  db.atividadeOs.findFirst.mockResolvedValue({ dataAgendada: new Date() });
  db.atividadeAviso.createMany.mockResolvedValue({ count: 1 });
  db.tecnico.findFirst.mockResolvedValue({ nome: "Rafael Moura" });
  email.getContatosComunicacao.mockResolvedValue([]);
  email.getEmailsComunicacao.mockResolvedValue([]);
  email.emailConfigAtiva.mockResolvedValue(true);
  email.enviarEmail.mockResolvedValue({ ok: true });
});

describe("P-04: o retrato leva o aviso sem depender dos contatos", () => {
  it("contatos escondidos: o aviso vai (o nome da empresa), sem o número — e a OS com o número nem é lida", async () => {
    const { avisoParaRetrato } = await import("@/lib/execucao/aviso-cliente");
    expect(await avisoParaRetrato("e1", { avisarCliente: true, exibirContatosCliente: false }, "os1")).toEqual({ empresa: "Clima Total", whatsapp: null });
    expect(db.ordemServico.findFirst).not.toHaveBeenCalled();
  });
  it("as duas ligadas: o aviso com o número do WhatsApp do cliente (nada muda)", async () => {
    const { avisoParaRetrato } = await import("@/lib/execucao/aviso-cliente");
    expect(await avisoParaRetrato("e1", { avisarCliente: true, exibirContatosCliente: true }, "os1")).toEqual({ empresa: "Clima Total", whatsapp: "11966665555" });
  });
  it("aviso desligado: nada vai, com ou sem os contatos", async () => {
    const { avisoParaRetrato } = await import("@/lib/execucao/aviso-cliente");
    expect(await avisoParaRetrato("e1", { avisarCliente: false, exibirContatosCliente: true }, "os1")).toBeNull();
    expect(await avisoParaRetrato("e1", { avisarCliente: false, exibirContatosCliente: false }, "os1")).toBeNull();
  });
});

describe("P-04: o toque avisa pelo Frivo com os contatos escondidos", () => {
  it("'A caminho' com os contatos escondidos: o e-mail sai para o cliente e o registro fica ENVIADO", async () => {
    config.atual = { avisarCliente: true, exibirContatosCliente: false };
    const { avisarCliente } = await import("@/lib/execucao/aviso-cliente");
    const r = await avisarCliente(CTX as never, { evento: "A_CAMINHO" }, {}, new Date());
    expect(r.ok).toBe(true);
    expect(email.enviarEmail).toHaveBeenCalledTimes(1);
    expect(email.enviarEmail.mock.calls[0][1]).toMatchObject({ para: "marta@hospital.test", referenciaId: "os1" });
    expect(db.atividadeAviso.update.mock.calls[0][0].data).toMatchObject({ avisoStatus: "ENVIADO", avisoPara: "marta@hospital.test" });
  });
  it("o mesmo toque com os contatos à mostra: o mesmo e-mail (a chave dos contatos não muda o aviso)", async () => {
    config.atual = { avisarCliente: true, exibirContatosCliente: true };
    const { avisarCliente } = await import("@/lib/execucao/aviso-cliente");
    await avisarCliente(CTX as never, { evento: "A_CAMINHO" }, {}, new Date());
    expect(email.enviarEmail).toHaveBeenCalledTimes(1);
    expect(db.atividadeAviso.update.mock.calls[0][0].data).toMatchObject({ avisoStatus: "ENVIADO" });
  });
});
