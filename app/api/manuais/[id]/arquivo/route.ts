import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { lerBytes, respostaDoArquivo } from "@/lib/arquivos/servidor";
import { arquivoDoManual } from "@/lib/manuais/servidor";
import { lerTabelaCsv, textoDaTabela, type LinhaTabela } from "@/lib/manuais/regras";

type Params = { params: Promise<{ id: string }> };

const esc = (s: string | null) => (s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * GET — o arquivo do manual (Equipamentos › Visualizar; só desta empresa). PDF: `?inline=1` abre no leitor do
 * navegador, e o "#page=N" do endereço leva à página citada. Tabela (CSV) com `?inline=1`: uma página só de leitura
 * com a tabela e a linha citada (`?linha=N`) marcada; sem script, com sandbox.
 */
export async function GET(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("equipamentos", "visualizar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { id } = await params;
  const l = await arquivoDoManual(empresaId, id);
  if (!l) return NextResponse.json({ erro: "Arquivo não encontrado. Atualize a página." }, { status: 404 });
  const inline = req.nextUrl.searchParams.get("inline") === "1";
  if (l.tipoManual !== "TABELA" || !inline) return respostaDoArquivo(empresaId, l, inline);

  const bytes = await lerBytes(l);
  const lida = bytes ? lerTabelaCsv(textoDaTabela(bytes)) : null;
  if (!lida?.ok) return NextResponse.json({ erro: "Arquivo indisponível no momento. Tente de novo em instantes." }, { status: 503 });
  const linha = Number(req.nextUrl.searchParams.get("linha") ?? 0);
  // Só as colunas que a tabela enviada preenche; no celular cada linha vira um bloco com o nome da coluna.
  type Coluna = { rotulo: string; valor: (r: LinhaTabela) => string | null; negrito?: boolean };
  const colunas = ([
    { rotulo: "Linha", valor: (r) => String(r.linha) },
    { rotulo: "Marca", valor: (r) => r.marca },
    { rotulo: "Modelo", valor: (r) => r.modelo },
    { rotulo: "Código", valor: (r) => r.codigo, negrito: true },
    { rotulo: "Descrição", valor: (r) => r.descricao },
    { rotulo: "Causa", valor: (r) => r.causa },
    { rotulo: "Solução", valor: (r) => r.solucao },
  ] as Coluna[]).filter((c) => lida.linhas.some((r) => (c.valor(r) ?? "").trim() !== ""));
  const celula = (c: Coluna, r: LinhaTabela) => {
    const v = esc(c.valor(r));
    return `<td data-r="${esc(c.rotulo)}">${c.negrito ? `<b>${v}</b>` : v}</td>`;
  };
  const corpo = lida.linhas.map((r) => `<tr id="l${r.linha}"${r.linha === linha ? ' class="citada"' : ""}>${colunas.map((c) => celula(c, r)).join("")}</tr>`).join("");
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(l.nome)}</title>
<style>body{font:14px/1.4 system-ui,sans-serif;margin:12px;color:rgb(31 41 55)}h1{font-size:16px;margin:0 0 8px;overflow-wrap:anywhere}table{border-collapse:collapse;width:100%}th,td{border:1px solid rgb(229 231 235);padding:6px;text-align:left;vertical-align:top}th{background:rgb(243 244 246)}tr{scroll-margin-top:48px}tr.citada td{background:rgb(254 243 199)}
@media (max-width:600px){thead{display:none}table,tbody,tr,td{display:block;width:auto}tr{border:1px solid rgb(229 231 235);border-radius:8px;margin:0 0 8px;padding:4px 0}td{border:0;padding:2px 10px}td::before{content:attr(data-r) ": ";color:rgb(107 114 128)}tr.citada{background:rgb(254 243 199)}}</style></head>
<body><h1>${esc(l.nome)}</h1><table><thead><tr>${colunas.map((c) => `<th>${c.rotulo}</th>`).join("")}</tr></thead><tbody>${corpo}</tbody></table></body></html>`;
  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    },
  });
}
