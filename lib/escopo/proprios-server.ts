/**
 * COM-1 — o guarda das rotas POR ID de orçamento e de OS: com "Ver só os próprios", um registro fora do escopo
 * responde 404 (como se não existisse), em leitura e em escrita. Sem a marca (ou ADMIN), não consulta nada.
 */
import { NextResponse } from "next/server";
import type { Session } from "next-auth";
import { MSG_OS_FORA_DO_ESCOPO_TECNICO, osDoTecnico } from "@/lib/tecnico/escopo";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";
import type { QuemVe } from "./proprios";
import { noEscopo } from "./registro-server";

export { algumForaDoEscopo, idsNoEscopo, noEscopo, pedidoForaDoEscopo, pedidoVisivel } from "./registro-server";

export const MSG_FORA_DO_ESCOPO = "Não encontrado";

/**
 * Para o topo de cada rota `/api/orcamentos/[id]/…` e `/api/ordens/[id]/…`: devolve a resposta 404 quando o registro
 * está fora do escopo da pessoa logada, ou null para seguir. Sem sessão devolve null (o guarda de permissão responde).
 */
export async function escopoBarra(
  tipo: "orcamento" | "ordem", id: string, op: { appDoColaborador?: boolean } = {},
): Promise<NextResponse | null> {
  // Fora de uma requisição (rotinas chamando o handler direto) não há sessão a limitar: quem responde é o guarda de
  // permissão da rota, que roda antes e já exige a sessão.
  // A sessão entra só aqui: este arquivo também serve ao push e às rotinas, que rodam fora do Next (sementes, scripts).
  // O import fica fora do try: se ele falhar, a rota responde erro, em vez de seguir como "sem sessão".
  const { auth } = await import("@/lib/auth");
  let session: { user?: unknown } | null = null;
  try { session = (await auth()) as { user?: unknown } | null; } catch { session = null; }
  const u = session?.user as (QuemVe & { empresaId?: string }) | undefined;
  if (!u) return null;
  if (tipo === "ordem") {
    const situacao = await osDoTecnico(session as Session, id);
    // SEG-03: no modo técnico, a OS precisa ter atividade dele. 403 com o aviso de sempre do app (as rotas da execução
    // e o aceite já respondiam assim ao técnico de fora da atividade)
    if (situacao === "fora") return NextResponse.json({ erro: MSG_OS_FORA_DO_ESCOPO_TECNICO }, { status: 403 });
    // SEG-17: mesmo na OS dele, as rotas /api/ordens/[id]/… são do escritório (o PUT da atividade trocava datas, status
    // e equipe sem as regras do app; o orçamento da OS; o relatório de outra atividade). O app do colaborador faz tudo
    // pelas rotas /api/tecnico/… (que conferem a atividade) e só usa daqui as marcadas com `appDoColaborador` (a
    // foto/anexo da OS e o envio do link do aceite). OS que não existe: a rota responde o 404 dela, como antes
    if (situacao === "dele" && !op.appDoColaborador) {
      const bloqueio = bloqueioPainelTecnico(session as Session);
      if (bloqueio) return bloqueio;
    }
  }
  return (await noEscopo(u, tipo, id)) ? null : NextResponse.json({ erro: MSG_FORA_DO_ESCOPO }, { status: 404 });
}
