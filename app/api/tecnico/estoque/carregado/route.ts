import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirAlgumaPermissao, exigirModuloNaApi } from "@/lib/permissoes-server";
import { temModulo } from "@/lib/modulos/servidor";
import { tecnicoDaSessao } from "@/lib/tecnico/sessao";
import { quantidadeSchema } from "@/lib/tecnico/materiais";
import { ErroCarregado, recusaCarregadoDoTecnico, registrarCarregado, veiculoDoTecnico } from "@/lib/estoque/veiculo";
import { escopoDaSessao } from "@/lib/tecnico/escopo";

const id = z.string().min(1).max(64);
const carregadoSchema = z.object({
  produtoId: id,
  quantidade: quantidadeSchema,
  /** Ausente: o veículo padrão do técnico */
  veiculoId: id.optional(),
  ordemServicoId: id.nullable().optional(),
  atividadeId: id.nullable().optional(),
}).strict();

/**
 * A17: o "Carregado" de um item do "O que levar" (contrato com a sessão do App; a tela é do App). Registra que o item
 * saiu do estoque da empresa para o veículo: o saldo do veículo sobe, o da empresa não muda (o material continua da
 * empresa). Só com o módulo Estoque e "Controlar estoque do veículo" ligados (desligado: 409, nada grava). Quem grava
 * a execução (OS › Editar ou Concluir). O veículo, sem ser informado, é o do técnico logado.
 *
 *   POST { produtoId, quantidade, veiculoId?, ordemServicoId?, atividadeId? } → 201 { id, criadoEm, saldoVeiculo }
 */
export async function POST(req: NextRequest) {
  const guard = await exigirAlgumaPermissao([["ordens", "editar"], ["ordens", "concluir"]], { noCampo: true });
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user.empresaId;
  const semApp = await exigirModuloNaApi(empresaId, "app-tecnico");
  if (semApp) return semApp;
  if (!(await temModulo(empresaId, "estoque"))) return NextResponse.json({ erro: "O módulo Estoque está desligado." }, { status: 409 });
  const parsed = carregadoSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const d = parsed.data;
  const veiculoId = d.veiculoId ?? await veiculoDoTecnico(empresaId, (await tecnicoDaSessao(guard.session))?.id);
  if (!veiculoId) return NextResponse.json({ erro: "Sem veículo: escolha o veículo ou ligue um ao seu cadastro." }, { status: 400 });
  // SEG-22: no app do colaborador, só o veículo dele (ou da equipe) e uma OS em que ele tem atividade
  const escopo = escopoDaSessao(guard.session);
  if (escopo.restrito) {
    const recusa = await recusaCarregadoDoTecnico(empresaId, escopo.tecnicoId, { ...d, veiculoId });
    if (recusa) return NextResponse.json({ erro: recusa }, { status: 403 });
  }
  try {
    const r = await registrarCarregado(empresaId, guard.session.user.id, { ...d, veiculoId });
    return NextResponse.json(r, { status: 201, headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    if (e instanceof ErroCarregado) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}
