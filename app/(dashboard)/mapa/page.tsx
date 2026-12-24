import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { enderecosForaDaCidade } from "@/lib/operacao/posicao-suspeita-server";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { pode } from "@/lib/permissoes";
import { podeVerMapa } from "@/lib/operacao/mapa-acesso";
import { chaveDiaBR } from "@/lib/fuso";
import { mapaDoEscritorio } from "@/lib/os/andamento-ao-vivo-server";
import { atividadesDoDia, lerDia, tecnicosDaOperacao } from "@/lib/operacao/atividades-do-dia-server";
import { atrasoDoDia } from "@/lib/operacao/atraso-do-dia-server";
import { MapaClient } from "@/components/mapa/mapa-client";
import { prisma } from "@/lib/prisma";
import { rotuloDaOs } from "@/lib/os/rotulo";
import { candidatosDaOs } from "@/lib/operacao/candidatos-server";
import type { PontoDaOs } from "@/lib/operacao/mais-perto";

export const metadata: Metadata = { title: "Mapa" };
export const dynamic = "force-dynamic";

/**
 * Operações › Mapa: a última posição conhecida de cada técnico de campo e, no padrão do Field, as atividades do dia
 * escolhido nos endereços dos clientes, na cor da situação (as mesmas da Linha do tempo). Quem gerencia a equipe
 * ou tem "Equipes › Ver o mapa" (lib/operacao/mapa-acesso) — o técnico nunca vê esta tela (o modo técnico o confina ao /tecnico). Multiempresa: tudo por empresaId;
 * as atividades seguem "Ver só os próprios" em OS. As posições só com "Rastrear localização dos técnicos" ligado.
 */
export default async function MapaPage({ searchParams }: { searchParams?: Promise<Record<string, string | undefined>> }) {
  // Loja de Módulos: Mapa da equipe desligado (ou o App, de que ele depende) → /sem-permissao com o módulo
  const session = await exigirModuloNaPagina("mapa");
  const u = session.user!;
  if (!podeVerMapa(u.permissoes, u.role)) redirect("/sem-permissao");
  const sp = (await searchParams) ?? {};
  const agora = new Date();
  const dia = lerDia(sp.dia) ?? chaveDiaBR(agora);
  // A19: o "Em andamento há 1h12" só com a chave da empresa ligada
  const [inicial, atividades, cadastro, atraso] = await Promise.all([
    mapaDoEscritorio(u.empresaId), atividadesDoDia(u.empresaId, u, dia, agora, { emCurso: true }),
    prisma.empresa.findUnique({ where: { id: u.empresaId }, select: { nome: true, nomeFantasia: true, latitude: true, longitude: true } }),
    atrasoDoDia(u.empresaId, u, dia, agora),
  ]);
  const empresa = cadastro && typeof cadastro.latitude === "number" && typeof cadastro.longitude === "number" && (cadastro.latitude || cadastro.longitude)
    ? { nome: cadastro.nomeFantasia || cadastro.nome, lat: cadastro.latitude, lng: cadastro.longitude } : null;
  const [{ tecnicos, equipes }, foraDaCidade] = await Promise.all([
    tecnicosDaOperacao(u.empresaId, [...new Set(atividades.flatMap((a) => a.tecnicoIds))]),
    enderecosForaDaCidade(u.empresaId, atividades),
  ]);
  // Lote 7 (auditoria Field): "Técnicos mais perto" da OS — o local dela, só da própria empresa
  const perto = sp.perto ? await pontoDaOs(u.empresaId, sp.perto) : null;
  const candidatos = perto && !("semPosicao" in perto) ? await candidatosDaOs(u.empresaId, perto.osId, perto.tipoOs?.id ?? null, agora) : undefined;
  const tiposOs = [...new Map(atividades.filter((a) => a.tipoOs).map((a) => [a.tipoOs!.id, a.tipoOs!])).values()].sort((x, y) => x.nome.localeCompare(y.nome, "pt-BR"));
  return (
    <MapaClient
      key={dia}
      inicial={inicial}
      foraDaCidade={foraDaCidade}
      podeConfigurar={pode(u.permissoes, "configuracoes", "gerenciar", u.role)}
      podeCriar={pode(u.permissoes, "ordens", "criar", u.role)}
      dia={dia}
      hoje={chaveDiaBR(agora)}
      atividades={atividades}
      tecnicos={tecnicos}
      equipes={equipes}
      tiposOs={tiposOs}
      perto={perto}
      candidatos={candidatos}
      empresa={empresa}
      atraso={atraso}
    />
  );
}

/** O local da OS para o "Técnicos mais perto": a posição do cadastro do local. Sem posição, a tela avisa. */
async function pontoDaOs(empresaId: string, osId: string): Promise<PontoDaOs | { osId: string; rotulo: string; semPosicao: true } | null> {
  const os = await prisma.ordemServico.findFirst({
    where: { id: osId, empresaId },
    select: { id: true, numero: true, chamadoNumero: true, tipoOs: { select: { id: true, nome: true } }, unidade: { select: { latitude: true, longitude: true } } },
  });
  if (!os) return null;
  const rotulo = rotuloDaOs(os.chamadoNumero ?? os.numero);
  const lat = os.unidade?.latitude, lng = os.unidade?.longitude;
  return typeof lat === "number" && typeof lng === "number" ? { osId: os.id, rotulo, lat, lng, tipoOs: os.tipoOs } : { osId: os.id, rotulo, semPosicao: true };
}
