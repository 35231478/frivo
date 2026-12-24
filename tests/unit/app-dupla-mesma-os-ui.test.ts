// @vitest-environment happy-dom
/**
 * 23/12, primeira vez no app com DOIS TÉCNICOS na mesma OS (45 equipamentos): com a OS aberta e sinal, o que o colega
 * fazia não aparecia, e o "Próximo equipamento" mandava os dois para a mesma sala.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MotorSync } from "@/lib/tecnico/offline/motor";
import { estadoDaAtividade, proximoEquipamento } from "@/lib/tecnico/offline/estado";
import type { RetratoAtividade } from "@/lib/tecnico/offline/tipos";

const vazio = { semResposta: [], semFoto: [], semObservacao: [], formulario: null };
const equip = (n: number, colegas: string[] = [], extra: Record<string, unknown> = {}) => ({
  vinculoId: `v${n}`, feito: false, observacao: null, itens: [], respostas: {}, fotos: [], formulario: null, faltas: vazio, completo: false,
  equipamento: { id: `s${n}`, titulo: `Sala ${n}`, descricao: "Split", fabricante: "", tag: null, numeroSerie: null, local: `Sala ${n}`, unidade: null, ativo: true, tipo: null, ambiente: `Sala ${n}`, setor: "Bloco A" },
  desvinculo: { emCampo: false, porMim: false, colegas }, ...extra,
});
const DUPLA = [{ id: "tA", nome: "Ana Fictícia" }, { id: "tB", nome: "Bruno Fictício" }];
const retrato = (o: { marca?: string; equipamentos?: any[]; pessoas?: typeof DUPLA } = {}) => ({
  cartao: { atividadeId: "aA", osId: "osA", osNumero: "OS-0001" },
  execucao: {
    atividade: { id: "aA", titulo: "Preventiva", status: "EM_ANDAMENTO", tipoOs: null }, os: { id: "osA", numero: "OS-0001", status: "EM_EXECUCAO", clienteId: "c1", unidadeId: "un1" },
    bloqueada: false, equipamentos: o.equipamentos ?? [equip(1), equip(2)], adicionais: [], fotosServico: [],
    conclusao: { ok: false, semEquipamento: true, dispensa: null, pendencias: [], atendidos: 0, naoAtendidos: 2, mensagem: null },
  },
  equipamentosUnidade: [], checklistsPorTipo: {}, geradoEm: new Date().toISOString(), marca: o.marca,
  presentes: { perguntar: false, informado: true, informadoEm: null, informadoPor: null, eu: "tA", pessoas: (o.pessoas ?? DUPLA).map((p) => ({ ...p, responsavel: p.id === "tA", presente: true, horas: null })) },
}) as unknown as RetratoAtividade;

describe("o Próximo em dupla", () => {
  const proximo = (r: RetratoAtividade, atual: string | null = null) => proximoEquipamento(estadoDaAtividade(r, []), atual);
  it("pula a sala que o colega já começou; só ela por fazer, ela mesma", () => {
    expect(proximo(retrato({ equipamentos: [equip(1, ["Bruno"]), equip(2)] }))).toBe("s2");
    expect(proximo(retrato({ equipamentos: [equip(1), equip(2, ["Bruno"]), equip(3)] }), "s1")).toBe("s3");
    expect(proximo(retrato({ equipamentos: [equip(1, ["Bruno"])] }))).toBe("s1");
  });
  it("quem começou e saiu da equipe (OS trocada de técnico) não conta: o que ficou pela metade é de quem atende", () => {
    const r = retrato({ equipamentos: [equip(1, ["Carlos"]), equip(2)] });
    expect(proximo(r)).toBe("s1");
    expect(estadoDaAtividade(r, []).equipamentos.map((e) => e.comColega)).toEqual([null, null]);
  });
});

describe("a OS aberta em dupla confere sozinha o que o colega fez", () => {
  let banco: BancoTecnico; let motor: MotorSync; let root: Root | null = null; let caixa: HTMLDivElement;
  let atual: RetratoAtividade; let pedidos: string[]; let online: boolean; let recusa: { status: number; corpo: unknown } | null; let noSync: { status: number; erro: string } | null = null;
  const espera = async (n = 8) => { for (let i = 0; i < n; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
  beforeEach(async () => {
    (globalThis as any).indexedDB = new IDBFactory();
    banco = await BancoTecnico.abrir("uT");
    pedidos = []; online = true; recusa = null; noSync = null; atual = retrato({ marca: "m1" });
    const json = (c: unknown) => new Response(JSON.stringify(c), { status: 200, headers: { "content-type": "application/json" } });
    motor = new MotorSync(banco, { online: () => online, fetch: (async (url: string, init?: RequestInit) => {
      if (url.startsWith("/api/tecnico/atividades/")) { pedidos.push(url.endsWith("?marca=1") ? "marca" : "os"); if (recusa) return new Response(JSON.stringify(recusa.corpo), { status: recusa.status }); return json(url.endsWith("?marca=1") ? { marca: atual.marca } : atual); }
      if (url === "/api/tecnico/sync" && noSync) { const ops = (JSON.parse(String(init?.body)) as { operacoes: { id: string }[] }).operacoes; return json({ resultados: ops.map((o) => ({ id: o.id, ok: false, ...noSync })) }); }
      return new Response("{}", { status: 404 });
    }) as unknown as typeof fetch });
  });
  afterEach(() => { if (root) act(() => root!.unmount()); root = null; caixa?.remove(); motor.parar(); vi.restoreAllMocks(); });

  it("a marca igual não baixa nada; diferente, baixa a OS; sem sinal ou retrato antigo, nem pergunta", async () => {
    await motor.baixarRetrato("aA");
    await motor.conferirRetrato("aA");
    expect(pedidos).toEqual(["os", "marca"]);
    atual = retrato({ marca: "m2", equipamentos: [equip(1, ["Bruno"]), equip(2)] });
    await motor.conferirRetrato("aA");
    expect(pedidos).toEqual(["os", "marca", "marca", "os"]);
    expect((await banco.retrato("aA"))!.retrato.marca).toBe("m2");
    online = false; await motor.conferirRetrato("aA");
    online = true; atual = retrato(); await motor.baixarRetrato("aA"); await motor.conferirRetrato("aA");
    expect(pedidos).toEqual(["os", "marca", "marca", "os", "os"]);
  });

  /** Monta a OS aberta e devolve os relógios de conferência que ela ligou */
  async function abrir() {
    const { ProvedorTecnico, useAtividade, CONFERIR_DUPLA_MS } = await import("@/components/tecnico/contexto");
    const relogios: (() => void)[] = [];
    const real = window.setInterval.bind(window);
    vi.spyOn(window, "setInterval").mockImplementation(((f: () => void, ms: number) => { if (ms !== CONFERIR_DUPLA_MS) return real(f, ms); relogios.push(f); return 0; }) as any);
    function Sonda() { const { tela } = useAtividade("aA"); return createElement("span", { "data-proximo": tela ? proximoEquipamento(tela, null) ?? "" : "" }); }
    caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    await act(async () => { root!.render(createElement(ProvedorTecnico, { usuario: { id: "uT", nome: "Ana", email: "a@ficticio.test", empresaNome: "Clima", podeGravar: true }, motorPronto: motor, children: createElement(Sonda) } as any)); });
    await espera();
    return { relogios, proximo: () => caixa.querySelector("[data-proximo]")!.getAttribute("data-proximo") };
  }

  it("o colega começa a Sala 1: a tela parada passa a apontar a Sala 2", async () => {
    const { relogios, proximo } = await abrir();
    expect(proximo()).toBe("s1");
    expect(relogios.length).toBeGreaterThan(0);
    atual = retrato({ marca: "m2", equipamentos: [equip(1, ["Bruno"]), equip(2)] });
    await act(async () => { relogios.at(-1)!(); });
    await espera();
    expect(proximo()).toBe("s2");
  });

  it("sozinho na OS, a consulta de 20 s não liga (só a de 60 s, para o que o escritório muda)", async () => {
    atual = retrato({ marca: "m1", pessoas: [DUPLA[0]] });
    const { relogios } = await abrir();
    expect(relogios).toEqual([]);
  });

  it("a OS passa para outro técnico com ela aberta: a tela fica sabendo na consulta seguinte; de volta, desfaz", async () => {
    await motor.baixarRetrato("aA");
    recusa = { status: 403, corpo: { erro: "Sem permissão para esta ação. Fale com o administrador." } };
    await motor.conferirRetrato("aA");
    expect(motor.passaramParaOutro.size).toBe(0); // 403 de permissão não é a OS trocada
    recusa = { status: 403, corpo: { erro: "Esta atividade não está atribuída a este colaborador. Fale com o escritório.", foraDoEscopo: true } };
    const antes = motor.atual.versao;
    await motor.conferirRetrato("aA");
    expect([...motor.passaramParaOutro]).toEqual(["aA"]);
    expect(motor.atual.versao).toBeGreaterThan(antes);
    expect((await banco.retrato("aA"))?.retrato).toBeTruthy(); // a cópia fica: o que foi gravado ainda se vê
    recusa = null;
    await motor.baixarRetrato("aA");
    expect(motor.passaramParaOutro.size).toBe(0);
  });

  it("tocou antes de a tela saber da troca: a recusa vira a faixa na hora; o 'A caminho' sai da fila, o 'Cheguei' fica à vista", async () => {
    await motor.baixarRetrato("aA");
    recusa = { status: 403, corpo: { foraDoEscopo: true } };
    noSync = { status: 423, erro: "OS com outro técnico: o aviso ao cliente não entra mais." };
    await motor.registrar([{ tipo: "avisoCliente", atividadeId: "aA", dados: { evento: "A_CAMINHO" } }] as any);
    await motor.sincronizar(); await espera();
    expect([...motor.passaramParaOutro]).toEqual(["aA"]);
    expect(await banco.fila()).toEqual([]);
    await motor.registrar([{ tipo: "avisoCliente", atividadeId: "aA", dados: { evento: "CHEGOU" } }] as any);
    await motor.sincronizar(); await espera();
    expect((await banco.fila()).map((o) => o.estado)).toEqual(["erro"]);
  });

  it("passada: nenhum botão de ação e a faixa diz com quem está; vem antes de qualquer outra faixa", async () => {
    const { acaoPrincipalDaOs, faixaDaOs, MSG_PASSOU_PARA_OUTRO } = await import("@/lib/tecnico/acao-os");
    const base = { previa: true, aguardandoPedido: false, naoConcluida: false, pausada: false, esquecida: false, encerrada: false, aEnviar: 0, recusadas: 1 };
    expect(faixaDaOs({ ...base, passou: true })).toBe("passou");
    expect(faixaDaOs(base)).toBe("recusada");
    expect(acaoPrincipalDaOs({ ...base, encerrada: true, aCaminho: false, avisarCliente: true, aConferir: 0, proximoEquipamento: null, podeConcluir: false } as any)).toEqual({ tipo: "nenhuma" });
    expect(MSG_PASSOU_PARA_OUTRO).toBe("OS com outro técnico. O que já foi gravado aqui está guardado.");
  });
});
