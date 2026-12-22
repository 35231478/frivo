import { auth } from "@/lib/auth";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/ui/page-header";
import { DIA_CORTE_PADRAO, DIA_GERAR_PADRAO, limitarDia, type ResumoAutomatico } from "@/lib/faturamento/faturar-mes";
import { FaturarMesConfigClient } from "@/components/config/faturar-mes-config-client";
import { responsavelValido } from "@/lib/faturamento/faturar-mes-auto-server";

/**
 * Configurações › Comercial e financeiro › Faturar o mês (PR4): o dia de corte e a geração automática (desligada por
 * padrão). Ver e mudar: Financeiro › Medições (a mesma permissão do "Gerar faturas").
 */
export async function TelaFaturarMes() {
  const session = await auth();
  const u = session!.user!;
  const c = await prisma.configuracao.findUnique({
    where: { empresaId: u.empresaId },
    select: {
      faturarMesCorte: true, faturarMesAuto: true, faturarMesDia: true, faturarMesUltimaEm: true, faturarMesUltimoResumo: true,
      faturarMesAutoPorId: true,
    },
  });
  const gravado = c?.faturarMesAuto && c.faturarMesAutoPorId
    ? await prisma.usuario.findFirst({ where: { id: c.faturarMesAutoPorId, empresaId: u.empresaId }, select: { nome: true } })
    : null;
  // C-2: quem ligou e não pode mais (inativo ou sem Financeiro › Medições) não aparece como responsável: a tela avisa
  // e o Salvar passa para quem salvou
  const valido = gravado ? await responsavelValido(u.empresaId, c!.faturarMesAutoPorId) : null;
  const por = valido ? gravado : null;
  return (
    <div className="max-w-3xl mx-auto">
      <PageHeader
        title="Faturar o mês"
        description="Dia de corte e a geração automática das faturas"
        dica="O dia de corte decide o mês que o Faturar o mês abre. Ligada, a geração automática faz o mesmo que o botão Gerar faturas, com tudo o que vem marcado, e avisa no sino."
        backHref="/configuracoes"
      />
      <FaturarMesConfigClient
        inicial={{
          corte: limitarDia(c?.faturarMesCorte, DIA_CORTE_PADRAO),
          auto: !!c?.faturarMesAuto,
          dia: limitarDia(c?.faturarMesDia, DIA_GERAR_PADRAO),
        }}
        ligadoPor={por?.nome ?? null}
        responsavelSemAcesso={gravado && !valido ? gravado.nome : null}
        ultima={c?.faturarMesUltimaEm && c.faturarMesUltimoResumo ? { em: c.faturarMesUltimaEm.toISOString(), resumo: c.faturarMesUltimoResumo as unknown as ResumoAutomatico } : null}
        podeEditar={pode(u.permissoes, "financeiro", "medicoes", u.role)}
      />
    </div>
  );
}
