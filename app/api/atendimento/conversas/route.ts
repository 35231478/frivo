import { NextResponse } from "next/server";
import { exigirAtendimento } from "@/lib/whatsapp/rota-atendimento";
import { contagens, listarConversas } from "@/lib/whatsapp/atendimento-server";
import { ehFiltro } from "@/lib/whatsapp/atendimento";

/** A lista da tela de Atendimento: só as conversas que a pessoa vê, com o filtro, a busca e as contagens dos chips */
export async function GET(req: Request) {
  const g = await exigirAtendimento();
  if (g.erro) return g.resposta;
  const q = new URL(req.url).searchParams;
  const f = q.get("filtro");
  const filtro = ehFiltro(f) ? f : "abertas";
  const [conversas, cont] = await Promise.all([
    listarConversas(g.empresaId, g.papel, { filtro, busca: q.get("busca") }),
    contagens(g.empresaId, g.papel),
  ]);
  return NextResponse.json({ conversas, contagens: cont }, { headers: { "Cache-Control": "no-store" } });
}
