import { NextRequest } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { faturarOs } from "@/lib/faturamento/faturar-server";
import { classificacaoParaGravar } from "@/lib/faturamento/classificacao-server";
import { lerCorpoFaturar, respostaFaturar } from "@/lib/faturamento/resposta";
import { respostaRefEmpresa } from "@/lib/ref-empresa";
import { sincronizarStatusOs } from "@/lib/os/sincronizar-status";
import { respostaPortaoPrestacao } from "@/lib/estoque/devolucao-server";
import { respostaPortaoConferencia } from "@/lib/materiais/conferencia-server";
import { escopoBarra } from "@/lib/escopo/proprios-server";

/**
 * "Faturar" a OS concluída (sem contrato): itens executados + adicionais "Cobrar" viram a fatura
 * (medição avulsa) já liberada para a NFS-e, e a conta a receber pelo líquido. Permissão:
 * Financeiro › Medições; escolher os dados da conta pede também a de Contas a receber. Empresa da sessão. Já faturada → devolve a fatura existente (jaExistia).
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("financeiro", "medicoes");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;
  const empresaId = guard.session.user!.empresaId;
  const usuarioId = guard.session.user!.id;
  // E4.3 — Portões 2/3: com "Exigir prestação de contas de material" ligado, só fatura com o material 100% prestado contas
  const portao = await respostaPortaoPrestacao(empresaId, id, "faturar");
  if (portao) return portao;
  // Ficha da OS, parte 5: com "Faturar espera a conferência", a OS a conferir não fatura (lib/os/conferencia)
  const aConferir = await respostaPortaoConferencia(empresaId, guard.session.user!, id);
  if (aConferir) return aConferir;
  const corpo = await lerCorpoFaturar(req);
  if (!corpo.ok) return corpo.resposta;
  const { parcelamento, parcial } = corpo;
  let classificacao: Awaited<ReturnType<typeof classificacaoParaGravar>> | undefined;
  if (corpo.classificacao) {
    const daConta = await exigirPermissao("financeiro", "contasReceber");
    if (daConta.erro) return daConta.resposta;
    try { classificacao = await classificacaoParaGravar(empresaId, id, corpo.classificacao); }
    catch (e) { const r = respostaRefEmpresa(e); if (r) return r; throw e; }
  }
  const r = await faturarOs({ empresaId, usuarioId, osId: id, parcelamento, parcial, classificacao });
  // Faturada, a OS passa a "Faturada" na central (status automático)
  if (r.tipo === "criada") await sincronizarStatusOs(id, empresaId, usuarioId).catch(() => null);
  return respostaFaturar(r, "OS");
}
