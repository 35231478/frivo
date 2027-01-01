/**
 * Cadastrar cliente, local e equipamentos numa frase só, no PostgreSQL real:
 *  1. o banco de frases: cada uma passa pelo chat com o modelo simulado, que manda os nomes como foram ditos, com o erro
 *     junto. O cartão é conferido campo a campo, o acerto é medido e nenhuma tabela muda;
 *  2. o Confirmar: grava uma vez só, usa o que já existe, e o Desfazer inativa só o que o cartão criou.
 * O documento docs/frivo-ia/cadastrar-frases.md sai daqui.
 *   PLACAR=1 PG_TESTE_URL="postgresql://…" npx vitest run tests/unit/frivo-ia-cadastrar-frases-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { criptografar } from "@/lib/crypto";
import { permissoesTotais } from "@/lib/permissoes";
import type { PropostaIA } from "@/lib/ia/proposta";
import { AGORA } from "./helpers/prova-ia/semente-fechar-os";
import { falaPede } from "@/lib/ia/falhas";
import { FRASES_CADASTRO, LEVAS, NAO_PEDE_CADASTRO, semearCadastro, type Dito, type Frase } from "./helpers/prova-ia/frases-cadastrar";
import { modeloSimulado } from "./helpers/prova-ia/modelo-simulado";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_ia_cadastrar_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const META = 0.98;
vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/push/eventos", async (orig) => ({ ...(await orig<typeof import("@/lib/push/eventos")>()), agendarPush: () => {} }));
const correio = vi.hoisted(() => ({ enviados: [] as any[], falha: null as string | null }));
vi.mock("resend", () => ({ Resend: class { emails = { send: async (m: any) => { if (correio.falha) return { error: { message: correio.falha } }; correio.enviados.push(m); return { data: { id: "1" } }; } }; } }));

const cru = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const FERRAMENTA = "preparar_cliente";

/** O que a pessoa vê no cartão */
function lido(p: PropostaIA) {
  const linha = (campo: string) => p.linhas.find((l) => l.startsWith(`${campo}: `))?.slice(campo.length + 2);
  const semJa = (s?: string) => s?.replace(/, já cadastrado$/, "");
  const equipamentos = p.linhas.reduce((n, l) => n + Number(/^(\d+) equipamentos: /.exec(l)?.[1] ?? (l.startsWith("Equipamento: ") ? 1 : 0)), 0);
  return { cliente: linha("Cliente novo") ?? semJa(linha("Cliente")), clienteNovo: !!linha("Cliente novo"), local: linha("Local novo") ?? semJa(linha("Local")), localNovo: !!linha("Local novo"), equipamentos, tudo: cru([...p.linhas, ...p.avisos].join(" | ")) };
}
/** Os trechos que têm de aparecer no cartão como foram ditos: endereço, ambiente, modelo, série, contato */
const noCartao = (d: Dito, novo: boolean) => [novo && d.documento, novo && d.email, ...Object.values(d.endereco ?? {}), ...(d.equipamentos ?? []).flatMap((e) => [e.ambiente, e.modelo, e.numeroSerie])].filter((x): x is string => !!x);

const ABERTURA = [
  "# Cadastrar cliente, local e equipamento: as frases de teste",
  "",
  "Gerado pelo teste `tests/unit/frivo-ia-cadastrar-frases-pg.test.ts`, contra o banco de teste. Clientes, documentos e endereços são fictícios.",
  "",
  "**O que foi medido:** o caminho do Frivo, da frase ao cartão. O modelo é simulado e passa os nomes como foram ditos, com o erro junto. O Frivo confere se houve pedido, procura o cliente e o local, entende o tipo, a marca e a capacidade e, na dúvida, pergunta.",
  "",
  "**O que não foi medido:** a leitura da frase pela IA de verdade, que a CI não chama.",
  "",
  "**Como o acerto foi medido:** em quatro levas de 50 frases, todas de quem não viu o código, cada uma medida antes de corrigir. A tabela seguinte mostra o resultado depois das correções.",
  "",
  "| Leva | Frases | Certas na primeira medição | O que foi corrigido depois |",
  "| --- | --- | --- | --- |",
  "| 1 | 50 | 10 | A regra que confere o pedido só conhecia os verbos de cadastrar. Agora vale o cliente novo e a anotação sem verbo, com tipo e marca, capacidade ou endereço. |",
  "| 2 | 50 | 6 | O mesmo, e o tipo ou a marca com erro de digitação. |",
  "| 3 | 50 | 39 | Abreviaturas (`hosp sta clara`, `evap.`, `p. teto`) e mais verbos. |",
  "| 4 | 50 | 40 | `Rua 18 de Maio` era lida como período, `os equipamentos` como OS e `Pavilhão Histórico` como histórico. |",
  "",
  "**Respostas corrigidas:** em 5 frases o que se esperava mudou, e não o código. Em 3 o tipo não está dito (`arzinho`, `de teto`, `embutido`), e o certo é perguntar. Em 1 o equipamento já estava cadastrado. Em 1 mudou só o texto da pergunta.",
  "",
  "**O outro lado:** em 100 perguntas e pedidos que não são este cadastro, também de quem não viu o código, a regra deixa passar 12. Todos têm o verbo de cadastrar, registrar, criar ou colocar, como `cadastra um fornecedor novo`. Nesses, quem escolhe a ferramenta é a IA, e nada é gravado sem o Confirmar.",
  "",
];
function resultadoDe(veio: any): string {
  if (veio.escolher) return `Pergunta qual ${veio.escolher}: ${veio.opcoes.join("; ")}`;
  if (veio.faltando) return `Pergunta ${veio.faltando}`;
  if (veio.erro) return `Avisa: ${veio.erro}`;
  return `${veio.cliente} (${veio.clienteNovo ? "novo" : "já cadastrado"}) · ${veio.local} (${veio.localNovo ? "novo" : "já cadastrado"}) · ${veio.equipamentos} equipamento${veio.equipamentos === 1 ? "" : "s"}`;
}

describe.skipIf(!URL_PG)("Frivo IA: cadastrar cliente, local e equipamento (PostgreSQL real)", () => {
  let prisma: any;
  const segredoAntes = process.env.AUTH_SECRET;
  const contexto = async () => ({ ...(await (await import("@/lib/ia/contexto-server")).contextoDaSessao())!, agora: AGORA });
  const preparar = async (entrada: Dito, fala: string) => (await (await import("@/lib/ia/ferramentas")).executarFerramenta(FERRAMENTA, { ...entrada }, { ...await contexto(), falas: [fala] }) as any).dados;
  const entrar = (extra: Record<string, unknown> = {}) => { sessao.atual = { user: { id: "u-e1", name: "Gestão", email: "x@x.exemplo", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), ...extra } }; };
  async function falar(x: Pick<Frase, "fala" | "dito">) {
    const { responderPergunta } = await import("@/lib/ia/assistente");
    const { cliente, pedidos } = modeloSimulado([{ ferramenta: FERRAMENTA, entrada: { ...x.dito } }]);
    const r = await responderPergunta({ pergunta: x.fala, ctx: await contexto(), cliente, historico: [] });
    return { ...r, paraOModelo: JSON.stringify(pedidos) };
  }
  async function confirmar(token: string, extra: Record<string, unknown> = {}) {
    const mod = await import("@/app/api/ia/acoes/route");
    const res = await mod.POST(new NextRequest("http://localhost/api/ia/acoes", { method: "POST", body: JSON.stringify({ token, ...extra }), headers: { "content-type": "application/json" } }));
    return { status: res.status, json: await res.json().catch(() => null) as any };
  }
  async function banco(): Promise<Record<string, string>> {
    const tabelas: { t: string }[] = await prisma.$queryRawUnsafe(`SELECT table_name AS t FROM information_schema.tables WHERE table_schema = '${SCHEMA}' AND table_type = 'BASE TABLE' ORDER BY 1`);
    const partes = tabelas.map(({ t }) => `SELECT '${t}' AS t, count(*)::text || ':' || coalesce(md5(string_agg(x::text, '|' ORDER BY x::text)), '') AS h FROM "${SCHEMA}"."${t}" x`);
    const l: { t: string; h: string }[] = await prisma.$queryRawUnsafe(partes.join(" UNION ALL "));
    return Object.fromEntries(l.map((x) => [x.t, x.h]));
  }

  beforeAll(async () => {
    process.env.AUTH_SECRET = "segredo-de-teste";
    vi.stubEnv("NEXTAUTH_URL", "http://localhost");
    vi.stubEnv("ENCRYPTION_KEY", "chave-de-teste");
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    prisma = (await import("@/lib/prisma")).prisma;
    vi.useFakeTimers({ toFake: ["Date"], now: AGORA });
    await semearCadastro(prisma, { chaveEmail: criptografar("chave-ficticia") });
  });
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: AGORA });
    vi.stubGlobal("fetch", vi.fn(async (u: unknown) => { throw new Error(`chamada para fora: ${String(u)}`); }));
    correio.enviados = []; correio.falha = null;
    entrar();
  });
  afterAll(async () => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    if (segredoAntes === undefined) delete process.env.AUTH_SECRET; else process.env.AUTH_SECRET = segredoAntes;
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`).catch(() => {});
    await prisma?.$disconnect();
  });

  /** A frase pelo chat: o que a pessoa viu, e se está certo */
  async function medir(x: Frase) {
    const r = await falar(x);
    expect(r.paraOModelo + JSON.stringify(r)).not.toContain("SIGILOSO");
    const p = r.propostas?.[0], c = x.certo;
    if (p) expect(r.paraOModelo).not.toContain(p.token);
    const veio: any = p ? lido(p) : await preparar(x.dito, x.fala);
    const barrada = !p && r.paraOModelo.includes("não pediu esta ação");
    const pergunta = veio.faltando ? cru(veio.faltando) : veio.escolher ? `qual ${veio.escolher}` : "";
    const certa = !barrada && ("pergunta" in c ? !p && pergunta.includes(cru(c.pergunta))
      : !!p && (c.clienteNovo ? cru(veio.cliente) === cru(c.cliente) : cru(c.cliente).includes(cru(veio.cliente))) && veio.clienteNovo === c.clienteNovo && (!c.local || (cru(veio.local) === cru(c.local) && veio.localNovo === c.localNovo)) && veio.equipamentos === c.equipamentos
        && noCartao(x.dito, c.clienteNovo).every((t) => veio.tudo.includes(cru(t))));
    return { certa, texto: barrada ? "Nada preparado: o pedido não foi reconhecido." : resultadoDe(veio) };
  }

  it("as frases: cada trecho está na fala como foi dito, e são pelo menos 100 diferentes", () => {
    expect(new Set(FRASES_CADASTRO.map((x) => x.fala)).size).toBeGreaterThanOrEqual(100);
    for (const x of FRASES_CADASTRO) for (const t of [x.dito.nome, x.dito.local, x.dito.email, ...(x.dito.equipamentos ?? []).flatMap((e) => [e.tipo, e.marca, e.ambiente])]) if (t) expect(cru(x.fala), `${x.fala} -> ${t}`).toContain(cru(t));
  });

  it("consulta e outro pedido com palavras parecidas: só passam os que já trazem o verbo de cadastrar", () => {
    expect(NAO_PEDE_CADASTRO.filter((x) => falaPede(FERRAMENTA, x) && !/cadastr|registra|cria |coloca /i.test(x))).toEqual([]);
  });

  it("o acerto do cartão em cada frase: a meta é 98% e nenhuma tabela muda", async () => {
    const antes = await banco();
    const porJeito = new Map<string, { certas: number; total: number }>(), porLeva: string[] = [], erradas: string[] = [], linhas: string[] = [];
    for (const [n, leva] of LEVAS.entries()) {
      let certas = 0;
      for (const x of leva) {
        const m = await medir(x), j = porJeito.get(x.jeito) ?? { certas: 0, total: 0 };
        j.total++;
        if (m.certa) { j.certas++; certas++; } else erradas.push(`${x.fala}\n    veio ${m.texto}\n   certo ${JSON.stringify(x.certo)}`);
        porJeito.set(x.jeito, j);
        linhas.push(`| ${linhas.length + 1} | ${x.jeito} | ${x.fala} | ${m.certa ? m.texto : "Errou"} |`);
      }
      porLeva.push(`leva ${n + 1}: ${certas} de ${leva.length}`);
    }
    expect(await banco()).toEqual(antes);
    const certas = [...porJeito.values()].reduce((s, n) => s + n.certas, 0), total = FRASES_CADASTRO.length;
    if (process.env.PLACAR) console.log([`ACERTO ${certas} de ${total}`, ...porLeva, ...erradas].join("\n"));
    const doc = [
      ...ABERTURA, "| Jeito de falar | Cartão certo |", "| --- | --- |", ...[...porJeito].map(([j, n]) => `| ${j} | ${n.certas} de ${n.total} |`), `| Todas | ${certas} de ${total} |`,
      "", "## Frase por frase", "", "| # | Jeito | Frase | O que o chat prepara |", "| --- | --- | --- | --- |", ...linhas, "",
    ].join("\n");
    const arquivo = path.join(RAIZ, "docs/frivo-ia/cadastrar-frases.md");
    if (process.env.PLACAR) writeFileSync(arquivo, doc);
    expect(certas / total, erradas.join("\n")).toBeGreaterThanOrEqual(META);
    expect(readFileSync(arquivo, "utf8")).toBe(doc);
  }, 180_000);

  const cartao = async (entrada: Dito, fala = "cadastra"): Promise<PropostaIA> => {
    const r = await preparar(entrada, fala);
    expect(r.proposta, JSON.stringify(r)).toBeTruthy();
    return r.proposta;
  };
  const contar = async () => [await prisma.cliente.count({ where: { ativo: true } }), await prisma.unidade.count({ where: { ativo: true, cliente: { ativo: true } } }), await prisma.equipamento.count({ where: { ativo: true } })];

  it("cliente, local e equipamentos novos: confirmar duas vezes grava uma; o Desfazer inativa só o que o cartão criou", async () => {
    const antes = await contar();
    const p = await cartao({
      nome: "mercearia da praça", telefone: "62 99888-7766", email: "contato@mercearia.exemplo", local: "loja do centro", endereco: { logradouro: "rua 15", numero: "230", bairro: "centro", cidade: "goiânia", estado: "go", cep: "74000-000" },
      equipamentos: [{ tipo: "split", marca: "eljin", capacidade: "12 mil btus", ambiente: "salão", quantidade: 2 }, { tipo: "câmara fria", marca: "metalfrio", modelo: "MF-900", ambiente: "estoque", numeroSerie: "CF-10" }],
    });
    expect(p.titulo).toBe("Novo cadastro");
    expect(p.linhas).toEqual([
      "Cliente novo: Mercearia da Praça", "Tipo: Pessoa jurídica", "Celular: (62) 99888-7766", "E-mail: contato@mercearia.exemplo", "Local novo: Loja do Centro",
      "Endereço: Rua 15, 230 · Centro · Goiânia/GO · CEP 74000-000",
      "2 equipamentos: Split Hi-Wall (parede), Elgin, 12.000 BTU/h, Salão", "Equipamento: Câmara Fria/Refrigeração, Metalfrio, modelo MF-900, série CF-10, Estoque",
    ]);
    expect(p.avisos).toEqual(["Sem o modelo. Complete na ficha do equipamento."]);
    expect(await contar()).toEqual(antes);
    const [a, b] = await Promise.all([confirmar(p.token), confirmar(p.token)]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    const feito = (a.status === 200 ? a : b).json.feito;
    expect(feito.texto).toBe("Cadastrados: cliente Mercearia da Praça, local Loja do Centro e 3 equipamentos.");
    expect(await contar()).toEqual([antes[0] + 1, antes[1] + 1, antes[2] + 3]);
    const c = await prisma.cliente.findFirst({ where: { empresaId: "e1", nome: "Mercearia da Praça" }, include: { unidades: { include: { equipamentos: { orderBy: { marca: "asc" } } } } } });
    expect(feito.href).toBe(`/clientes/${c.id}`);
    expect(c.unidades.map((u: any) => [u.nome, u.principal, u.logradouro, u.numero, u.cidade, u.estado, u.equipamentos.map((e: any) => [e.tipo, e.marca, e.modelo, e.capacidade, e.setor, e.numeroSerie])])).toEqual([[
      "Loja do Centro", true, "Rua 15", "230", "Goiânia", "GO",
      [["AR_CONDICIONADO_SPLIT", "Elgin", "Não informado", "12.000 BTU/h", "Salão", null], ["AR_CONDICIONADO_SPLIT", "Elgin", "Não informado", "12.000 BTU/h", "Salão", null], ["CAMARA_FRIA", "Metalfrio", "MF-900", null, "Estoque", "CF-10"]],
    ]]);
    expect(feito.desfazer.texto).toBe("Ficam inativos no cadastro: cliente e 3 equipamentos.");
    expect((await confirmar(feito.desfazer.token)).json.feito.texto).toBe("Inativados: cliente e 3 equipamentos.");
    expect(await contar()).toEqual(antes);
  });

  it("só o endereço: ele é o do cliente, e o local principal nasce com o nome do cliente, como na tela", async () => {
    const p = await cartao({ nome: "Ótica Visão", endereco: { logradouro: "Rua 3", numero: "77" } });
    expect([p.linhas, p.avisos]).toEqual([["Cliente novo: Ótica Visão", "Tipo: Pessoa jurídica", "Local novo: Ótica Visão", "Endereço: Rua 3, 77"], ["Endereço sem a cidade. Complete no cadastro do cliente."]]);
    expect((await confirmar(p.token)).json.feito.texto).toBe("Cadastrados: cliente Ótica Visão e local Ótica Visão.");
    const c = await prisma.cliente.findFirst({ where: { empresaId: "e1", nome: "Ótica Visão" }, include: { unidades: true } });
    expect([c.endereco, c.numero, c.unidades.map((u: any) => [u.nome, u.principal, u.logradouro])]).toEqual(["Rua 3", "77", [["Ótica Visão", true, "Rua 3"]]]);
  });

  it("a empresa exige o CEP: ele vale para o cliente e para o local com nome, que são o mesmo lugar", async () => {
    await prisma.configuracao.updateMany({ where: { empresaId: "e1" }, data: { clienteCepObrigatorio: true } });
    expect((await preparar({ nome: "Loja Rosa", local: "Matriz" }, "x")).erro).toMatch(/CEP/);
    const p = await cartao({ nome: "Loja Rosa", local: "Matriz", endereco: { logradouro: "Rua 9", numero: "4", cep: "74000-100" } });
    expect((await confirmar(p.token)).json.feito.texto).toBe("Cadastrados: cliente Loja Rosa e local Matriz.");
    const c = await prisma.cliente.findFirst({ where: { empresaId: "e1", nome: "Loja Rosa" }, include: { unidades: true } });
    expect([c.endereco, c.unidades.map((u: any) => [u.nome, u.principal, u.logradouro])]).toEqual(["Rua 9", [["Matriz", true, "Rua 9"]]]);
    await prisma.configuracao.updateMany({ where: { empresaId: "e1" }, data: { clienteCepObrigatorio: false } });
  });

  it("o que já existe é usado, não repetido: o cartão diz, e o Desfazer não mexe nele", async () => {
    const antes = await contar();
    const p = await cartao({ nome: "padaria pao quente", telefone: "62 3333-4444", local: "loja 2", equipamentos: [{ tipo: "k7", marca: "lg", capacidade: "24k" }] });
    expect(p.linhas).toEqual(["Cliente: Padaria Pão Quente, já cadastrado", "Local novo: Loja 2", "Equipamento: Cassete, LG, 24.000 BTU/h"]);
    expect(p.avisos).toEqual(["O cadastro de Padaria Pão Quente não muda: documento, telefone e e-mail ficam como estão.", "Locais já cadastrados: Sede.", "Local sem endereço. Complete no cadastro do cliente.", "Sem o modelo. Complete na ficha do equipamento."]);
    const { feito } = (await confirmar(p.token)).json;
    expect(feito.texto).toBe("Cadastrados em Padaria Pão Quente: local Loja 2 e equipamento LG 24.000 BTU/h.");
    expect(await contar()).toEqual([antes[0], antes[1] + 1, antes[2] + 1]);
    expect((await prisma.cliente.findUnique({ where: { id: "c-pao" } })).telefone).toBeNull();
    expect((await confirmar(feito.desfazer.token)).json.feito.texto).toBe("Inativados: local e equipamento.");
    expect(await contar()).toEqual(antes);

    // No local que já existe, com a série já cadastrada: só o novo entra, com o aviso do mesmo ambiente
    const q = await cartao({ nome: "Pão Quente", equipamentos: [{ tipo: "split", marca: "Elgin", numeroSerie: "sn-4471" }, { tipo: "split", marca: "Gree", ambiente: "atendimento" }] });
    expect(q.linhas).toEqual(["Cliente: Padaria Pão Quente, já cadastrado", "Local: Sede, já cadastrado", "Equipamento: Split Hi-Wall (parede), Gree, Atendimento"]);
    expect(q.avisos.slice(0, 2)).toEqual(["Já cadastrado, fica como está: Elgin HWFL12, série sn-4471, Atendimento.", "Já há equipamento no mesmo ambiente: Atendimento, Elgin HWFL12."]);
    const r = (await confirmar(q.token)).json.feito;
    expect(r.texto).toBe("Cadastrado em Padaria Pão Quente, Sede: equipamento Gree.");
    expect(r.desfazer.texto).toBe("O equipamento fica inativo no cadastro.");
    expect((await confirmar(r.desfazer.token)).json.feito.texto).toBe("Equipamento inativado.");
    expect(await contar()).toEqual(antes);
  });

  it("na dúvida, pergunta: nome parecido, local parecido, o que falta e o que a tela recusaria", async () => {
    const split = [{ tipo: "split", marca: "LG" }], sede = { local: "Sede", equipamentos: split };
    expect(await preparar({ nome: "Bom Preço", ...sede }, "split LG na sede do Bom Preço")).toEqual({ escolher: "cadastro", opcoes: ["Mercado Bom Preço (Cliente)", "Mercado Bom Preço Filial (Cliente)", "Cadastro novo"] });
    // A opção tocada vale: o cadastro escolhido, ou um novo com o aviso do parecido
    expect((await cartao({ nome: "Mercado Bom Preço Filial (Cliente)", ...sede })).linhas[0]).toBe("Cliente: Mercado Bom Preço Filial, já cadastrado");
    const novo = await cartao({ nome: "Bom Preço", ...sede }, "Cadastro novo");
    expect([novo.linhas[0], novo.avisos[0]]).toEqual(["Cliente novo: Bom Preço", "Nome parecido já cadastrado: Mercado Bom Preço, Mercado Bom Preço Filial."]);
    expect(await preparar({ nome: "Escola Horizonte", equipamentos: split }, "x")).toEqual({ escolher: "local", opcoes: ["Anexo", "Prédio principal"] });
    for (const [entrada, pergunta] of [
      [{ nome: "Loja Nova", equipamentos: split }, "o local do cliente (o nome ou o endereço)"],
      [{ nome: "Loja Nova", local: "Sede", equipamentos: [{ tipo: "split" }] }, "a marca do equipamento"],
      [{ nome: "Loja Nova", local: "Sede", equipamentos: [...split, { tipo: "cassete", ambiente: "sala 2" }] }, "a marca do equipamento (cassete, sala 2)"],
      [{ nome: "Loja Nova", local: "Sede", equipamentos: [{ tipo: "ar condicionado", marca: "LG" }] }, "o tipo do equipamento: split, cassete, piso-teto ou outro"],
      [{ nome: "Loja Nova", local: "Sede", telefone: "98888-0000" }, "o telefone com o DDD"],
      [{ nome: "Loja Nova", endereco: { logradouro: "Rua 1", cep: "7400" } }, "o CEP com os 8 números"],
      [{ nome: "Loja Nova", endereco: { bairro: "Centro" } }, "a rua ou o CEP do endereço"],
      [{ nome: "Santa Clara", endereco: { logradouro: "Rua 1" } }, "o nome do local novo"],
      [{ nome: "Loja Nova", local: "Sede", equipamentos: [{ tipo: "split", marca: "LG", numeroSerie: "A1", quantidade: 2 }] }, "o número de série de cada equipamento"],
    ] as [Dito, string][]) expect(await preparar(entrada, "x"), JSON.stringify(entrada)).toEqual({ faltando: pergunta });
    expect((await preparar({ nome: "Santa Clara", local: "sede" }, "x")).erro).toBe("Santa Clara já tem o local Sede.");
    expect((await preparar({ nome: "Santa Clara", equipamentos: [{ tipo: "split", marca: "Elgin", numeroSerie: "SN-4471" }] }, "x")).erro).toBe("Já existe um equipamento com a série SN-4471: Elgin HWFL12.");
    expect((await preparar({ nome: "Loja Nova", local: "Sede", documento: "11.111.111/1111-11" }, "x")).erro).toMatch(/^CNPJ inválido/);
    expect((await preparar({ nome: "Loja Nova", local: "Sede", equipamentos: [{ ...split[0], quantidade: 9 }, { ...split[0], quantidade: 9 }] }, "x")).erro).toBe("São até 10 equipamentos por vez. Para mais, use Importações.");
    // Série da outra empresa não aparece nem atrapalha
    expect((await cartao({ nome: "Santa Clara", equipamentos: [{ tipo: "split", marca: "Elgin", numeroSerie: "SN-9999" }] })).linhas[2]).toContain("série SN-9999");
  });

  it("o cadastro mudou depois do cartão: nada é gravado; uma rota recusou no meio: a resposta diz o que entrou", async () => {
    const split = [{ tipo: "split", marca: "LG", numeroSerie: "LG-1" }];
    const a = await cartao({ nome: "Loja Azul", local: "Sede", equipamentos: split }), b = await cartao({ nome: "Loja Azul", local: "Sede" });
    expect((await confirmar(b.token)).status).toBe(200);
    const antes = await contar();
    expect(await confirmar(a.token)).toMatchObject({ status: 409, json: { erro: "Loja Azul já está cadastrado." } });
    const c = await cartao({ nome: "Escola Horizonte", local: "Anexo", equipamentos: split });
    await prisma.unidade.update({ where: { id: "un-esc-anexo" }, data: { ativo: false } });
    expect(await confirmar(c.token)).toMatchObject({ status: 409, json: { erro: "O cadastro mudou depois que o cartão foi preparado. Peça de novo no chat." } });
    await prisma.unidade.update({ where: { id: "un-esc-anexo" }, data: { ativo: true } });
    expect(await contar()).toEqual(antes);

    // O tipo desligado entre o cartão e o Confirmar: a rota recusa só o equipamento
    await prisma.tipoEquipamentoCustom.create({ data: { id: "tq", empresaId: "e1", nome: "Self duplo" } });
    const d = await cartao({ nome: "Loja Verde", local: "Sede", equipamentos: [{ tipo: "self duplo", marca: "Trane" }] });
    await prisma.tipoEquipamentoCustom.delete({ where: { id: "tq" } });
    const r = await confirmar(d.token);
    expect(r.json.feito.texto).toMatch(/^Cadastrado em parte: cliente Loja Verde e local Sede\. Falta 1 equipamento: /);
    expect(r.json.feito.desfazer.texto).toBe("O cliente fica inativo no cadastro.");
  });

  it("a permissão é a da tela: sem a de equipamento, não prepara nem confirma; sem a de inativar, não há Desfazer", async () => {
    const entrada: Dito = { nome: "Loja Cinza", local: "Sede", equipamentos: [{ tipo: "split", marca: "LG" }] }, p = await cartao(entrada);
    const sem = (m: string, a: string) => { const x: any = permissoesTotais(); x[m] = { ...x[m], [a]: false }; return x; };
    const antes = await contar();
    entrar({ role: "ATENDIMENTO", permissoes: sem("equipamentos", "criar") });
    expect((await preparar(entrada, "cadastra")).erro).toBe("Sem permissão para cadastrar equipamento. Fale com o administrador.");
    expect((await confirmar(p.token)).status).toBe(403);
    entrar({ role: "ATENDIMENTO", permissoes: sem("clientes", "editar") });
    expect((await preparar({ nome: "Santa Clara", local: "Anexo B" }, "cadastra")).erro).toBe("Sem permissão para cadastrar local. Fale com o administrador.");
    expect(await contar()).toEqual(antes);
    entrar({ role: "ATENDIMENTO", permissoes: sem("equipamentos", "excluir") });
    expect((await confirmar((await cartao(entrada)).token)).json.feito.desfazer).toBeUndefined();
  });
});
