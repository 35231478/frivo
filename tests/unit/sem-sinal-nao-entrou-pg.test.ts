/**
 * O dia sem sinal: o que o técnico fez e voltou recusado. Ele já via o motivo na Sincronização; o escritório não via nada:
 * nem na OS, nem no sino. Cancelar uma OS que alguém já fez passava despercebido.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { URL_PG } from "../util/modulos-pg";
import { categoriaDoEvento } from "@/lib/os/historico";
import { diaSemSinal } from "../util/dia-sem-sinal-pg";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const d = diaSemSinal("nao_entrou", sessao);
const ACAO = "Registro feito sem sinal não entrou";

describe.skipIf(!URL_PG)("sem sinal: o escritório sabe o que não entrou e por quê", () => {
  beforeAll(async () => { await d.subir(); }, 180_000);
  afterAll(async () => { await d.descer(); });
  const linhas = async (n: number) => (await d.noBanco(n)).historico.filter((x: any) => x.acao === ACAO).map((x: any) => [x.usuario.nome, x.detalhes]);
  const avisos = async (osId: string) => d.prisma.pushEnvio.findMany({ where: { usuarioId: "uE", tipo: "NAO_ENTROU", url: { contains: osId } }, select: { titulo: true, corpo: true } });

  it("OS cancelada antes da visita, sem o técnico saber: o histórico e o sino dizem; repetir o envio não repete a linha nem o aviso", async () => {
    const c = await d.celular("t1");
    c.rede = "sem-sinal";
    d.hora(7, 30);
    await d.escritorio("PUT", "ordens/[id]", { id: "os4" }, { status: "CANCELADA" });
    d.hora(8);
    await d.visita(c, 4);
    d.hora(18, 30);
    c.rede = "boa";
    c.roteiro = ["resposta-perdida", "resposta-perdida"];
    await c.subir();
    const esperada = [["Técnico Um", '"Visita 4": a chegada (08:02). Motivo: OS cancelada. O que foi feito depois espera no celular.']];
    expect(await linhas(4)).toEqual(esperada);
    expect(categoriaDoEvento(ACAO)).toBe("atendimento");
    await vi.waitFor(async () => expect(await avisos("os4")).toEqual([{ titulo: "Registro do app não entrou: OS-0004", corpo: "Técnico Um · OS cancelada" }]), { timeout: 5000 });
    // O técnico continua com tudo no celular, e vê o motivo
    expect((await c.recusadas())[0]).toContain("Esta OS está cancelada");
    expect((await c.fila()).length).toBeGreaterThan(20);

    for (const o of await c.fila()) if (o.estado === "erro") await c.motor.tentarDeNovo?.(o.seq);
    await c.subir(2);
    expect(await linhas(4)).toEqual(esperada);
    expect(await avisos("os4")).toHaveLength(1);
  });

  it("técnico trocado: uma linha só, com a hora do toque, o motivo e o que entrou", async () => {
    const c = await d.celular("t1");
    // A chegada entra com sinal; o resto do dia, não
    d.hora(9);
    await c.gravar({ atividadeId: "a1", tipo: "visualizada" });
    await c.subir(1);
    c.rede = "sem-sinal";
    await d.visita(c, 1);
    await d.escritorio("PUT", "ordens/[id]/atividades/[atividadeId]", { id: "os1", atividadeId: "a1" }, { tecnicoIds: ["t2"], responsavelId: "t2", equipeId: null, equipeIds: [] });
    // O outro já chegou: a visita é dele
    const outro = await d.celular("t2");
    await outro.gravar({ atividadeId: "a1", tipo: "avisoCliente", dados: { evento: "CHEGOU" } });
    await outro.subir(1);
    d.hora(18, 30);
    c.rede = "boa";
    await c.subir();
    const esperada = [["Técnico Um", '"Visita 1": a chegada (09:02). Motivo: OS com outro técnico. Fotos e respostas do equipamento entram; o resto espera no celular.']];
    expect(await linhas(1)).toEqual(esperada);

    // O técnico descarta a chegada: a próxima recusada entra na mesma linha
    const [recusada] = (await c.fila()).filter((o: any) => o.estado === "erro");
    await c.motor.descartar(recusada.seq);
    await c.subir(2);
    expect((await linhas(1)).map(([, t]: string[]) => t)).toEqual([esperada[0][1].replace("(09:02)", "(09:02), o início da atividade (09:04)")]);
  });

  it("com sinal, a recusa que o técnico resolve na hora não vai para o histórico", async () => {
    const c = await d.celular("t1");
    await c.gravar({ atividadeId: "a2", tipo: "iniciar" }, { atividadeId: "a2", tipo: "concluir", dados: {} });
    await c.subir(1);
    expect(await c.recusadas()).toHaveLength(1);
    expect(await linhas(2)).toEqual([]);
  });
});
