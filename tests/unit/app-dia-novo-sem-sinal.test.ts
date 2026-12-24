/**
 * Uma semana de rua (24/12): na sexta, o app aberto sem sinal mostrava o dia de quinta e "Nada mais agendado hoje", com
 * a câmara fria marcada para as 22h; a Agenda dizia "nada guardado ainda". Com sinal, o app passa a deixar no aparelho a
 * Agenda e as OS dos próximos dias; sem sinal, o dia novo sai dela.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it } from "vitest";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MotorSync } from "@/lib/tecnico/offline/motor";
import { baixarMeuDia } from "@/lib/tecnico/saiu-do-dia";
import { prepararProximosDias } from "@/lib/tecnico/dia-sem-sinal";

const c = (atividadeId: string, dia: string, status = "AGENDADA", x: object = {}) => ({ atividadeId, dia, status, ...x });
const QUINTA = "2027-01-07", SEXTA = "2027-01-08";
const agenda = { tecnico: { id: "t" }, periodo: { desde: 0, dias: 14, de: QUINTA, ate: "2027-01-20" }, dias: [
  { dia: QUINTA, atividades: [c("quinta", QUINTA)] }, { dia: SEXTA, atividades: [c("camara", SEXTA)] },
  { dia: "2027-01-10", atividades: [c("domingo", "2027-01-10")] }, { dia: "2027-01-11", atividades: [c("segunda", "2027-01-11")] },
] };
const dia = { usuarioId: "u", tecnico: { id: "t" }, dia: QUINTA, atividades: [c("quinta", QUINTA, "CONCLUIDA"), c("ficou", QUINTA), c("aberta", QUINTA, "EM_ANDAMENTO")], anteriores: [], saidas: [{}] };
type Dia = { dia: string; atividades: { atividadeId: string }[]; anteriores: { atividadeId: string }[]; saidas?: unknown };
const ids = (l: { atividadeId: string }[]) => l.map((x) => x.atividadeId);

let banco: BancoTecnico, comSinal: boolean, pedidos: string[];
const motor = () => new MotorSync(banco, {
  online: () => comSinal, agora: () => Date.now(),
  fetch: (async (url: string) => {
    pedidos.push(url);
    if (url.startsWith("/api/tecnico/agenda")) return Response.json(agenda);
    if (url.startsWith("/api/tecnico/meu-dia")) return Response.json(dia);
    return Response.json({ erro: "Sem acesso." }, { status: 404 });
  }) as unknown as typeof fetch,
});
beforeEach(async () => {
  (globalThis as unknown as { indexedDB: IDBFactory }).indexedDB = new IDBFactory();
  banco = await BancoTecnico.abrir("u"); comSinal = true; pedidos = [];
});

describe("o dia novo sem sinal", () => {
  it("na véspera, com sinal: desce a Agenda e as OS dos 3 dias seguintes; a Agenda recente não é pedida de novo", async () => {
    const m = motor();
    expect(await prepararProximosDias(m, QUINTA)).toBe(2);
    expect(pedidos.map((u) => u.split("?")[0])).toEqual(["/api/tecnico/agenda", "/api/tecnico/atividades/camara", "/api/tecnico/atividades/domingo"]);
    pedidos = [];
    await prepararProximosDias(m, SEXTA);
    expect(pedidos.filter((u) => u.includes("agenda"))).toEqual([]);
    expect(pedidos.some((u) => u.includes("segunda"))).toBe(true); // a sexta já leva a segunda-feira
  });

  it("de manhã, sem sinal: a lista é a de hoje, com o que ficou em aberto, e fica guardada para as outras telas", async () => {
    const m = motor();
    await baixarMeuDia(m, () => QUINTA); await prepararProximosDias(m, QUINTA);
    comSinal = false;
    const x = await baixarMeuDia<Dia>(m, () => SEXTA);
    expect(x.doAparelho).toBe(true);
    expect(x.dados!.dia).toBe(SEXTA);
    expect(ids(x.dados!.atividades)).toEqual(["camara"]);
    expect(ids(x.dados!.anteriores)).toEqual(["aberta"]); // a agendada de ontem, sem chegada, segue na Agenda (a regra do servidor)
    expect(x.dados!.saidas).toBeUndefined();
    expect((await banco.ler<{ dados: Dia }>("meuDia"))!.dados.dia).toBe(SEXTA);
  });

  it("o que foi feito ontem sem sinal e não subiu continua na lista", async () => {
    const m = motor();
    await baixarMeuDia(m, () => QUINTA); await prepararProximosDias(m, QUINTA);
    comSinal = false;
    await banco.enfileirar({ id: "o1", tipo: "concluir", atividadeId: "ficou", dados: {}, em: "", criadoEm: "", estado: "pendente", tentativas: 0 } as any);
    expect(ids((await baixarMeuDia<Dia>(m, () => SEXTA)).dados!.anteriores)).toEqual(["ficou", "aberta"]);
  });

  it("sem a Agenda guardada, com a que não cobre hoje, ou com a data do celular atrasada: a lista fica como estava", async () => {
    const m = motor();
    await baixarMeuDia(m, () => QUINTA); comSinal = false;
    expect((await baixarMeuDia<Dia>(m, () => SEXTA)).dados!.dia).toBe(QUINTA);
    comSinal = true; await prepararProximosDias(m, QUINTA); comSinal = false;
    expect((await baixarMeuDia<Dia>(m, () => "2027-02-20")).dados!.dia).toBe(QUINTA);
    expect((await baixarMeuDia<Dia>(m, () => "2020-01-01")).dados!.dia).toBe(QUINTA);
  });
});

describe("a lista guardada é de outro dia e a de hoje não desceu", () => {
  it("não afirma “Nada mais agendado hoje”: diz que os serviços de hoje não foram baixados", async () => {
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { createElement } = await import("react");
    const { NadaMaisHoje } = await import("@/components/tecnico/inicio-dia");
    for (const vazio of [true, false]) {
      const html = renderToStaticMarkup(createElement(NadaMaisHoje, { vazio, naoDesceu: true }));
      expect(html).toContain("Serviços de hoje não baixados.");
      expect(html).not.toContain("agendado hoje");
      expect(renderToStaticMarkup(createElement(NadaMaisHoje, { vazio }))).toContain("agendado hoje");
    }
  });
});
