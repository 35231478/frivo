import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { pode } from "@/lib/permissoes";
import { carregarConfigApp } from "@/lib/tecnico/config-app-server";
import { versaoConfigApp } from "@/lib/tecnico/config-app-versao";
import { tecnicoDaSessao } from "@/lib/tecnico/sessao";
import { AuthSessionProvider } from "@/components/providers/session-provider";
import { PermissoesProvider } from "@/components/providers/permissoes-provider";
import { AppTecnico } from "@/components/tecnico/app-tecnico";
import { AppDesligado } from "@/components/tecnico/app-desligado";
import { resumoPorteiro } from "@/lib/checklist-diario/servidor";
import { temModulo } from "@/lib/modulos/servidor";
import { identidadeDaConversa } from "@/lib/chat/identidade-servidor";
import { situacaoPrimeiroAcesso } from "@/lib/tecnico/primeiro-acesso-server";

export const metadata: Metadata = { title: "Meu dia" };

const ROLE_LABELS: Record<string, string> = { ADMIN: "Administrador", GESTOR: "Gestor", TECNICO: "Técnico", OPERADOR: "Operador" };

/**
 * App do técnico (PWA). Uma página só: Meu dia, Agenda, Perfil e a execução da OS são vistas dela
 * (escolhidas pela query), então a cópia guardada pelo service worker abre qualquer uma sem sinal.
 */
export default async function TecnicoPage() {
  const session = await auth();
  if (!session) redirect("/sessao-encerrada");
  const u = session.user;
  if (!pode(u.permissoes, "ordens", "visualizar", u.role)) redirect("/sem-permissao");
  // Loja de Módulos: App desligado = o aviso claro no lugar do app (nunca o "sem permissão", que trazia de volta para
  // cá). O aviso ainda sobe o que ficou guardado no aparelho: a sincronização nunca é barrada.
  if (!(await temModulo(u.empresaId, "app-tecnico"))) {
    return <AppDesligado usuarioId={u.id} empresaNome={u.empresaNome ?? ""} />;
  }
  const [db, colaborador, configApp, tecnico, conversa] = await Promise.all([
    prisma.usuario.findUnique({ where: { id: u.id }, select: { avatar: true } }),
    // A foto do cadastro do colaborador (posta pelo escritório) vale quando ele ainda não escolheu a dele
    u.tecnicoId ? prisma.tecnico.findFirst({ where: { id: u.tecnicoId, empresaId: u.empresaId }, select: { avatar: true } }) : null,
    carregarConfigApp(u.empresaId),
    tecnicoDaSessao(session),
    identidadeDaConversa(u.empresaId),
  ]);
  // "Desempenho" só aparece no app para quem participa (o colaborador ligado a este login está num perfil)
  // Checklist de veículo obrigatório (o "porteiro"): só para quem faz checklist de veículo; o app decide o dia
  const porteiro = pode(u.permissoes, "veiculos", "checklist", u.role) ? await resumoPorteiro(u.empresaId, tecnico?.id).catch(() => null) : null;
  const qrcodes = await temModulo(u.empresaId, "qrcodes");
  // Perfil do app: o que a empresa não usa (Loja de Módulos) não aparece
  const estoque = await temModulo(u.empresaId, "estoque");
  // Loja de Módulos: com o Mapa da equipe desligado o app nem pede o GPS (a posição também não seria gravada)
  const comMapa = await temModulo(u.empresaId, "mapa");
  // Loja de Módulos: com o Desempenho desligado, a aba some do app (o participante continua cadastrado)
  const noDesempenho = !!tecnico && (await temModulo(u.empresaId, "desempenho")) && (await prisma.desempenhoParticipante.count({ where: { tecnicoId: tecnico.id, empresaId: u.empresaId } })) > 0;
  // Foto de perfil: a de "Meus dados"; sem ela, a do cadastro do colaborador; sem nenhuma, o app mostra as iniciais
  const avatar = db?.avatar || colaborador?.avatar || null;
  // A13: o primeiro acesso guiado (só as marcas do que já foi feito; o guia decide no aparelho). Desligado pela
  // empresa: nada é lido e o guia não existe. Erro na leitura: sem o guia nesta abertura (nunca trava o app)
  const primeiroAcesso = configApp.primeiroAcesso.ativo
    ? await situacaoPrimeiroAcesso({ empresaId: u.empresaId, usuarioId: u.id, tecnicoId: tecnico?.id ?? null, trocarSenha: u.trocarSenha === true, config: configApp }).catch(() => null)
    : null;
  return (
    <AuthSessionProvider session={session}>
      {/* Fora do layout do painel: as permissões da tela (ex.: "concluir sem equipamento") vêm daqui */}
      <PermissoesProvider role={u.role} permissoes={u.permissoes}>
        <AppTecnico
          config={comMapa ? configApp : { ...configApp, rastrearLocalizacao: false }}
          porteiro={porteiro}
          primeiroAcesso={primeiroAcesso}
          usuario={{
            id: u.id, nome: u.name ?? "", email: u.email ?? "", empresaNome: u.empresaNome ?? "",
            podeGravar: pode(u.permissoes, "ordens", "editar", u.role) || pode(u.permissoes, "ordens", "concluir", u.role),
            avatar, desempenho: noDesempenho, qrcodes, conversa, estoque,
            // g4-02: o app compara com a do Meu dia; configuração mudada no escritório = a página vem de novo
            configVersao: versaoConfigApp(configApp),
          }}
          perfilInicial={{
            nome: u.name ?? "", email: u.email ?? "", avatar: null /* vem do contexto do app (uma cópia só da foto na página) */, empresaNome: u.empresaNome ?? "",
            perfilNome: u.perfilNome ?? null, cargo: ROLE_LABELS[u.role] ?? u.role,
          }}
        />
      </PermissoesProvider>
    </AuthSessionProvider>
  );
}
