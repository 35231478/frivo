import { NextRequest, NextResponse } from "next/server";
import { comLoteDePush } from "@/lib/push/eventos"; // a fila que subiu de uma vez avisa num resumo
import { exigirAlgumaPermissao } from "@/lib/permissoes-server";
import { atorDaSessao } from "@/lib/execucao/contexto";
import { limparOperacoesAntigas, loteSchema, processarLote } from "@/lib/tecnico/sync";
import { ipDaRequisicao } from "@/lib/orcamentos/ciclo";
import { pode, type Permissoes } from "@/lib/permissoes";
import { podeColherAceite } from "@/lib/os/aceite";
import { CABECALHO_APARELHO, CABECALHO_FILA, lerNoticia } from "@/lib/tecnico/saiu-do-dia";
import { registrarNoticia } from "@/lib/tecnico/saiu-do-dia-server";
import { registrarContato } from "@/lib/chat/presenca-servidor";

/**
 * Recebe a fila de gravações do app do técnico (feitas com ou sem sinal) e aplica em ordem, cada uma
 * com as mesmas regras da tela da OS. Idempotente: reenviar uma operação já aplicada não grava de
 * novo. A resposta diz, operação por operação, o que subiu e o que ficou (com o motivo).
 */
/**
 * Varredura do app (22/12): o que é da PRÓPRIA pessoa, nunca de uma OS — o primeiro acesso (conferência, ciência da
 * LGPD) e a assinatura do colaborador. Quem só consulta OS (OS › Visualizar) também grava estes: é a mesma porta do
 * PUT /api/tecnico/assinatura e do "Confira seus dados". As fotos do veículo também: o pedido é feito a esta pessoa, a
 * responsável pelo veículo (atenderPedidoFotos confere). O resto da fila continua exigindo editar ou concluir OS.
 */
const DA_PESSOA: ReadonlySet<string> = new Set(["primeiroAcesso", "minhaAssinatura", "fotosVeiculo"]);
const MSG_SO_CONSULTA = "Sem permissão para esta ação. Fale com o administrador.";
/** A operação ainda não validada (cada uma é conferida em processarLote): só o que a triagem precisa ler */
const campo = (o: unknown, k: "tipo" | "id") => (o && typeof o === "object" ? (o as Record<string, unknown>)[k] : undefined);
const daPessoa = (o: unknown) => DA_PESSOA.has(String(campo(o, "tipo")));

export async function POST(req: NextRequest) {
  const guard = await exigirAlgumaPermissao([["ordens", "editar"], ["ordens", "concluir"], ["ordens", "visualizar"]], { noCampo: true });
  if (guard.erro) return guard.resposta;
  // CHAT-1.2: o app falou com o servidor (a presença que o escritório vê)
  await registrarContato(guard.session.user.id);
  const parsed = loteSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const ator = atorDaSessao(guard.session);
  const { permissoes, role } = guard.session.user;
  const gravaOs = pode(permissoes as Permissoes, "ordens", "editar", role) || pode(permissoes as Permissoes, "ordens", "concluir", role);
  const operacoes = gravaOs ? parsed.data.operacoes : parsed.data.operacoes.filter(daPessoa);
  // Nada da própria pessoa no envio: recusado por inteiro, como sempre foi. No celular a fila continua pendente e sobe
  // quando a permissão voltar; a recusa operação por operação marcaria cada gravação de OS com erro
  if (!operacoes.length) return NextResponse.json({ erro: MSG_SO_CONSULTA }, { status: 403 });
  const recusadas = gravaOs ? [] : parsed.data.operacoes.filter((o) => !daPessoa(o)).map((o) => ({ id: String(campo(o, "id") ?? ""), ok: false, status: 403, erro: MSG_SO_CONSULTA }));
  const resultados = [...recusadas, ...await comLoteDePush(() => processarLote(ator, operacoes, {
    agoraAparelho: parsed.data.agora, concluidas: parsed.data.concluidas, ip: ipDaRequisicao(req.headers), userAgent: req.headers.get("user-agent"),
    podeEditarOs: pode(permissoes as Permissoes, "ordens", "editar", role),
    // N12: colher o aceite do cliente é de quem edita OU conclui a OS (a mesma regra do retrato e do "Enviar ao cliente")
    podeColherAceite: podeColherAceite(permissoes as Permissoes, role),
    // N13: concluir sem equipamento, justificando (o motivo vai junto do "concluir"), é de quem conclui OS
    podeConcluirOs: pode(permissoes as Permissoes, "ordens", "concluir", role),
    // Item 12 (A30+A31): ligar/desligar a unidade externa e as fotos dela é editar o equipamento — a mesma permissão da
    // ligação no escritório (PUT /api/equipamentos/[id]/ligacao). Os DADOS da externa seguem a correção (A24/A30)
    podeEditarEquipamento: pode(permissoes as Permissoes, "equipamentos", "editar", role),
    // P-05: o cadastro em campo é de quem tem "Equipamentos › Criar" (a configuração da empresa decide se o app oferece)
    podeCriarEquipamento: pode(permissoes as Permissoes, "equipamentos", "criar", role),
    // Item 16 (2ª rodada): concluir com sala abaixo das fotos mínimas do tipo de OS (o aparelho também esconde o botão)
    podeConcluirSemFotos: pode(permissoes as Permissoes, "ordens", "concluirSemFotos", role),
  }))];
  await limparOperacoesAntigas(ator).catch(() => undefined);
  // D11: o que este aparelho ainda tem na fila depois deste envio (o que subiu agora sai da conta)
  const noticia = lerNoticia(req.headers.get(CABECALHO_APARELHO), req.headers.get(CABECALHO_FILA));
  if (noticia) await registrarNoticia(ator.usuarioId, { ...noticia, pendentes: Math.max(0, noticia.pendentes - resultados.filter((r) => r.ok).length) }).catch(() => undefined);
  return NextResponse.json({ resultados }, { headers: { "Cache-Control": "private, no-store" } });
}
