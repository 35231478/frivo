import { NextRequest, NextResponse } from "next/server";
import { exigirAlgumaPermissao } from "@/lib/permissoes-server";
import { pode } from "@/lib/permissoes";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";
import { soProprios } from "@/lib/escopo/proprios";
import { prisma } from "@/lib/prisma";
import { chaveDiaBR } from "@/lib/fuso";
import { quemPode } from "@/lib/despacho/quem-pode";
import { candidatosDoDia, localDe, minutosBR } from "@/lib/despacho/quem-pode-server";

const MOSTRAR = 4;

/**
 * NOVA OS: quem está livre e perto no dia e na hora escolhidos, para o tipo de OS e o local (a emergência com o cliente ao
 * telefone). Só leitura. `quando`: ISO; `tipo`, `unidade` e `duracao` são opcionais. Só a empresa da sessão.
 */
export async function GET(req: NextRequest) {
  const guard = await exigirAlgumaPermissao([["ordens", "criar"], ["ordens", "editar"]]);
  if (guard.erro) return guard.resposta;
  const bloqueio = bloqueioPainelTecnico(guard.session);
  if (bloqueio) return bloqueio;
  const u = guard.session.user!, sp = req.nextUrl.searchParams;
  const quando = new Date(sp.get("quando") ?? "");
  if (Number.isNaN(quando.getTime())) return NextResponse.json({ erro: "Data inválida. Confira o dia, o mês e o ano." }, { status: 400 });
  const unidadeId = sp.get("unidade"), duracao = Number(sp.get("duracao"));
  const [unidade, candidatos] = await Promise.all([
    unidadeId ? prisma.unidade.findFirst({ where: { id: unidadeId, empresaId: u.empresaId }, select: { latitude: true, longitude: true } }) : null,
    candidatosDoDia(u.empresaId, chaveDiaBR(quando), { verPosicao: pode(u.permissoes, "equipes", "gerenciar", u.role), semNumero: soProprios(u, "ordens") }),
  ]);
  const todos = quemPode({ id: "", inicioMin: minutosBR(quando), duracaoMin: duracao > 0 ? duracao : null, tipoOsId: sp.get("tipo") || null, local: localDe(unidade) }, candidatos);
  const livres = todos.filter((t) => t.livre);
  return NextResponse.json({ livres: livres.length, opcoes: (livres.length ? livres : todos).slice(0, MOSTRAR) }, { headers: { "Cache-Control": "private, no-store" } });
}
