import { NextRequest, NextResponse } from "next/server";
import { exigirAlgumaPermissao } from "@/lib/permissoes-server";
import { materialAvulso } from "@/lib/orcamentos/materiais";
import { materiaisPadraoDoServico, metrosPadraoDoServico, precosDeVendaParaCliente, produtoComoMaterial } from "@/lib/orcamentos/materiais-server";
import { podeVerCusto } from "@/lib/orcamentos/estoque-margem-server";
import { semCustoNosMateriais } from "@/lib/orcamentos/estoque-margem";
import { comportamentoDoProduto } from "@/lib/estoque/categoria";
import { conferirCatalogoDoCliente } from "@/lib/precos/catalogo-cliente-server";
import { respostaRefEmpresa } from "@/lib/ref-empresa";

/**
 * Estoque E3.3 — materializar no orçamento:
 *   GET ?servicoId=…&clienteId=…  → { materiais: [...] }  a composição do serviço (kit explodido), com quantidade
 *                                   padrão, valor de venda (tabela do cliente ou padrão) e custo interno;
 *   GET ?produtoId=…&clienteId=…  → { material: {...} }   um produto do catálogo como material AVULSO (só Material:
 *                                   a Peça responde 400 — entra como produto, na lista de Produtos).
 *   GET ?precos=id,id&clienteId=… → { precos: {id: valor} }  só os preços de venda, quando o cliente muda depois.
 * Tudo da empresa da sessão; quem monta orçamento (criar/editar) pode chamar.
 */
export async function GET(req: NextRequest) {
  const guard = await exigirAlgumaPermissao([["orcamentos", "criar"], ["orcamentos", "editar"]]);
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  // "Orçamentos › Ver custo e margem": sem ela, o custo interno não sai daqui (o salvar o recalcula no servidor)
  const verCusto = podeVerCusto(guard.session.user);
  const sp = req.nextUrl.searchParams;
  const clienteId = sp.get("clienteId") || null;
  const precos = sp.get("precos");
  if (precos) return NextResponse.json({ precos: Object.fromEntries(await precosDeVendaParaCliente(empresaId, clienteId, precos.split(",").slice(0, 300))) });
  const servicoId = sp.get("servicoId");
  const produtoId = sp.get("produtoId");
  if (servicoId) {
    const materiais = await materiaisPadraoDoServico(empresaId, servicoId, clienteId);
    if (!materiais) return NextResponse.json({ erro: "Serviço não encontrado. Atualize a página." }, { status: 404 });
    // Parte 3: os metros de linha do kit (null = sem metros)
    const metros = await metrosPadraoDoServico(empresaId, servicoId);
    return NextResponse.json({ materiais: verCusto ? materiais : semCustoNosMateriais(materiais), ...(metros && { metros }) });
  }
  if (produtoId) {
    // Anotações 03/12: o material avulso exclusivo da tabela de preço de outro cliente não entra (lib/precos/catalogo-cliente)
    try { await conferirCatalogoDoCliente(empresaId, clienteId, { produtoIds: [produtoId] }); }
    catch (e) { const resp = respostaRefEmpresa(e); if (resp) return resp; throw e; }
    const r = await produtoComoMaterial(empresaId, produtoId, clienteId);
    if (!r) return NextResponse.json({ erro: "Produto não encontrado. Atualize a página." }, { status: 404 });
    const { produto: p } = r;
    // Anotações 01/12: o painel de materiais do serviço só recebe material; a peça entra como produto
    if (comportamentoDoProduto(p) === "VENDA_A_PARTE") return NextResponse.json({ erro: "Peça não entra nos materiais do serviço: adicione na lista de Produtos." }, { status: 400 });
    const material = materialAvulso({ produtoId: p.id, nome: p.nome, unidade: p.unidade, comportamento: comportamentoDoProduto(p), valorVendaUnit: r.valorVendaUnit, custoUnit: r.custoUnit });
    return NextResponse.json({ material: verCusto ? material : semCustoNosMateriais([material])[0] });
  }
  return NextResponse.json({ erro: "Informe servicoId ou produtoId" }, { status: 400 });
}
