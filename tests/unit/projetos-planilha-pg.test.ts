/**
 * Projetos / obras (O-2, PR A) — a planilha do contrato com rotas reais, Prisma real e PostgreSQL real. Dados fictícios.
 *  - salvar a grade inteira: capítulos e itens na ordem, subtotais e total, a etapa ligada (desta obra), a origem
 *    "contrato"; os campos da planilha de custo não entram na do contrato;
 *  - a versão: salvar por cima de quem gravou no meio é recusado (409), também com dois "Salvar" juntos;
 *  - a trilha só do que mudou de valor (ou "organização alterada"); salvar sem mudar nada não grava trilha;
 *  - importar o arquivo de exemplo de verdade (tests/fixtures: .xlsx e .csv), com ligação escolhida e arquivo inválido;
 *  - exportar para Excel (lido de volta), com fórmula neutralizada;
 *  - copiar de outra obra (substitui; etapa pelo nome; uma linha na trilha);
 *  - a etapa com valor (obra simples) e a etapa excluída que solta o item;
 *  - permissões (a planilha de custo pede Ver custo e margem), obra inativa e multiempresa.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/projetos-planilha-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Acao, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_projetos_planilha_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const FIXTURES = path.join(RAIZ, "tests/fixtures");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const como = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: empresaId === "e1" ? "Gabriela (fictícia)" : "Beto (fictício)", email: "g@x.exemplo", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
const so = (m: Record<string, Acao[]>) => como(montarPermissoes(m));
const sp = (s: string) => s.replace(/ /g, " ");

const ROTAS = {
  projetos: "projetos", projeto: "projetos/[id]", etapas: "projetos/[id]/etapas", etapa: "projetos/[id]/etapas/[etapaId]",
  planilha: "projetos/[id]/planilhas/[planilha]", importar: "projetos/[id]/planilhas/[planilha]/importar",
  exportar: "projetos/[id]/planilhas/[planilha]/exportar", copiar: "projetos/[id]/planilhas/[planilha]/copiar",
} as const;
type Op = { id?: string; etapaId?: string; planilha?: string; corpo?: unknown; form?: FormData; busca?: string };
async function chamar(rota: keyof typeof ROTAS, metodo: string, op: Op = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${ROTAS[rota]}/route`);
  const req = new NextRequest(`http://localhost/api/x${op.busca ?? ""}`, op.form
    ? { method: metodo, body: op.form }
    : { method: metodo, headers: { "Content-Type": "application/json" }, body: op.corpo === undefined ? undefined : JSON.stringify(op.corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve({ id: op.id ?? "", etapaId: op.etapaId ?? "", planilha: op.planilha ?? "contrato" }) });
  const tipo = res.headers.get("content-type") ?? "";
  return { status: res.status, headers: res.headers, json: tipo.includes("json") ? await res.json() : null, bytes: tipo.includes("json") ? null : Buffer.from(await res.arrayBuffer()) };
}
const item = (descricao: string, quantidade: number | string, valorUnitario: number | string, extra: Record<string, unknown> = {}) => ({ descricao, quantidade, valorUnitario, ...extra });

describe.skipIf(!URL_PG)("Projetos O-2, PR A — a planilha do contrato (PostgreSQL real)", () => {
  let prisma: any;
  let obra: string;
  const novaObra = async (titulo = "Sede (fictícia)", valorFechado: number | null = 480000) =>
    (await chamar("projetos", "POST", { corpo: { titulo, clienteId: "c1", dataInicio: "2026-12-01", dataFim: "2027-03-30", valorFechado } })).json.id as string;
  const etapa = async (projetoId: string, nome: string, extra: Record<string, unknown> = {}) => {
    const r = await chamar("etapas", "POST", { id: projetoId, corpo: { nome, peso: 50, ...extra } });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    return r.json.id as string;
  };
  const ler = async (id = obra) => (await chamar("planilha", "GET", { id })).json;
  const salvar = (capitulos: unknown[], base: string | null, id = obra) => chamar("planilha", "PUT", { id, corpo: { base, capitulos } });
  const trilha = async (id = obra) => (await prisma.projetoHistorico.findMany({ where: { projetoId: id, acao: "PLANILHA_CONTRATO" }, orderBy: { criadoEm: "asc" } })).map((h: any) => sp(h.detalhes));
  const arquivo = (nome: string, conteudo?: Buffer) => {
    const f = new FormData();
    f.append("arquivo", new File([(conteudo ?? fs.readFileSync(path.join(FIXTURES, nome))) as unknown as BlobPart], nome));
    return f;
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(Object.values(ROTAS).map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Ventura Climatização (fictícia)", cnpj: "04.252.011/0001-10", email: "e@x.exemplo" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "o@x.exemplo" },
    ] });
    await prisma.usuario.createMany({ data: [{ id: "uA", empresaId: "e1", nome: "Gabriela (fictícia)", email: "g@x.exemplo", senha: "x" }, { id: "uB", empresaId: "e2", nome: "Beto (fictício)", email: "b@x.exemplo", senha: "x" }] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Condomínio Aurora (fictício)", cpfCnpj: "11222333000181" },
      { id: "c9", empresaId: "e2", nome: "Cliente da outra (fictício)", cpfCnpj: "45723174000110" },
    ] });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  beforeEach(async () => {
    await prisma.projeto.deleteMany({});
    await prisma.numeracao.deleteMany({});
    como();
    obra = await novaObra();
  });

  describe("salvar a grade", () => {
    it("vazia; depois capítulos e itens na ordem, subtotais, total, a etapa ligada e a origem contrato; o custo não entra", async () => {
      const vazia = await ler();
      expect(vazia).toMatchObject({ planilha: "CONTRATO", capitulos: [], total: 0, valorFechado: 480000 });
      const e = await etapa(obra, "Instalação dos aparelhos");
      const r = await salvar([
        { codigo: "1", nome: "Dutos e difusão", itens: [item("Duto em chapa galvanizada #24", "120", "185,50", { codigo: "1.1", unidade: "m²" }), item("Grelha 625x625", 24, 312.4, { unidade: "un" })] },
        { codigo: "2", nome: "Equipamentos", grupo: "MATERIAL", itens: [item("Split hi-wall 12.000 BTU/h", 40, "2.890,00", { etapaId: e, pessoas: 3, dias: 2, produtoId: "x", custoDiaOrigem: "MEDIA" })] },
      ], vazia.versao);
      expect(r.status, JSON.stringify(r.json)).toBe(200);
      expect(r.json).toMatchObject({ total: 145357.6, mudou: true });
      const p = await ler();
      expect(p.capitulos.map((c: any) => [c.codigo, c.nome, c.grupo, c.subtotal, c.itens.map((i: any) => [i.codigo, i.descricao, i.unidade, i.quantidade, i.valorUnitario, i.etapaId, i.origem])])).toEqual([
        ["1", "Dutos e difusão", null, 29757.6, [["1.1", "Duto em chapa galvanizada #24", "m²", 120, 185.5, null, "CONTRATO"], [null, "Grelha 625x625", "un", 24, 312.4, null, "CONTRATO"]]],
        ["2", "Equipamentos", null, 115600, [[null, "Split hi-wall 12.000 BTU/h", null, 40, 2890, e, "CONTRATO"]]],
      ]);
      expect(p.total).toBe(145357.6);
      expect(p.versao).toBe(r.json.versao);
      // Na planilha do contrato não há pessoas × dias, produto nem origem do custo/dia (a quantidade é a digitada)
      expect(await prisma.projetoItem.findFirst({ where: { etapaId: e }, select: { pessoas: true, dias: true, produtoId: true, custoDiaOrigem: true, empresaId: true } }))
        .toEqual({ pessoas: null, dias: null, produtoId: null, custoDiaOrigem: null, empresaId: "e1" });
      expect((await trilha())[0]).toBe("Item novo: Duto em chapa galvanizada #24 (120 × R$ 185,50); Item novo: Grelha 625x625 (24 × R$ 312,40); Item novo: Split hi-wall 12.000 BTU/h (40 × R$ 2.890,00); Total: R$ 0,00 → R$ 145.357,60");
    });

    it("alterar, reordenar, excluir: a trilha diz só o que mudou de valor; sem mudança, nada; só organização, uma linha", async () => {
      const r0 = await salvar([{ nome: "Equipamentos", itens: [item("Split", 40, 2890), item("Suporte", 40, 75), item("Carga de gás", 18, 140)] }, { nome: "Diversos", itens: [] }], null);
      const p = await ler();
      const [split, suporte, gas] = p.capitulos[0].itens;
      // Mesma grade de volta: nada muda, sem trilha
      const igual = await salvar(p.capitulos, r0.json.versao);
      expect(igual.json.mudou).toBe(false);
      expect(await trilha()).toHaveLength(1);
      // Reordena e renomeia: organização
      const reord = await salvar([{ ...p.capitulos[0], itens: [suporte, { ...split, descricao: "Split hi-wall" }, gas] }, p.capitulos[1]], igual.json.versao);
      expect((await trilha()).at(-1)).toBe("Organização alterada (capítulos, ordem, descrições ou etapas), sem mudança de valor");
      // Muda quantidade, exclui um item e o capítulo vazio
      const mud = await salvar([{ ...p.capitulos[0], itens: [{ ...split, descricao: "Split hi-wall", quantidade: 42 }, suporte] }], reord.json.versao);
      expect(mud.status).toBe(200);
      expect((await trilha()).at(-1)).toBe("Split hi-wall: quantidade 40 → 42; Item excluído: Carga de gás (R$ 2.520,00); Total: R$ 121.120,00 → R$ 124.380,00");
      const depois = await ler();
      expect(depois.capitulos.map((c: any) => [c.nome, c.itens.map((i: any) => i.id)])).toEqual([["Equipamentos", [split.id, suporte.id]]]);
      expect(await prisma.projetoCapitulo.count({ where: { projetoId: obra } })).toBe(1);
    });

    it("a versão: quem salva por cima de outra gravação recebe 409; dois 'Salvar' juntos com a mesma base, um só passa", async () => {
      const v0 = (await ler()).versao;
      const a = await salvar([{ nome: "Equipamentos", itens: [item("Split", 40, 2890)] }], v0);
      expect(a.status).toBe(200);
      const b = await salvar([{ nome: "Outra versão", itens: [] }], v0);
      expect([b.status, b.json.erro]).toEqual([409, "A planilha foi alterada por outra pessoa enquanto estava aberta. Recarregue para ver a versão atual."]);
      const base = a.json.versao;
      const juntos = await Promise.all([salvar([{ nome: "A", itens: [item("X", 1, 1)] }], base), salvar([{ nome: "B", itens: [item("Y", 1, 1)] }], base)]);
      expect(juntos.map((j) => j.status).sort()).toEqual([200, 409]);
      expect((await ler()).capitulos).toHaveLength(1);
    });

    it("erro no campo: validação por célula, etapa de outra obra, obra inativa e outra empresa", async () => {
      const ruim = await salvar([{ nome: "", itens: [item("", 1, 1), item("Split", "-2", "abc")] }], null);
      expect(ruim.status).toBe(400);
      expect(ruim.json.campos).toMatchObject({
        "capitulos.0.nome": "Informe o nome do capítulo.", "capitulos.0.itens.0.descricao": "Informe a descrição.",
        "capitulos.0.itens.1.quantidade": "Quantidade inválida. Confira o campo.", "capitulos.0.itens.1.valorUnitario": "Valor inválido. Confira o campo.",
      });
      const outra = await novaObra("Galpão (fictício)");
      const eOutra = await etapa(outra, "Instalação");
      const r = await salvar([{ nome: "Equipamentos", itens: [item("Split", 1, 1), item("Suporte", 1, 1, { etapaId: eOutra })] }], null);
      expect([r.status, r.json.campos]).toEqual([404, { "capitulos.0.itens.1.etapaId": "Etapa não encontrada. Atualize a página." }]);
      expect(await prisma.projetoItem.count({ where: { projetoId: obra } })).toBe(0); // nada gravado pela metade
      await prisma.projeto.update({ where: { id: outra }, data: { ativo: false } });
      expect((await salvar([], null, outra)).status).toBe(409);
      como(permissoesTotais(), "e2");
      expect((await chamar("planilha", "GET", { id: obra })).status).toBe(404);
      expect((await salvar([{ nome: "Invasão", itens: [] }], null)).status).toBe(404);
    });
  });

  describe("permissões e a planilha de custo", () => {
    it("visualizar lê e exporta; editar grava, importa e copia; a planilha de custo pede Ver custo e margem (PR B)", async () => {
      so({ projetos: ["visualizar"] });
      expect((await chamar("planilha", "GET", { id: obra })).status).toBe(200);
      expect((await chamar("exportar", "GET", { id: obra })).status).toBe(200);
      expect((await salvar([], null)).status).toBe(403);
      expect((await chamar("importar", "POST", { id: obra, form: arquivo("obra-planilha-contrato.csv") })).status).toBe(403);
      expect((await chamar("copiar", "POST", { id: obra, corpo: { origemId: obra } })).status).toBe(403);
      so({ ordens: ["visualizar"] });
      expect((await chamar("planilha", "GET", { id: obra })).status).toBe(403);
      // Sem Ver custo e margem, a planilha de custo não abre (nem com Editar); com ela, abre
      so({ projetos: ["visualizar", "editar"] });
      for (const p of ["custo", "CUSTO"]) {
        expect((await chamar("planilha", "GET", { id: obra, planilha: p })).status, p).toBe(403);
        expect((await chamar("planilha", "PUT", { id: obra, planilha: p, corpo: { base: null, capitulos: [] } })).status, p).toBe(403);
      }
      so({ projetos: ["visualizar", "verCusto"] });
      expect((await chamar("planilha", "GET", { id: obra, planilha: "custo" })).status).toBe(200);
      como();
      expect((await chamar("planilha", "GET", { id: obra, planilha: "qualquer" })).status).toBe(404);
      expect((await chamar("planilha", "PUT", { id: obra, planilha: "qualquer", corpo: { base: null, capitulos: [] } })).status).toBe(404);
    });
  });

  describe("importar do Excel (o arquivo de exemplo de verdade)", () => {
    it(".xlsx: cabeçalho abaixo do título, capítulos pelas linhas de grupo, subtotais ignorados, erro por linha; não grava", async () => {
      const r = await chamar("importar", "POST", { id: obra, form: arquivo("obra-planilha-contrato.xlsx") });
      expect(r.status, JSON.stringify(r.json)).toBe(200);
      expect(r.json.colunas).toEqual({
        cabecalho: ["Item", "Descrição", "Und", "Quant.", "Preço unitário", "Preço total"],
        ligadas: { capitulo: null, codigo: "Item", descricao: "Descrição", unidade: "Und", quantidade: "Quant.", valorUnitario: "Preço unitário", total: "Preço total" },
        faltando: [],
      });
      expect(r.json.capitulos.map((c: any) => [c.codigo, c.nome, c.itens.map((i: any) => [i.codigo, i.quantidade, i.valorUnitario])])).toEqual([
        ["1", "DUTOS E DIFUSÃO", [["1.1", 120, 185.5], ["1.2", 24, 312.4], ["1.3", 1.25, 88]]],
        ["2", "REDE FRIGORÍGENA", [["2.1", 210, 96.8]]],
        ["3", "EQUIPAMENTOS", [["3.1", 40, 2890], ["3.4", 40, 75]]],
      ]);
      expect(r.json.erros.map((e: any) => [e.linha, e.campo])).toEqual([[12, "total"], [15, "descricao"], [16, "quantidade"]]);
      expect(sp(r.json.erros[0].mensagem)).toBe("O total (R$ 2.600,00) não confere com quantidade × unitário (R$ 2.520,00).");
      expect([r.json.itens, r.json.ignoradas, r.json.total]).toEqual([6, 3, 168795.6]);
      expect(await prisma.projetoItem.count()).toBe(0);
      // A prévia vira a grade e a pessoa salva
      const s = await salvar(r.json.capitulos, (await ler()).versao);
      expect([s.status, s.json.total]).toEqual([200, 168795.6]);
    });

    it(".csv brasileiro (ponto e vírgula, milhar com ponto) com a coluna Capítulo; a ligação escolhida pela pessoa vale", async () => {
      const r = await chamar("importar", "POST", { id: obra, form: arquivo("obra-planilha-contrato.csv") });
      expect(r.json.capitulos.map((c: any) => [c.nome, c.itens.map((i: any) => [i.codigo, i.descricao, i.quantidade, i.valorUnitario])])).toEqual([
        ["Elétrica e dreno", [["4.1", "Circuito dedicado 2,5 mm² por aparelho", 40, 180], ["4.2", "Dreno em PVC 25 mm", 1250, 12.4]]],
        ["Mão de obra", [["5.1", "Instalação e partida dos aparelhos", 1, 38000]]],
      ]);
      expect(r.json.erros).toEqual([{ linha: 5, campo: "valorUnitario", mensagem: 'Valor unitário inválido: "abc".' }]);
      // Sem a coluna Capítulo e sem o Total (a pessoa desligou): tudo num capítulo só; o erro da linha 5 continua
      const f = arquivo("obra-planilha-contrato.csv");
      f.append("ligadas", JSON.stringify({ capitulo: null, codigo: "Código", descricao: "Descrição", unidade: "Unidade", quantidade: "Quantidade", valorUnitario: "Valor unitário", total: null }));
      const l = await chamar("importar", "POST", { id: obra, form: f });
      expect(l.json.colunas.ligadas).toMatchObject({ capitulo: null, total: null, descricao: "Descrição" });
      expect(l.json.capitulos.map((c: any) => [c.nome, c.itens.length])).toEqual([["Itens importados", 3]]);
      expect(l.json.erros.map((e: any) => e.linha)).toEqual([5]);
    });

    it("sem a coluna de descrição, pede para ligar; arquivo vazio, .xls antigo ou falso dão erro no campo do arquivo", async () => {
      const sem = await chamar("importar", "POST", { id: obra, form: arquivo("x.csv", Buffer.from("Cod;Qtd;Preço\n1;2;3\n")) });
      expect(sem.json.colunas.faltando).toEqual(["Descrição"]);
      expect(sem.json.capitulos).toEqual([]);
      const ligada = arquivo("x.csv", Buffer.from("Cod;Qtd;Preço\n1;2;3\n"));
      ligada.append("ligadas", JSON.stringify({ descricao: "Cod", quantidade: "Qtd", valorUnitario: "Preço" }));
      expect((await chamar("importar", "POST", { id: obra, form: ligada })).json.capitulos[0].itens[0]).toMatchObject({ descricao: "1", quantidade: 2, valorUnitario: 3 });
      expect((await chamar("importar", "POST", { id: obra, form: new FormData() })).json).toEqual({ erro: "Escolha o arquivo.", campos: { arquivo: "Escolha o arquivo." } });
      const xls = await chamar("importar", "POST", { id: obra, form: arquivo("velho.xls", Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0, 0, 0, 0])) });
      expect([xls.status, xls.json.campos.arquivo]).toEqual([400, "Formato .xls (Excel 97-2003) não suportado. No Excel, use “Salvar como” → .xlsx ou CSV."]);
      const falso = await chamar("importar", "POST", { id: obra, form: arquivo("falso.xlsx", Buffer.from("isto não é um Excel")) });
      expect([falso.status, falso.json.campos.arquivo]).toEqual([400, "Arquivo inválido: não parece um .xlsx."]);
    });
  });

  describe("exportar e copiar", () => {
    it("exporta para Excel com capítulos, subtotais e total (lido de volta); a fórmula digitada não vira fórmula", async () => {
      await salvar([{ codigo: "1", nome: "Equipamentos", itens: [item("Split", 40, 2890, { codigo: "1.1", unidade: "un" }), item("=HYPERLINK(\"x\")", 1, 0.5)] }], null);
      const r = await chamar("exportar", "GET", { id: obra });
      expect(r.status).toBe(200);
      expect(r.headers.get("content-disposition")).toContain("OBR-1-planilha-contrato.xlsx");
      const { lerPlanilha } = await import("@/lib/folha/planilha");
      const linhas = lerPlanilha(r.bytes!, "x.xlsx").map((l) => l.map((c) => (c === null ? "" : String(c))));
      expect(linhas).toEqual([
        ["Capítulo", "Código", "Descrição", "Unidade", "Quantidade", "Preço unitário", "Total"],
        ["Equipamentos", "1", "Equipamentos", "", "", "", ""],
        ["Equipamentos", "1.1", "Split", "un", "40", "2890", "115600"],
        ["Equipamentos", "", "'=HYPERLINK(\"x\")", "", "1", "0.5", "0.5"],
        ["", "", "Subtotal Equipamentos", "", "", "", "115600.5"],
        ["", "", "Total", "", "", "", "115600.5"],
      ].map((l) => l.map((c) => c)));
      // E o exportado volta pela importação (o mesmo jeito de ler)
      const volta = await chamar("importar", "POST", { id: obra, form: arquivo("volta.xlsx", r.bytes!) });
      expect(volta.json.total).toBe(115600.5);
    });

    it("copia de outra obra (lista só as da empresa com planilha): substitui, liga a etapa pelo nome e deixa uma linha na trilha", async () => {
      const origem = await novaObra("Galpão Norte (fictício)");
      const eOrigem = await etapa(origem, "Instalação dos aparelhos");
      const eSoLa = await etapa(origem, "Só na origem");
      await salvar([{ nome: "Equipamentos", itens: [item("Split", 40, 2890, { etapaId: eOrigem }), item("Suporte", 40, 75, { etapaId: eSoLa })] }], null, origem);
      const eDestino = await etapa(obra, "instalação dos aparelhos ");
      await salvar([{ nome: "Rascunho", itens: [item("Vai sair", 1, 10)] }], null);
      const origens = await chamar("planilha", "GET", { id: obra, busca: "?origens=1" });
      expect(origens.json.obras).toEqual([{ id: origem, numero: "OBR-2", titulo: "Galpão Norte (fictício)", itens: 2 }]);
      const r = await chamar("copiar", "POST", { id: obra, corpo: { origemId: origem } });
      expect([r.status, r.json]).toEqual([200, { itens: 2 }]);
      const p = await ler();
      expect(p.capitulos.map((c: any) => [c.nome, c.itens.map((i: any) => [i.descricao, i.etapaId])])).toEqual([["Equipamentos", [["Split", eDestino], ["Suporte", null]]]]);
      expect((await trilha()).at(-1)).toBe("Planilha do contrato copiada de OBR-2 Galpão Norte (fictício) (2 itens); Total: R$ 10,00 → R$ 118.600,00");
      // a origem fica como estava
      expect((await ler(origem)).total).toBe(118600);
      expect((await chamar("copiar", "POST", { id: obra, corpo: { origemId: "" } })).json.campos).toEqual({ origemId: "Escolha a obra." });
      // multiempresa: a obra da outra empresa não é origem
      como(permissoesTotais(), "e2");
      const deLa = (await chamar("projetos", "POST", { corpo: { titulo: "Da outra (fictícia)", clienteId: "c9" } })).json.id;
      await salvar([{ nome: "Segredo", itens: [item("Item da outra", 1, 1)] }], null, deLa);
      como();
      expect((await chamar("copiar", "POST", { id: obra, corpo: { origemId: deLa } })).status).toBe(404);
      expect((await chamar("planilha", "GET", { id: obra, busca: "?origens=1" })).json.obras.map((o: any) => o.id)).not.toContain(deLa);
    });
  });

  describe("etapas com valor (obra simples) e a etapa que sai", () => {
    it("a etapa guarda o valor com trilha e o Resumo o devolve; excluir a etapa solta o item da planilha", async () => {
      const e = await etapa(obra, "Instalação", { valor: 150000 });
      const p = (await chamar("projeto", "GET", { id: obra })).json;
      expect(p.etapas.map((x: any) => x.valor)).toEqual([150000]);
      const corpo = { nome: "Instalação", peso: 50, valor: 175000.5 };
      expect((await chamar("etapa", "PUT", { id: obra, etapaId: e, corpo })).status).toBe(200);
      const h = await prisma.projetoHistorico.findFirst({ where: { projetoId: obra, acao: "ETAPA_EDITADA" }, orderBy: { criadoEm: "desc" } });
      expect(sp(h.detalhes)).toContain("Valor: R$ 150.000,00 → R$ 175.000,50");
      expect((await chamar("etapa", "PUT", { id: obra, etapaId: e, corpo: { ...corpo, valor: -1 } })).json.campos).toEqual({ valor: "Valor inválido. Confira o campo." });
      await salvar([{ nome: "Equipamentos", itens: [item("Split", 40, 2890, { etapaId: e })] }], null);
      expect((await chamar("etapa", "DELETE", { id: obra, etapaId: e })).status).toBe(200);
      expect((await ler()).capitulos[0].itens[0]).toMatchObject({ descricao: "Split", etapaId: null });
    });
  });
});
