import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { nomeDaEmpresa } from "@/lib/empresa/nome";
import { exigirPermissao } from "@/lib/permissoes-server";
import { caminhoPublicoAssinatura, mensagemAssinatura } from "@/lib/pmoc-assinatura";
import { ErroAssinaturaPmoc, pedirAssinatura } from "@/lib/pmoc-assinatura-server";
import { destinoDoCliente } from "@/lib/pmoc-documento-server";
import { whatsappLink } from "@/lib/utils";

/**
 * O link para o cliente conferir e assinar os planos publicados do contrato, uma vez só. Nada é enviado daqui: devolve o
 * link e a conversa pronta do WhatsApp. Pede PMOC › Editar; contrato de outra empresa: 404.
 */
export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("pmoc", "editar");
  if (guard.erro) return guard.resposta;
  const parsed = z.object({ contratoId: z.string().min(1) }).safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: "Informe o contrato." }, { status: 400 });
  const empresaId = guard.session.user!.empresaId;
  try {
    const r = await pedirAssinatura(empresaId, parsed.data.contratoId, guard.session.user!.id);
    const [destino, empresa] = await Promise.all([destinoDoCliente(r.clienteId, empresaId), nomeDaEmpresa(empresaId)]);
    const url = `${new URL(req.url).origin}${caminhoPublicoAssinatura(r.token)}`;
    const mensagem = mensagemAssinatura({ contato: destino.contato, planos: r.planos, empresa, url });
    return NextResponse.json({
      url, planos: r.planos, para: destino.whatsapp,
      whatsappUrl: destino.whatsapp ? whatsappLink(destino.whatsapp, mensagem) : `https://wa.me/?text=${encodeURIComponent(mensagem)}`,
    });
  } catch (e) {
    if (e instanceof ErroAssinaturaPmoc) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}
