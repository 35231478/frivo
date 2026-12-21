import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { exigirSessao } from "@/lib/acesso/exigir-sessao";
import { pode } from "@/lib/permissoes";
import { escopoDaSessao } from "@/lib/tecnico/escopo";
import { urlConversaApp } from "@/lib/chat/regras";
import { ConversasEscritorio } from "@/components/chat/conversas-escritorio";
import { AbasDaTela } from "@/components/layout/abas-da-tela";
import { temModulo } from "@/lib/modulos/servidor";
import { abasDoAtendimento, abreAtendimento, estiloComAbas } from "@/lib/navegacao/abas-atendimento";

export const metadata: Metadata = { title: "Conversas" };

/**
 * CHAT-1 — Conversas: o chat interno com o campo, estilo WhatsApp Web, com a chave "Pessoas | OS" (padrão Pessoas, para
 * quem tem a permissão "Conversas"). A lista à esquerda e a conversa aberta à direita. O técnico usa o app.
 */
export default async function ConversasPage({ searchParams }: { searchParams: Promise<{ os?: string; pessoa?: string; setor?: string }> }) {
  const session = await exigirSessao();
  const u = session.user;
  const { os, pessoa, setor } = await searchParams;
  if (escopoDaSessao(session).restrito) redirect(urlConversaApp());
  const podeConversas = pode(u.permissoes, "conversas", "visualizar", u.role);
  // Quem vê OS usa a visão por OS; a por pessoa pede "Conversas" (o administrador sempre)
  const podeVerOs = pode(u.permissoes, "ordens", "visualizar", u.role);
  if (!podeVerOs && !podeConversas) redirect("/sem-permissao");
  // Junção de 16/12: o Atendimento (WhatsApp) é a outra aba, só com o módulo ligado e para quem atende ou vê todas
  const abas = abasDoAtendimento({ clientes: abreAtendimento(session, await temModulo(u.empresaId as string, "whatsapp")), equipe: true });
  return (
    <div style={estiloComAbas(abas)}>
      <ConversasEscritorio osInicial={podeVerOs ? os ?? null : null} pessoaInicial={pessoa ?? null} setorInicial={setor ?? null} podeConversas={podeConversas} podeVerOs={podeVerOs}
        podeEscrever={pode(u.permissoes, "ordens", "editar", u.role)} podeEnviarConversas={pode(u.permissoes, "conversas", "enviar", u.role)}
        abas={<AbasDaTela abas={abas} />} />
    </div>
  );
}
