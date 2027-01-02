/**
 * O dia sem sinal: uma visita que ficou em andamento no sistema não segura as outras do dia. A regra "uma OS por vez"
 * avisa no aparelho, na hora do toque; à noite, recusar o "Cheguei" só deixava o dia inteiro parado no celular.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { URL_PG } from "../util/modulos-pg";
import { diaSemSinal } from "../util/dia-sem-sinal-pg";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const d = diaSemSinal("dia_nao_trava", sessao);

describe.skipIf(!URL_PG)("sem sinal: uma visita aberta não segura o resto do dia", () => {
  beforeAll(async () => {
    await d.subir();
    // O escritório pôs a visita 8 em andamento enquanto o técnico estava sem sinal
    await d.prisma.atividadeOs.update({ where: { id: "a8" }, data: { status: "EM_ANDAMENTO", iniciadaEm: d.hora(7, 30) } });
  }, 180_000);
  afterAll(async () => { await d.descer(); });

  it("as visitas feitas sem sinal entram inteiras, com a chegada na hora do toque", async () => {
    const c = await d.celular("t1");
    c.rede = "sem-sinal";
    const chegadas: Date[] = [];
    for (const n of [1, 2, 3]) { d.hora(8 + n); chegadas.push((await d.visita(c, n)).chegada); }
    d.hora(18, 30);
    c.rede = "boa";
    await c.subir();
    expect(await c.recusadas()).toEqual([]);
    expect(await c.fila()).toEqual([]);
    for (const n of [1, 2, 3]) {
      const b = await d.noBanco(n);
      expect([b.atividade.status, b.fotos.length, b.aceite.length]).toEqual(["CONCLUIDA", 10, 1]);
      expect(b.avisos.map((a: any) => +a.registradoEm)).toEqual([+chegadas[n - 1]]);
    }
  });

  it("com sinal, a regra continua: o 'Cheguei' de agora é recusado, com o que fazer", async () => {
    const c = await d.celular("t1");
    await c.gravar({ atividadeId: "a4", tipo: "avisoCliente", dados: { evento: "CHEGOU" } });
    await c.subir(1);
    expect(await c.recusadas()).toEqual([expect.stringContaining("Pause ou conclua a OS-0008 e tente de novo.")]);
    expect(await d.prisma.atividadeAviso.count({ where: { atividadeId: "a4" } })).toBe(0);
  });
});
