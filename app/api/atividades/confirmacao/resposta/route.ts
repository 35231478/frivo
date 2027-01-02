import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";
import { diasDoClienteSchema } from "@/lib/orcamentos/dias-do-cliente";
import { fraseDaValidacao } from "@/lib/publico/erro-validacao";
import { RESPOSTAS } from "@/lib/visitas/confirmacao";
import { registrarResposta } from "@/lib/visitas/confirmacao-server";

const corpoSchema = diasDoClienteSchema.extend({
  atividadeId: z.string().min(1).max(40),
  resposta: z.enum(RESPOSTAS),
  /** A resposta que estava na tela (a hora dela): a que chegou pelo link neste meio-tempo não é trocada sem ninguém ver */
  vista: z.string().datetime().nullish(),
}).strict();

/** A equipe registra a resposta que o cliente deu por telefone. "ordens › editar"; só a empresa e o escopo de quem registra */
export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("ordens", "editar");
  if (guard.erro) return guard.resposta;
  const bloqueio = bloqueioPainelTecnico(guard.session);
  if (bloqueio) return bloqueio;
  const u = guard.session.user!;
  const lido = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!lido.success) return NextResponse.json({ erro: fraseDaValidacao(lido.error, "Dados inválidos. Confira os campos.") }, { status: 400 });
  const { atividadeId, resposta, vista, dias, periodo } = lido.data;
  const r = await registrarResposta({ empresaId: u.empresaId, usuarioId: u.id!, quem: u }, atividadeId, { resposta, dias, periodo, vista: vista ?? null });
  return r.ok ? NextResponse.json({ ok: true }) : NextResponse.json({ erro: r.erro }, { status: r.status });
}
