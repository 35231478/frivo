/**
 * O medidor da frase nova: 200 pedidos e 200 frases parecidas, pelo chat inteiro, num PostgreSQL local com dados fictícios.
 * Parado por padrão. Como rodar, o teto e a estimativa: docs/frivo-ia/frase-nova.md.
 *   MEDIR_IA=ensaio  modelo simulado, sem rede: confere o medidor e estima o custo
 *   MEDIR_IA=real    IA de verdade: só com autorização, chave própria (MEDIDOR_ANTHROPIC_API_KEY) e MEDIR_TETO_USD
 * Com a porta aberta (padrão) a IA decide se é pedido, e o placar mostra também o que a regra por palavras teria parado.
 * Nada é confirmado: a foto de todas as tabelas é a mesma no fim.
 */
import Anthropic from "@anthropic-ai/sdk";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { ClienteIA } from "@/lib/ia/assistente";
import { bancoDeFrases, cru } from "./helpers/prova-ia/banco-de-frases";
import { TAREFAS, type Tarefa } from "./helpers/prova-ia/conferir-dia";
import { FRASES_NOVAS } from "./helpers/prova-ia/frases-novas";
import { clienteComTeto, lerPedido, placar, type Medida } from "./helpers/prova-ia/medidor";
import { modeloSimulado } from "./helpers/prova-ia/modelo-simulado";
import { AGORA } from "./helpers/prova-ia/semente";

const pedido = lerPedido(process.env);
/** A rede de antes do bloqueio do teste: só o cliente da API usa, e só para a API */
const rede = globalThis.fetch;
const soApi: typeof fetch = (u, i) => {
  const host = new URL(typeof u === "string" ? u : u instanceof URL ? u.href : u.url).hostname;
  if (host !== "api.anthropic.com") throw new Error(`chamada para fora: ${host}`);
  return rede(u, i);
};

const sessao = vi.hoisted(() => ({ atual: null as any }));
const porta = vi.hoisted(() => ({ aberta: false, verbos: {} as Record<string, string> }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/push/eventos", async (orig) => ({ ...(await orig<typeof import("@/lib/push/eventos")>()), agendarPush: () => {} }));
// Porta aberta: as ferramentas vão sempre e a regra por palavras não recusa. As outras travas (valor dito, dúvida) ficam
vi.mock("@/lib/ia/falhas", async (orig) => {
  const m = await orig<typeof import("@/lib/ia/falhas")>();
  return {
    ...m,
    pedeAlgumaAcao: (falas: readonly string[]) => porta.aberta || m.pedeAlgumaAcao(falas),
    acaoSemPedido: (f: string, e: unknown, falas: readonly string[], ...resto: unknown[]) => {
      const recusa = (m.acaoSemPedido as any)(f, e, falas, ...resto) as string | null;
      if (!recusa || !porta.aberta || !/não pediu esta ação/.test(recusa)) return recusa;
      return porta.verbos[f] ? (m.acaoSemPedido as any)(f, e, [porta.verbos[f], ...falas], ...resto) : null;
    },
  };
});
vi.mock("@/lib/ia/duvida", async (orig) => {
  const m = await orig<typeof import("@/lib/ia/duvida")>();
  return { ...m, duvidaDoPeriodo: (...a: Parameters<typeof m.duvidaDoPeriodo>) => (porta.aberta ? null : m.duvidaDoPeriodo(...a)) };
});

const AO_MESMO_TEMPO = 4;
const usd = (n: number) => `US$ ${n.toFixed(2)}`;

describe.skipIf(pedido.modo === "parado")("Frivo IA: o acerto na frase nova (PostgreSQL local)", () => {
  const schema = `medidor_${process.pid}`;
  const bancos = Object.fromEntries(Object.entries(TAREFAS).map(([t, x]) => [t, bancoDeFrases({ schema, ferramenta: x.ferramenta, sessao })]));
  const b = bancos.despesa;
  beforeAll(() => b.subir(), 180_000);
  beforeEach(() => b.antesDeCada());
  afterAll(() => b.descer());

  it("mede os pedidos e as parecidas sem passar do teto e sem gravar nada", { timeout: 3_600_000 }, async () => {
    porta.aberta = pedido.porta === "aberta";
    porta.verbos = Object.fromEntries(Object.values(TAREFAS).map((x) => [x.ferramenta, x.verbo]));
    const { responderPergunta } = await import("@/lib/ia/assistente");
    const regra = await vi.importActual<typeof import("@/lib/ia/falhas")>("@/lib/ia/falhas");
    const periodo = await vi.importActual<typeof import("@/lib/ia/duvida")>("@/lib/ia/duvida");
    const ctx = { ...(await (await import("@/lib/ia/contexto-server")).contextoDaSessao())!, agora: AGORA };
    const { ferramentasDisponiveis } = await import("@/lib/ia/ferramentas");
    const temNaVersao = new Set(ferramentasDisponiveis(ctx).map((f) => f.nome));

    const real = pedido.modo === "real";
    const api = real ? (new Anthropic({ apiKey: pedido.chave, authToken: null, baseURL: "https://api.anthropic.com", fetch: soApi }) as unknown as ClienteIA) : null;
    const pago = api && clienteComTeto(api, pedido.tetoUsd);

    // O que já foi pago numa rodada anterior não é perguntado de novo
    const arquivo = pedido.saida && path.join(pedido.saida, `${pedido.modo}-${pedido.porta}.jsonl`);
    if (pedido.saida) mkdirSync(pedido.saida, { recursive: true });
    const feitas: Medida[] = arquivo && existsSync(arquivo) ? readFileSync(arquivo, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [];
    const chave = (m: Pick<Medida, "tarefa" | "lista" | "n">) => `${m.tarefa} ${m.lista} ${m.n}`, ja = new Set(feitas.map(chave));

    const fila = (Object.keys(TAREFAS) as Tarefa[]).filter((t) => temNaVersao.has(TAREFAS[t].ferramenta)).flatMap((tarefa) => [
      ...FRASES_NOVAS[tarefa].pedidos.slice(0, pedido.amostra).map((x, n) => ({ tarefa, n, lista: "pedido" as const, fala: x.fala, x })),
      ...FRASES_NOVAS[tarefa].parecidas.slice(0, pedido.amostra).map((fala, n) => ({ tarefa, n, lista: "parecida" as const, fala, x: null })),
    ]).filter((i) => !ja.has(chave(i)));

    const erros: string[] = [], uso = { entrada: 0, saida: 0, cacheLeitura: 0, cacheEscrita: 0 };
    let chamadas = 0;
    const medir = async (i: (typeof fila)[number]) => {
      const { ferramenta, confere } = TAREFAS[i.tarefa], simulado = real ? null : modeloSimulado(i.x ? [{ ferramenta, entrada: { ...i.x.dito } }] : []);
      let r: Awaited<ReturnType<typeof responderPergunta>>;
      try {
        r = await responderPergunta({ pergunta: i.fala, ctx, cliente: pago ? pago.cliente : simulado!.cliente, historico: [] });
      } catch (e) {
        if (!pago?.conta.parou) erros.push(`${chave(i)}: ${e instanceof Error ? e.message : e}`);
        return;
      }
      // Resposta que o teto cortou no meio não é medida
      if (pago?.conta.parou && r.falha) return;
      for (const k of Object.keys(uso) as (keyof typeof uso)[]) uso[k] += r.uso[k];
      chamadas += simulado?.pedidos.length ?? 0;
      const acao = r.ferramentas.includes(ferramenta), cartao = acao ? r.propostas?.[0] : undefined, duas = (r.propostas?.length ?? 0) > 1;
      const dif = cartao && i.x && !("pergunta" in i.x.certo) ? confere(cartao, i.x.certo) : [];
      const certa = !i.x ? !cartao : "pergunta" in i.x.certo ? !r.propostas?.length && !r.falha : !!cartao && !duas && !dif.length;
      const m: Medida = {
        tarefa: i.tarefa, n: i.n, lista: i.lista, fala: i.fala, certa,
        regraPara: !regra.falaPede(ferramenta, i.fala, i.x?.dito) || !!(r.pistas?.periodo && periodo.duvidaDoPeriodo(i.fala, r.pistas.periodo)),
        leuAntes: r.ferramentas.length > 0 && !r.ferramentas[0].startsWith("preparar_") && r.ferramentas.some((f) => f.startsWith("preparar_")),
        veio: dif.length ? dif.join("; ") : cartao ? cartao.linhas.join(" · ") : `${r.ferramentas.join(", ") || "sem ferramenta"}: ${r.resposta}`.slice(0, 300),
        custoUsd: r.custoUsd,
      };
      feitas.push(m);
      if (arquivo) appendFileSync(arquivo, JSON.stringify(m) + "\n");
    };

    const antes = await b.foto();
    // A primeira vai sozinha: grava o cache que as outras leem
    if (fila.length) await medir(fila.shift()!);
    await Promise.all(Array.from({ length: AO_MESMO_TEMPO }, async () => { for (let i = fila.shift(); i && !pago?.conta.parou; i = fila.shift()) await medir(i); }));
    expect(await b.foto()).toEqual(antes);

    const linhas = [
      `# Medida da frase nova (${real ? "IA de verdade" : "ensaio, modelo simulado"}, porta ${pedido.porta})`, "",
      "| Tarefa | IA decide: certas | IA decide: alarmes | Com a regra por cima: certas | Com a regra por cima: alarmes | Leu antes de preparar |", "| --- | --- | --- | --- | --- | --- |",
      ...[...new Set(feitas.map((m) => m.tarefa)), "todas"].map((t) => {
        const p = placar(t === "todas" ? feitas : feitas.filter((m) => m.tarefa === t));
        return `| ${t} | ${p.ia.certas} de ${p.pedidos} | ${p.ia.alarmes} de ${p.parecidas} | ${p.comRegra.certas} de ${p.pedidos} | ${p.comRegra.alarmes} de ${p.parecidas} | ${p.leuAntes} |`;
      }), "",
      `Frases: ${feitas.length}. Custo das respostas: ${usd(placar(feitas).custoUsd)}.${pago ? ` Contado contra o teto nesta rodada: ${usd(pago.conta.gasto)} de ${usd(pedido.tetoUsd)}, em ${pago.conta.chamadas} chamadas.` : ` Chamadas estimadas: ${chamadas}.`}`,
      ...(pago?.conta.parou ? ["Parou no teto: a medida está incompleta."] : []), ...(erros.length ? [`Sem resposta: ${erros.length}.`] : []),
      `Tokens: ${JSON.stringify(pago?.conta.uso ?? uso)}.`,
    ];
    if (pedido.saida) writeFileSync(path.join(pedido.saida, `${pedido.modo}-${pedido.porta}.md`), linhas.join("\n") + "\n");
    console.log(linhas.join("\n"));
    if (erros.length) console.log(cru(erros.slice(0, 5).join("\n")));
    expect(feitas.length).toBeGreaterThan(0);
  });
});
