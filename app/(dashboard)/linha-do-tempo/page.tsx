import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { pode } from "@/lib/permissoes";
import { chaveDiaBR } from "@/lib/fuso";
import { atividadesDoDia, lerDia, limitesDoDia, tecnicosDaOperacao } from "@/lib/operacao/atividades-do-dia-server";
import { versaoDaAgenda } from "@/lib/calendario/versao-server";
import { nomesDeFeriadoDaEmpresa } from "@/lib/calendario/feriados-server";
import { LinhaDoTempo } from "@/components/linha-do-tempo/linha-do-tempo";

export const metadata: Metadata = { title: "Linha do tempo" };
export const dynamic = "force-dynamic";

/**
 * Operações › Linha do tempo (padrão Field Control): uma linha por técnico, as horas do dia no eixo, cada atividade
 * como barra na cor da situação, com o deslocamento em cinza. Mesmas permissões e mesmo módulo da Agenda (Agenda e
 * OS › Visualizar: é a OS no tempo); arrastar exige "ordens › editar" e o "+" exige "ordens › criar". Multiempresa e "Ver só os próprios"
 * ficam na consulta (lib/operacao/atividades-do-dia-server).
 */
export default async function LinhaDoTempoPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const session = await exigirModuloNaPagina("calendario");
  const u = session.user!;
  if (!pode(u.permissoes, "calendario", "visualizar", u.role) || !pode(u.permissoes, "ordens", "visualizar", u.role)) redirect("/sem-permissao");
  const sp = await searchParams;
  const agora = new Date();
  const dia = lerDia(sp.dia) ?? chaveDiaBR(agora);

  // A versão antes das atividades: o que mudar no meio da leitura aparece na próxima pergunta
  const versao = await versaoDaAgenda(u.empresaId, limitesDoDia(dia));
  const atividades = await atividadesDoDia(u.empresaId, u, dia, agora, { emCurso: true });
  const { tecnicos, equipes } = await tecnicosDaOperacao(u.empresaId, [...new Set(atividades.flatMap((a) => a.tecnicoIds))],
    pode(u.permissoes, "conversas", "visualizar", u.role), dia);
  const nomeDoFeriado = await nomesDeFeriadoDaEmpresa(u.empresaId);
  const tipos = [...new Map(atividades.filter((a) => a.tipoOs).map((a) => [a.tipoOs!.id, a.tipoOs!])).values()].sort((x, y) => x.nome.localeCompare(y.nome, "pt-BR"));

  return (
    <LinhaDoTempo
      key={dia}
      dia={dia}
      hoje={chaveDiaBR(agora)}
      agoraIso={agora.toISOString()}
      versao={versao}
      feriado={nomeDoFeriado(dia)}
      atividades={atividades}
      tecnicos={tecnicos}
      equipes={equipes}
      tiposOs={tipos}
      podeMover={pode(u.permissoes, "ordens", "editar", u.role)}
      podeCriar={pode(u.permissoes, "ordens", "criar", u.role)}
    />
  );
}
