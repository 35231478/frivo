import { NextRequest } from "next/server";
import { respostaPdf } from "@/lib/pmoc-documento-server";
import { gerarRelatorioMensal } from "@/lib/pmoc-relatorio-mensal-server";
import { paginaIndisponivel } from "@/lib/publico/indisponivel";
import { localPedido } from "@/lib/pmoc-local";
import { linkDoPlanoAberto } from "@/lib/pmoc-link-publico";

const indisponivel = () => paginaIndisponivel("Relatório indisponível", "Peça um novo link a quem enviou.");

/**
 * PMOC C4 — link público do relatório mensal (o que vai ao cliente, ao lado do link do documento). Mesmas regras do
 * documento: token longo e aleatório, e só abre com o plano publicado e ativo. O mês tem de ser da vigência e já ter
 * começado; o relatório sai com o que está registrado quando o cliente abre (o PDF da mesma versão do conteúdo não é
 * gerado de novo: DOC-83).
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string; mes: string }> }) {
  const { token, mes } = await params;
  if (!/^[A-Za-z0-9_-]{20,80}$/.test(token)) return indisponivel();
  if (!(await linkDoPlanoAberto(token))) return indisponivel(); // SEG-30: confere antes de montar o PDF
  const r = await gerarRelatorioMensal({ tokenPublico: token }, mes, new Date(), new URL(req.url).origin, localPedido(new URL(req.url).searchParams.get("local")));
  if (!r.ok || !r.carregado.ativo || r.carregado.status !== "PUBLICADO") return indisponivel();
  return respostaPdf(r.pdf, true, req); // DOC-83: com o ETag da versão, quem já tem o arquivo recebe 304
}
