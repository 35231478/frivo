import { describe, expect, it } from "vitest";
import {
  atravessouMeiaNoite, contadorServicos, dataLongaBR, desdeQuando, gruposDoInicio, linhaParado, listaVelha, LISTA_VELHA_MS, proximoEquipamento, textoPausada,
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

  it("virada do dia: a que atravessou a meia-noite segue como a OS de agora; a pausada e a esquecida há dias ficam em Parado", () => {
    const sit = new Map<string, SituacaoInicio>([["hoje", "a-fazer"], ["ontem", "andamento"], ["chegou", "a-fazer"], ["pausada", "pausada"], ["esquecida", "andamento"]]);
    const g = (hoje: string[], antes: string[]) => gruposDoInicio(hoje, antes, (id) => sit.get(id)!, (id) => id !== "esquecida");
    expect(g(["hoje"], ["esquecida", "pausada", "ontem"])).toMatchObject({ destaque: "ontem", destaqueEmAndamento: true, parados: ["esquecida", "pausada"], depois: ["hoje"] });
    // chegou e ainda não iniciou: segue em destaque ("No local"), sem dizer que está em andamento
    expect(g(["hoje"], ["chegou"])).toMatchObject({ destaque: "chegou", destaqueEmAndamento: false, parados: [], depois: ["hoje"] });
    expect(g(["hoje"], ["pausada", "esquecida"])).toMatchObject({ destaque: "hoje", parados: ["pausada", "esquecida"] });
  });

  it("atravessou a meia-noite: começou ontem ou hoje em Brasília (virada do dia, do mês e do ano)", () => {
    for (const [ontem, hoje] of [["2026-12-22", "2026-12-23"], ["2027-02-28", "2027-03-01"], ["2026-12-31", "2027-01-01"]]) {
      const agora = Date.parse(`${hoje}T00:02:00-03:00`);
      expect(atravessouMeiaNoite(new Date(`${ontem}T23:58:00-03:00`).toISOString(), agora)).toBe(true);
      expect(atravessouMeiaNoite(new Date(Date.parse(`${ontem}T00:00:00-03:00`) - 1).toISOString(), agora)).toBe(false);
    }
    expect(atravessouMeiaNoite(null)).toBe(false);
  });

  it("só pausadas: nenhum destaque, tudo em Parado", () => {
    const g = grupos([["a", "pausada"]]);
    expect(g.destaque).toBeNull();
    expect(g.parados).toEqual(["a"]);
    expect(g.depois).toEqual([]);
  });

  it("dia vazio", () => {
    expect(grupos([])).toEqual({ destaque: null, destaqueEmAndamento: false, parados: [], completar: [], depois: [], encerradas: [] });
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
    expect(textoPausada("Reabertura da OS", "Voltou a pingar água.")).toBe("OS reaberta: voltou a pingar água");
    expect(textoPausada("Reabertura da OS")).toBe("Pausada por reabertura da OS");
    expect(textoPausada("Chuva/condição do local")).toBe("Pausada por chuva/condição do local");
    expect(textoPausada("Aguardando aprovação do cliente")).toBe("Pausada, aguardando aprovação do cliente");
    expect(textoPausada("ART pendente.")).toBe("Pausada por ART pendente");
    expect(textoPausada("Retirado para a oficina")).toBe("Pausada: retirado para a oficina");
    expect(textoPausada("")).toBe("Pausada");
    // 23/12: "Pausada por outro" se lia como outra pessoa
    expect(textoPausada("Outro")).toBe("Pausada por outro motivo");
    // 24/12 (limpeza na oficina): o motivo "Outro" mostra o que o técnico escreveu; os da lista seguem pelo nome
    expect(textoPausada("Outro", "Aparelho retirado para limpeza na oficina.")).toBe("Pausada: aparelho retirado para limpeza na oficina");
    expect(textoPausada("Chuva", "telhado molhado")).toBe("Pausada por chuva");
  });

  it("a linha do cartão em Parado: sem prazo nem Atrasada", () => {
    expect(linhaParado({ pausa: { motivo: "Chuva", inicio: "2026-12-06T15:00:00Z" } }, true, AGORA)).toEqual({ texto: "Pausada por chuva · desde 06/12", pausada: true });
    expect(linhaParado({ pausa: { motivo: "Outro", inicio: "2026-12-06T15:00:00Z", observacao: "Aparelho na oficina" } }, true, AGORA).texto).toBe("Pausada: aparelho na oficina · desde 06/12");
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

describe("para onde o técnico vai: cliente, unidade quando ajuda, cidade (print real de 20/12)", () => {
  it("a cidade do cartão: a do servidor; nas listas antigas, a do fim do endereço", async () => {
    const { cidadeDoCartao } = await import("@/lib/tecnico/inicio-dia");
    expect(cidadeDoCartao({ cidade: "Goiânia", endereco: "" })).toBe("Goiânia");
    expect(cidadeDoCartao({ endereco: "Rua 10, 200 — Centro, Goiânia/GO" })).toBe("Goiânia");
    expect(cidadeDoCartao({ endereco: "Rua 10, 200 — Rio Verde" })).toBe("Rio Verde");
    expect(cidadeDoCartao({ endereco: "Rua 10, 200" })).toBeNull();
    expect(cidadeDoCartao({ cidade: null, endereco: "" })).toBeNull();
  });

  it("nomes genéricos de unidade", async () => {
    const { unidadeGenerica } = await import("@/lib/tecnico/inicio-dia");
    for (const n of ["Principal", "MATRIZ", "Sede", "Unidade 1", "Unidade nº 2", "Filial 3", "Unidade Principal", "Sede principal", "Única", "", null, "1"])
      expect(unidadeGenerica(n), String(n)).toBe(true);
    for (const n of ["Colégio Estadual João Carneiro dos Santos", "Bloco Administrativo", "Hospital Norte", "Escola Estadual Centro"])
      expect(unidadeGenerica(n), n).toBe(false);
  });

  it("OS-4480 (cliente com uma unidade 'Principal'): Crm · Goiânia, sem a unidade", async () => {
    const { localDoInicio, localNumaLinha } = await import("@/lib/tecnico/inicio-dia");
    const l = localDoInicio({ unidade: "Principal", cliente: "Crm", endereco: "Rua 1 — Centro, Goiânia/GO", cidade: "Goiânia", variasUnidades: false }, true);
    expect(l).toEqual({ cliente: "Crm", unidade: null, cidade: "Goiânia" });
    expect(localNumaLinha(l, 32)).toBe(true);
    // lista antiga, sem `variasUnidades`: o genérico também fica de fora
    expect(localDoInicio({ unidade: "Principal", cliente: "Crm", endereco: "Rua 1 — Centro, Goiânia/GO" }, true)).toEqual({ cliente: "Crm", unidade: null, cidade: "Goiânia" });
  });

  it("unidade com nome próprio: cliente · unidade · cidade; longo vai em duas linhas", async () => {
    const { localDoInicio, localNumaLinha } = await import("@/lib/tecnico/inicio-dia");
    const l = localDoInicio({ unidade: "Colégio Estadual João Carneiro dos Santos", cliente: "Conselho Regional de Educação", endereco: "", cidade: "Aparecida de Goiânia" }, true);
    expect(l).toEqual({ cliente: "Conselho Regional de Educação", unidade: "Colégio Estadual João Carneiro dos Santos", cidade: "Aparecida de Goiânia" });
    expect(localNumaLinha(l, 32)).toBe(false);
  });

  it("cliente com várias unidades: a unidade entra mesmo com nome genérico", async () => {
    const { localDoInicio } = await import("@/lib/tecnico/inicio-dia");
    expect(localDoInicio({ unidade: "Matriz", cliente: "Rede Bom Preço", endereco: "", cidade: "Anápolis", variasUnidades: true }, true))
      .toEqual({ cliente: "Rede Bom Preço", unidade: "Matriz", cidade: "Anápolis" });
  });

  it("a unidade que só repete a cidade ou o cliente não entra; a cidade igual ao cliente não repete", async () => {
    const { localDoInicio } = await import("@/lib/tecnico/inicio-dia");
    expect(localDoInicio({ unidade: "Goiânia", cliente: "Escola Estadual Centro", endereco: "", cidade: "Goiânia", variasUnidades: true }, true))
      .toEqual({ cliente: "Escola Estadual Centro", unidade: null, cidade: "Goiânia" });
    expect(localDoInicio({ unidade: "Clínica Vida", cliente: "CLINICA VIDA", endereco: "", cidade: null }, true)).toEqual({ cliente: "CLINICA VIDA", unidade: null, cidade: null });
    expect(localDoInicio({ unidade: null, cliente: "Anápolis", endereco: "", cidade: "Anápolis" }, true)).toEqual({ cliente: "Anápolis", unidade: null, cidade: null });
  });

  it("sem cliente: a unidade ou o endereço no lugar; privacidade: nada", async () => {
    const { localDoInicio } = await import("@/lib/tecnico/inicio-dia");
    expect(localDoInicio({ unidade: null, cliente: "", endereco: "Rua 3 — Centro, Anápolis/GO" }, true)).toEqual({ cliente: "Rua 3, Centro, Anápolis/GO", unidade: null, cidade: "Anápolis" });
    expect(localDoInicio({ unidade: "Escola", cliente: "Sec", endereco: "x", cidade: "Goiânia" }, false)).toEqual({ cliente: null, unidade: null, cidade: null });
  });
});
