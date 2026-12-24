/**
 * App do técnico com o login bloqueado ou desligado (varredura dos links, 22/12): ao voltar a falar com o servidor, as
 * cópias (clientes, endereços, conversas, fotos já enviadas) saem do aparelho; o que ainda não subiu fica guardado e sobe
 * se o acesso voltar. Sessão só vencida não apaga nada.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MotorSync, URL_SESSAO_DO_APP } from "@/lib/tecnico/offline/motor";
import { esquecerCopiasDoAparelho } from "@/lib/tecnico/offline/esquecer";

const FOTO = `data:image/jpeg;base64,${"A".repeat(400)}`;
const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { "content-type": "application/json" } });
const COPIAS = ["meuDia", "agenda", "agenda:2026-12-22", "catalogo", "despesas", "perfil", "conversas", "conversas:lista", "conversa-imagem", "saiuDoDia"];
const DO_TECNICO = ["rapida:aA", "rapida-foto:f1", "etiquetasGuardadas", "enviosIncertos", "aparelhoId", "primeiroAcesso", "rastreio:fila"];

async function encher(banco: BancoTecnico) {
  for (const c of [...COPIAS, ...DO_TECNICO]) await banco.gravar(c, { dados: c });
  await banco.guardarRetrato({ execucao: { atividade: { id: "aA" } } } as any, 0);
  const op = (id: string, estado: string) => ({ id, tipo: "foto", atividadeId: "aA", equipamentoId: "e", dados: { dataUrl: FOTO }, em: "", criadoEm: "", estado, tentativas: 0 }) as any;
  await banco.enfileirar(op("subiu", "enviada"));
  await banco.enfileirar(op("pendente", "pendente"));
  await banco.enfileirar(op("recusada", "erro"));
}
const guardadas = async (banco: BancoTecnico, chaves: string[]) => (await Promise.all(chaves.map(async (c) => ((await banco.ler(c)) ? c : null)))).filter(Boolean);

describe("app do técnico: acesso encerrado", () => {
  let banco: BancoTecnico;
  beforeEach(async () => { (globalThis as any).indexedDB = new IDBFactory(); banco = await BancoTecnico.abrir("u1"); await encher(banco); await banco.fila(); await banco.retratos(); }); // com as cópias já na memória, como no uso

  function motor(resposta: () => Response) {
    const pedidos: string[] = [];
    const m = new MotorSync(banco, { online: () => true, fetch: (async (url: string) => { pedidos.push(url); return url === URL_SESSAO_DO_APP ? resposta() : json({ erro: "Sessão encerrada. Entre de novo." }, 401); }) as any });
    m.aoEncerrar = vi.fn();
    return { m, pedidos };
  }

  it("encerrado: as cópias saem, a tela fecha e a fila que não subiu continua inteira", async () => {
    const { m, pedidos } = motor(() => json({ encerrado: true }));
    await m.sincronizar(true);
    await vi.waitFor(() => expect(m.aoEncerrar).toHaveBeenCalled());
    expect(pedidos).toContain(URL_SESSAO_DO_APP);
    expect(await banco.retratos()).toEqual([]);
    expect(await guardadas(banco, COPIAS)).toEqual([]);
    expect(await guardadas(banco, DO_TECNICO)).toEqual(DO_TECNICO);
    const fila = await banco.fila();
    expect(fila.map((o) => o.id)).toEqual(["pendente", "recusada"]);
    expect((fila[0] as any).dados.dataUrl).toBe(FOTO);
  });

  it("ao ler o Meu dia (sem nada a enviar) também", async () => {
    const { m } = motor(() => json({ encerrado: true }));
    await m.baixarLista("meuDia", "/api/tecnico/meu-dia");
    await vi.waitFor(() => expect(m.aoEncerrar).toHaveBeenCalled());
    expect(await guardadas(banco, COPIAS)).toEqual([]);
  });

  it.each([["sessão vencida", () => json({ encerrado: false })], ["cookie apagado", () => json({ erro: "x" }, 401)], ["erro do servidor", () => new Response("<html>", { status: 500 })], ["resposta estranha", () => new Response("<html>")]])(
    "%s: nada se apaga e a tela não fecha", async (_n, resposta) => {
      const { m, pedidos } = motor(resposta);
      await m.sincronizar(true);
      await vi.waitFor(() => expect(pedidos).toContain(URL_SESSAO_DO_APP));
      await new Promise((r) => setTimeout(r, 20));
      expect(m.aoEncerrar).not.toHaveBeenCalled();
      expect(m.atual.situacao).toBe("sessao");
      expect(await banco.retratos()).toHaveLength(1);
      expect(await guardadas(banco, COPIAS)).toEqual(COPIAS);
      expect(await banco.fila()).toHaveLength(3);
    });

  it("na tela de entrar: saem as cópias de todos os bancos do app; outros bancos e o que não subiu ficam", async () => {
    const outro = await BancoTecnico.abrir("u2");
    await encher(outro);
    banco.fechar(); outro.fechar();
    expect(await esquecerCopiasDoAparelho()).toBe(2);
    const b = await BancoTecnico.abrir("u2");
    expect(await b.retratos()).toEqual([]);
    expect(await guardadas(b, COPIAS)).toEqual([]);
    expect((await b.fila()).map((o) => o.id)).toEqual(["pendente", "recusada"]);
    expect(await esquecerCopiasDoAparelho(undefined)).toBe(2);
    expect(await esquecerCopiasDoAparelho({} as IDBFactory)).toBe(0);
  });
});
