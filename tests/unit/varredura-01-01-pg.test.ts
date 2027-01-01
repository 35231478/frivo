/**
 * VARREDURA DE ACESSO — as rotas que entraram desde 30/12 (docs/varredura/duas-empresas-01-01.md). Para cada uma, com a
 * rota de verdade e PostgreSQL:
 *  - o administrador da empresa B, com os ids da empresa A, não recebe nada da A e não muda nenhuma linha dela;
 *  - cada perfil padrão da empresa nova e o login do app: sem a permissão da rota, 403 e nada muda;
 *  - o administrador da A passa com o mesmo pedido (a recusa não veio de um corpo inválido).
 * A rota que ainda não chegou nesta branch é pulada: passa a valer quando o PR dela entrar.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { perfisPadrao } from "@/lib/empresa/padroes";
import { pode, type Acao, type Permissoes } from "@/lib/permissoes";
import { gerarCsv } from "@/lib/folha/planilha";
import { PERMISSOES_IMPORTACAO } from "@/lib/importacao/entidades";
import { URL_PG } from "../util/modulos-pg";
import { bancoComDuasEmpresas, daEmpresa, entrar, pedir } from "../util/varredura-pg";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));

const a = (modelo: string) => daEmpresa("a", modelo);
type Par = [string, Acao];
interface Linha {
  rota: string; metodo: string; params?: Record<string, string>; corpo?: unknown; busca?: string;
  /** Basta uma (`uma`) e precisa de todas (`todas`). O que o perfil não cumpre responde 403 */
  uma?: Par[]; todas?: Par[];
  /** O login do app também usa a rota (com a permissão dela) */
  app?: true;
  /** Resposta do administrador que não é 2xx, por falta do dado no cadastro fictício */
  vale?: number[];
}
const ordensNova: Par[] = [["ordens", "criar"], ["ordens", "editar"]];
const LINHAS: Linha[] = [
  // Comando e link do WhatsApp
  { rota: "configuracoes/whatsapp/comando", metodo: "GET", todas: [["atendimento", "gerenciar"]] },
  { rota: "configuracoes/whatsapp/comando", metodo: "PUT", corpo: { ativo: false }, todas: [["atendimento", "gerenciar"]] },
  { rota: "configuracoes/whatsapp/comando", metodo: "DELETE", corpo: { usuarioId: a("Usuario") }, todas: [["atendimento", "gerenciar"]], vale: [404] },
  // Memória da empresa
  { rota: "ia/memoria/[id]", metodo: "PUT", params: { id: a("IaMemoria") }, corpo: { dito: "nome novo" }, todas: [["configuracoes", "gerenciar"]], vale: [400] },
  { rota: "ia/memoria/[id]", metodo: "DELETE", params: { id: a("IaMemoria") }, todas: [["configuracoes", "gerenciar"]] },
  // Serviço já feito
  { rota: "ordens/ja-feita/equipamentos", metodo: "GET", busca: `?clienteId=${a("Cliente")}`, todas: [["ordens", "criar"]], app: true },
  { rota: "ordens/ja-feita/ler", metodo: "POST", corpo: { fala: "Limpeza feita no CANARIO", escolhas: { cliente: a("Cliente"), local: a("Unidade"), tipo: a("TipoOs"), executor: a("Tecnico") } }, todas: [["ordens", "criar"]], app: true },
  { rota: "ordens/ja-feita/checklist", metodo: "POST", corpo: { clienteId: a("Cliente"), tipoOsId: a("TipoOs"), equipamentoIds: [a("Equipamento")], fala: "" }, todas: [["ordens", "criar"]], app: true },
  // Compras, conversão de unidade e fornecedor parecido
  { rota: "compras/conversoes", metodo: "GET", busca: `?produtoId=${a("Produto")}`, uma: [["compras", "visualizar"], ["ordens", "editar"], ["orcamentos", "editar"], ["projetos", "editar"]], app: true },
  { rota: "compras/notas/[id]/sugestoes", metodo: "POST", params: { id: a("NotaCompra") }, corpo: { itens: [{ itemId: a("NotaCompraItem"), produtoId: a("Produto") }] }, todas: [["estoque", "gerenciar"]] },
  { rota: "compras/notas/[id]/vinculos", metodo: "POST", params: { id: a("NotaCompra") }, corpo: { pedidoId: a("PedidoCompraInterno") }, todas: [["compras", "gerenciar"]], vale: [409] },
  { rota: "pedidos-compra/[id]/notas-disponiveis", metodo: "GET", params: { id: a("PedidoCompraInterno") }, todas: [["compras", "gerenciar"]] },
  { rota: "ordens/[id]/compra-faltantes", metodo: "GET", params: { id: a("OrdemServico") }, todas: [["ordens", "visualizar"]] },
  // Entrada do orçamento na cobrança da OS
  { rota: "ordens/[id]/condicao-pagamento", metodo: "GET", params: { id: a("OrdemServico") }, todas: [["financeiro", "medicoes"]] },
  // Cadastro: preços, biblioteca e modelos
  { rota: "cadastros/[entidade]/[id]/precos", metodo: "GET", params: { entidade: "produtos", id: a("Produto") }, uma: [["configuracoes", "visualizar"], ["estoque", "cadastrarProdutos"]] },
  { rota: "cadastros/[entidade]/[id]/precos", metodo: "GET", params: { entidade: "servicos", id: a("Servico") }, todas: [["configuracoes", "visualizar"]] },
  { rota: "climatizacao/biblioteca", metodo: "GET", uma: [["configuracoes", "gerenciar"], ["estoque", "cadastrarProdutos"]] },
  { rota: "configuracoes/modelos-relatorio", metodo: "GET", uma: [["configuracoes", "visualizar"], ["clientes", "visualizar"]] },
  { rota: "configuracoes/modelos-relatorio/[id]", metodo: "DELETE", params: { id: a("RelatorioModelo") }, todas: [["configuracoes", "gerenciar"]] },
  // Contratos e equipes
  { rota: "contratos/[id]/art", metodo: "POST", params: { id: a("Contrato") }, corpo: { artId: a("Art") }, todas: [["contratos", "editar"]], vale: [400, 409, 422] },
  { rota: "contratos/[id]/locais", metodo: "POST", params: { id: a("Contrato") }, corpo: { unidadeIds: [a("Unidade")] }, todas: [["contratos", "editar"]], vale: [400, 409] },
  { rota: "contratos/equipe-da-os", metodo: "GET", busca: `?osId=${a("OrdemServico")}`, uma: ordensNova, app: true },
  { rota: "contratos/equipe-da-os", metodo: "GET", busca: `?contratoId=${a("Contrato")}`, uma: ordensNova, app: true },
  { rota: "contratos/equipe-sugerida", metodo: "GET", busca: `?clienteId=${a("Cliente")}`, todas: [["contratos", "visualizar"]] },
  { rota: "equipes/[id]/contratos", metodo: "GET", params: { id: a("Equipe") }, todas: [["equipes", "visualizar"], ["contratos", "visualizar"]] },
  { rota: "equipes/contratos/mover", metodo: "POST", corpo: { contratoIds: [a("Contrato")], para: null }, todas: [["equipes", "gerenciar"], ["contratos", "editar"]] },
  { rota: "equipes/contratos/ocupacao", metodo: "POST", corpo: { contratoIds: [a("Contrato")], de: null, para: a("Equipe") }, todas: [["equipes", "gerenciar"], ["contratos", "editar"]], vale: [400] },
  // Financeiro, fiscal e folha
  { rota: "financeiro/meses-fechados", metodo: "GET", uma: [["financeiro", "contasReceber"], ["financeiro", "fluxoCaixa"]] },
  { rota: "fiscal/nbs/itens", metodo: "GET", todas: [["financeiro", "fiscal"]] },
  { rota: "fiscal/nbs/itens", metodo: "DELETE", busca: "?item=14.01", todas: [["financeiro", "fiscal"]], vale: [404] },
  { rota: "folha/contracheques/[id]", metodo: "GET", params: { id: a("FolhaContracheque") }, todas: [["financeiro", "folha"]], vale: [404] },
  // Visita remarcada, relatório e local
  { rota: "despacho/avisar-remarcada", metodo: "POST", corpo: { atividadeId: a("AtividadeOs") }, todas: [["ordens", "editar"]], vale: [422] },
  { rota: "ordens/[id]/relatorio-rt", metodo: "POST", params: { id: a("OrdemServico") }, corpo: { marca: "0".repeat(64) }, todas: [["ordens", "visualizar"]], vale: [400, 403, 404, 409, 422] },
  { rota: "unidades/[id]/impacto", metodo: "GET", params: { id: a("Unidade") }, todas: [["clientes", "editar"]] },
  { rota: "unidades/em-dobro", metodo: "POST", corpo: { ids: [a("Unidade")] }, todas: [["clientes", "editar"]] },
  { rota: "unidades/[id]/conjunto", metodo: "POST", params: { id: a("Unidade") }, corpo: { equipamentos: [a("Equipamento")], planos: [] }, todas: [["clientes", "editar"], ["equipamentos", "excluir"]], vale: [400, 409, 422] },
  { rota: "unidades/[id]/conjunto/desfazer", metodo: "POST", params: { id: a("Unidade") }, todas: [["clientes", "editar"], ["equipamentos", "editar"]], vale: [400, 404, 409] },
  // Documentos do colaborador
  ...([["documentos-gerados/[id]/link", "POST", "DocumentoEmitido"], ["documentos-gerados/[id]/link", "DELETE", "DocumentoEmitido"], ["documentos-gerados/[id]/visto", "GET", "DocumentoEmitido"], ["documentos-em-lote/[id]/email", "GET", "DocumentoLote"]] as const)
    .map(([rota, metodo, m]): Linha => ({ rota, metodo, params: { id: a(m) }, uma: [], vale: [400, 404, 409, 422] })),
  // Pacote BM: orçamento
  { rota: "orcamentos/[id]", metodo: "GET", params: { id: a("Orcamento") }, todas: [["orcamentos", "visualizar"]] },
  { rota: "orcamentos/[id]/enviar", metodo: "POST", params: { id: a("Orcamento") }, corpo: {}, todas: [["orcamentos", "editar"]], vale: [400, 409, 422] },
];

const banco = bancoComDuasEmpresas("teste_varr_0101");
function existe(rota: string, metodo: string) {
  const f = path.resolve(__dirname, `../../app/api/${rota}/route.ts`);
  return existsSync(f) && new RegExp(`export (async function|const) ${metodo}\\b`).test(readFileSync(f, "utf8"));
}
const retrato = async () => JSON.stringify(await banco.prisma.$queryRawUnsafe("select * from varredura_retrato()"));
const chamar = (l: Linha) => pedir(l.rota, l.metodo, { params: l.params, corpo: l.corpo, busca: l.busca });
const PERFIS = perfisPadrao().filter((p) => p.tipo !== "ADMINISTRADOR");
const comoPerfil = (p: (typeof PERFIS)[number]) => {
  entrar(sessao, "a", p.tipo === "TECNICO" ? "tecnico" : "semNada");
  sessao.atual.user.permissoes = structuredClone(p.permissoes);
};
const cumpre = (l: Linha, p: Permissoes) => (!l.uma || l.uma.some(([m, x]) => pode(p, m, x, "OPERADOR"))) && (l.todas ?? []).every(([m, x]) => pode(p, m, x, "OPERADOR"));

describe.skipIf(!URL_PG)("varredura: o que entrou desde 30/12", () => {
  beforeAll(async () => {
    await banco.subir();
    const p = banco.prisma;
    await p.$executeRawUnsafe(`create function varredura_retrato() returns table(tabela text, marca text) language plpgsql as $f$
      declare t record; begin for t in select c.relname from pg_class c where c.relnamespace = current_schema()::regnamespace and c.relkind = 'r' and c.relname not like '%tentativa%' and c.relname <> 'ia_uso' order by 1 loop
        return query execute format('select %L::text, coalesce(md5(string_agg(x::text, ''|'' order by x::text)), '''') from %I x where x::text like ''%%cana0%%''', t.relname, t.relname);
      end loop; end $f$`);
    await p.assinaturaFrivo?.updateMany({ data: { situacao: "ISENTA" } });
  }, 180_000);
  afterAll(() => banco.descer());

  for (const l of LINHAS) {
    it.runIf(existe(l.rota, l.metodo))(`${l.metodo} /api/${l.rota}${l.busca ?? ""}`, async () => {
      const antes = await retrato();
      entrar(sessao, "b", "administrador");
      const b = await chamar(l);
      expect.soft(b.texto, "B recebeu dado da A").not.toMatch(/CANARIO_A/);
      expect.soft(await retrato(), "B mudou linha da A").toBe(antes);
      const recusas: Record<string, number> = {};
      for (const perfil of PERFIS) {
        const doApp = perfil.tipo === "TECNICO";
        if (cumpre(l, perfil.permissoes) && !(doApp && !l.app)) continue;
        comoPerfil(perfil);
        recusas[perfil.nome] = (await chamar(l)).status;
      }
      expect.soft(Object.entries(recusas).filter(([, s]) => s !== 403), "perfil sem a permissão passou").toEqual([]);
      expect.soft(await retrato(), "perfil sem a permissão mudou linha").toBe(antes);
      entrar(sessao, "a", "administrador");
      const dono = await chamar(l);
      if (process.env.VARREDURA_LOG) console.log(`>> ${l.metodo} ${l.rota} B=${b.status} ${b.texto.slice(0, 80)} | recusas=${Object.keys(recusas).length} | dono=${dono.status} ${dono.status >= 400 ? dono.texto.slice(0, 160) : ""}`);
      expect.soft(dono.status < 300 || !!l.vale?.includes(dono.status), `administrador: ${dono.status} ${dono.texto.slice(0, 200)}`).toBe(true);
    }, 90_000);
  }

  /** Uma linha por empresa: a da A não pode entrar na conta da B (nem o contrário) */
  it("sino: desconto a aprovar e chamado urgente contam só a própria empresa, e só para quem decide ou vê a OS", async () => {
    const p = banco.prisma;
    for (const k of ["a", "b"] as const) {
      await p.orcamento.updateMany({ where: { empresaId: daEmpresa(k, "Empresa") }, data: { status: "RASCUNHO", descontoAprovacao: "AGUARDANDO", descontoPedidoEm: new Date(), descontoPedidoPorId: null } });
      await p.ordemServico.updateMany({ where: { empresaId: daEmpresa(k, "Empresa") }, data: { origem: "PORTAL_CLIENTE", status: "AGUARDANDO_ATENDIMENTO", prioridade: "CRITICO" } });
    }
    const ver = async () => { const r = await pedir("alertas", "GET"); expect(r.status).toBe(200); return r; };
    for (const k of ["a", "b"] as const) {
      const outra = k === "a" ? "b" : "a";
      entrar(sessao, k, "administrador");
      const r = await ver();
      expect(r.texto).not.toContain(`can${outra}0`);
      expect(r.texto).not.toContain(`CANARIO_${outra.toUpperCase()}`);
      if ("descontosAAprovar" in r.json) expect([r.json.descontosAAprovar, r.json.descontoAAprovarId]).toEqual([1, daEmpresa(k, "Orcamento")]);
      if ("chamadosUrgentes" in r.json) expect(r.json.chamadosUrgentes).toBe(1);
    }
    for (const perfil of PERFIS) {
      comoPerfil(perfil);
      const r = await pedir("alertas", "GET");
      if (!pode(perfil.permissoes, "orcamentos", "aprovarDesconto", "OPERADOR")) expect(r.json?.descontosAAprovar ?? 0, perfil.nome).toBe(0);
      if (!pode(perfil.permissoes, "ordens", "visualizar", "OPERADOR")) expect(r.json?.chamadosUrgentes ?? 0, perfil.nome).toBe(0);
    }
  }, 90_000);

  it("Salvar no cadastro: o preço do item da outra empresa não muda, e só grava quem cadastra", async () => {
    const antes = await retrato();
    for (const [rota, id, precisa] of [
      ["produtos/[id]", a("Produto"), [["configuracoes", "gerenciar"], ["estoque", "cadastrarProdutos"]]], ["servicos/[id]", a("Servico"), [["configuracoes", "gerenciar"]]],
    ] as [string, string, Par[]][]) {
      const gravar = () => pedir(rota, "PATCH", { params: { id }, corpo: { valorPadrao: 77.77 } });
      entrar(sessao, "b", "administrador");
      const b = await gravar();
      expect([b.status, /CANARIO_A/.test(b.texto)], rota).toEqual([404, false]);
      for (const perfil of PERFIS) {
        if (perfil.tipo !== "TECNICO" && precisa.some(([m, x]) => pode(perfil.permissoes, m, x, "OPERADOR"))) continue;
        comoPerfil(perfil);
        expect((await gravar()).status, `${rota} ${perfil.nome}`).toBe(403);
      }
    }
    expect(await retrato()).toBe(antes);
  }, 90_000);

  const semAcento = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const planilha = (linhas: string[][], campos: Record<string, string> = {}) => {
    const form = new FormData();
    form.set("arquivo", new File([gerarCsv(linhas)], "planilha.csv", { type: "text/csv" }));
    for (const [c, v] of Object.entries(campos)) form.set(c, v);
    return form;
  };
  it("importação: cliente, categoria e conta da outra empresa são desconhecidos, e nada dela muda", async () => {
    const p = banco.prisma, antes = await retrato();
    const alheio = await p.cliente.findUnique({ where: { id: a("Cliente") }, select: { nome: true } });
    const lanc = (nome: string) => [["vencimento", "data_da_baixa", "valor", "categoria", "descricao", "cliente_ou_fornecedor", "cnpj_cpf", "centro_de_custo", "conta_financeira"],
      ["10/02/2027", "", "1.250,37", "Receitas de Serviços", "Manutenção", nome, "", "", ""]];
    entrar(sessao, "b", "administrador");
    const limpa = (t: string, nome: string) => t.split(nome).join("NOME").split(semAcento(nome)).join("NOME");
    const doOutro = await pedir("importacao/lancamentos", "POST", { form: planilha(lanc(alheio.nome)) });
    const ninguem = await pedir("importacao/lancamentos", "POST", { form: planilha(lanc("Nome que ninguém tem")) });
    expect(doOutro.status).toBe(200);
    expect(doOutro.texto).not.toContain("cana0");
    expect(limpa(doOutro.texto, alheio.nome)).toBe(limpa(ninguem.texto, "Nome que ninguém tem"));
    const comConta = await pedir("importacao/lancamentos", "POST", { form: planilha(lanc(alheio.nome), { etapa: "confirmar", conta: a("ContaBancaria") }) });
    expect(comConta.texto).not.toMatch(/cana0/);
    expect(Number((await p.$queryRawUnsafe(`select count(*) n from contas_receber where empresa_id = '${daEmpresa("b", "Empresa")}' and contas_receber::text like '%cana0%'`))[0].n)).toBe(0);
    const clientes = await pedir("importacao/[entidade]", "POST", { params: { entidade: "clientes" }, form: planilha([["nome", "telefone"], [alheio.nome, "(11) 3333-4444"]], { etapa: "confirmar" }) });
    expect(clientes.texto).not.toMatch(/cana0/);
    expect(await retrato()).toBe(antes);
  }, 90_000);

  it("importação: cada perfil padrão só importa o cadastro que pode criar, e o login do app não importa", async () => {
    const antes = await retrato();
    const passou: string[] = [];
    for (const [entidade, { criar }] of Object.entries(PERMISSOES_IMPORTACAO)) {
      for (const perfil of PERFIS) {
        if (perfil.tipo !== "TECNICO" && criar?.some(([m, x]) => pode(perfil.permissoes, m, x, "OPERADOR"))) continue;
        comoPerfil(perfil);
        for (const metodo of ["POST"]) {
          const s = (await pedir("importacao/[entidade]", metodo, { params: { entidade }, form: planilha([["nome"], ["X"]], { etapa: "confirmar" }) })).status;
          if (s !== 403) passou.push(`${entidade} ${perfil.nome} ${s}`);
        }
      }
    }
    expect(passou).toEqual([]);
    expect(await retrato()).toBe(antes);
  }, 90_000);
});
