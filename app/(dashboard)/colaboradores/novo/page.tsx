import type { Metadata } from "next";
import { fichaDoLogin } from "@/lib/tecnico/ficha-do-login";
import { ProtegerSaida } from "@/components/ui/proteger-saida";
import { redirect } from "next/navigation";
import { exigirSessao } from "@/lib/acesso/exigir-sessao";
import { pode } from "@/lib/permissoes";
import { empresaComecouAgora } from "@/lib/implantacao/primeiros-passos-servidor";
import { temModulo } from "@/lib/modulos/servidor";
import { TelaCheia } from "@/components/ui/tela-cheia";
import { ColaboradorForm } from "@/components/forms/colaborador-form";

export const metadata: Metadata = { title: "Novo colaborador" };

export default async function NovoColaboradorPage({ searchParams }: { searchParams: Promise<{ eu?: string }> }) {
  const [session, { eu }] = await Promise.all([exigirSessao(), searchParams]);
  if (!pode(session.user.permissoes, "equipes", "gerenciar", session.user.role)) redirect("/colaboradores");
  // Loja de Módulos: Custo de pessoal desligado = a aba Folha não aparece
  const podeFolha = pode(session.user.permissoes, "financeiro", "folha", session.user.role) && (await temModulo(session.user.empresaId, "folha"));
  // EQ-01: o Perfil de acesso vale para o login; escolher é de quem gerencia Configurações (como em Usuários)
  const podeAcesso = pode(session.user.permissoes, "configuracoes", "gerenciar", session.user.role);
  // "Eu atendo em campo" (Primeiros passos): quem trabalha sozinho já vem com o nome e o e-mail do próprio login. O app
  // liga o login ao colaborador pelo e-mail
  if (eu === "1") {
    // Já tem ficha (com este e-mail, ou com o mesmo nome e ainda sem e-mail): abre a ficha, e não uma segunda
    const minha = await fichaDoLogin(session.user.empresaId, session.user);
    if (minha) redirect(`/colaboradores/${minha.id}/editar`);
  }
  const preencher = eu === "1" ? { nome: session.user.name ?? "", email: session.user.email ?? "" } : undefined;
  // Empresa nova: o primeiro técnico já nasce com todos os tipos de OS marcados e o cadastro termina no convite
  const comecando = await empresaComecouAgora(session.user.empresaId);
  return (
    // Em tela cheia, como no Conta Azul: o título na barra; o X, o Cancelar e o Esc voltam para onde a pessoa estava
    <TelaCheia titulo="Novo colaborador" lista="/colaboradores">
      <ProtegerSaida><ColaboradorForm podeFolha={podeFolha} podeAcesso={podeAcesso} preencher={preencher} comecando={comecando} /></ProtegerSaida>
    </TelaCheia>
  );
}
