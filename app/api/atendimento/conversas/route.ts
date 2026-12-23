import { NextResponse } from "next/server";
import { exigirAtendimento } from "@/lib/whatsapp/rota-atendimento";
import { contagens, LIMITE_LISTA, listarConversas } from "@/lib/whatsapp/atendimento-server";
import { ehFiltro } from "@/lib/whatsapp/atendimento";

/** A lista da tela de Atendimento: só as conversas que a pessoa vê, com o filtro, a busca e as contagens dos chips */
export async function GET(req: Request) {
  const g = await exigirAtendimento();
  if (g.erro) return g.resposta;
  const q = new URL(req.url).searchParams;
  const f = q.get("filtro");
  const filtro = ehFiltro(f) ? f : "abertas";
  // De LIMITE_LISTA em LIMITE_LISTA (o "Mostrar mais" da tela): uma a mais diz se ainda há
  const pedidas = Number(q.get("quantas"));
  const quantas = Number.isInteger(pedidas) && pedidas > LIMITE_LISTA ? pedidas : LIMITE_LISTA;
  const [lidas, cont] = await Promise.all([
    listarConversas(g.empresaId, g.papel, { filtro, busca: q.get("busca"), limite: quantas + 1 }),
    contagens(g.empresaId, g.papel),
  ]);
  return NextResponse.json({ conversas: lidas.slice(0, quantas), temMais: lidas.length > quantas, contagens: cont }, { headers: { "Cache-Control": "no-store" } });
}
