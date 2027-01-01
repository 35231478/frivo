// @vitest-environment happy-dom
/**
 * QA rodada 3 (35231478/frivo#506, docs/varredura/qa.md), a parte do app:
 *  - QA-41: a "Próxima parada" e o resumo do Meu dia leem a cópia da OS guardada depois da lista (a concluída que já
 *    subiu sai da próxima sem tocar em Atualizar);
 *  - QA-42: o início no aparelho segue o servidor: o "Cheguei" também começa a atividade (21:41, não 21:44);
 *  - QA-43: sem espaço para o tipo, a barra mostra só o nº da OS (sem " · OS-1274"); a OS sem título não deixa ponto;
 *  - QA-48: o total do "N de M" do primeiro acesso não se perde quando uma marcação parte de uma cópia antiga.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { CHAVE_PRIMEIRO_ACESSO, type PrimeiroAcessoServidor } from "@/lib/tecnico/primeiro-acesso";
import { proximaParada } from "@/lib/tecnico/conclusao-os";
import { horariosDaConclusao } from "@/lib/tecnico/conclusao-os";
import type { CartaoTela, OperacaoFila } from "@/lib/tecnico/offline/tipos";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: vi.fn(async () => {}), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));

const cartao = (atividadeId: string, status: string) => ({ atividadeId, status, avisos: [] }) as unknown as CartaoTela;
const op = (o: Partial<OperacaoFila> & { tipo: string; atividadeId: string }, seq: number) =>
  ({ seq, criadoEm: "2027-01-04T21:00:00.000Z", estado: "pendente", tentativas: 0, ...o }) as unknown as OperacaoFila;

describe("QA-41 — a concluída que já subiu sai da próxima parada", () => {
  const listaEm = 1_000;
  const dia = [cartao("a1", "EM_ANDAMENTO"), cartao("a2", "AGENDADA")];
  // a1 foi concluída aqui sem sinal e já subiu: saiu da fila; a cópia da OS guardada depois da lista diz CONCLUIDA
  const guardados = new Map([["a1", { status: "CONCLUIDA", salvoEm: listaEm + 60_000 }]]);

  it("o resumo do Meu dia lê a cópia guardada: a próxima é a2 e a1 conta como concluída", async () => {
    const { resumoDoDia } = await import("@/components/tecnico/meu-dia");
    expect(resumoDoDia(dia, [], [], { guardados, listaEm })).toMatchObject({ concluidas: 1, proxima: "a2" });
    // sem a cópia (antes): a próxima continuava na a1 até "Atualizar"
    expect(resumoDoDia(dia, []).proxima).toBe("a1");
  });

  it("a cópia guardada ANTES da lista não vale (a lista é mais nova)", async () => {
    const { resumoDoDia } = await import("@/components/tecnico/meu-dia");
    const velha = new Map([["a1", { status: "CONCLUIDA", salvoEm: listaEm - 1 }]]);
    expect(resumoDoDia(dia, [], [], { guardados: velha, listaEm }).proxima).toBe("a1");
  });

  it("a Próxima parada (depois de concluir a a2) usa a mesma leitura: a a1 concluída não volta", async () => {
    const { situacaoNoInicio } = await import("@/components/tecnico/inicio-dia");
    const tres = [...dia, cartao("a3", "AGENDADA")];
    const lista = { atividades: tres, anteriores: [] };
    expect(proximaParada(lista, "a2", (q) => situacaoNoInicio(q, [], { guardado: guardados.get(q.atividadeId), listaEm }))?.atividadeId).toBe("a3");
    expect(proximaParada(lista, "a2", (q) => situacaoNoInicio(q, [], {}))?.atividadeId).toBe("a1");
  });
});

describe("QA-42 — o início no aparelho é o do servidor", () => {
  it("o 'Cheguei' começa a atividade: vale o primeiro toque, Cheguei ou Iniciar", async () => {
    const { inicioLocal } = await import("@/components/tecnico/andamento");
    const fila = [
      op({ tipo: "avisoCliente", atividadeId: "a1", em: "2027-01-05T00:41:00.000Z", dados: { evento: "CHEGOU" } } as any, 1),
      op({ tipo: "iniciar", atividadeId: "a1", em: "2027-01-05T00:44:00.000Z" } as any, 2),
    ];
    expect(inicioLocal(null, fila, "a1")).toBe("2027-01-05T00:41:00.000Z");
    // o resumo do Concluir: 21:41 (Brasília), como o relatório
    expect(horariosDaConclusao(inicioLocal(null, fila, "a1"), Date.parse("2027-01-05T01:30:00.000Z")).inicio).toBe("21:41");
  });

  it("o 'A caminho' não começa; sem toque nenhum, nada; o que o servidor mandou vale sempre", async () => {
    const { inicioLocal } = await import("@/components/tecnico/andamento");
    const fila = [
      op({ tipo: "avisoCliente", atividadeId: "a1", em: "2027-01-05T00:30:00.000Z", dados: { evento: "A_CAMINHO" } } as any, 1),
      op({ tipo: "avisoCliente", atividadeId: "a2", em: "2027-01-05T00:20:00.000Z", dados: { evento: "CHEGOU" } } as any, 2),
      op({ tipo: "iniciar", atividadeId: "a1", em: "2027-01-05T00:44:00.000Z" } as any, 3),
    ];
    expect(inicioLocal(null, fila, "a1")).toBe("2027-01-05T00:44:00.000Z");
    expect(inicioLocal(null, fila.slice(0, 1), "a1")).toBeNull();
    expect(inicioLocal("2027-01-05T00:40:00.000Z", fila, "a1")).toBe("2027-01-05T00:40:00.000Z");
    // sem a hora do toque (gravação antiga): a hora em que entrou na fila
    expect(inicioLocal(null, [op({ tipo: "avisoCliente", atividadeId: "a3", dados: { evento: "CHEGOU" } } as any, 4)], "a3")).toBe("2027-01-04T21:00:00.000Z");
  });
});

describe("QA-43 — sem ponto solto no cabeçalho", () => {
  it("a barra tira o tipo e o ponto quando não sobra espaço para ele; com espaço, fica", async () => {
    const { cabeOTipo, MIN_TIPO_PX } = await import("@/components/tecnico/barra-interna");
    // meio de 142 px (390 px, 4 ícones) e " · OS-1274" com 63 px: sobra para "Limpeza q…"
    expect(cabeOTipo(142, 63, true)).toBe(true);
    // com o ícone da localização (meio de 94 px): sobram 31 px, o tipo sumia e ficava " · OS-1274"
    expect(cabeOTipo(94, 63, true)).toBe(false);
    // sem o tipo, o fim é "OS-1274" (51 px): só volta quando cabe com o ponto (sem ir e voltar na divisa)
    expect(cabeOTipo(94, 51, false)).toBe(false);
    expect(cabeOTipo(51 + 12 + MIN_TIPO_PX, 51, false)).toBe(true);
    // sem medida (fora da tela, testes): o tipo fica
    expect(cabeOTipo(0, 0, true)).toBe(true);
  });
});

describe("QA-48 — o total do contador do primeiro acesso não se perde", () => {
  const SERVIDOR: PrimeiroAcessoServidor = { dados: false, lgpdVersao: null, pix: false, assinatura: true, trocarSenha: false, pixAplica: false, temColaborador: true };
  let root: Root | undefined; let caixa: HTMLDivElement | undefined;
  beforeEach(() => {
    (globalThis as any).indexedDB = new IDBFactory();
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
    Object.defineProperty(window.navigator, "geolocation", { configurable: true, value: undefined });
    Object.defineProperty(window.navigator, "mediaDevices", { configurable: true, value: undefined });
  });
  afterEach(() => {
    if (root) act(() => root!.unmount());
    root = undefined; caixa?.remove(); vi.unstubAllGlobals();
  });
  const esperar = async (n = 8) => { for (let i = 0; i < n; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };

  it("uma marcação feita com a cópia de antes do total (o passo que termina) não apaga o total nem a outra marcação", async () => {
    const { ProvedorTecnico } = await import("@/components/tecnico/contexto");
    const { ProvedorPrimeiroAcesso, usePrimeiroAcesso } = await import("@/components/tecnico/primeiro-acesso");
    type Pa = NonNullable<ReturnType<typeof usePrimeiroAcesso>>;
    const vistos: Pa[] = [];
    function Sonda() {
      const pa = usePrimeiroAcesso();
      useEffect(() => { if (pa) vistos.push(pa); });
      return null;
    }
    const usuario = { id: "uQ", nome: "Tiago", email: "t@exemplo.test", empresaNome: "Gelo Exemplo", podeGravar: true };
    caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    await act(async () => {
      root!.render(createElement(ProvedorTecnico, { usuario, config: CONFIG_APP_PADRAO, children: createElement(ProvedorPrimeiroAcesso, { servidor: SERVIDOR, children: createElement(Sonda) }) }));
    });
    for (let i = 0; i < 100 && !vistos.at(-1)?.passos.length; i++) await esperar(1);
    const ultimo = () => vistos.at(-1)!;
    // a primeira cópia com a lista (o guia ainda sem o total guardado): a tela que ficou com ela marca depois
    const antiga = vistos.find((pa) => pa.lista && pa.passos.length)!;
    const total = ultimo().contador.total;
    expect(total).toBeGreaterThan(1);
    await esperar(4);
    // o passo termina com a marcação da cópia antiga e, no mesmo instante, outra marcação da cópia antiga
    await act(async () => { await Promise.all([antiga.marcar({ dados: 1 }), antiga.marcar({ lgpdVersao: "v-teste" })]); });
    await esperar(6);
    const banco = await BancoTecnico.abrir("uQ");
    const g = await banco.ler<any>(CHAVE_PRIMEIRO_ACESSO);
    banco.fechar();
    // antes: a última gravação partia da cópia sem o total (e sem a outra marca): o contador recomeçava ("1 de 6")
    expect(g).toMatchObject({ dados: 1, lgpdVersao: "v-teste", totalGuia: total });
    expect(ultimo().contador.total).toBe(total);
    expect(ultimo().contador.n).toBeGreaterThan(1);
  });
});
