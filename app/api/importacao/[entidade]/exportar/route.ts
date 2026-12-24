import { gerarCsv, gerarXlsx } from "@/lib/folha/planilha";
import { gerarXmlDaLista } from "@/lib/exportacao/xml";
import { defPara } from "@/lib/importacao/entidades";
import { linhasExportacao, linhasModelo } from "@/lib/importacao/motor";
import { carregarContexto, carregarExportacao } from "@/lib/importacao/servidor";
import { anexo, exigirExportacao, XLSX, type Ctx } from "@/lib/importacao/rotas";
import { chaveDiaBR } from "@/lib/fuso";
import { registrarExportacao } from "@/lib/auditoria/trilha-server";

/** O arquivo do ano inteiro de uma empresa grande passa dos segundos do padrão da hospedagem */
export const maxDuration = 60;

/**
 * Baixar a planilha do cadastro (.xlsx): TODOS os registros da empresa da sessão, nas MESMAS colunas
 * do modelo de importação — com o id_sistema (e o código, em produtos/serviços) para o reupload
 * atualizar em vez de duplicar. Aba de instruções igual à do modelo. Permissão: ver o módulo da lista.
 * ?formato=csv ou xml: as mesmas linhas e colunas, sem a aba de instruções.
 */
export async function GET(req: Request, ctx: Ctx) {
  const pedido = new URL(req.url).searchParams.get("formato");
  const formato = pedido === "csv" || pedido === "xml" ? pedido : "xlsx";
  const g = await exigirExportacao(ctx);
  if (!g.ok) return g.resposta;
  // As colunas restritas (custo) só saem para quem tem a permissão — nem são consultadas para os outros
  const def = defPara(g.entidade, g.permitido, g.papel);
  const [registros, { refs }] = await Promise.all([
    carregarExportacao(g.entidade, g.empresaId, { verCusto: def.colunas.some((c) => c.chave === "custo_unitario"), semCpf: g.semCpf }),
    carregarContexto(g.entidade, g.empresaId, false),
  ]);
  const linhas = linhasExportacao(def, registros, refs);
  const nome = `${def.entidade}-${chaveDiaBR(new Date())}.${formato}`;
  const titulo = def.plural[0].toUpperCase() + def.plural.slice(1);
  const registrar = () => registrarExportacao({ id: g.usuarioId, empresaId: g.empresaId }, titulo, { linhas: registros.length, formato });
  if (formato !== "xlsx") {
    await registrar();
    return formato === "csv" ? anexo(gerarCsv(linhas), "text/csv; charset=utf-8", nome)
      : anexo(gerarXmlDaLista(def.entidade, def.entidade === "unidades" ? "unidade" : def.singular, def.colunas.map((c) => c.chave), linhas.slice(1)), "application/xml; charset=utf-8", nome);
  }
  const { instrucoes } = linhasModelo(def, refs, { exportada: true });
  const larguras = def.colunas.map((c, i) => Math.min(60, Math.max(12, c.titulo.length + 4, ...linhas.slice(1, 200).map((l) => l[i].length + 2))));
  const xlsx = gerarXlsx([
    { nome: titulo, linhas, larguras },
    { nome: "Instruções", linhas: instrucoes, larguras: [20, 12, 70, 60] },
  ]);
  await registrar();
  return anexo(new Uint8Array(xlsx), XLSX, nome);
}
