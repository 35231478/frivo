// @vitest-environment happy-dom
/**
 * O CELULAR COM A DATA ERRADA (24/12; docs/app-tecnico/uma-semana.md): quem diz que dia é hoje é o escritório. Um dia
 * atrasado, a OS de hoje era "dia futuro" e o "Cheguei" sumia; um dia adiantado, o app perguntava se era mesmo para
 * chegar. A hora de cada gravação vai certa, também quando o relógio é acertado antes de a fila subir.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { chegadaAberta, ehDiaFuturo } from "@/lib/tecnico/aviso-cliente";
import { dataLongaBR } from "@/lib/tecnico/inicio-dia";
import { scriptDoDia } from "@/lib/tecnico/dia-adiantado";
import { agoraMs, esquecerDesvio, registrarHoraDoServidor } from "@/lib/tecnico/relogio";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MotorSync } from "@/lib/tecnico/offline/motor";
import { avisoDaConexao } from "@/components/tecnico/inicio-dia";

const CERTA = Date.parse("2027-01-04T12:00:00Z"); // segunda, 9h em Brasília
const H = 3_600_000;
let online = false; let enviados: { agora: string; operacoes: { em: string }[] }[] = [];
const servidor = vi.fn(async (_url: string, init?: RequestInit) => {
  if (init?.body) enviados.push(JSON.parse(String(init.body)));
  const ops = init?.body ? JSON.parse(String(init.body)).operacoes : [];
  return new Response(JSON.stringify({ resultados: ops.map((o: { id: string }) => ({ id: o.id, ok: true, status: 201, dados: {} })) }), { status: 200, headers: { "content-type": "application/json" } });
});
/** O aparelho marca `erro` a mais do que a hora certa, e já falou com o escritório */
const aparelhoCom = (erro: number) => { vi.setSystemTime(CERTA + erro); registrarHoraDoServidor(new Date(CERTA).toUTCString()); };
let banco: BancoTecnico; let motor: MotorSync;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(CERTA); esquecerDesvio(); enviados = []; online = false;
  (globalThis as any).indexedDB = new IDBFactory();
  banco = await BancoTecnico.abrir("uT"); motor = new MotorSync(banco, { fetch: servidor as unknown as typeof fetch, online: () => online });
});
afterEach(() => { banco.fechar(); esquecerDesvio(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("o dia de hoje é o do escritório", () => {
  for (const [nome, erro] of [["um dia atrasado", -24 * H], ["um dia adiantado", 26 * H]] as const) {
    it(`celular ${nome}: a OS de hoje tem "Cheguei", e a chegada abre a OS`, async () => {
      aparelhoCom(erro);
      expect(ehDiaFuturo("2027-01-04")).toBe(false);
      expect(ehDiaFuturo("2027-01-05")).toBe(true);
      expect(dataLongaBR()).toBe("Segunda-feira, 4 de janeiro");
      const [op] = await motor.registrar([{ tipo: "avisoCliente", atividadeId: "aA", dados: { evento: "CHEGOU" } } as any]);
      expect(op.em).toBe(new Date(CERTA).toISOString());
      expect(chegadaAberta({ CHEGOU: { em: op.em, status: null, pendente: true } } as any, "2027-01-04")).toBeTruthy();
    });
  }
  it("a hora da lista guardada sai certa", () => {
    aparelhoCom(3 * H);
    expect(avisoDaConexao({ situacao: "offline", pendentes: 0, erros: 0, recusaEnvio: null } as any, { baixadoEm: Date.now() - H, doAparelho: true, dados: {} })!.texto).toBe("Sem internet. Lista guardada às 08:00.");
  });
  it("o pedido adiantado da lista também usa o dia do escritório", () => {
    aparelhoCom(26 * H);
    localStorage.setItem("frivo:tecnico:dia", "x");
    const pedido = vi.fn(async () => new Response("null")); vi.stubGlobal("fetch", pedido);
    const chave = scriptDoDia("uT").match(/getItem\("([^"]+)"\)\}catch\(e\)\{\}if/)![1];
    localStorage.setItem(chave, "uT:2027-01-04"); new Function(scriptDoDia("uT"))();
    expect(pedido).not.toHaveBeenCalled(); // a lista de hoje já está no aparelho
    localStorage.setItem(chave, "uT:2027-01-05"); new Function(scriptDoDia("uT"))();
    expect(pedido).toHaveBeenCalledTimes(1);
  });
});

describe("a hora de cada gravação", () => {
  const enviar = async () => { online = true; await motor.sincronizar(true); return enviados.at(-1)!; };
  it("o relógio é acertado antes de a fila subir: a hora da gravação não muda", async () => {
    aparelhoCom(-24 * H);
    await motor.registrar([{ tipo: "iniciar", atividadeId: "aA" } as any]);
    vi.setSystemTime(CERTA + H); registrarHoraDoServidor(new Date(CERTA + H).toUTCString()); expect(agoraMs()).toBe(CERTA + H);
    const c = await enviar();
    expect(c.operacoes[0].em).toBe(new Date(CERTA).toISOString()); expect(c.agora).toBe(new Date(CERTA + H).toISOString());
  });
  it("a gravação feita pela versão anterior do app sobe com a mesma correção, e nada a mais vai no envio", async () => {
    aparelhoCom(-24 * H);
    await banco.enfileirar({ id: "velha", tipo: "iniciar", atividadeId: "aA", em: new Date(Date.now()).toISOString(), criadoEm: new Date().toISOString(), estado: "pendente", tentativas: 0 } as any);
    const c = await enviar();
    expect(c.operacoes[0]).toEqual({ id: "velha", tipo: "iniciar", atividadeId: "aA", em: new Date(CERTA).toISOString() });
  });
});
