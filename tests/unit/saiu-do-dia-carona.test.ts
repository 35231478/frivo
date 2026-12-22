/**
 * Varredura do app (22/12): a OS reagendada pelo escritório sumia do Meu dia SEM a faixa "Saiu do seu dia". O motor
 * junta os pedidos iguais feitos ao mesmo tempo (g1-06); ao abrir o app, o porteiro (checklist do veículo) e o guia
 * do primeiro acesso pediam a lista do dia sem o cabeçalho "antes", o Meu dia pegava carona nesse pedido e o servidor
 * nunca sabia o que o aparelho tinha.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MotorSync } from "@/lib/tecnico/offline/motor";
import { CABECALHO_ANTES, baixarMeuDia } from "@/lib/tecnico/saiu-do-dia";

const RAIZ = path.resolve(__dirname, "../..");

describe("a lista do dia sempre leva o que o aparelho tinha (cabeçalho 'antes')", () => {
  it("dois pedidos ao mesmo tempo (porteiro e Meu dia): o único que sai leva os ids de hoje", async () => {
    (globalThis as any).indexedDB = new IDBFactory();
    const banco = await BancoTecnico.abrir("uT");
    await banco.gravar("meuDia", { dados: { dia: "2026-12-22", atividades: [{ atividadeId: "a1", status: "AGENDADA" }, { atividadeId: "a2", status: "EM_ANDAMENTO" }] }, baixadoEm: 1 });
    const pedidos: (string | null)[] = [];
    const fetch = (async (url: string, init?: RequestInit) => {
      pedidos.push(new Headers(init?.headers).get(CABECALHO_ANTES));
      await new Promise((ok) => setTimeout(ok, 20));
      return new Response(JSON.stringify({ dia: "2026-12-22", atividades: [], saidas: [{ atividadeId: "a1", osNumero: "OS-1", motivo: "reagendada", novaData: "2026-12-23" }] }), { status: 200, headers: { "content-type": "application/json" } });
    }) as unknown as typeof globalThis.fetch;
    const motor = new MotorSync(banco, { fetch, online: () => true, agora: () => 1000 });
    const hoje = () => "2026-12-22";
    const [porteiro, meuDia] = await Promise.all([baixarMeuDia(motor, hoje), baixarMeuDia<{ saidas: unknown[] }>(motor, hoje)]);
    expect(pedidos).toEqual(["a1,a2"]);
    expect(meuDia.dados?.saidas).toHaveLength(1);
    expect(porteiro.dados).toEqual(meuDia.dados);
  });

  it("nenhuma tela pede a lista do dia por fora (sem o cabeçalho): todas passam por baixarMeuDia", () => {
    const dir = path.join(RAIZ, "components/tecnico");
    const porFora = readdirSync(dir).filter((f) => f.endsWith(".tsx"))
      .filter((f) => /baixarLista(<[^>]*>)?\(\s*"meuDia"/.test(readFileSync(path.join(dir, f), "utf8")));
    expect(porFora).toEqual([]);
  });
});
