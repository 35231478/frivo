/**
 * Frivo IA, assunto 2 da IA confiável: NÃO INVENTA. PostgreSQL real (schema de teste próprio) e modelo simulado.
 *  1. período de duas leituras: a regra pergunta qual, sem chamar o modelo; a opção escolhida responde o período certo;
 *  2. nome repetido: nenhuma consulta soma dois cadastros; a resposta mostra as opções e cada opção acha um só;
 *  3. sem dado: a consulta diz que não há registro, sem número nenhum;
 *  4. número, data ou código que nenhuma consulta trouxe: uma chance de corrigir; insistiu, a frase não vai para a tela.
 * Sem PG_TESTE_URL, pula.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { AGORA, ctxDe, hora, semear, type Persona } from "./helpers/prova-ia/semente";
import { modeloSimulado, type Chamada } from "./helpers/prova-ia/modelo-simulado";
import { MSG_FALHA } from "@/lib/ia/falhas-mensagens";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_ia_naoinventa_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 30_000 });
const limpa = (s: string) => s.replace(/\u00a0/g, " ");

describe.skipIf(!URL_PG)("Frivo IA não inventa (PostgreSQL real)", () => {
  let prisma: any;
  let ia: typeof import("@/lib/ia/assistente");
  let fer: typeof import("@/lib/ia/ferramentas");
  let nomes: typeof import("@/lib/ia/nomes-server");
  const perguntar = async (pergunta: string, chamar: Chamada[], o: { quem?: Persona; inventar?: string; corrige?: boolean; historico?: any[] } = {}) => {
    const { cliente, pedidos } = modeloSimulado(chamar, { inventar: o.inventar, corrige: o.corrige });
    const r = await ia.responderPergunta({ pergunta, historico: o.historico, ctx: ctxDe(o.quem ?? "dono"), cliente });
    return { r, pedidos, texto: limpa(r.resposta) };
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    prisma = (await import("@/lib/prisma")).prisma;
    await semear(prisma);
    // nomes repetidos de verdade: o mesmo nome em duas cidades, o mesmo nome sem cidade, e um técnico que é nome de mês
    await prisma.cliente.createMany({ data: [
      { id: "r1", empresaId: "e1", nome: "Farmácia Vida", cidade: "Campinas", cpfCnpj: "12000000000101" },
      { id: "r2", empresaId: "e1", nome: "Farmácia Vida", cidade: "Santos", cpfCnpj: "12000000000202" },
      { id: "r3", empresaId: "e1", nome: "Oficina Central", cpfCnpj: "13000000000303" },
      { id: "r4", empresaId: "e1", nome: "Oficina Central", cpfCnpj: "13000000000404" },
      { id: "r5", empresaId: "e1", nome: "Hotel Mar", cidade: "Santos" },
      { id: "r6", empresaId: "e1", nome: "Hotel Mar Azul", cidade: "Santos" },
      { id: "r7", empresaId: "e1", nome: "Farmácia Vida Sul", cidade: "Itu" },
    ] });
    await prisma.unidade.createMany({ data: ["r1", "r2", "r5", "r6"].map((c) => ({ id: `u${c}`, empresaId: "e1", clienteId: c, nome: "Sede" })) });
    await prisma.ordemServico.createMany({ data: ["r1", "r2", "r5", "r6"].map((c, i) => ({ id: `o${c}`, empresaId: "e1", numero: `OS-30${i + 1}`, clienteId: c, unidadeId: `u${c}`, criadoPorId: "u-dono", descricao: "Limpeza do split", status: "ABERTA" })) });
    await prisma.tecnico.create({ data: { id: "t9", empresaId: "e1", nome: "Marco Dias", cpf: "99", telefone: "9", email: "marco@gelobom.exemplo" } });
    await prisma.atividadeOs.create({ data: { id: "a-marco", empresaId: "e1", ordemServicoId: "or1", tecnicoId: "t9", titulo: "Limpeza", dataAgendada: hora("2026-12-16T09:00") } });
    ia = await import("@/lib/ia/assistente");
    fer = await import("@/lib/ia/ferramentas");
    nomes = await import("@/lib/ia/nomes-server");
  }, 180_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`).catch(() => {});
    await prisma?.$disconnect();
  });

  describe("1. período de duas leituras: pergunta qual, sem gastar IA", () => {
    it.each([
      ["fluxo de caixa de janeiro", ["Janeiro de 2026", "Janeiro de 2027"]],
      ["contas a receber de novembro", ["Novembro de 2026", "Novembro de 2027"]],
      ["OS do dia 2", ["02/12/2026", "02/01/2027"]],
      ["contas de 15/01", ["15/01/2026", "15/01/2027"]],
    ])("%s", async (q, rotulos) => {
      const { r, pedidos, texto } = await perguntar(q, []);
      expect(pedidos).toHaveLength(0);
      expect([r.custoUsd, r.modelo, r.listas]).toEqual([0, ia.MODELO_REGRA, []]);
      expect(texto).toMatch(/^Qual período: .+ ou .+\?$/);
      expect(r.opcoes?.map((o) => o.rotulo)).toEqual(rotulos);
    });

    it("a opção escolhida responde o período escolhido, sem perguntar de novo", async () => {
      const { r } = await perguntar("contas a receber de janeiro de 2027", [{ ferramenta: "contas_receber", entrada: (p) => ({ situacao: "em_aberto", de: p.de, ate: p.ate }) }]);
      expect(r.opcoes).toBeUndefined();
      expect(r.pistas?.periodo).toMatchObject({ de: "2027-01-01", ate: "2027-01-31" });
      expect(limpa(r.resposta)).toContain("R$ 1.200,00");
    });

    it("o verbo resolve: não pergunta à toa", async () => {
      for (const q of ["quanto recebi em novembro", "o que tem pra pagar em janeiro", "margem de março", "quanto entrou na sexta", "agenda de amanhã"]) {
        expect((await perguntar(q, [])).pedidos, q).toHaveLength(1);
      }
    });

    it("pedido de ação não para na regra: a data pode ser só texto, e o cartão mostra a que vale", async () => {
      const { pedidos } = await perguntar("anota na os 107 que o contrato de janeiro mudou", []);
      expect(pedidos).toHaveLength(1);
      expect(JSON.stringify(pedidos[0].messages)).toContain("Pode ser também janeiro de");
    });

    it("'as OS do Marco' é a pessoa; 'fluxo de março' é o mês", async () => {
      const a = await perguntar("quais as OS do Marco", []);
      expect(a.r.pistas?.periodo).toBeUndefined();
      expect(a.r.pistas?.tecnicos).toEqual([{ citado: "marco", nomes: ["Marco Dias"] }]);
      const b = await perguntar("fluxo de caixa de março", []);
      expect(b.r.opcoes?.map((o) => o.rotulo)).toEqual(["Março de 2026", "Março de 2027"]);
      expect(b.r.pistas?.tecnicos).toEqual([]);
    });
  });

  describe("2. nome repetido: mostra as opções, nunca soma os dois", () => {
    it("toda consulta que recebe cliente ou técnico pergunta qual", async () => {
      const comNome = fer.FERRAMENTAS.filter((f) => !f.nome.startsWith("preparar_"))
        .flatMap((f) => (["cliente", "tecnico"] as const).filter((k) => k in ((f.schema as any).properties ?? {})).map((k) => ({ f, k })));
      expect(comNome.length).toBeGreaterThanOrEqual(5);
      for (const { f, k } of comNome) {
        const minimo = Object.fromEntries(((f.schema as any).required ?? []).filter((c: string) => c !== k).map((c: string) => [c, (f.schema as any).properties[c].enum?.[0] ?? "x"]));
        const x = await fer.executarFerramenta(f.nome, { ...minimo, [k]: k === "cliente" ? "Farmácia Vida" : "rafa" }, ctxDe("dono"));
        expect(x, f.nome).toMatchObject({ ok: true, dados: { encontrado: false, escolher: k === "cliente" ? "cliente" : "técnico" } });
        expect((x as any).dados.opcoes, f.nome).toEqual(k === "cliente" ? ["Farmácia Vida · Campinas", "Farmácia Vida · Santos"] : ["Rafael Lima", "Rafaela Souza"]);
      }
    });

    it("o chat mostra as opções em botões, e cada uma acha só o seu", async () => {
      const { r, texto } = await perguntar("quais as OS da farmácia vida", [{ ferramenta: "listar_os", entrada: { cliente: "farmácia vida" } }]);
      expect(texto).toContain("Farmácia Vida · Campinas; Farmácia Vida · Santos");
      expect(r.listas).toEqual([]);
      expect(r.opcoes).toEqual([{ rotulo: "Farmácia Vida · Campinas", pergunta: "Farmácia Vida · Campinas", campo: "cliente" }, { rotulo: "Farmácia Vida · Santos", pergunta: "Farmácia Vida · Santos", campo: "cliente" }]);
      const b = await perguntar(r.opcoes![1].pergunta, [{ ferramenta: "listar_os", entrada: { cliente: r.opcoes![1].pergunta } }]);
      expect(b.texto).toContain("OS-302");
      expect(b.texto).not.toContain("OS-301");
      expect(b.r.opcoes).toBeUndefined();
    });

    it("sem cidade, o fim do documento separa; e o rótulo com o tipo, da proposta, também acha", async () => {
      const l = await nomes.acharClientesIA("oficina central", "e1");
      expect(nomes.rotulosDosClientes(l)).toEqual(["Oficina Central · documento final 000303", "Oficina Central · documento final 000404"]);
      expect((await nomes.acharClientesIA("Oficina Central · documento final 000404", "e1")).map((c) => c.id)).toEqual(["r4"]);
      expect((await nomes.acharClientesIA("Farmácia Vida · Santos (Cliente)", "e1")).map((c) => c.id)).toEqual(["r2"]);
    });

    it("o nome inteiro vale por ele, não pelos que só contêm o nome", async () => {
      const { texto, r } = await perguntar("OS do hotel mar", [{ ferramenta: "listar_os", entrada: { cliente: "Hotel Mar" } }]);
      expect(texto).toContain("OS-303");
      expect(texto).not.toContain("OS-304");
      expect(r.opcoes).toBeUndefined();
    });

    it("quem prepara também pergunta, sem cartão", async () => {
      const { r } = await perguntar("cobra 500 da farmácia vida pela limpeza", [{ ferramenta: "preparar_cobranca", entrada: { cliente: "farmácia vida", descricao: "Limpeza", valor: 500, vencimento: "2026-12-28" } }]);
      expect(r.propostas).toEqual([]);
      expect(r.opcoes?.map((o) => o.rotulo)).toEqual(["Farmácia Vida · Campinas (Cliente)", "Farmácia Vida · Santos (Cliente)"]);
    });

    it("para o técnico, só os clientes das OS dele: o resto do cadastro não aparece nem como opção", async () => {
      // As duas Farmácias Vida são de visitas dele (Rafael, t1); a do Sul tem OS, mas a visita é de outro colaborador
      const visita = (id: string, ordemServicoId: string, tecnicoId: string) => ({ id, empresaId: "e1", ordemServicoId, tecnicoId, titulo: "Limpeza", dataAgendada: hora("2026-12-16T09:00") });
      await prisma.ordemServico.create({ data: { id: "or7", empresaId: "e1", numero: "OS-307", clienteId: "r7", criadoPorId: "u-dono", descricao: "Limpeza do split", status: "ABERTA" } });
      await prisma.atividadeOs.createMany({ data: [visita("v1", "or1", "t1"), visita("v2", "or2", "t1"), visita("v7", "or7", "t9")] });
      const nomesDe = async (quem: Persona) => JSON.stringify(await fer.executarFerramenta("listar_os", { cliente: "farmácia" }, ctxDe(quem)));
      expect(await nomesDe("dono")).toContain("Farmácia Vida Sul");
      expect(await nomesDe("tecnico")).toContain("Farmácia Vida · Santos");
      expect(await nomesDe("tecnico")).not.toContain("Farmácia Vida Sul");
      const { pedidos } = await perguntar("as OS da farmácia vida sul", [], { quem: "tecnico" });
      expect(JSON.stringify(pedidos[0].messages)).not.toContain("Farmácia Vida Sul");
      // Sem visita dele, nem as que têm OS aparecem
      await prisma.atividadeOs.deleteMany({ where: { id: { in: ["v1", "v2", "v7"] } } });
      expect(await nomesDe("tecnico")).not.toContain("Farmácia Vida");
      await prisma.ordemServico.delete({ where: { id: "or7" } });
    });

    it("nunca oferece o cliente de outra empresa", async () => {
      const x = await fer.executarFerramenta("listar_os", { cliente: "Padaria São João" }, ctxDe("dono"));
      expect(JSON.stringify(x)).not.toMatch(/SIGILOSO|escolher/);
    });
  });

  describe("3. sem dado: diz que não tem", () => {
    const VAZIO = { de: "2031-03-01", ate: "2031-03-31" };
    it.each<[string, Chamada]>([
      ["o que tem para receber em março de 2031", { ferramenta: "contas_receber", entrada: { situacao: "em_aberto", ...VAZIO } }],
      ["o que tem para pagar em março de 2031", { ferramenta: "contas_pagar", entrada: { situacao: "a_vencer", ...VAZIO } }],
      ["quais as OS de março de 2031", { ferramenta: "listar_os", entrada: VAZIO }],
      ["quais as OS do Zé das Couves", { ferramenta: "listar_os", entrada: { cliente: "Zé das Couves" } }],
      ["telefone do Zé das Couves", { ferramenta: "buscar_cliente", entrada: { termo: "Zé das Couves" } }],
      ["contrato do Zé das Couves", { ferramenta: "status_contrato", entrada: { cliente: "Zé das Couves" } }],
      ["histórico do Zé das Couves", { ferramenta: "historico_cliente", entrada: { cliente: "Zé das Couves" } }],
      ["como está a OS 9999", { ferramenta: "consultar_os", entrada: { numero: "9999" } }],
      ["o chiller do Zé das Couves", { ferramenta: "buscar_equipamento", entrada: { termo: "chiller do Zé das Couves" } }],
    ])("%s", async (q, chamada) => {
      const { r, texto } = await perguntar(q, [chamada]);
      expect(texto).toMatch(/nenhum|não encontrei|: 0 |não encontrad|total: 0/i);
      // nenhum dinheiro além de zero, e nada sem registro
      for (const m of texto.matchAll(/R\$ ([\d.,]+)/g)) expect(m[1]).toBe("0,00");
      expect(r.semFonte).toEqual([]);
    });
  });

  describe("4. o que não veio do sistema não vai para a tela", () => {
    const vencidas: Chamada[] = [{ ferramenta: "contas_receber", entrada: { situacao: "vencidas" } }];
    it("o modelo tem uma chance de corrigir, e a resposta corrigida é a que vale", async () => {
      const { r, texto, pedidos } = await perguntar("quem está devendo", vencidas, { inventar: "Somando os juros, são R$ 9.150,00.", corrige: true });
      expect(pedidos).toHaveLength(3);
      expect(pedidos[2].messages.at(-1).content).toContain('"R$ 9.150,00"');
      expect(texto).toContain("R$ 7.400,00");
      expect(texto).not.toContain("9.150");
      expect([r.semFonte, r.corrigidos]).toEqual([[], ["R$ 9.150,00"]]);
    });

    it.each([
      ["dinheiro", "São R$ 9.150,00 com juros."], ["contagem", "São 23 contas."], ["porcentagem", "Isso é 37% do faturamento."],
      ["data", "O último pagamento foi em 03/08/2026."], ["código", "A cobrança é da OS-777."],
    ])("insistiu (%s): fica a frase fixa, com os registros", async (_n, inventar) => {
      const { r, texto, pedidos } = await perguntar("quem está devendo", vencidas, { inventar });
      expect(pedidos).toHaveLength(3);
      expect(texto).toBe(MSG_FALHA.sem_registro_com_lista);
      expect(r.listas[0].total).toBe(7400);
      expect(r.semFonte?.length).toBe(1);
    });

    it("sem consulta nenhuma: 'Esse dado não está no Frivo.'", async () => {
      const { texto, r } = await perguntar("quanto o hospital santa clara paga de iptu", [], { inventar: "Paga R$ 8.765,43." });
      expect(texto).toBe(MSG_FALHA.sem_registro);
      expect(r.listas).toEqual([]);
    });

    it("o número que já estava na conversa pode ser citado de novo", async () => {
      const { r, pedidos } = await perguntar("e isso é muito?", [], { inventar: "O valor em atraso é R$ 7.400,00.", historico: [{ papel: "usuario", texto: "quem está devendo" }, { papel: "assistente", texto: "São 4 contas, R$ 7.400,00." }] });
      expect(pedidos).toHaveLength(1);
      expect(r.semFonte).toEqual([]);
    });
  });

  void AGORA;
});
