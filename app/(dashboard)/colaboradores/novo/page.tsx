import type { Metadata } from "next";
import { ProtegerSaida } from "@/components/ui/proteger-saida";
import { redirect } from "next/navigation";
import { exigirSessao } from "@/lib/acesso/exigir-sessao";
import { pode } from "@/lib/permissoes";
import { temModulo } from "@/lib/modulos/servidor";
import { TelaCheia } from "@/components/ui/tela-cheia";
import { ColaboradorForm } from "@/components/forms/colaborador-form";

export const metadata: Metadata = { title: "Novo colaborador" };

export default async function NovoColaboradorPage() {
  const session = await exigirSessao();
  if (!pode(session.user.permissoes, "equipes", "gerenciar", session.user.role)) redirect("/colaboradores");
  // Loja de Módulos: Custo de pessoal desligado = a aba Folha não aparece
  const podeFolha = pode(session.user.permissoes, "financeiro", "folha", session.user.role) && (await temModulo(session.user.empresaId, "folha"));
  // EQ-01: o Perfil de acesso vale para o login; escolher é de quem gerencia Configurações (como em Usuários)
  const podeAcesso = pode(session.user.permissoes, "configuracoes", "gerenciar", session.user.role);
  return (
    // Em tela cheia, como no Conta Azul: o título na barra; o X, o Cancelar e o Esc voltam para onde a pessoa estava
    <TelaCheia titulo="Novo colaborador" lista="/colaboradores">
      <ProtegerSaida><ColaboradorForm podeFolha={podeFolha} podeAcesso={podeAcesso} /></ProtegerSaida>
    </TelaCheia>
  );
}
