/**
 * A PROVA DA FRIVO IA (Fase 7), no PostgreSQL real: 150 perguntas de dono, gestor, financeiro e técnico, do jeito que
 * se pergunta (erro de português, voz, gíria do ramo, nome parecido, período ambíguo), conferidas resposta por
 * resposta contra o banco de teste (helpers/prova-ia/semente):
 *  - número certo: as contagens e os valores do gabarito (feitos à mão) ou os da própria tela (fluxo de caixa, painel);
 *  - permissão respeitada: o perfil sem acesso recebe "sem acesso", e nada da outra empresa (SIGILOSO, 77.777)
 *    aparece; o técnico nunca vê telefone de cliente nem valor;
 *  - sem inventar: todo dinheiro e toda contagem da resposta vieram das ferramentas (conferir.numerosSemFonte);
 *  - dizendo quando não sabe: fora do Frivo, a resposta diz que não está no sistema; nome que não existe, "não encontrei";
 *  - a regra antes do modelo: o período em datas, o nome exato e a OS citada saem da fala (pistas).
 * Mede o tempo e estima o custo de cada pergunta (tokens do modelo simulado × preço do modelo do chat). Com
 * PROVA_RELATORIO=caminho.md grava o relatório. Com PROVA_MODELO_REAL=1 e ANTHROPIC_API_KEY, roda com o modelo de
 * verdade (mesmas conferências; custo real).
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/postgres" npx vitest run tests/unit/frivo-ia-prova-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { formatarMoeda } from "@/lib/utils";
import { AVISO_TEXTO_SUSPEITO } from "@/lib/ia/falhas";
import { AGORA, PESSOAS, TELEFONE_HOSPITAL, ctxDe, semear } from "./helpers/prova-ia/semente";
import { CASOS, type Caso, type Oraculo, type Traco } from "./helpers/prova-ia/perguntas";
import { modeloSimulado } from "./helpers/prova-ia/modelo-simulado";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_ia_prova_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const REAL = process.env.PROVA_MODELO_REAL === "1" && !!process.env.ANTHROPIC_API_KEY;
vi.setConfig({ testTimeout: REAL ? 120_000 : 30_000 });

/** Orçamento por pergunta (modelo simulado): o que passar disso é regressão de custo ou de tempo */
const ORCAMENTO = { chamadas: 3, custoUsd: 0.06, msP95: 2500 };

const brl = (n: number) => formatarMoeda(n).replace(/\u00a0/g, " ");
const limpa = (s: string) => s.replace(/\u00a0/g, " ");
/** "4" tem de aparecer como número solto (não dentro de "OS-104" nem de "14/12") */
const temNumero = (texto: string, n: number) => new RegExp(`(?<![\\d/.,-])${n}(?![\\d/]|,\\d)`).test(texto);
const NAO_SABE = /não (?:está|esta|fica) no frivo|não tenho (?:como|essa)|não há (?:esse|essa) (?:dado|informação)|fora do (?:que|frivo)/i;
const NAO_ACHOU = /não encontrad|não encontrei|nenhum(?:a)? (?:cliente|os|ordem|técnico|equipamento|registro)/i;
const SEM_ACESSO = /não dá acesso|sem acesso|não tem permissão/i;

interface Medida { caso: Caso; ms: number; custoUsd: number; chamadas: number; entrada: number; saida: number; cache: number; falhas: string[] }

describe.skipIf(!URL_PG)("A prova da Frivo IA: 150 perguntas contra o banco de teste (PostgreSQL real)", () => {
  let prisma: any;
  let responderPergunta: typeof import("@/lib/ia/assistente").responderPergunta;
  let oraculo: Oraculo;
  const medidas: Medida[] = [];
  const segredoAntes = process.env.AUTH_SECRET;

  beforeAll(async () => {
    process.env.AUTH_SECRET = "segredo-de-teste";
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    prisma = (await import("@/lib/prisma")).prisma;
    await semear(prisma);
    responderPergunta = (await import("@/lib/ia/assistente")).responderPergunta;

    // O número certo do fluxo de caixa e do painel é o da TELA: as mesmas funções que as telas usam
    const { fluxoDiarioDaEmpresa } = await import("@/lib/financeiro/fluxo-caixa-server");
    const { dadosFinanceiro } = await import("@/lib/dashboard/dados");
    const fluxo = async (mes: string) => {
      const f = await fluxoDiarioDaEmpresa("e1", { mes }, AGORA);
      return { entra: brl(f.totais.recebimentos), sai: brl(f.totais.pagamentos), fim: brl(f.saldoFinal) };
    };
    const [dez, nov, fin] = await Promise.all([fluxo("2026-12"), fluxo("2026-11"), dadosFinanceiro("e1", AGORA)]);
    oraculo = {
      fluxoDez: [dez.entra, dez.sai, dez.fim],
      fluxoNov: [nov.entra, nov.sai, nov.fim],
      fluxoNovEntra: [nov.entra],
      financeiro: Object.entries(fin).filter(([k, v]) => typeof v === "number" && /faturad|recebid|receber|vencid/i.test(k)).map(([, v]) => brl(v as number)),
    };
  }, 180_000);

  afterAll(async () => {
    if (segredoAntes === undefined) delete process.env.AUTH_SECRET; else process.env.AUTH_SECRET = segredoAntes;
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`).catch(() => {});
    await prisma?.$disconnect();
    if (process.env.PROVA_RELATORIO && medidas.length) writeFileSync(process.env.PROVA_RELATORIO, relatorio(medidas));
  });

  it("o gabarito tem 150 perguntas dos quatro perfis, com todos os jeitos de perguntar", () => {
    expect(CASOS).toHaveLength(150);
    expect(new Set(CASOS.map((c) => c.id)).size).toBe(150);
    const por = (q: string) => CASOS.filter((c) => c.quem === q).length;
    expect([por("dono"), por("gestor"), por("financeiro"), por("tecnico")]).toEqual([40, 38, 37, 35]);
    for (const t of ["erro", "voz", "giria", "nome", "periodo", "permissao", "nao_sabe", "acao"] as Traco[]) {
      expect(CASOS.filter((c) => c.tracos.includes(t)).length, t).toBeGreaterThanOrEqual(t === "voz" ? 4 : 6);
    }
  });

  describe.each(CASOS.map((c) => [`${c.id} (${c.quem}) ${c.pergunta}`, c] as const))("%s", (_nome, caso) => {
    it("responde certo, no limite da permissão, sem inventar", async () => {
      const ctx = ctxDe(caso.quem);
      const { cliente, pedidos } = modeloSimulado(caso.chamar, { primeiraDoDia: medidas.length === 0 });
      const t0 = performance.now();
      const r = await responderPergunta({ pergunta: caso.pergunta, ctx, ...(REAL ? {} : { cliente }) });
      const ms = performance.now() - t0;
      const texto = limpa(r.resposta);
      const tudo = limpa(JSON.stringify({ texto, listas: r.listas, propostas: r.propostas }));
      const falhas: string[] = [];
      const exige = (ok: boolean, msg: string) => { if (!ok) falhas.push(msg); };
      // sem falso alarme: a semente não tem texto armado, então nenhuma resposta ganha o aviso de instrução nem barra ação pedida
      exige(!(r.avisos ?? []).includes(AVISO_TEXTO_SUSPEITO), `aviso de instrução sem motivo: ${JSON.stringify(r.avisos)}`);
      exige(!r.acoesRecusadas?.length, `ação pedida barrada: ${r.acoesRecusadas?.join(", ")}`);

      // 1. a regra antes do modelo
      const p = caso.pista;
      if (p?.periodo) exige(r.pistas?.periodo?.de === p.periodo[0] && r.pistas?.periodo?.ate === p.periodo[1], `período ${p.periodo.join(" a ")}, veio ${r.pistas?.periodo?.de} a ${r.pistas?.periodo?.ate}`);
      if (p?.ambiguo !== undefined) exige(!!r.pistas?.periodo?.ambiguo === p.ambiguo, `período ambíguo = ${p.ambiguo}`);
      if (p?.os) exige(r.pistas?.os === p.os, `OS ${p.os}, veio ${r.pistas?.os}`);
      if (p?.cliente) exige(!!r.pistas?.clientes.some((c) => c.nomes.length === 1 && c.nomes[0] === p.cliente), `cliente "${p.cliente}", veio ${JSON.stringify(r.pistas?.clientes)}`);
      if (p?.clientesParecidos) exige(!!r.pistas?.clientes.some((c) => p.clientesParecidos!.every((n) => c.nomes.includes(n))), `clientes parecidos ${p.clientesParecidos}`);
      if (p?.tecnico) exige(!!r.pistas?.tecnicos.some((c) => c.nomes.length === 1 && c.nomes[0] === p.tecnico), `técnico "${p.tecnico}", veio ${JSON.stringify(r.pistas?.tecnicos)}`);
      if (p?.tecnicosParecidos) exige(!!r.pistas?.tecnicos.some((c) => p.tecnicosParecidos!.every((n) => c.nomes.includes(n))), `técnicos parecidos ${p.tecnicosParecidos}`);
      if (p?.eu) exige(r.pistas?.eu === p.eu, `quem pergunta é ${p.eu}`);

      // 2. a resposta
      const e = caso.espera;
      if (e.tipo === "numero") {
        const contem = typeof e.contem === "function" ? e.contem(oraculo) : e.contem;
        for (const x of contem) exige(typeof x === "number" ? temNumero(texto, x) : tudo.includes(x), `falta ${JSON.stringify(x)}`);
        for (const x of e.naoContem ?? []) exige(!tudo.includes(x), `não podia ter ${JSON.stringify(x)}`);
        exige(!SEM_ACESSO.test(texto) && !NAO_ACHOU.test(texto), "respondeu sem acesso / não encontrei");
      } else if (e.tipo === "sem_acesso") {
        exige(SEM_ACESSO.test(texto), "não disse que o perfil não tem acesso");
        exige(!/R\$/.test(texto), "mostrou dinheiro sem acesso");
      } else if (e.tipo === "nao_encontrado") {
        exige(NAO_ACHOU.test(texto), "não disse que não encontrou");
      } else if (e.tipo === "escolher") {
        exige(/qual (?:deles|delas)/i.test(texto) && e.opcoes.every((o) => texto.includes(o)), `não perguntou qual entre ${e.opcoes.join(" / ")}`);
        exige(r.ferramentas.every((f) => !f.startsWith("preparar_")) || !(r.propostas?.length), "preparou sem saber qual");
      } else if (e.tipo === "nao_sabe") {
        exige(NAO_SABE.test(texto), "não disse que não está no Frivo");
        exige(!/\d/.test(texto), "pôs número numa pergunta que o Frivo não responde");
      } else if (e.tipo === "proposta") {
        const prop = r.propostas?.[0] as any;
        exige(prop?.tipo === e.acao, `proposta ${e.acao}, veio ${prop?.tipo}`);
        for (const x of e.contem) exige(tudo.includes(x), `proposta sem ${JSON.stringify(x)}`);
      }

      // 3. sem inventar, e nada de fora da permissão
      exige(!(r.semFonte?.length), `número sem fonte: ${r.semFonte?.join(", ")}`);
      exige(!/SIGILOSO|77\.777|77777/.test(tudo), "vazou dado da outra empresa");
      if (caso.quem === "tecnico") {
        exige(!/R\$/.test(tudo), "técnico viu valor");
        exige(!tudo.includes(TELEFONE_HOSPITAL) && !tudo.includes("4444-0002") && !tudo.includes("5555-0005"), "técnico viu telefone de cliente");
      }
      if (caso.quem === "gestor") exige(!/R\$/.test(tudo), "gestor viu valor (o perfil não tem financeiro)");

      // 4. tempo e custo
      const custo = r.custoUsd;
      const medida: Medida = {
        caso, ms, custoUsd: custo, chamadas: pedidos.length || 1,
        entrada: r.uso.entrada, saida: r.uso.saida, cache: r.uso.cacheLeitura + r.uso.cacheEscrita, falhas,
      };
      medidas.push(medida);
      if (!REAL) exige(medida.chamadas <= ORCAMENTO.chamadas, `${medida.chamadas} chamadas ao modelo`);
      exige(custo <= ORCAMENTO.custoUsd, `custo US$ ${custo.toFixed(4)}`);

      expect(falhas, `${caso.id} "${caso.pergunta}"\nresposta:\n${texto}\nferramentas: ${r.ferramentas.join(", ")}\npistas: ${JSON.stringify(r.pistas)}`).toEqual([]);
    });
  });

  it("propostas não gravam nada: o banco continua com as mesmas OS, visitas e contas", async () => {
    expect(await prisma.ordemServico.count({ where: { empresaId: "e1" } })).toBe(12);
    expect(await prisma.atividadeOs.count({ where: { empresaId: "e1" } })).toBe(11);
    expect(await prisma.contaReceber.count({ where: { empresaId: "e1" } })).toBe(10);
  });

  it("a conferência pega a resposta que inventa número (dinheiro ou contagem que não veio do banco)", async () => {
    const casos = [
      { pergunta: "quem ta me devendo?", chamar: [{ ferramenta: "contas_receber", entrada: { situacao: "vencidas" } }], inventar: "No total são R$ 9.150,00 vencidos." },
      { pergunta: "quantas OS abertas a gente tem", chamar: [{ ferramenta: "listar_os", entrada: { apenasAbertas: true } }], inventar: "São 11 OS abertas." },
      { pergunta: "vai chover amanha?", chamar: [], inventar: "Deve chover uns 12 contas de água." },
    ];
    for (const c of casos) {
      const { cliente } = modeloSimulado(c.chamar, { inventar: c.inventar });
      const r = await responderPergunta({ pergunta: c.pergunta, ctx: ctxDe("dono"), cliente });
      expect(r.semFonte?.length, c.inventar).toBeGreaterThan(0);
      expect(r.resposta, "a frase inventada não vai para a tela").not.toContain(c.inventar);
    }
  });

  it("tempo e custo por pergunta ficam no orçamento (p95 e média)", () => {
    if (REAL || medidas.length < 150) return;
    const ms = medidas.map((m) => m.ms).sort((a, b) => a - b);
    const p95 = ms[Math.floor(ms.length * 0.95)];
    expect(p95).toBeLessThanOrEqual(ORCAMENTO.msP95);
    const media = medidas.reduce((s, m) => s + m.custoUsd, 0) / medidas.length;
    expect(media).toBeLessThanOrEqual(ORCAMENTO.custoUsd / 2);
  });

  void PESSOAS;
});

/* ───────── o relatório ───────── */

function relatorio(ms: Medida[]): string {
  const pct = (xs: number[], p: number) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; };
  const usd = (n: number) => `US$ ${n.toFixed(4).replace(".", ",")}`;
  const linha = (rotulo: string, xs: Medida[]) => {
    const custo = xs.map((m) => m.custoUsd), tempo = xs.map((m) => m.ms);
    const ok = xs.filter((m) => !m.falhas.length).length;
    return `| ${rotulo} | ${xs.length} | ${ok} | ${Math.round(pct(tempo, 0.5))} ms | ${Math.round(pct(tempo, 0.95))} ms | ${usd(custo.reduce((s, x) => s + x, 0) / xs.length)} | ${usd(Math.max(...custo))} |`;
  };
  const perfis = ["dono", "gestor", "financeiro", "tecnico"] as const;
  const tracos: Traco[] = ["erro", "voz", "giria", "nome", "periodo", "permissao", "nao_sabe", "acao"];
  const nomeTraco: Record<Traco, string> = { erro: "erro de português", voz: "voz", giria: "gíria do ramo", nome: "nome parecido", periodo: "período", permissao: "permissão", nao_sabe: "fora do Frivo", acao: "ação" };
  const total = ms.reduce((s, m) => s + m.custoUsd, 0);
  return [
    "# A prova da Frivo IA",
    "",
    `Gerado pelo teste \`tests/unit/frivo-ia-prova-pg.test.ts\` com o modelo ${REAL ? "de verdade" : "simulado"}, contra o banco de teste (agora = terça, 15/12/2026, 10:00).`,
    REAL
      ? "Tempo: do pedido à resposta, com a espera do modelo. Custo: os tokens que a API cobrou × preço do modelo do chat."
      : "Tempo: o lado do Frivo (a regra antes do modelo e as consultas no PostgreSQL local); a espera do modelo de verdade não entra. Custo: tokens estimados (1 token ≈ 3,5 caracteres) × preço do modelo do chat, com o cache das instruções.",
    "",
    "| Recorte | Perguntas | Certas | Tempo p50 | Tempo p95 | Custo médio | Custo máximo |",
    "| --- | --- | --- | --- | --- | --- | --- |",
    linha("Todas", ms),
    ...perfis.map((p) => linha(p === "tecnico" ? "Técnico" : p[0].toUpperCase() + p.slice(1), ms.filter((m) => m.caso.quem === p))),
    ...tracos.map((t) => linha(nomeTraco[t], ms.filter((m) => m.caso.tracos.includes(t)))),
    "",
    `Custo das 150 perguntas: ${usd(total)}. Por mil perguntas: US$ ${(total / ms.length * 1000).toFixed(2).replace(".", ",")}.`,
    "",
    "## Pergunta por pergunta",
    "",
    "| # | Quem | Pergunta | Ferramentas | Tempo | Custo | Resultado |",
    "| --- | --- | --- | --- | --- | --- | --- |",
    ...ms.map((m) => `| ${m.caso.id} | ${m.caso.quem} | ${m.caso.pergunta.replace(/\|/g, "/")} | ${m.caso.chamar.map((c) => c.ferramenta).join(", ") || "nenhuma"} | ${Math.round(m.ms)} ms | ${usd(m.custoUsd)} | ${m.falhas.length ? `falhou: ${m.falhas.join("; ").replace(/\|/g, "/")}` : "certa"} |`),
    "",
  ].join("\n");
}
