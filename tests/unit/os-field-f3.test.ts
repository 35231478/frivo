/**
 * Lote F3 (docs/os-field/diferencas-field.csv, linhas 122 em diante): as regras puras da Nova OS, dos filtros da OS e das
 * Atividades de um dia, como nos prints do Field.
 */
import { describe, expect, it } from "vitest";
import { agendaDeHoje, agendaDoDia, legendaDoArquivo, lerDuracao } from "@/lib/os/nova-os";
import { diaDaLista, ordemAtividades, textoAgendamento, whereAtividades } from "@/lib/atividades/lista";
import { whereOrdens } from "@/lib/listas/filtros";
import { filtroAtendimento } from "@/lib/listas/filtros-server";
import { wherePrazo } from "@/lib/os/prazo-execucao";
import { temposDasVisitas, ultimaVisita } from "@/lib/os/tempos-lista";
import { lerFiltrosFavoritos } from "@/lib/preferencias";

const AGORA = new Date("2026-12-23T13:10:00Z"); // 10:10 em Brasília
const json = (v: unknown) => JSON.stringify(v);

describe("Nova OS: a 1ª atividade para hoje", () => {
  it("a hora padrão se ainda vem; senão a próxima meia hora; no fim do dia, sem virar para amanhã", () => {
    expect(agendaDeHoje(AGORA, "14:00")).toBe("2026-12-23T17:00:00.000Z");
    expect(agendaDeHoje(AGORA, "08:00")).toBe("2026-12-23T13:30:00.000Z");
    expect(agendaDeHoje(new Date("2026-12-23T13:30:00Z"), "08:00")).toBe("2026-12-23T14:00:00.000Z");
    expect(agendaDeHoje(new Date("2026-12-24T02:45:00Z"), "08:00")).toBe("2026-12-24T02:59:00.000Z"); // 23:59 do dia 23
  });
  it("o dia combinado com o cliente entra na hora padrão da empresa; hoje ou passado fica para hoje", () => {
    expect(agendaDoDia("2027-02-20", AGORA, "08:00")).toBe("2027-02-20T11:00:00.000Z");
    for (const dia of ["2026-12-23", "2026-12-01", null, undefined]) expect(agendaDoDia(dia, AGORA, "14:00")).toBe(agendaDeHoje(AGORA, "14:00"));
  });
  it("duração só com número maior que zero; a legenda da foto é o nome do arquivo", () => {
    expect([lerDuracao("90"), lerDuracao("0"), lerDuracao(""), lerDuracao("abc")]).toEqual([90, null, null, null]);
    expect([legendaDoArquivo("Casa_de maquinas.JPG"), legendaDoArquivo("1.png")]).toEqual(["Casa de maquinas", "Foto da abertura da OS"]);
  });
});

describe("Filtros da OS", () => {
  const w = (sp: Record<string, string>) => json(whereOrdens("e1", { periodo: "todos", ...sp } as never, AGORA));
  it("bairro, cidade, criador (vários), colaborador da visita, abertura da solicitação e prazo", () => {
    expect(w({ bairro: "Centro" })).toContain('"bairro":{"contains":"Centro"');
    expect(w({ cidade: "Campinas" })).toContain('"cidade":{"contains":"Campinas"');
    expect(w({ criadorId: "u1,u2" })).toContain('"criadoPorId":{"in":["u1","u2"]}');
    const colaborador = w({ colaboradorId: "t1" });
    expect(colaborador).toContain('"tecnicoId":{"in":["t1"]}');
    expect(colaborador).toContain("tecnicosEquipe");
    expect(w({ chamadoDe: "2026-12-01", chamadoAte: "2026-12-10" })).toContain("chamadoAbertoEm");
    expect(w({ prazoDe: "2026-12-01" })).toContain("prazoExecucao");
  });
  it("situação do prazo aceita várias escolhas; a desconhecida não conta", () => {
    expect(wherePrazo("atrasadas,hoje", AGORA)).toEqual({ OR: [wherePrazo("atrasadas", AGORA), wherePrazo("hoje", AGORA)] });
    expect(wherePrazo("nada,outra", AGORA)).toBeNull();
    expect(filtroAtendimento("estourado,vencendo,x")).toEqual(["vencendo", "estourado"]);
    expect(filtroAtendimento("")).toEqual([]);
  });
});

describe("Colunas da OS: última visita e tempos", () => {
  it("sem visita, sem situação e sem tempo", () => {
    expect(ultimaVisita([])).toBeNull();
    expect(temposDasVisitas([], AGORA)).toEqual({ tempoAtividadeMs: 0, tempoPausadoMs: 0 });
  });
  it("soma as visitas; a que está em andamento conta até agora; a cancelada e a que não começou não contam", () => {
    const d = (h: string) => new Date(`2026-12-23T${h}:00Z`);
    const v = (p: object) => ({ status: "AGENDADA", dataAgendada: null, iniciadaEm: null, concluidaEm: null, criadoEm: d("08:00"), pausas: [], ...p });
    const concluida = v({ status: "CONCLUIDA", iniciadaEm: d("09:00"), concluidaEm: d("11:00"), pausas: [{ inicio: d("09:30"), fim: d("10:00") }] });
    const r = temposDasVisitas([concluida, v({ status: "EM_ANDAMENTO", iniciadaEm: d("13:00") }), v({})], AGORA);
    expect(r.tempoPausadoMs).toBe(30 * 60_000);
    expect(r.tempoAtividadeMs).toBe(100 * 60_000); // 1h30 da concluída (sem a pausa) e 10 min da que está aberta
  });
});

describe("Atividades de um dia", () => {
  it("num dia só, a ordem é a do roteiro (da primeira para a última); a escolhida vale mais", () => {
    expect(diaDaLista({ hoje: "1" }, "2026-12-23")).toBe("2026-12-23");
    expect(diaDaLista({ de: "2026-12-20", ate: "2026-12-20" }, "x")).toBe("2026-12-20");
    expect(diaDaLista({ de: "2026-12-20", ate: "2026-12-21" }, "x")).toBeNull();
    expect(ordemAtividades({ hoje: "1" })).toEqual({ sort: "agendamento", dir: "asc" });
    expect(ordemAtividades({ hoje: "1", dir: "desc" }).dir).toBe("desc");
    expect(ordemAtividades({}).dir).toBe("desc");
  });
  it("descrição e tipo de OS (o da visita ou, sem ele, o da OS); a empresa continua no filtro", () => {
    const w = whereAtividades("e1", { descricao: "bomba", tipoOsId: "tp1" }, AGORA);
    expect(w.ordemServico).toMatchObject({ empresaId: "e1", descricao: { contains: "bomba", mode: "insensitive" } });
    expect(w.AND).toEqual([{ OR: [{ tipoOsId: "tp1" }, { tipoOsId: null, ordemServico: { tipoOsId: "tp1" } }] }]);
  });
  it("a hora do fim só aparece com hora marcada e duração", () => {
    const f = (d: string, m: string) => `${m}@${d.slice(11, 16)}`;
    expect(textoAgendamento("2026-12-23T11:00:00.000Z", false, f, 60)).toBe("dd/MM/yyyy HH:mm@11:00 até HH:mm@12:00");
    expect(textoAgendamento("2026-12-23T11:00:00.000Z", false, f)).toBe("dd/MM/yyyy HH:mm@11:00");
    expect(textoAgendamento("2026-12-23T11:00:00.000Z", true, f, 60)).not.toContain("até");
  });
});

describe("Filtros salvos: o que vem do banco é conferido", () => {
  it("formato estranho vira vazio; o antigo, só com favoritos, continua valendo", () => {
    expect(lerFiltrosFavoritos({ favoritos: ["a", "a"] })).toEqual({ favoritos: ["a"] });
    expect(lerFiltrosFavoritos({ favoritos: [], salvos: [{ nome: "Hoje", params: { hoje: "1" } }] })).toEqual({ favoritos: [], salvos: [{ nome: "Hoje", params: { hoje: "1" } }] });
    expect(lerFiltrosFavoritos({ favoritos: [], salvos: [{ nome: "", params: {} }] })).toEqual({ favoritos: [] });
  });
});
