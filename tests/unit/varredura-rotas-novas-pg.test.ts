/**
 * VARREDURA DE PERMISSÃO — as rotas novas ou mudadas de 23/12, uma linha por rota, com corpo válido
 * (docs/permissoes/varredura-23-12.md). Para cada uma, com a rota de verdade e PostgreSQL:
 *  - o administrador da empresa B, com os ids da empresa A, não recebe nada da A e não muda nenhuma linha da A;
 *  - cada perfil pronto que não pode recebe 403 (ou "não encontrado"), e nada muda;
 *  - quem pode passa da permissão com o mesmo corpo (a prova de que a recusa não veio de um corpo inválido).
 * A rota que ainda não chegou nesta branch é pulada: passa a valer quando o PR dela entrar.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { URL_PG } from "../util/modulos-pg";
import { bancoComDuasEmpresas, daEmpresa, entrar, pedir, type Perfil } from "../util/varredura-pg";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const a = (modelo: string) => daEmpresa("a", modelo);
const FORA: Perfil[] = ["semNada", "soVe", "tecnico", "supervisor", "financeiro"];
const menos = (...p: Perfil[]) => FORA.filter((x) => !p.includes(x));
interface Linha { pr: number; rota: string; metodo: string; params?: Record<string, string>; corpo?: unknown; busca?: string; form?: () => FormData; nega: Perfil[]; /** Quem prova que o corpo vale (padrão: o administrador) */ dono?: Perfil; /** Recusa do próprio dado, depois da permissão, que também vale */ vale?: number[] }
const laudo = () => { const f = new FormData(); for (const [k, v] of Object.entries({ unidadeId: a("Unidade"), dataColeta: "2026-11-10", laboratorio: "Lab", validade: "2027-05-10", resultado: "CONFORME" })) f.set(k, v); f.set("arquivo", new File([Buffer.from("%PDF-1.4\n%%EOF")], "l.pdf", { type: "application/pdf" })); return f; };

const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

const LINHAS: Linha[] = [
  { pr: 1450, rota: "atividades/lote", metodo: "POST", corpo: { acao: "remarcar", ids: [a("AtividadeOs")], dia: "2099-03-10" }, nega: menos("supervisor") },
  { pr: 1450, rota: "atividades/lote", metodo: "POST", corpo: { acao: "trocar-tecnico", ids: [a("AtividadeOs")], de: a("Tecnico"), para: "outroTecnicoDaA" }, nega: menos("supervisor") },
  { pr: 1450, rota: "linha-do-tempo/mover", metodo: "POST", corpo: { atividadeId: a("AtividadeOs"), de: a("Tecnico"), para: a("Tecnico"), dia: "2099-03-11", hora: "09:00" }, nega: menos("supervisor") },
  { pr: 1451, rota: "contratos/[id]", metodo: "GET", params: { id: a("Contrato") }, nega: menos("soVe", "financeiro") },
  { pr: 1452, rota: "formularios/biblioteca", metodo: "POST", corpo: { modelo: "split/corretiva" }, nega: FORA },
  // 24/12: o Supervisor de fábrica vê os orçamentos, para aprovar o desconto. Só ver: as rotas que gravam seguem negadas
  { pr: 1453, rota: "orcamentos/[id]/anexos/fotos-os", metodo: "GET", params: { id: a("Orcamento") }, nega: menos("soVe", "supervisor", "financeiro") },
  { pr: 1453, rota: "orcamentos/[id]/anexos/fotos-os", metodo: "POST", params: { id: a("Orcamento") }, corpo: { fotos: [{ origem: "ANEXO", id: a("OsAnexo") }] }, nega: menos("financeiro") },
  { pr: 1454, rota: "contratos/[id]/status", metodo: "PATCH", params: { id: a("Contrato") }, corpo: { status: "SUSPENSO", motivo: "varredura" }, nega: menos("financeiro") },
  { pr: 1454, rota: "medicoes/[id]/acao", metodo: "POST", params: { id: a("Medicao") }, corpo: { acao: "ENVIAR" }, nega: menos("financeiro") },
  { pr: 1455, rota: "fiscal/cancelamento-prazo", metodo: "PUT", corpo: { tipo: "DIAS", valor: 5 }, nega: menos("financeiro") },
  { pr: 1455, rota: "fiscal/notas/[id]/cancelamento", metodo: "GET", params: { id: a("NotaFiscal") }, nega: menos("financeiro") },
  { pr: 1455, rota: "fiscal/notas/[id]/cancelamento", metodo: "POST", params: { id: a("NotaFiscal") }, corpo: { acao: "prefeitura", codigo: "1", motivo: "Serviço não prestado ao cliente", efeitos: [], protocolo: "123" }, nega: menos("financeiro") },
  { pr: 1457, rota: "contratos/reajustes/percentual", metodo: "POST", corpo: { contratos: [{ id: a("Contrato"), ano: 2026 }], indice: "IPCA", percentual: 5 }, nega: menos("financeiro") },
  { pr: 1457, rota: "contratos/[id]/reajuste/aceite", metodo: "POST", params: { id: a("Contrato") }, corpo: { ano: 2026, aceite: { nome: "Fulano", em: "2026-12-01" } }, nega: menos("financeiro") },
  { pr: 1457, rota: "contratos/reajustes/carta", metodo: "POST", corpo: { ids: [a("Contrato")], como: "PDF" }, nega: menos("financeiro") },
  { pr: 1457, rota: "contratos/reajustes/carta", metodo: "POST", corpo: { ids: [a("Contrato")], como: "EMAIL" }, nega: menos("financeiro") },
  { pr: 1457, rota: "contratos/[id]/reajuste", metodo: "POST", params: { id: a("Contrato") }, corpo: { acao: "DISPENSAR", ano: 2026 }, nega: menos("financeiro") },
  { pr: 1457, rota: "medicoes/mensalidade", metodo: "GET", busca: `?contratoId=${a("Contrato")}&ano=2026&mes=12`, nega: menos("financeiro") },
  { pr: 1460, rota: "email/templates/[id]", metodo: "PUT", params: { id: a("EmailTemplate") }, corpo: { ativo: false }, nega: FORA },
  { pr: 1460, rota: "email/templates/[id]", metodo: "DELETE", params: { id: a("EmailTemplate") }, nega: FORA },
  { pr: 1460, rota: "configuracoes/whatsapp/modelos/[id]", metodo: "PUT", params: { id: a("WhatsappModelo") }, corpo: { ativo: false }, nega: FORA },
  { pr: 1460, rota: "configuracoes/whatsapp/modelos/[id]", metodo: "DELETE", params: { id: a("WhatsappModelo") }, nega: FORA },
  { pr: 1461, rota: "equipamentos/em-quantidade", metodo: "POST", corpo: { unidadeId: a("Unidade"), tipo: "AR_CONDICIONADO_SPLIT", marca: "M", modelo: "X", capacidade: "9000", quantidade: 2 }, nega: ["semNada", "soVe", "financeiro"] },
  { pr: 1461, rota: "pmocs/do-contrato/assinatura", metodo: "POST", corpo: { contratoId: a("Contrato") }, nega: ["semNada", "soVe", "tecnico", "financeiro"] },
  { pr: 1461, rota: "pmocs/do-contrato/completar", metodo: "POST", corpo: { contratoId: a("Contrato") }, nega: ["semNada", "soVe", "tecnico", "financeiro"] },
  { pr: 1461, rota: "pmocs/do-contrato/publicar", metodo: "POST", corpo: { pmocId: a("Pmoc") }, nega: ["semNada", "soVe", "tecnico", "financeiro"] },
  { pr: 1462, rota: "ordens/[id]/formularios/respostas", metodo: "PUT", params: { id: a("OrdemServico") }, corpo: { chave: `chk:${a("AtividadeOs")}:${a("Equipamento")}`, respostas: [{ id: a("ChecklistTipoItem"), status: "OK" }] }, nega: ["semNada", "soVe", "financeiro"] },
  { pr: 1469, rota: "contratos/reajustes", metodo: "GET", nega: menos("financeiro") },
  { pr: 1469, rota: "fiscal/notas/exportar", metodo: "GET", busca: "?periodo=tudo", nega: menos("financeiro") },
  { pr: 1469, rota: "cadastros-perfis/fornecedor/[id]", metodo: "DELETE", params: { id: "fornecedorAvulso" }, nega: menos("financeiro") },
  { pr: 1469, rota: "acoes-massa", metodo: "POST", corpo: { entidade: "clientes", acao: "exportar", ids: ["f:fornecedorAvulso"] }, nega: ["tecnico"] },
  { pr: 1470, rota: "produtos/[id]/quantidades", metodo: "GET", params: { id: a("Produto") }, nega: ["semNada", "tecnico", "supervisor", "financeiro"] },
  { pr: 1475, rota: "financeiro/inadimplentes/lembrete", metodo: "POST", corpo: { clienteId: a("Cliente"), contas: ["contaVencida"], canal: "email", enviar: true }, nega: menos("financeiro") },
  { pr: 1481, rota: "pmocs/[id]/aprovacao", metodo: "GET", params: { id: a("Pmoc") }, nega: ["semNada"] },
  { pr: 1481, rota: "pmocs/[id]/aprovacao", metodo: "POST", params: { id: a("Pmoc") }, corpo: { mes: "2026-11" }, nega: ["semNada", "soVe", "supervisor", "financeiro", "administrador"], dono: "tecnico" },
  { pr: 1481, rota: "pmocs/laudos", metodo: "POST", form: laudo, nega: ["semNada", "soVe", "tecnico", "financeiro"] },
  { pr: 1482, rota: "fiscal/notas", metodo: "GET", busca: `?osId=${a("OrdemServico")}`, nega: menos("financeiro") },
  { pr: 1482, rota: "ordens/[id]/atividades", metodo: "POST", params: { id: a("OrdemServico") }, corpo: { titulo: "Visita", descricao: "Visita", tecnicoId: a("Tecnico") }, nega: ["semNada", "soVe", "financeiro"] },
  { pr: 1467, rota: "contas-receber/[id]/cobrar-email", metodo: "POST", params: { id: a("ContaReceber") }, nega: menos("financeiro") },
  { pr: 1467, rota: "medicoes/[id]/cobrar-email", metodo: "POST", params: { id: a("Medicao") }, nega: menos("financeiro"), vale: [400] },
  { pr: 1467, rota: "contas-receber/ler-documento", metodo: "POST", form: () => { const f = new FormData(); f.set("arquivo", new File(["<nada/>"], "n.xml", { type: "text/xml" })); return f; }, nega: menos("financeiro"), vale: [400] },
  { pr: 1467, rota: "garantia/consulta", metodo: "GET", busca: `?equipamentoIds=${a("Equipamento")}&unidadeId=${a("Unidade")}`, nega: ["semNada", "soVe", "financeiro"] },
  { pr: 1467, rota: "licitacoes/[id]/obras", metodo: "GET", params: { id: a("Licitacao") }, nega: menos("supervisor") },
  { pr: 1467, rota: "ordens/[id]/garantia", metodo: "PUT", params: { id: a("OrdemServico") }, corpo: { emGarantia: false }, nega: ["semNada", "soVe", "tecnico", "financeiro"] },
  { pr: 1467, rota: "cadastros/[entidade]/[id]/precos", metodo: "GET", params: { entidade: "produtos", id: a("Produto") }, nega: ["semNada", "tecnico", "supervisor", "financeiro"] },
  { pr: 1468, rota: "contas-receber/[id]", metodo: "GET", params: { id: a("ContaReceber") }, nega: menos("financeiro") },
  { pr: 1468, rota: "contas-receber/exportar", metodo: "GET", nega: menos("financeiro") },
  { pr: 1468, rota: "orcamentos/exportar", metodo: "GET", nega: ["semNada", "tecnico"] },
  { pr: 1468, rota: "ordens/export", metodo: "GET", nega: ["semNada", "tecnico"] },
  { pr: 1468, rota: "equipamentos/serie", metodo: "GET", busca: "?numero=CANARIO_A", nega: ["semNada", "soVe", "financeiro"] },
  { pr: 1468, rota: "os-prazos/[id]/avancar", metodo: "POST", params: { id: a("OsPrazo") }, nega: ["semNada", "soVe", "tecnico", "financeiro"], vale: [400] },
  { pr: 1468, rota: "pedidos-cliente/[id]", metodo: "GET", params: { id: a("PedidoCliente") }, nega: ["semNada", "tecnico"] },
  { pr: 1468, rota: "pedidos-compra", metodo: "GET", nega: ["semNada", "tecnico", "supervisor"] },
  { pr: 1468, rota: "pmocs/[id]/enviar", metodo: "POST", params: { id: a("Pmoc") }, corpo: { canal: "LINK" }, nega: ["semNada", "tecnico", "financeiro"] },
  { pr: 1468, rota: "pmocs/[id]/impacto", metodo: "GET", params: { id: a("Pmoc") }, nega: FORA },
  { pr: 1468, rota: "solicitacoes", metodo: "GET", nega: ["semNada", "soVe", "tecnico", "financeiro"] },
  { pr: 1485, rota: "financeiro/transferencias", metodo: "GET", nega: menos("financeiro") },
];

/** Chave de contato ou de dinheiro com conteúdo */
const SIGILO_DO_TECNICO = /"(telefone|celular|whatsapp|email|valor\w*|preco\w*|custo\w*|total\w*)":(?!null|""|0[,}])/i;

const banco = bancoComDuasEmpresas("teste_varr_novas");
/** A rota já está nesta branch, com este método */
function existe(rota: string, metodo?: string) {
  const f = path.resolve(__dirname, `../../app/api/${rota}/route.ts`);
  return existsSync(f) && (!metodo || new RegExp(`export (async function|const) ${metodo}\\b`).test(readFileSync(f, "utf8")));
}
/** Uma impressão de toda linha do banco ligada à empresa A: qualquer coisa que nasça, mude ou suma aparece aqui */
const retrato = async () => JSON.stringify(await banco.prisma.$queryRawUnsafe("select * from varredura_retrato()"));
const chamar = (l: Linha) => pedir(l.rota, l.metodo, { params: l.params, corpo: l.corpo, busca: l.busca, form: l.form?.() });

const so = process.env.VARREDURA_PR;
describe.skipIf(!URL_PG)("varredura: rotas novas de 23/12", () => {
  beforeAll(async () => {
    await banco.subir();
    await banco.prisma.$executeRawUnsafe(`create function varredura_retrato() returns table(tabela text, marca text) language plpgsql as $f$
      declare t record; begin for t in select c.relname from pg_class c where c.relnamespace = current_schema()::regnamespace and c.relkind = 'r' and c.relname not like '%tentativa%' order by 1 loop
        return query execute format('select %L::text, coalesce(md5(string_agg(x::text, ''|'' order by x::text)), '''') from %I x where x::text like ''%%cana0%%''', t.relname, t.relname);
      end loop; end $f$`);
    await banco.prisma.tecnico.create({ data: { id: "outroTecnicoDaA", empresaId: a("Empresa"), nome: "Outro colaborador", cpf: "00000000191", telefone: "11900000000" } });
    // O que cada rota precisa encontrar na empresa A para o corpo valer
    const p = banco.prisma, dia = (d: string) => new Date(`${d}T00:00:00.000Z`);
    await p.assinaturaFrivo?.updateMany({ data: { situacao: "ISENTA" } });
    await p.empresaModulo.upsert({ where: { empresaId_modulo: { empresaId: a("Empresa"), modulo: "licitacoes" } }, create: { empresaId: a("Empresa"), modulo: "licitacoes", ativo: true }, update: { ativo: true } });
    await p.fornecedor.create({ data: { id: "fornecedorAvulso", empresaId: a("Empresa"), nome: "CANARIO_A avulso" } });
    await p.contaReceber.create({ data: { id: "contaVencida", empresaId: a("Empresa"), numero: "CRV", clienteId: a("Cliente"), descricao: "Vencida", valor: 10, dataVencimento: dia("2026-11-10"), status: "ATRASADO" } });
    await p.contrato.update({ where: { id: a("Contrato") }, data: { status: "ATIVO", dataInicio: dia("2025-12-10"), dataFim: null, reajusteAtivo: true, reajusteIndice: "IPCA", reajustePercentual: null, valorMensal: 100 } });
    await p.pmoc.update({ where: { id: a("Pmoc") }, data: { status: "PUBLICADO", ativo: true, dataInicio: dia("2026-06-01"), dataExpiracao: dia("2027-05-31"), responsavelTecnicoId: a("Tecnico") } });
    const eq = await p.equipamento.findUnique({ where: { id: a("Equipamento") }, select: { tipoEquipamentoId: true } });
    await p.checklistTipoItem.update({ where: { id: a("ChecklistTipoItem") }, data: { ativo: true, tipoEquipamentoId: eq.tipoEquipamentoId, tipoResposta: "OK_ATENCAO_NA" } });
    await p.osAnexo.update({ where: { id: a("OsAnexo") }, data: { tipo: "image/png", conteudo: PNG, chaveArquivo: null, ordemServicoId: a("OrdemServico") } });
    await p.orcamento.update({ where: { id: a("Orcamento") }, data: { status: "RASCUNHO", osOrigemId: a("OrdemServico") } });
  }, 180_000);
  afterAll(() => banco.descer());

  // A rotina agendada não é de usuário nenhum: só com o segredo dela
  it.runIf(existe("cron/resumo-manha") && (!so || so.includes("1467")))("#1467 GET /api/cron/resumo-manha: nem o administrador roda", async () => {
    for (const quem of [null, "administrador"] as const) {
      if (quem) entrar(sessao, "a", quem); else sessao.atual = null;
      expect((await pedir("cron/resumo-manha", "GET")).status).toBe(401);
    }
  }, 120_000); // a primeira chamada carrega as rotas: com a máquina cheia, passa dos 30 s
  it.runIf(existe("perfil/resumo-manha") && (!so || so.includes("1467")))("#1467 /api/perfil/resumo-manha: só a escolha de quem está na sessão", async () => {
    sessao.atual = null;
    expect((await pedir("perfil/resumo-manha", "GET")).status).toBe(401);
    entrar(sessao, "b", "administrador");
    expect((await pedir("perfil/resumo-manha", "GET")).texto).not.toMatch(/CANARIO_A|cana0/);
  });
  for (const l of LINHAS.filter((x) => !so || so.split(",").includes(String(x.pr)))) {
    it.runIf(existe(l.rota, l.metodo))(`#${l.pr} ${l.metodo} /api/${l.rota}${(l.corpo as any)?.acao ? ` (${(l.corpo as any).acao})` : ""}`, async () => {
      const antes = await retrato();
      entrar(sessao, "b", "administrador");
      const b = await chamar(l);
      const vistos: Record<string, number> = {};
      const vazou = /CANARIO_A/.test(b.texto);
      const mudouPorB = (await retrato()) !== antes;
      for (const perfil of l.nega) { entrar(sessao, "a", perfil); vistos[perfil] = (await chamar(l)).status; }
      const mudou = (await retrato()) !== antes;
      // O que o técnico recebe quando a rota é dele: sem contato do cliente nem dinheiro
      let doTecnico = "";
      if (!l.nega.includes("tecnico") && l.metodo === "GET") { entrar(sessao, "a", "tecnico"); doTecnico = (await chamar(l)).texto; }
      expect(doTecnico).not.toMatch(SIGILO_DO_TECNICO);
      entrar(sessao, "a", l.dono ?? "administrador", l.dono === "tecnico" ? { pmoc: { visualizar: true } } : {});
      const dono = await chamar(l);
      if (process.env.VARREDURA_LOG) console.log(`>> ${l.pr} ${l.metodo} ${l.rota} B=${b.status} ${b.texto.slice(0, 90)} | ${JSON.stringify(vistos)} | dono=${dono.status} ${dono.status >= 400 ? dono.texto.slice(0, 200) : ""}`);
      expect({ vazou, mudouPorB, mudou }).toEqual({ vazou: false, mudouPorB: false, mudou: false });
      expect(vistos).toEqual(Object.fromEntries(l.nega.map((p) => [p, 403])));
      expect([400, 401, 403, 404, 500].filter((x) => !l.vale?.includes(x)), dono.texto).not.toContain(dono.status);
    }, 60_000);
  }
});
