import { NextRequest, NextResponse } from "next/server";
import { naoLidasNosSetores, pessoasDoEscritorio, podeConversas } from "@/lib/chat/pessoas-servidor";
import { setoresDaEmpresa, setoresQueAtende } from "@/lib/chat/setores-servidor";
import { identidadeDaConversa } from "@/lib/chat/identidade-servidor";
import { MSG_NAO_ATENDE } from "@/lib/chat/canais";
import { MSG_SEM_PERMISSAO_CONVERSAS } from "@/lib/chat/regras";
import { guardaEscritorio, SEM_CACHE } from "@/lib/chat/rotas-server";

/**
 * GET /api/conversas/pessoas?busca= — CHAT-1: a lista POR PESSOA (os técnicos com login): a última mensagem, a hora e as
 * não lidas de quem vê; não lidas primeiro. Pede a permissão "Conversas" (o administrador sempre). CHAT-2 (PR B): com
 * ?setor=, a lista daquele setor; sempre junto, os setores que quem vê atende.
 */
export async function GET(req: NextRequest) {
  const g = await guardaEscritorio("visualizar", [["conversas", "visualizar"]]);
  if (g.resposta) return g.resposta;
  if (!podeConversas(g.quem, "visualizar")) return NextResponse.json({ erro: MSG_SEM_PERMISSAO_CONVERSAS }, { status: 403 });
  // CHAT-2 (PR B): ?setor=<id> — a lista daquele setor (só quem atende, ou o admin)
  const setorId = req.nextUrl.searchParams.get("setor");
  const atende = await setoresQueAtende(g.quem);
  if (setorId && !atende.includes(setorId)) return NextResponse.json({ erro: MSG_NAO_ATENDE }, { status: 403 });
  const [pessoas, todos, naoSetores] = await Promise.all([
    pessoasDoEscritorio(g.quem, { busca: req.nextUrl.searchParams.get("busca")?.slice(0, 80) ?? null, setorId }),
    setoresDaEmpresa(g.quem.empresaId), naoLidasNosSetores(g.quem),
  ]);
  // Os setores que esta pessoa atende (os chips da lista), com quantas conversas por ler em cada um
  const setores = todos.filter((s) => atende.includes(s.id)).map((s) => ({ ...s, naoLidas: naoSetores.get(s.id) ?? 0 }));
  // Para onde se pode transferir: os setores ativos (todos, não só os que atende)
  const destinos = todos.filter((s) => s.ativo).map(({ id, nome }) => ({ id, nome }));
  // o nome da conversa principal que a empresa deu (o chip e o destino de transferir; varredura do chat)
  const principal = (await identidadeDaConversa(g.quem.empresaId)).nome;
  return NextResponse.json({ pessoas, naoLidas: pessoas.filter((p) => p.naoLidas > 0).length, setores, destinos, principal }, { headers: SEM_CACHE });
}
