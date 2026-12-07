import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { pode } from "@/lib/permissoes";
import { carregarConfigApp } from "@/lib/tecnico/config-app-server";
import { listarAlteracoes, listarMesmoModelo } from "@/lib/equipamento/alteracoes-campo-server";
import { ConferirCadastroClient } from "@/components/equipamentos/conferir-cadastro-client";

export const metadata: Metadata = { title: "Conferir cadastro" };
export const dynamic = "force-dynamic";

/**
 * A24/A30: Equipamentos › Conferir cadastro. Duas listas:
 *  - "Alterados em campo": o que o técnico corrigiu (ou sugeriu) no cadastro, com antes e depois; Manter ou Voltar ao
 *    anterior (Aplicar ou Descartar na sugestão) em um clique. `?ver=todas` mostra também as já conferidas;
 *    `?equipamentoId=` só as de um equipamento (o aviso da ficha);
 *  - "Mesmo modelo com tipos diferentes": marca e modelo iguais cadastrados com mais de um tipo.
 * Ver: Equipamentos › Visualizar. Decidir: Equipamentos › Editar.
 */
export default async function ConferirCadastroPage({ searchParams }: { searchParams: Promise<{ aba?: string; ver?: string; equipamentoId?: string }> }) {
  const session = await exigirModuloNaPagina("equipamentos");
  const u = session!.user!;
  if (!pode(u.permissoes, "equipamentos", "visualizar", u.role)) redirect("/sem-permissao");
  const sp = await searchParams;
  const todas = sp.ver === "todas";
  const [alteracoes, grupos, config] = await Promise.all([
    listarAlteracoes(u.empresaId, { situacao: todas ? "todas" : "pendentes", equipamentoId: sp.equipamentoId || undefined }),
    listarMesmoModelo(u.empresaId),
    carregarConfigApp(u.empresaId),
  ]);
  return (
    <ConferirCadastroClient
      aba={sp.aba === "modelos" ? "modelos" : "alterados"}
      todas={todas}
      equipamentoId={sp.equipamentoId || null}
      alteracoes={alteracoes}
      grupos={grupos}
      modo={config.corrigirEquipamento}
      podeEditar={pode(u.permissoes, "equipamentos", "editar", u.role)}
      podeConfigurar={pode(u.permissoes, "configuracoes", "gerenciar", u.role)}
    />
  );
}
