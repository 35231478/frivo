/**
 * O dia sem sinal: a fila sobe à noite e a hora de cada registro é a do TOQUE no aparelho, não a da chegada.
 * Antes, respostas, medições, fotos, material, equipamento novo, aceite do cliente e a conclusão da OS ficavam todos com
 * a hora em que o sinal voltou (18:30), e a assinatura saía com um horário em que ninguém estava no local.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { URL_PG } from "../util/modulos-pg";
import { diaSemSinal } from "../util/dia-sem-sinal-pg";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const d = diaSemSinal("hora_aparelho", sessao);

const hm = (x: unknown) => new Date(x as string).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
const DIA = 86_400_000;

describe.skipIf(!URL_PG)("sem sinal: a hora é a do aparelho", () => {
  const novo = randomUUID();
  let h: Record<string, Date>, b: Awaited<ReturnType<typeof d.noBanco>>;
  beforeAll(async () => {
    await d.subir();
    const c = await d.celular("t1");
    c.rede = "sem-sinal";
    d.hora(8);
    h = await d.visita(c, 1, { novo });
    d.hora(18, 30);
    c.rede = "boa";
    // A primeira resposta se perde, o app fecha no meio e o envio repete
    c.roteiro = ["resposta-perdida"];
    await c.motor.sincronizar(true); await c.motor.aguardar();
    await c.fechar(); await c.abrir();
    await c.subir();
    expect(await c.fila()).toEqual([]);
    b = await d.noBanco(1);
  }, 180_000);
  afterAll(async () => { await d.descer(); });

  it("respostas, medição e situação do equipamento", () => {
    expect(b.respostas).toHaveLength(12);
    const de = (eq: string, item: string) => hm(b.respostas.find((r: any) => r.equipamentoId === eq && r.itemId === item).respondidoEm);
    expect(de("eq1A", "filtro")).toBe(hm(h.itemA));
    expect(de("eq1A", "serpentina")).toBe(hm(h.tudoOkA));
    expect(de("eq1B", "serpentina")).toBe(hm(h.tudoOkB));
    expect(de("eq1A", "insuflamento")).toBe(hm(h.medicaoA));
    // O equipamento passa a feito no primeiro registro dele
    expect(hm(b.vinculos.find((v: any) => v.equipamentoId === "eq1A").feitoEm)).toBe(hm(h.antesA));
  });

  it("fotos do equipamento e da OS, material e equipamento novo", async () => {
    expect(b.fotos).toHaveLength(15);
    const foto = (id: string) => hm(b.fotos.find((f: any) => f.clientId === id).criadoEm);
    expect(foto("foto-1-A-antes1")).toBe(hm(h.antesA));
    expect(foto("foto-1-A-filtro")).toBe(hm(h.itemA));
    expect(foto("foto-1-A-depois1")).toBe(hm(h.depoisA));
    expect(b.fotosOs.map((f: any) => hm(f.criadoEm))).toEqual([hm(h.fotoOs)]);
    expect(b.materiais.map((m: any) => hm(m.criadoEm))).toEqual([hm(h.material)]);
    expect(hm((await d.prisma.equipamento.findUnique({ where: { id: novo } })).criadoEm)).toBe(hm(h.cadastro));
  });

  it("assinatura do cliente, conclusão da OS e o histórico", async () => {
    expect(b.aceite).toMatchObject([{ situacao: "CONFIRMADO", nome: "Cliente Fictício" }]);
    expect(hm(b.aceite[0].confirmadoEm)).toBe(hm(h.assinatura));
    const os = await d.prisma.ordemServico.findUnique({ where: { id: "os1" } });
    expect([os.status, hm(os.dataInicio), hm(os.dataConclusao)]).toEqual(["CONCLUIDA", hm(h.chegada), hm(h.conclusao)]);
    const em = (acao: string) => b.historico.filter((x: any) => x.acao === acao).map((x: any) => hm(x.criadoEm));
    expect(em("Status da atividade alterado")).toEqual([hm(h.chegada), hm(h.conclusao)]);
    expect(em("Status automático")).toEqual([hm(h.chegada), hm(h.conclusao)]);
    expect(em("Atividade pausada")).toEqual([hm(h.pausa)]);
    expect(em("Atividade retomada")).toEqual([hm(h.retomada)]);
    expect(em("Foto adicionada")).toEqual([hm(h.fotoOs)]);
    expect(em("Equipamento cadastrado em campo")).toEqual([hm(h.cadastro)]);
    expect(em("Serviço confirmado pelo cliente")).toEqual([hm(h.assinatura)]);
  });

  it("a OS com duas visitas termina com a última, mesmo que a outra suba depois", async () => {
    // O técnico 2, com sinal, conclui às 15:00 a segunda visita da OS 2; a do técnico 1, das 09:48, só sobe à noite
    await d.prisma.atividadeOs.create({ data: { id: "a2b", empresaId: "e1", ordemServicoId: "os2", titulo: "Visita 2B", tipoOsId: "to1", tecnicoId: "t2", status: "CONCLUIDA", dataAgendada: new Date(d.sete), iniciadaEm: d.hora(14), concluidaEm: d.hora(15) } });
    const c = await d.celular("t1");
    c.rede = "sem-sinal";
    d.hora(9);
    await d.visita(c, 2);
    d.hora(18, 30);
    c.rede = "boa";
    await c.subir();
    const os = await d.prisma.ordemServico.findUnique({ where: { id: "os2" } });
    expect([os.status, hm(os.dataConclusao)]).toEqual(["CONCLUIDA", "15:00"]);
  });

  it("o técnico ainda desfaz o cadastro que fez sem sinal; aparelho parado há mais de 7 dias vale a hora da chegada", async () => {
    const c = await d.celular("t1");
    c.rede = "sem-sinal";
    d.hora(10);
    const id = randomUUID();
    await c.gravar({ atividadeId: "a3", tipo: "iniciar" }, { atividadeId: "a3", tipo: "cadastrarEquipamento", dados: { id, tipo: "AR_CONDICIONADO_SPLIT", marca: "M", modelo: "N" } });
    d.hora(18, 30);
    c.rede = "boa";
    await c.subir();
    await c.gravar({ atividadeId: "a3", tipo: "desfazerCadastroEquipamento", dados: { equipamentoId: id } });
    await c.subir();
    expect(await c.recusadas()).toEqual([]);
    expect(await d.prisma.equipamento.count({ where: { id } })).toBe(0);

    const { processarLote } = await import("@/lib/tecnico/sync");
    const ator = { empresaId: "e1", usuarioId: "uT", escopo: { restrito: true, tecnicoId: "t1" } } as any;
    const velho = new Date(Date.now() - 8 * DIA).toISOString();
    const [r] = await processarLote(ator, [{ id: randomUUID(), em: velho, atividadeId: "a3", tipo: "resposta", equipamentoId: "eq3A", itemId: "filtro", dados: { status: "OK" } }], { agoraAparelho: new Date().toISOString() });
    expect(r.ok).toBe(true);
    expect(hm((await d.noBanco(3)).respostas[0].respondidoEm)).toBe("18:30");
  });
});
