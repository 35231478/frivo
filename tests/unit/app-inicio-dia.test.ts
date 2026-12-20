import { describe, expect, it } from "vitest";
import {
  contadorServicos, dataLongaBR, desdeQuando, gruposDoInicio, linhaParado, listaVelha, LISTA_VELHA_MS, proximoEquipamento, textoPausada,
  type SituacaoInicio,
} from "@/lib/tecnico/inicio-dia";
import { avisoDaConexao } from "@/components/tecnico/inicio-dia";

/** 19/12/2026 10:50 em Brasília (13:50 UTC) */
const AGORA = Date.UTC(2026, 11, 19, 13, 50);

describe("nova tela inicial: os grupos", () => {
  const grupos = (hoje: [string, SituacaoInicio][], antes: [string, SituacaoInicio][] = []) => {
    const sit = new Map([...hoje, ...antes]);
    const g = gruposDoInicio(hoje.map(([id]) => id), antes.map(([id]) => id), (id) => sit.get(id)!);
    return g;
  };

  it("o destaque é a OS de hoje em andamento, mesmo depois de outra por fazer", () => {
    const g = grupos([["a", "a-fazer"], ["b", "andamento"], ["c", "a-fazer"]]);
    expect(g.destaque).toBe("b");
    expect(g.destaqueEmAndamento).toBe(true);
    expect(g.depois).toEqual(["a", "c"]);
  });

  it("sem nenhuma em andamento, o destaque é a próxima do dia (a primeira por fazer)", () => {
    const g = grupos([["a", "encerrada"], ["b", "a-fazer"], ["c", "a-fazer"]]);
    expect(g.destaque).toBe("b");
    expect(g.destaqueEmAndamento).toBe(false);
    expect(g.depois).toEqual(["c"]);
    expect(g.encerradas).toEqual(["a"]);
  });

  it("Parado: as pausadas de hoje e as de dias anteriores (a de outro dia nunca vira o destaque)", () => {
    const g = grupos([["hoje-p", "pausada"], ["hoje", "a-fazer"]], [["antes-p", "pausada"], ["antes-a", "andamento"], ["antes-c", "encerrada"]]);
    expect(g.destaque).toBe("hoje");
    expect(g.parados).toEqual(["hoje-p", "antes-p", "antes-a"]);
    expect(g.encerradas).toEqual(["antes-c"]);
  });

  it("só pausadas: nenhum destaque, tudo em Parado", () => {
    const g = grupos([["a", "pausada"]]);
    expect(g.destaque).toBeNull();
    expect(g.parados).toEqual(["a"]);
    expect(g.depois).toEqual([]);
  });

  it("dia vazio", () => {
    expect(grupos([])).toEqual({ destaque: null, destaqueEmAndamento: false, parados: [], depois: [], encerradas: [] });
  });

  it("duas de hoje em andamento (OS simultâneas): a segunda fica em Depois", () => {
    const g = grupos([["a", "andamento"], ["b", "andamento"]]);
    expect(g.destaque).toBe("a");
    expect(g.depois).toEqual(["b"]);
  });
});

describe("nova tela inicial: textos", () => {
  it("o contador à direita do Hoje", () => {
    expect(contadorServicos(0, 0)).toBeNull();
    expect(contadorServicos(1, 0)).toBe("1 serviço");
    expect(contadorServicos(5, 0)).toBe("5 serviços");
    expect(contadorServicos(5, 2)).toBe("2 de 5 feitos");
    expect(contadorServicos(1, 1)).toBe("1 serviço feito");
    expect(contadorServicos(3, 3)).toBe("3 serviços feitos");
  });

  it("a data pequena no relógio de Brasília", () => {
    expect(dataLongaBR(AGORA)).toBe("Sábado, 19 de dezembro");
    // 02:00 UTC do dia 20 ainda é dia 19 em Brasília
    expect(dataLongaBR(Date.UTC(2026, 11, 20, 2, 0))).toBe("Sábado, 19 de dezembro");
  });

  it("desde quando: a hora no mesmo dia, a data em outro", () => {
    expect(desdeQuando("2026-12-19T12:05:00Z", AGORA)).toBe("desde 09:05");
    expect(desdeQuando("2026-12-06T15:00:00Z", AGORA)).toBe("desde 06/12");
    expect(desdeQuando(null, AGORA)).toBeNull();
    expect(desdeQuando("lixo", AGORA)).toBeNull();
  });

  it("o motivo da pausa dentro da frase", () => {
    expect(textoPausada("Chuva")).toBe("Pausada por chuva");
    expect(textoPausada("Chuva/condição do local")).toBe("Pausada por chuva/condição do local");
    expect(textoPausada("Aguardando aprovação do cliente")).toBe("Pausada, aguardando aprovação do cliente");
    expect(textoPausada("ART pendente.")).toBe("Pausada por ART pendente");
    expect(textoPausada("")).toBe("Pausada");
  });

  it("a linha do cartão em Parado: sem prazo nem Atrasada", () => {
    expect(linhaParado({ pausa: { motivo: "Chuva", inicio: "2026-12-06T15:00:00Z" } }, true, AGORA)).toEqual({ texto: "Pausada por chuva · desde 06/12", pausada: true });
    expect(linhaParado({ iniciadaEm: "2026-12-06T11:00:00Z" }, false, AGORA)).toEqual({ texto: "Em andamento · desde 06/12", pausada: false });
    expect(linhaParado({ dia: "2026-12-06" }, false, AGORA)).toEqual({ texto: "Começou em 06/12", pausada: false });
    expect(linhaParado({}, false, AGORA).texto).not.toMatch(/Atrasad/);
  });

  it("o próximo equipamento é o primeiro ainda não resolvido", () => {
    expect(proximoEquipamento([{ id: "1", resolvido: true }, { id: "2", resolvido: false }, { id: "3" }])?.id).toBe("2");
    expect(proximoEquipamento([{ id: "1", resolvido: true }])).toBeNull();
    expect(proximoEquipamento(undefined)).toBeNull();
  });

  it("a lista fica velha depois de 1 h", () => {
    expect(listaVelha(AGORA - LISTA_VELHA_MS + 1000, AGORA)).toBe(false);
    expect(listaVelha(AGORA - LISTA_VELHA_MS - 1000, AGORA)).toBe(true);
    expect(listaVelha(null, AGORA)).toBe(false);
  });
});

describe("nova tela inicial: o aviso de conexão só quando importa", () => {
  const ok = { situacao: "sincronizado" as const, pendentes: 0, erros: 0, recusaEnvio: null };
  const lista = { baixadoEm: AGORA - 5 * 60_000, doAparelho: false, dados: {} };

  it("com sinal e a lista nova: nada (o Atualizado às saiu)", () => {
    expect(avisoDaConexao(ok, lista, AGORA)).toBeNull();
    expect(avisoDaConexao({ ...ok, situacao: "sincronizando", pendentes: 2 }, lista, AGORA)).toBeNull();
    expect(avisoDaConexao({ ...ok, situacao: "pendente", pendentes: 2 }, lista, AGORA)).toBeNull();
  });

  it("sem internet: diz a hora da lista guardada e o que está no celular", () => {
    const a = avisoDaConexao({ ...ok, situacao: "offline", pendentes: 3 }, { ...lista, doAparelho: true }, AGORA);
    expect(a?.causa).toBe("sem-internet");
    expect(a?.texto).toBe("Sem internet. Lista guardada às 10:45. 3 gravações no celular, sobe quando voltar.");
    expect(a?.acao).toBeNull();
  });

  it("gravação que não subiu leva à Sincronização", () => {
    const a = avisoDaConexao({ ...ok, situacao: "erro", erros: 1 }, lista, AGORA);
    expect(a).toMatchObject({ causa: "nao-enviada", acao: "sincronizacao" });
  });

  it("o servidor não respondeu: a lista do aparelho, com Atualizar", () => {
    expect(avisoDaConexao(ok, { ...lista, doAparelho: true }, AGORA)).toMatchObject({ causa: "nao-atualizou", acao: "tentar", texto: "Não foi possível atualizar. Lista das 10:45." });
  });

  it("a lista velha (mais de 1 h), com Atualizar", () => {
    expect(avisoDaConexao(ok, { ...lista, baixadoEm: AGORA - 2 * LISTA_VELHA_MS }, AGORA)).toMatchObject({ causa: "lista-velha", acao: "tentar" });
  });
});

describe("para onde o técnico vai: o local do cartão (pedido de 20/12)", () => {
  it("a cidade do cartão: a do servidor; nas listas antigas, a do fim do endereço", async () => {
    const { cidadeDoCartao } = await import("@/lib/tecnico/inicio-dia");
    expect(cidadeDoCartao({ cidade: "Goiânia", endereco: "" })).toBe("Goiânia");
    expect(cidadeDoCartao({ endereco: "Rua 10, 200 — Centro, Goiânia/GO" })).toBe("Goiânia");
    expect(cidadeDoCartao({ endereco: "Rua 10, 200 — Rio Verde" })).toBe("Rio Verde");
    expect(cidadeDoCartao({ endereco: "Rua 10, 200" })).toBeNull();
    expect(cidadeDoCartao({ cidade: null, endereco: "" })).toBeNull();
  });

  it("unidade só com o nome da cidade: o local é o cliente, com a cidade ao lado", async () => {
    const { localDoInicio } = await import("@/lib/tecnico/inicio-dia");
    expect(localDoInicio({ unidade: "Goiânia", cliente: "Escola Estadual Centro", endereco: "Rua 1 — Centro, Goiânia/GO", cidade: "Goiânia" }, true))
      .toEqual({ lugar: "Escola Estadual Centro", cidade: "Goiânia" });
    // sem acento e caixa diferente ainda é a cidade; e a cidade sai do endereço nas listas antigas
    expect(localDoInicio({ unidade: "GOIANIA", cliente: "Indústria Alfa", endereco: "Av. 2 — Setor Sul, Goiânia/GO" }, true))
      .toEqual({ lugar: "Indústria Alfa", cidade: "Goiânia" });
  });

  it("unidade com nome próprio: o local é a unidade (o órgão contratante não aparece)", async () => {
    const { localDoInicio } = await import("@/lib/tecnico/inicio-dia");
    expect(localDoInicio({ unidade: "Escola Estadual Centro", cliente: "Secretaria de Educação", endereco: "", cidade: "Goiânia" }, true))
      .toEqual({ lugar: "Escola Estadual Centro", cidade: "Goiânia" });
  });

  it("sem unidade: o cliente; sem nada, o endereço; a cidade igual ao local não repete", async () => {
    const { localDoInicio } = await import("@/lib/tecnico/inicio-dia");
    expect(localDoInicio({ unidade: null, cliente: "Clínica Vida", endereco: "", cidade: null }, true)).toEqual({ lugar: "Clínica Vida", cidade: null });
    expect(localDoInicio({ unidade: null, cliente: "", endereco: "Rua 3 — Centro, Anápolis/GO" }, true)).toEqual({ lugar: "Rua 3, Centro, Anápolis/GO", cidade: "Anápolis" });
    expect(localDoInicio({ unidade: "Anápolis", cliente: "", endereco: "", cidade: "Anápolis" }, true)).toEqual({ lugar: "Anápolis", cidade: null });
  });

  it("'Exibir dados do cliente' desligado: nem local nem cidade", async () => {
    const { localDoInicio } = await import("@/lib/tecnico/inicio-dia");
    expect(localDoInicio({ unidade: "Escola", cliente: "Sec", endereco: "x", cidade: "Goiânia" }, false)).toEqual({ lugar: null, cidade: null });
  });
});
