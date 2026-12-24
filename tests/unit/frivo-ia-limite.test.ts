/**
 * Frivo IA, custo e limite: a parte pura (fases, %, textos, prazo de cada chamada) e a varredura de que nada vai ao
 * modelo sem passar pela porta do limite (lib/ia/limite-server). O banco está em frivo-ia-limite-pg.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import Anthropic from "@anthropic-ai/sdk";
import { PRAZO_ROTA_MS, avisoDoSino, faseDoLimite, msgLimiteAcabou, msgLimiteAviso, pctDoLimite, tempoDaChamada } from "@/lib/ia/limite";
import { MSG_FALHA, MSG_SEM_CONEXAO, valeRepetir } from "@/lib/ia/falhas-mensagens";

const RAIZ = path.resolve(__dirname, "../..");

describe("fases do limite do mês", () => {
  it("livre até 80%, aviso de 80% em diante e fim em 100%", () => {
    expect([0, 39.99, 40, 49.99, 50, 60].map((v) => faseDoLimite(v, 50))).toEqual(["livre", "livre", "aviso", "aviso", "acabou", "acabou"]);
    expect([0, 39.99, 40, 49.99, 50, 60].map((v) => pctDoLimite(v, 50))).toEqual([0, 79, 80, 99, 100, 100]);
  });
  it("limite zero: a IA da empresa fica parada desde o começo", () => {
    expect(faseDoLimite(0, 0)).toBe("acabou");
    expect(pctDoLimite(0, 0)).toBe(100);
  });
  it("textos curtos, com o que segue funcionando e quando volta; a empresa não vê valor em dólar", () => {
    const textos = [msgLimiteAcabou("01/01"), msgLimiteAviso(82, "01/01"), ...(["aviso", "acabou"] as const).flatMap((fase) => Object.values(avisoDoSino({ fase, pct: 82, volta: "01/01" })!))];
    for (const t of textos) {
      expect(t.length).toBeLessThan(110);
      expect(t).not.toMatch(/US\$|você|!|por favor/i);
    }
    expect(msgLimiteAcabou("01/01")).toBe("Limite do mês da Frivo IA atingido. Volta em 01/01. As telas do sistema seguem normais.");
    expect(avisoDoSino({ fase: "livre", pct: 10, volta: "01/01" })).toBeNull();
  });
});

describe("resposta lenta", () => {
  it("o prazo de cada chamada cabe no que resta do minuto da rota, com a repetição junto", () => {
    for (let t = 0; t <= PRAZO_ROTA_MS; t += 500) {
      const c = tempoDaChamada(t);
      expect(c.timeout * (c.maxRetries + 1)).toBeLessThanOrEqual(Math.max(1_000, PRAZO_ROTA_MS - t));
    }
    expect(tempoDaChamada(0)).toEqual({ timeout: 25_000, maxRetries: 1 });
    expect(tempoDaChamada(40_000)).toEqual({ timeout: 12_000, maxRetries: 0 });
  });

  it("a pergunta que falha depois de uma consulta leva junto o que já foi gasto", async () => {
    const { responderPergunta, ErroIA } = await import("@/lib/ia/assistente");
    const opcoes: any[] = [];
    let vez = 0;
    const cliente = { beta: { messages: { create: vi.fn(async (_c: unknown, o: unknown) => {
      opcoes.push(o);
      if (vez++ === 0) return { model: "claude-opus-5-5", stop_reason: "tool_use", usage: { input_tokens: 1_000_000, output_tokens: 0 }, content: [{ type: "tool_use", id: "t1", name: "nao_existe", input: {} }] };
      throw new Anthropic.APIUserAbortError();
    }) } } };
    const erro = await responderPergunta({
      pergunta: "Quantas OS?", historico: [], cliente: cliente as never,
      ctx: { empresaId: "e1", usuarioId: "u1", permissoes: { ordens: { visualizar: true } }, role: "ADMIN" } as never,
    }).catch((e) => e);
    expect(erro).toBeInstanceOf(ErroIA);
    expect([erro.status, erro.message]).toEqual([504, MSG_FALHA.lento]);
    expect(erro.gasto.custoUsd).toBeGreaterThan(0);
    expect(erro.gasto.uso.entrada).toBe(1_000_000);
    expect(opcoes[0].signal).toBeInstanceOf(AbortSignal);
  });

  it("Tentar de novo só no que passa sozinho", () => {
    for (const t of [MSG_FALHA.lento, MSG_FALHA.fora_do_ar, MSG_FALHA.limite, MSG_SEM_CONEXAO]) expect(valeRepetir(t)).toBe(true);
    for (const t of [MSG_FALHA.sem_chave, MSG_FALHA.recusa, MSG_FALHA.consultas_demais, msgLimiteAcabou("01/01")]) expect(valeRepetir(t)).toBe(false);
  });
});

describe("nada vai ao modelo sem passar pelo limite", () => {
  const arquivos = execFileSync("git", ["ls-files", "-co", "--exclude-standard", "app", "lib"], { cwd: RAIZ, encoding: "utf8" })
    .split("\n").filter((f) => /\.tsx?$/.test(f) && fs.existsSync(path.join(RAIZ, f)));
  const texto = (f: string) => fs.readFileSync(path.join(RAIZ, f), "utf8");
  const PORTA = /\b(conferirLimiteIa|situacaoDoLimite|conferirLimites)\(/;

  it("quem confere as perguntas por hora confere também o gasto do mês", () => {
    const quem = arquivos.filter((f) => /\bperguntasNaUltimaHora\(/.test(texto(f)) && f !== "lib/ia/assistente.ts");
    expect(quem.length).toBeGreaterThan(8);
    expect(quem.filter((f) => !PORTA.test(texto(f)))).toEqual([]);
  });

  /** Quem abre o cliente do modelo → por onde o limite é conferido antes. Arquivo novo entra aqui com a sua porta. */
  const PORTAS: Record<string, string[]> = {
    "lib/ia/assistente.ts": ["app/api/ia/chat/route.ts", "lib/ia/pedido-relatorio-server.ts"],
    "lib/ia/texto.ts": ["app/api/ordens/[id]/resumo/route.ts", "lib/ia/resumo-os.ts", "app/api/financeiro/relatorios/sugestao/route.ts",
      "app/api/tecnico/atividades/[atividadeId]/resumo-conclusao/route.ts", "app/api/tecnico/atividades/[atividadeId]/antes-de-comecar/route.ts",
      "app/api/tecnico/atividades/[atividadeId]/contar/route.ts"],
    "lib/ia/descricao-orcamento.ts": ["app/api/orcamentos/descricao-ia/route.ts", "app/api/ordens/[id]/descricao-ia/route.ts"],
    "lib/ia/orcamento/conversa-server.ts": ["app/api/orcamentos/[id]/ia/route.ts"],
    "lib/ia/orcamento/itens-server.ts": ["app/api/orcamentos/[id]/ia/itens/route.ts"],
    "lib/ia/orcamento/ajuste-server.ts": ["app/api/orcamentos/[id]/ia/ajustes/route.ts"],
    // Só envia e apaga arquivo na Anthropic (sem custo); a leitura passa pela conversa do orçamento
    "lib/ia/orcamento/documentos-server.ts": [],
    "lib/licitacoes/leitura-servidor.ts": ["app/api/licitacoes/[id]/edital/ler/route.ts"],
    "lib/manuais/leitura-server.ts": ["lib/manuais/servidor.ts"],
    "lib/ocr-ia.ts": ["lib/ocr-ia.ts", "app/api/contas-pagar/ler-documento/route.ts", "app/api/contas-receber/ler-documento/route.ts", "lib/importacoes/servidor.ts"],
  };
  it("cada arquivo que chama o modelo tem a sua porta", () => {
    expect(arquivos.filter((f) => /new Anthropic\(/.test(texto(f))).sort()).toEqual(Object.keys(PORTAS).sort());
    expect([...new Set(Object.values(PORTAS).flat())].filter((f) => !PORTA.test(texto(f)))).toEqual([]);
  });
});
