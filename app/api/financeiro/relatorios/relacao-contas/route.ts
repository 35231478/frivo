import { NextRequest, NextResponse } from "next/server";
import { empresaDoTimbre } from "@/lib/pdf/timbre-server";
import { exigirAlgumaPermissao } from "@/lib/permissoes-server";
import { chaveHojeBR } from "@/lib/fuso";
import { gerarCsv, gerarXlsx } from "@/lib/folha/planilha";
import { chipsDaUrl, filtroPeriodoDaUrl, mesDaUrl, niveisDaUrl } from "@/lib/financeiro/relacao-contas";
import { ladosDoPedido, ladosPermitidos, relacaoContasDaEmpresa } from "@/lib/financeiro/relacao-contas-server";
import {
  desenharRelacaoContas, FORMATOS_EXPORTAR, FORMATOS_PLANILHA, geradoEmBR, linhasPlanilha, nomeDoArquivo, numeroCsv, titulosPlanilha, type FormatoExportar,
} from "@/lib/financeiro/relacao-contas-exportar";
import { semFolhaPara } from "@/lib/financeiro/sigilo-folha-server";
import { registrarExportacao } from "@/lib/auditoria/trilha-server";
import { corpoDoArquivo } from "@/lib/pdf/fluxo";

/** O arquivo do ano inteiro de uma empresa grande passa dos segundos do padrão da hospedagem */
export const maxDuration = 60;

const TIPOS: Record<FormatoExportar, string> = {
  pdf: "application/pdf",
  csv: "text/csv; charset=utf-8",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

/**
 * Exportar da Relação de contas a receber/pagar (Imprimir, CSV, XLS; lib/financeiro/relacao-contas-exportar): os
 * mesmos filtros e as mesmas regras da tela. Cada lado só para quem vê a lista dele; só a empresa de quem chama.
 * GET /api/financeiro/relatorios/relacao-contas?formato=pdf|csv|xlsx&mes=AAAA-MM&filtro=vencimento|competencia|baixa&lados=pagar,receber
 *   &origens=&categorias=&centros= (os chips; sem eles, Todos)&ordem0..2=za&ocultar0..2= (a engrenagem de cada nível)
 */
export async function GET(req: NextRequest) {
  // Um dos dois lados, com o módulo Financeiro ligado (como a tela)
  const guard = await exigirAlgumaPermissao([["financeiro", "visualizar"], ["financeiro", "contasReceber"]]);
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  const permitidos = ladosPermitidos(u);
  if (!permitidos.length) return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });

  const sp = new URL(req.url).searchParams;
  const formato = (FORMATOS_EXPORTAR as readonly string[]).includes(sp.get("formato") ?? "") ? (sp.get("formato") as FormatoExportar) : "pdf";
  const agora = new Date();
  const params = {
    mes: mesDaUrl(sp.get("mes"), chaveHojeBR(0, agora)),
    filtro: filtroPeriodoDaUrl(sp.get("filtro")),
    lados: ladosDoPedido(sp.get("lados") ?? undefined, permitidos),
    ...chipsDaUrl(Object.fromEntries(sp)),
    ...niveisDaUrl(Object.fromEntries([...new Set(sp.keys())].map((k) => [k, sp.getAll(k)]))),
  };
  const relacao = await relacaoContasDaEmpresa(u.empresaId, params, agora, semFolhaPara(u));

  let corpo: Buffer;
  if (formato === "pdf") {
    const empresa = (await empresaDoTimbre(u.empresaId)) ?? { nome: "", cnpj: "" };
    const { pdf } = await desenharRelacaoContas({ relacao, params, empresa, geradoEm: geradoEmBR(agora) });
    corpo = Buffer.from(pdf);
  } else {
    const titulos = titulosPlanilha(params);
    const linhas = linhasPlanilha(relacao);
    corpo = formato === "xlsx"
      ? gerarXlsx([{ nome: "Relação", linhas: [titulos, ...linhas], larguras: [18, 40, 32, 16, 16, 18, 16, 20, 16], formatos: FORMATOS_PLANILHA }])
      : Buffer.from(gerarCsv([titulos, ...linhas.map((l) => l.map((v) => (typeof v === "number" ? numeroCsv(v) : v)))]), "utf8");
  }
  await registrarExportacao(u, "Relação de contas", { formato, filtro: params.mes });
  return new NextResponse(corpoDoArquivo(new Uint8Array(corpo)), {
    status: 200,
    headers: {
      "Content-Type": TIPOS[formato],
      // O PDF abre no navegador (o Imprimir); as planilhas baixam
      "Content-Disposition": `${formato === "pdf" ? "inline" : "attachment"}; filename="${nomeDoArquivo(formato, params)}"`,
      "Cache-Control": "no-store",
    },
  });
}
