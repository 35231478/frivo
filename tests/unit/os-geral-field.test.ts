import { describe, expect, it } from "vitest";
import {
  agendamentoDoCartao, duracaoRealMs, enderecoPorExtenso, filtrarPorSituacao, iniciais, linkDoMapa, observacaoDoCartao,
  resumoProvisorio, textoDuracao, textoDuracaoEstimada, tipoDaOs, tituloAtividades,
} from "@/lib/os/ficha/geral-field";

describe("Geral igual ao Field (parte 1): o cartão da atividade", () => {
  it("a duração real desconta as pausas e conta a aberta até agora", () => {
    const a = {
      status: "CONCLUIDA", iniciadaEm: "2026-12-03T08:00:00Z", concluidaEm: "2026-12-03T15:30:00Z",
      pausas: [{ inicio: "2026-12-03T12:00:00Z", fim: "2026-12-03T12:25:29Z" }],
    };
    expect(textoDuracao(duracaoRealMs(a, new Date("2026-12-04T00:00:00Z"))!)).toBe("7h 4m 31s");
    const andando = { status: "EM_ANDAMENTO", iniciadaEm: "2026-12-03T08:00:00Z", pausas: [{ inicio: "2026-12-03T08:01:00Z", fim: null }] };
    expect(duracaoRealMs(andando, new Date("2026-12-03T08:10:00Z"))).toBe(60_000);
    expect(duracaoRealMs({ status: "AGENDADA" }, new Date())).toBeNull();
  });

  it("os textos do cartão", () => {
    expect(textoDuracao(271_000)).toBe("4m 31s");
    expect(textoDuracao(31_000)).toBe("31s");
    expect(textoDuracaoEstimada(180)).toBe("180 minutos");
    expect(textoDuracaoEstimada(null)).toBeNull();
    expect(observacaoDoCartao("\n Levar a escada.\nE a chave.")).toEqual({ texto: "Levar a escada.", vazia: false });
    expect(observacaoDoCartao("")).toEqual({ texto: "Não atribuído", vazia: true });
    expect(agendamentoDoCartao("03/12/2026 às 08:30")).toBe("03/12/2026 08:30");
    expect(tituloAtividades(2, 20)).toBe("Atividades (2/20)");
    expect(iniciais("Maria da Silva")).toBe("MS");
    expect(iniciais("")).toBe("?");
  });

  it("o filtro por situação", () => {
    const l = [{ status: "AGENDADA" }, { status: "CONCLUIDA" }, { status: "AGENDADA" }];
    expect(filtrarPorSituacao(l, "")).toHaveLength(3);
    expect(filtrarPorSituacao(l, "AGENDADA")).toHaveLength(2);
    expect(filtrarPorSituacao(l, "CANCELADA")).toHaveLength(0);
  });
});

describe("Geral igual ao Field (parte 1): Dados do cliente e Dados da OS", () => {
  it("o endereço por extenso e o mapa", () => {
    const e = { logradouro: "Rua 4", numero: "515", bairro: "Centro", cidade: "Goiânia", estado: "GO", cep: "74000-000" };
    expect(enderecoPorExtenso(e)).toBe("Rua 4, 515 - Centro, Goiânia - GO, 74000-000");
    expect(enderecoPorExtenso({})).toBeNull();
    expect(linkDoMapa({ ...e, latitude: -16.6, longitude: -49.2 })).toContain("query=-16.6,-49.2");
    expect(linkDoMapa(e)).toContain(encodeURIComponent("Rua 4, 515"));
    expect(linkDoMapa({})).toBeNull();
  });

  it("o tipo de OS vem das atividades vivas, com os minutos somados", () => {
    const t = { id: "t1", nome: "Preventiva" };
    expect(tipoDaOs([{ status: "AGENDADA", duracaoMin: 60, tipoOs: t }, { status: "CONCLUIDA", duracaoMin: 30, tipoOs: t },
      { status: "CANCELADA", duracaoMin: 90, tipoOs: { id: "t2", nome: "Corretiva" } }])).toEqual({ nome: "Preventiva", minutos: 90 });
    expect(tipoDaOs([{ status: "AGENDADA", tipoOs: null }])).toBeNull();
  });

  it("o resumo provisório junta a descrição e as conclusões", () => {
    expect(resumoProvisorio({ descricao: "Ar pingando.", atividades: [{ status: "CONCLUIDA", relatorioConclusao: "Dreno limpo." }, { status: "AGENDADA", relatorioConclusao: "x" }] }))
      .toBe("Ar pingando.\n\nDreno limpo.");
    expect(resumoProvisorio({ descricao: " " })).toBeNull();
  });
});
