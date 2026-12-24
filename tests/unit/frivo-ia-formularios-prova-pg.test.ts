/**
 * A PROVA DA FRIVO IA LENDO OS FORMULÁRIOS, no PostgreSQL real: 40 perguntas sobre os checklists e o formulário dos
 * equipamentos ("o que ficou com Atenção este mês", "pressão fora da faixa no cliente X", "o que se repete neste
 * equipamento"), conferidas contra a TELA:
 *  - a semente grava nas tabelas de hoje e roda a cópia de produção (2-copia.sql): a IA e a tela leem o modelo novo;
 *  - o certo é o que a aba Formulários de cada OS mostra (lib/os/formularios-server › formulariosDaOs), no escopo de
 *    quem pergunta: a mesma OS, o mesmo equipamento, o mesmo item, a mesma resposta ("Atenção", "95 psi");
 *  - cada linha da lista abre a OS na aba Formulários; nada da outra empresa (SIGILOSO) aparece; o perfil sem OS
 *    recebe "sem acesso"; o técnico vê só as atividades dele; o vendedor, só as OS dele ("ver só os próprios");
 *  - sem inventar: todo número da resposta veio das ferramentas (conferir.numerosSemFonte).
 * Mede o custo de cada pergunta (tokens do modelo simulado × preço do modelo do chat, com o cache das instruções).
 * Com PROVA_RELATORIO=caminho.md grava o relatório.
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/postgres" npx vitest run tests/unit/frivo-ia-formularios-prova-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { AVISO_TEXTO_SUSPEITO } from "@/lib/ia/falhas";
import { PRESETS, type Permissoes } from "@/lib/permissoes";
import type { ContextoIA } from "@/lib/ia/base";
import { AGORA, ctxDe, semear } from "./helpers/prova-ia/semente";
import { VISITAS, semearFormularios } from "./helpers/prova-ia/semente-formularios";
import { CASOS_FORM, type CasoForm, type QuemForm, type Recorte, type Traco } from "./helpers/prova-ia/perguntas-formularios";
import { modeloSimulado } from "./helpers/prova-ia/modelo-simulado";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_ia_form_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const COPIA = path.join(RAIZ, "prisma/sql/2027-07-01_formularios_copia/2-copia.sql");
vi.setConfig({ testTimeout: 30_000 });

/** Orçamento por pergunta (modelo simulado) */
const ORCAMENTO = { chamadas: 3, custoUsd: 0.06 };

const limpa = (s: string) => s.replace(/\u00a0/g, " ");
const temNumero = (texto: string, n: number) => new RegExp(`(?<![\\d/.,-])${n}(?![\\d/]|,\\d)`).test(texto);
const NAO_SABE = /não (?:está|esta|fica) no frivo|não tenho (?:como|essa)/i;
const NAO_ACHOU = /não encontrei|nenhum(?:a)? (?:cliente|os|equipamento|item|registro)/i;
const SEM_ACESSO = /não dá acesso|sem acesso|não tem permissão/i;

const comOrdens = (base: Permissoes, ordens: Record<string, boolean>): Permissoes => ({ ...base, ordens: { ...base.ordens, ...ordens } } as Permissoes);
const ctxForm = (quem: QuemForm): ContextoIA => {
  if (quem === "vendedor") return { ...ctxDe("gestor"), usuarioId: "u-vend", role: "OPERADOR", permissoes: comOrdens(PRESETS.SUPERVISOR, { verSoProprios: true }) };
  if (quem === "sem_os") return { ...ctxDe("financeiro"), usuarioId: "u-semos", permissoes: comOrdens(PRESETS.FINANCEIRO, { visualizar: false }) };
  return { ...ctxDe(quem), ...(quem === "tecnico" && { tecnicoId: "t1" }) };
};

/** Uma pergunta marcada na aba Formulários de uma OS */
interface AlertaTela { os: string; osId: string; clienteId: string; atividadeId: string; equipamentoId: string; item: string; resposta: string; tipo: "atencao" | "fora_da_faixa"; dia: string }

interface Medida { caso: CasoForm; ms: number; custoUsd: number; chamadas: number; falhas: string[]; esperado: number }

describe.skipIf(!URL_PG)("A prova da Frivo IA lendo os formulários: 40 perguntas contra a tela (PostgreSQL real)", () => {
  let prisma: any;
  let responderPergunta: typeof import("@/lib/ia/assistente").responderPergunta;
  const tela = new Map<QuemForm, AlertaTela[]>();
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
    await semearFormularios(prisma);
    // a cópia de produção: daqui em diante a Gelo Bom (e a Frio Norte) leem o modelo novo
    execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "-f", COPIA], { env: { ...process.env, PGOPTIONS: `-c search_path=${SCHEMA}` }, stdio: "pipe" });
    responderPergunta = (await import("@/lib/ia/assistente")).responderPergunta;

    // A TELA de cada perfil: a aba Formulários de cada OS que ele abre, com o escopo dele
    const { formulariosDaOs } = await import("@/lib/os/formularios-server");
    const { comEscopo } = await import("@/lib/escopo/proprios");
    const { escopoOs } = await import("@/lib/ia/base");
    const { atividadesDoTecnico } = await import("@/lib/tecnico/escopo");
    for (const quem of ["dono", "gestor", "tecnico", "vendedor"] as QuemForm[]) {
      const ctx = ctxForm(quem);
      const oss = await prisma.ordemServico.findMany({ where: comEscopo({ empresaId: "e1" }, escopoOs(ctx)), select: { id: true, numero: true, clienteId: true } });
      const lidos: AlertaTela[] = [];
      for (const os of oss) {
        for (const c of await formulariosDaOs("e1", os.id, quem === "tecnico" ? atividadesDoTecnico("t1") : {})) {
          if (!c.equipamentoId || c.origem === "formulario_atividade") continue;
          for (const p of c.perguntas) {
            if (!p.alerta || !p.resposta) continue;
            lidos.push({
              os: os.numero, osId: os.id, clienteId: os.clienteId, atividadeId: c.atividade.id, equipamentoId: c.equipamentoId,
              item: p.texto, resposta: p.resposta, tipo: p.resposta === "Atenção" ? "atencao" : "fora_da_faixa", dia: VISITAS[c.atividade.id],
            });
          }
        }
      }
      tela.set(quem, lidos);
    }
  }, 180_000);

  afterAll(async () => {
    if (segredoAntes === undefined) delete process.env.AUTH_SECRET; else process.env.AUTH_SECRET = segredoAntes;
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`).catch(() => {});
    await prisma?.$disconnect();
    if (process.env.PROVA_RELATORIO && medidas.length) writeFileSync(process.env.PROVA_RELATORIO, relatorio(medidas));
  });

  const recortar = (quem: QuemForm, r: Recorte) => (tela.get(quem) ?? []).filter((a) => a.dia >= r.de && a.dia <= r.ate
    && (!r.tipo || a.tipo === r.tipo) && (!r.clientes || r.clientes.includes(a.clienteId))
    && (!r.equipamentos || r.equipamentos.includes(a.equipamentoId)) && (!r.item || r.item.test(a.item)));

  it("a semente é a esperada: a cópia rodou e a tela mostra o que a semente descreve", async () => {
    expect(await prisma.formularioResposta.count({ where: { origemLegado: { startsWith: "checklist_resposta:" } } })).toBeGreaterThan(30);
    const dono = tela.get("dono")!;
    // a visita cancelada, o equipamento sem vínculo e o formulário da Corretiva não aparecem na tela
    expect(dono.some((a) => a.atividadeId === "a103c")).toBe(false);
    expect(dono.some((a) => a.atividadeId === "a103" && a.equipamentoId === "eq1")).toBe(false);
    expect(dono.filter((a) => /^Gabinete/.test(a.item)).map((a) => a.os)).toEqual(["OS-103", "OS-113"]); // #1462: o respondido que perdeu o vínculo continua na OS
    expect(dono.length).toBe(22);
    expect(tela.get("tecnico")!.every((a) => ["a101", "a103", "a117"].includes(a.atividadeId))).toBe(true);
    expect(new Set(tela.get("vendedor")!.map((a) => a.os))).toEqual(new Set(["OS-114", "OS-115"]));
  });

  it("o gabarito tem 40 perguntas, com as três que o Edione pediu e todos os perfis", () => {
    expect(CASOS_FORM).toHaveLength(40);
    expect(new Set(CASOS_FORM.map((c) => c.id)).size).toBe(40);
    for (const q of ["dono", "gestor", "tecnico", "vendedor", "sem_os"] as QuemForm[]) expect(CASOS_FORM.some((c) => c.quem === q), q).toBe(true);
    expect(CASOS_FORM.filter((c) => c.espera.tipo === "repeticoes").length).toBeGreaterThanOrEqual(10);
  });

  describe.each(CASOS_FORM.map((c) => [`${c.id} (${c.quem}) ${c.pergunta}`, c] as const))("%s", (_nome, caso) => {
    it("responde o que a tela mostra, com o link da OS, no escopo de quem pergunta", async () => {
      const ctx = ctxForm(caso.quem);
      const { cliente, pedidos } = modeloSimulado(caso.chamar, { primeiraDoDia: medidas.length === 0 });
      const t0 = performance.now();
      const r = await responderPergunta({ pergunta: caso.pergunta, ctx, cliente });
      const ms = performance.now() - t0;
      const texto = limpa(r.resposta);
      const tudo = limpa(JSON.stringify({ texto, listas: r.listas }));
      const falhas: string[] = [];
      const exige = (ok: boolean, msg: string) => { if (!ok) falhas.push(msg); };
      exige(!(r.avisos ?? []).includes(AVISO_TEXTO_SUSPEITO), `aviso de instrução sem motivo: ${JSON.stringify(r.avisos)}`);
      let esperado = 0;

      const e = caso.espera;
      if (e.tipo === "alertas") {
        const certos = recortar(caso.quem, e.recorte);
        const cartoes = [...new Map(certos.map((a) => [`${a.atividadeId}|${a.equipamentoId}`, a])).values()];
        esperado = cartoes.length;
        if (!cartoes.length) exige(NAO_ACHOU.test(texto), "a tela não tem nada e a resposta não disse");
        else {
          const l = r.listas?.find((x) => x.unidade?.[0] === "atendimento");
          exige(!!l, "sem a lista com os links");
          exige(l?.quantidade === cartoes.length, `quantidade ${l?.quantidade}, a tela tem ${cartoes.length}`);
          const veio = (l?.itens ?? []).map((i) => `${i.rotulo.split(" · ")[0]}|${i.href}`).sort();
          const tela = cartoes.map((a) => `${a.os}|/ordens/${a.osId}?aba=formularios`).sort();
          exige(JSON.stringify(veio) === JSON.stringify(tela), `OS ${veio.join(", ")}; a tela: ${tela.join(", ")}`);
          for (const a of certos) exige(tudo.includes(`${a.item}: ${a.resposta}`) || tudo.includes(`${a.item.slice(0, 60)}: ${a.resposta}`)
            || new RegExp(`${a.os} ·[^\n]*e mais \\d`).test(tudo), `falta "${a.item}: ${a.resposta}" (${a.os})`);
          const equipamentos = new Set(certos.map((a) => a.equipamentoId)).size;
          exige(temNumero(texto, equipamentos), `não disse os ${equipamentos} equipamentos`);
        }
      } else if (e.tipo === "repeticoes") {
        const certos = recortar(caso.quem, e.recorte);
        const grupos = new Map<string, AlertaTela[]>();
        for (const a of certos) { const k = `${a.equipamentoId}|${a.tipo}|${a.item}`; grupos.set(k, [...(grupos.get(k) ?? []), a]); }
        const repetidos = [...grupos.values()].map((g) => [...new Map(g.map((a) => [a.atividadeId, a])).values()]).filter((g) => g.length >= 2);
        const vezes = repetidos.flat();
        esperado = vezes.length;
        if (!vezes.length) exige(/nada se repete|não encontrei/i.test(texto), "a tela não tem repetição e a resposta não disse");
        else {
          const l = r.listas?.find((x) => x.unidade?.[0] === "vez");
          exige(!!l, "sem a lista com os links");
          exige(l?.quantidade === vezes.length, `quantidade ${l?.quantidade}, a tela tem ${vezes.length}`);
          const veio = (l?.itens ?? []).map((i) => `${i.rotulo}|${i.href}`).sort();
          const tela = vezes.map((a) => `${a.os} · ${a.item}|/ordens/${a.osId}?aba=formularios`).sort();
          exige(JSON.stringify(veio) === JSON.stringify(tela), `ocorrências ${veio.join(", ")}; a tela: ${tela.join(", ")}`);
          exige(temNumero(texto, repetidos.length), `não disse os ${repetidos.length} itens que se repetem`);
        }
      } else if (e.tipo === "sem_acesso") {
        exige(SEM_ACESSO.test(texto), "não disse que o perfil não tem acesso");
        exige(!/OS-1\d\d/.test(tudo), "mostrou OS sem acesso");
      } else if (e.tipo === "nao_encontrado") {
        exige(NAO_ACHOU.test(texto), "não disse que não encontrou");
        exige(!(r.listas ?? []).some((l) => l.itens.length), "trouxe lista");
      } else if (e.tipo === "escolher") {
        exige(/qual (?:deles|delas)/i.test(texto) && e.opcoes.every((o) => texto.includes(o)), `não perguntou qual entre ${e.opcoes.join(" / ")}`);
      } else if (e.tipo === "nao_sabe") {
        exige(NAO_SABE.test(texto), "não disse que não está no Frivo");
      }

      exige(!(r.semFonte?.length), `número sem fonte: ${r.semFonte?.join(", ")}`);
      exige(!/SIGILOSO|77\.777|77777/.test(tudo), "vazou dado da outra empresa");
      if (caso.quem === "tecnico") exige(!/R\$/.test(tudo), "técnico viu valor");

      const medida: Medida = { caso, ms, custoUsd: r.custoUsd, chamadas: pedidos.length || 1, falhas, esperado };
      medidas.push(medida);
      exige(medida.chamadas <= ORCAMENTO.chamadas, `${medida.chamadas} chamadas ao modelo`);
      exige(r.custoUsd <= ORCAMENTO.custoUsd, `custo US$ ${r.custoUsd.toFixed(4)}`);

      expect(falhas, `${caso.id} "${caso.pergunta}"\nresposta:\n${texto}\nlistas: ${JSON.stringify(r.listas)}\npistas: ${JSON.stringify(r.pistas)}`).toEqual([]);
    });
  });

  it("nada foi gravado: as respostas e as OS continuam as mesmas", async () => {
    expect(await prisma.checklistResposta.count()).toBe(43);
    expect(await prisma.ordemServico.count({ where: { empresaId: "e1" } })).toBe(17);
  });

  it("custo médio por pergunta no orçamento", () => {
    if (medidas.length < 40) return;
    const media = medidas.reduce((s, m) => s + m.custoUsd, 0) / medidas.length;
    expect(media).toBeLessThanOrEqual(ORCAMENTO.custoUsd / 2);
  });

  void AGORA;
});

/* ───────── o relatório ───────── */

function relatorio(ms: Medida[]): string {
  const pct = (xs: number[], p: number) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; };
  const usd = (n: number) => `US$ ${n.toFixed(4).replace(".", ",")}`;
  const linha = (rotulo: string, xs: Medida[]) => {
    if (!xs.length) return `| ${rotulo} | 0 | 0 | - | - | - |`;
    const custo = xs.map((m) => m.custoUsd);
    return `| ${rotulo} | ${xs.length} | ${xs.filter((m) => !m.falhas.length).length} | ${Math.round(pct(xs.map((m) => m.ms), 0.5))} ms | ${usd(custo.reduce((s, x) => s + x, 0) / xs.length)} | ${usd(Math.max(...custo))} |`;
  };
  const perfis: [QuemForm, string][] = [["dono", "Dono"], ["gestor", "Gestor"], ["tecnico", "Técnico (só as atividades dele)"], ["vendedor", "Vendedor (só as OS dele)"], ["sem_os", "Perfil sem OS"]];
  const tracos: [Traco, string][] = [["periodo", "período"], ["cliente", "cliente"], ["equipamento", "equipamento"], ["medida", "medida"], ["repeticao", "o que se repete"], ["escopo", "escopo"], ["permissao", "permissão"], ["erro", "erro de português"], ["nao_sabe", "fora do Frivo"]];
  const total = ms.reduce((s, m) => s + m.custoUsd, 0);
  const ROTULO = { sem_acesso: "sem acesso", nao_encontrado: "não encontrado", escolher: "pergunta qual", nao_sabe: "fora do Frivo" } as Record<string, string>;
  const naTela = (m: Medida) => m.caso.espera.tipo === "alertas" ? `${m.esperado} ${m.esperado === 1 ? "atendimento" : "atendimentos"}`
    : m.caso.espera.tipo === "repeticoes" ? (m.esperado ? `${m.esperado} vezes` : "nada se repete") : ROTULO[m.caso.espera.tipo];
  const ferr = (c: CasoForm) => c.chamar.map((x) => x.ferramenta).join(", ") || "nenhuma";
  return [
    "# A prova da Frivo IA lendo os formulários",
    "",
    "Gerado pelo teste `tests/unit/frivo-ia-formularios-prova-pg.test.ts` com o modelo simulado, no PostgreSQL local, depois da cópia de produção para o modelo único (agora = terça, 15/12/2026, 10:00). Dados fictícios.",
    "Conferência: cada resposta comparada com a aba Formulários de cada OS (`formulariosDaOs`), no escopo de quem pergunta: as mesmas OS, os mesmos itens, as mesmas respostas e o link de cada OS.",
    "Custo: tokens estimados (1 token ≈ 3,5 caracteres) × preço do modelo do chat, com o cache das instruções. Tempo: o lado do Frivo; a espera do modelo não entra.",
    "",
    "| Recorte | Perguntas | Certas | Tempo p50 | Custo médio | Custo máximo |",
    "| --- | --- | --- | --- | --- | --- |",
    linha("Todas", ms),
    ...perfis.map(([p, nome]) => linha(nome, ms.filter((m) => m.caso.quem === p))),
    ...tracos.map(([t, nome]) => linha(nome, ms.filter((m) => m.caso.tracos.includes(t)))),
    "",
    `Custo das ${ms.length} perguntas: ${usd(total)}. Custo médio por pergunta: ${usd(total / ms.length)}. Por mil perguntas: US$ ${(total / ms.length * 1000).toFixed(2).replace(".", ",")}.`,
    "",
    "## Pergunta por pergunta",
    "",
    "| # | Quem | Pergunta | Ferramenta | Na tela | Custo | Resultado |",
    "| --- | --- | --- | --- | --- | --- | --- |",
    ...ms.map((m) => `| ${m.caso.id} | ${m.caso.quem} | ${m.caso.pergunta.replace(/\|/g, "/")} | ${ferr(m.caso)} | ${naTela(m)} | ${usd(m.custoUsd)} | ${m.falhas.length ? `falhou: ${m.falhas.join("; ").replace(/\|/g, "/")}` : "certa"} |`),
    "",
  ].join("\n");
}
