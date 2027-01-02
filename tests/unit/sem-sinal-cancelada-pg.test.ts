/**
 * D-80, o dia sem sinal: a OS cancelada guarda o que o técnico fez antes da hora do cancelamento, sem reabrir, sem cobrar e
 * sem baixar estoque. O escritório vê o aviso e decide. Antes, a visita inteira ficava presa no celular.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { URL_PG } from "../util/modulos-pg";
import { diaSemSinal } from "../util/dia-sem-sinal-pg";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const d = diaSemSinal("cancelada", sessao);

describe.skipIf(!URL_PG)("sem sinal: a OS cancelada com a visita já feita", () => {
  let c: Awaited<ReturnType<typeof d.celular>>;
  const situacao = (status: string, n: number) => d.escritorio("PUT", "ordens/[id]", { id: `os${n}` }, { status });
  const linhas = async (n: number, acao = "Serviço feito antes do cancelamento") => (await d.noBanco(n)).historico.filter((x: any) => x.acao === acao).map((x: any) => x.detalhes);
  const avisos = (n: number) => d.prisma.pushEnvio.findMany({ where: { usuarioId: "uE", url: { contains: `os${n}` } }, select: { titulo: true, corpo: true } });
  const statusDaOs = async (n: number) => (await d.prisma.ordemServico.findUnique({ where: { id: `os${n}` } })).status;
  const estoque = async () => [Number((await d.prisma.produto.findUnique({ where: { id: "p1" } })).saldo), await d.prisma.movimentacaoEstoque.count()];
  const hoje = () => new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" }).format(new Date());

  beforeAll(async () => {
    await d.subir();
    // O produto controla estoque e a OS cobra o material à parte: o normal é baixar 2 e criar o item (o último teste confere)
    await d.prisma.produto.update({ where: { id: "p1" }, data: { controlaEstoque: true, saldo: 10, valorPadrao: 50 } });
    await d.prisma.ordemServico.updateMany({ data: { cobrancaMateriais: "A_PARTE" } });
    c = await d.celular("t1");
    c.rede = "sem-sinal";
  }, 180_000);
  afterAll(async () => { await d.descer(); });

  it("a visita feita antes entra inteira; a OS segue cancelada, sem baixa e sem cobrança; o escritório recebe um aviso só", async () => {
    d.hora(8);
    await d.visita(c, 1);
    d.hora(11);
    await situacao("CANCELADA", 1);
    d.hora(18, 30);
    c.rede = "boa";
    c.roteiro = ["resposta-perdida", "resposta-perdida"];
    await c.subir();
    expect(await c.recusadas()).toEqual([]);
    expect(await c.fila()).toEqual([]);
    const b = await d.noBanco(1);
    expect([b.atividade.status, b.fotos.length, b.fotosOs.length, b.aceite[0]?.situacao]).toEqual(["CONCLUIDA", 10, 1, "CONFIRMADO"]);
    expect(await statusDaOs(1)).toBe("CANCELADA");
    // O material fica registrado, sem sair do estoque nem virar item cobrado
    expect(b.materiais.map((m: any) => [Number(m.quantidade), Number(m.baixado), m.osMaterialId])).toEqual([[2, 0, null]]);
    expect(await estoque()).toEqual([10, 0]);
    expect(await d.prisma.osItemOrcamento.count({ where: { ordemServicoId: "os1" } })).toBe(0);
    // O cliente não recebe aviso de uma OS cancelada
    expect(b.avisos.map((a: any) => [a.avisoStatus, a.avisoPara])).toEqual([["INDISPONIVEL", null]]);
    expect(await linhas(1)).toEqual([expect.stringMatching(new RegExp(`^"Visita 1": iniciada às 08:\\d\\d e concluída às 0[89]:\\d\\d, antes do cancelamento de ${hoje()} às 11:00\\. Guardado: 11 fotos, \\d+ respostas, 1 material e a assinatura do cliente\\. Material sem baixa no estoque e sem cobrança\\. A OS continua cancelada\\.$`))]);
    expect(await linhas(1, "Registro feito sem sinal não entrou")).toEqual([]);
    await vi.waitFor(async () => expect(await avisos(1)).toEqual([{ titulo: "OS-0001 cancelada já tinha serviço feito", corpo: expect.stringMatching(/^Técnico Um · iniciado .* às 08:\d\d · reabrir ou manter cancelada$/) }]), { timeout: 5000 });
  }, 60_000);

  it("o escritório reabre: a OS volta com a visita concluída, e o estoque continua à espera dele", async () => {
    await situacao("ABERTA", 1);
    expect(await statusDaOs(1)).toBe("CONCLUIDA");
    expect((await d.noBanco(1)).atividade.status).toBe("CONCLUIDA");
    expect(await estoque()).toEqual([10, 0]);
  });

  it("cancelada no meio da visita: entra o que foi feito antes; o resto espera no celular, e o histórico diz os dois", async () => {
    c.rede = "sem-sinal";
    d.hora(12);
    const horas = await d.visita(c, 2);
    const fim = new Date();
    vi.setSystemTime(new Date(horas.antesB.getTime() + 30_000));
    await situacao("CANCELADA", 2);
    vi.setSystemTime(new Date(fim.getTime() + 60 * 60_000));
    c.rede = "boa";
    await c.subir();
    const b = await d.noBanco(2);
    expect([b.atividade.status, await statusDaOs(2), b.materiais.length]).toEqual(["EM_ANDAMENTO", "CANCELADA", 0]);
    expect(b.respostas.every((r: any) => r.equipamentoId === "eq2A")).toBe(true);
    expect((await c.recusadas())[0]).toContain("Esta OS está cancelada");
    expect((await linhas(2))[0]).toMatch(/^"Visita 2": iniciada às 12:\d\d e sem conclusão, antes do cancelamento/);
    expect((await linhas(2, "Registro feito sem sinal não entrou"))[0]).toContain("Motivo: OS cancelada.");
  }, 60_000);

  it("cancelada antes de o técnico chegar: nada entra, como sempre", async () => {
    const c2 = await d.celular("t1");
    c2.rede = "sem-sinal";
    await situacao("CANCELADA", 3);
    d.passar(10);
    await c2.gravar({ atividadeId: "a3", tipo: "avisoCliente", dados: { evento: "CHEGOU" } }, { atividadeId: "a3", tipo: "iniciar" });
    d.passar(30);
    c2.rede = "boa";
    await c2.subir(2);
    const b = await d.noBanco(3);
    expect([b.atividade.status, b.avisos.length, await linhas(3)]).toEqual(["AGENDADA", 0, []]);
  });

  it("a OS que não foi cancelada segue baixando o estoque e cobrando o material na hora", async () => {
    const c3 = await d.celular("t1");
    await d.visita(c3, 5);
    await c3.subir();
    expect(await c3.recusadas()).toEqual([]);
    expect([await statusDaOs(5), (await estoque())[0]]).toEqual(["CONCLUIDA", 8]);
    expect(await d.prisma.osItemOrcamento.count({ where: { ordemServicoId: "os5" } })).toBe(1);
  }, 60_000);
});
