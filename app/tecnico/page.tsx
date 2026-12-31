import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { COOKIE_RENOVOU, renovarDoApp } from "@/lib/acesso/renovar";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { comMarcaDoCampo, pode } from "@/lib/permissoes";
import { carregarConfigApp } from "@/lib/tecnico/config-app-server";
import { versaoConfigApp } from "@/lib/tecnico/config-app-versao";
import { ehTecnicoPuro } from "@/lib/tecnico/modo";
import { tecnicoDaSessao } from "@/lib/tecnico/sessao";
import { AuthSessionProvider } from "@/components/providers/session-provider";
import { PermissoesProvider } from "@/components/providers/permissoes-provider";
import { scriptDoDia } from "@/lib/tecnico/dia-adiantado";
import { GuardarInstalacao } from "@/components/pwa/guardar-instalacao";
import { AppTecnico } from "@/components/tecnico/app-tecnico";
import { SincronizarAcesso } from "@/components/acesso/sincronizar-acesso";
import { EnviarJaFeitas } from "@/components/os/ja-feita/enviar-pendentes";
import { AppDesligado } from "@/components/tecnico/app-desligado";
import { resumoPorteiro } from "@/lib/checklist-diario/servidor";
import { contarDocumentosNoApp } from "@/lib/documentos/documentos-server";
import { temModulo } from "@/lib/modulos/servidor";
import { identidadeDaConversa } from "@/lib/chat/identidade-servidor";
import { situacaoPrimeiroAcesso } from "@/lib/tecnico/primeiro-acesso-server";
import { configDoPerfil, permissaoEquipamento } from "@/lib/tecnico/permissao-equipamento";
import { expedienteParaOAparelho } from "@/lib/colaborador/expediente-server";
import { configDaLocalizacao, rastreiaLocalizacao } from "@/lib/tecnico/localizacao-modo";

export const metadata: Metadata = { title: "Meu dia" };

const ROLE_LABELS: Record<string, string> = { ADMIN: "Administrador", GESTOR: "Gestor", TECNICO: "Técnico", OPERADOR: "Operador" };

/**
 * App do técnico (PWA). Uma página só: Meu dia, Agenda, Perfil e a execução da OS são vistas dela
 * (escolhidas pela query), então a cópia guardada pelo service worker abre qualquer uma sem sinal.
 */
export default async function TecnicoPage({ searchParams }: { searchParams: Promise<{ de?: string | string[] }> }) {
  const session = await auth();
  if (!session) redirect("/sessao-encerrada");
  // Assinatura do Frivo em atraso: a OS em andamento continua valendo no app (lib/permissoes › comMarcaDoCampo)
  const u = { ...session.user, permissoes: comMarcaDoCampo(session.user.permissoes) ?? {} };
  // O portão (só o cookie, o acesso do login) trouxe para cá quem pediu o escritório. Se o acesso de AGORA já não é o do
  // modo técnico, renova o cookie e volta ao endereço pedido, sem sair e entrar (lib/acesso/renovar)
  const { de } = (await searchParams) ?? {};
  // (a marca de "já renovou" só é lida quando a volta seria feita: sem laço se o navegador recusar o cookie novo)
  const renovar = renovarDoApp(typeof de === "string" ? de : null, u, false);
  if (renovar && !(await cookies()).has(COOKIE_RENOVOU)) redirect(renovar);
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
  // Velocidade (g1-08): as leituras que não dependem umas das outras saem juntas (antes, uma esperava a outra)
  // O dono que atende em campo: o app tem a volta para o escritório, a cobrança da OS e a ficha dele para corrigir
  const noEscritorio = !ehTecnicoPuro(u.role, u.permissoes);
  const editaFicha = noEscritorio && !!tecnico && pode(u.permissoes, "equipes", "gerenciar", u.role);
  const [porteiro, qrcodes, estoque, comMapa, noDesempenho, primeiroAcesso, comFinanceiro, comIa, documentos] = await Promise.all([
    pode(u.permissoes, "veiculos", "checklist", u.role) ? resumoPorteiro(u.empresaId, tecnico?.id).catch(() => null) : null,
    temModulo(u.empresaId, "qrcodes"),
    // Perfil do app: o que a empresa não usa (Loja de Módulos) não aparece
    temModulo(u.empresaId, "estoque"),
    // Loja de Módulos: com o Mapa da equipe desligado o app nem pede o GPS (a posição também não seria gravada)
    temModulo(u.empresaId, "mapa"),
    // Loja de Módulos: com o Desempenho desligado, a aba some do app (o participante continua cadastrado)
    tecnico
      ? Promise.all([temModulo(u.empresaId, "desempenho"), prisma.desempenhoParticipante.count({ where: { tecnicoId: tecnico.id, empresaId: u.empresaId } })]).then(([ligado, n]) => ligado && n > 0)
      : false,
    // A13: o primeiro acesso guiado (só as marcas do que já foi feito; o guia decide no aparelho). Desligado pela
    // empresa: nada é lido e o guia não existe. Erro na leitura: sem o guia nesta abertura (nunca trava o app)
    // Sem ficha de técnico ligada: o guia (dados e assinatura da ficha) não tem o que conferir e escondia o aviso do Meu
    // dia, "não está ligado a um técnico ativo"; ligada a ficha, ele vem na próxima abertura
    configApp.primeiroAcesso.ativo && tecnico
      ? situacaoPrimeiroAcesso({ empresaId: u.empresaId, usuarioId: u.id, tecnicoId: tecnico.id, trocarSenha: u.trocarSenha === true, config: configApp })
        // O próprio dono paga: não há reembolso nem comissão para conferir com o escritório
        .then((s) => (editaFicha ? { ...s, pixAplica: false } : s)).catch(() => null)
      : null,
    noEscritorio ? temModulo(u.empresaId, "financeiro") : false,
    temModulo(u.empresaId, "frivoIa"),
    // Documentos enviados para a própria pessoa assinar: sem nenhum, a linha do Perfil não existe
    tecnico ? contarDocumentosNoApp(u.empresaId, tecnico.id).catch(() => null) : null,
  ]);
  // Foto de perfil: a de "Meus dados"; sem ela, a do cadastro do colaborador; sem nenhuma, o app mostra as iniciais
  const avatar = db?.avatar || colaborador?.avatar || null;
  // Fora do expediente o app não lê a localização: a jornada vai com a página (só no Acompanhar)
  const expediente = tecnico && rastreiaLocalizacao(configApp, comMapa) ? await expedienteParaOAparelho(u.empresaId, tecnico.id).catch(() => null) : null;
  // P-05: o equipamento em campo segue a permissão do perfil (a configuração da empresa decide se o app oferece)
  const permEquip = permissaoEquipamento(u.permissoes, u.role);
  return (
    <AuthSessionProvider session={session}>
      {/* O Meu dia pedido já com a página, sem esperar o JavaScript. Só o pedido: nenhuma OS vai no HTML guardado no aparelho */}
      <script dangerouslySetInnerHTML={{ __html: scriptDoDia(u.id) }} />
      <GuardarInstalacao />
      {/* Fora do layout do painel: as permissões da tela (ex.: "concluir sem equipamento") vêm daqui */}
      <PermissoesProvider role={u.role} permissoes={u.permissoes}>
        {/* OS do que já foi feito, confirmada sem internet: sobe quando o sinal volta */}
        <EnviarJaFeitas usuarioId={u.id} app />
        {/* Como no painel: o cookie (que o portão do middleware lê) acompanha o acesso do cadastro, e o app recarrega os
            dados da página quando o acesso muda — conceder ou retirar permissão vale sem sair e entrar */}
        <SincronizarAcesso mudou={u.acessoMudou === true} />
        <AppTecnico
          // P-01: as chaves da localização do jeito da escolha (Não usar / Só na chegada / Acompanhar no mapa): rastrear
          // só com o Mapa, como antes, e o "exigir" só no Acompanhar (lib/tecnico/localizacao-modo).
          // P-05: a correção do cadastro já no modo efetivo do perfil (sem Equipamentos › Editar, só sugere)
          config={configDoPerfil(configDaLocalizacao(configApp, comMapa), permEquip)}
          porteiro={porteiro}
          primeiroAcesso={primeiroAcesso}
          usuario={{
            id: u.id, nome: u.name ?? "", email: u.email ?? "", empresaNome: u.empresaNome ?? "",
            podeGravar: pode(u.permissoes, "ordens", "editar", u.role) || pode(u.permissoes, "ordens", "concluir", u.role),
            assinaturaPendente: u.assinaturaBloqueada === true,
            avatar, documentos, desempenho: noDesempenho, qrcodes, conversa, estoque, perguntar: comIa && !!tecnico,
            // P-05: o cadastro em campo é de quem tem Equipamentos › Criar (sem ela, some do app)
            podeCadastrarEquipamento: permEquip.criar,
            escritorio: noEscritorio
              ? { cobrar: comFinanceiro && pode(u.permissoes, "financeiro", "contasReceber", u.role), ficha: editaFicha ? `/colaboradores/${tecnico!.id}/editar` : null }
              : null,
            entrouEm: u.entrouEm ?? null,
            expediente,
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
