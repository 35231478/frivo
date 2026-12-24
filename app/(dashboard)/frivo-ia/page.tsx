import type { Metadata } from "next";
import { exigirSessao } from "@/lib/acesso/exigir-sessao";
import type { Permissoes } from "@/lib/permissoes";
import { modulosDesligados } from "@/lib/modulos/servidor";
import { MSG_MODULO_DESLIGADO } from "@/lib/modulos/catalogo";
import { ferramentasDisponiveis, iaLigada, MODULO_IA, type ContextoIA } from "@/lib/ia/ferramentas";
import { perguntasProntas } from "@/lib/ia/perguntas-prontas";
import { situacaoDoLimite } from "@/lib/ia/limite-server";
import { ConversaFrivoIA } from "@/components/ia/conversa-frivo-ia";
import { SuaSemana } from "@/components/ia/sua-semana";

export const metadata: Metadata = { title: "Frivo IA" };

/**
 * FRIVO IA em página inteira (Fase 1, item 2): a opção "Frivo IA" da tela inicial (Configurações › Tela inicial e Meu
 * perfil). Limpa, sem cara de assistente: sem emoji, sem saudação, só as perguntas prontas do dia (calculadas pelas
 * próprias ferramentas, lib/ia/perguntas-prontas) e o campo. A conversa fica guardada na aba: abrir um registro da
 * lista e voltar não perde nada.
 */
export default async function FrivoIaPage() {
  const session = await exigirSessao();
  const u = session.user;
  const ctx: ContextoIA = {
    empresaId: u.empresaId, usuarioId: u.id!, permissoes: (u.permissoes ?? {}) as Permissoes, role: u.role, tecnicoId: u.tecnicoId ?? null,
    desligados: await modulosDesligados(u.empresaId),
  };
  // O portão das rotas de módulo já barra /frivo-ia com o módulo desligado; aqui é a segunda trava
  const ligada = iaLigada(ctx);
  const ferramentas = ligada ? ferramentasDisponiveis(ctx).map((f) => f.nome) : [];
  const disponivel = ligada && !!process.env.ANTHROPIC_API_KEY && ferramentas.length > 0;
  const [prontas, limite] = disponivel ? await Promise.all([perguntasProntas(ctx), situacaoDoLimite(ctx.empresaId)]) : [[], undefined];

  return (
    <div className="card p-0 overflow-hidden flex flex-col h-[calc(100dvh-11rem)] min-h-[28rem]" data-pagina-frivo-ia>
      <header className="px-4 py-3 border-b border-surface-border">
        <div /* largura-propria: conversa da Frivo IA: linha de leitura curta (lib/layout/largura-conteudo.ts) */ className="max-w-3xl mx-auto">
          <h1 className="text-base font-semibold text-ink">Frivo IA</h1>
          <p className="text-xs text-ink-muted">Consulta os dados do sistema · só grava com confirmação</p>
        </div>
      </header>
      {!ligada ? (
        <p /* largura-propria: conversa da Frivo IA: linha de leitura curta (lib/layout/largura-conteudo.ts) */ className="p-6 text-sm text-ink-muted max-w-3xl mx-auto w-full">{MSG_MODULO_DESLIGADO(MODULO_IA)}</p>
      ) : ferramentas.length === 0 ? (
        <p /* largura-propria: conversa da Frivo IA: linha de leitura curta (lib/layout/largura-conteudo.ts) */ className="p-6 text-sm text-ink-muted max-w-3xl mx-auto w-full">O perfil de acesso não inclui nenhum assunto que o Frivo IA consulta.</p>
      ) : (
        <>
          {/* Fase 6: Sua semana não depende do modelo; sem a IA configurada, aparece acima do aviso */}
          {!disponivel && <div /* largura-propria: conversa da Frivo IA: linha de leitura curta (lib/layout/largura-conteudo.ts) */ className="px-4 pt-4 max-w-3xl mx-auto w-full"><SuaSemana compacto /></div>}
          <ConversaFrivoIA pagina focar guardarEm={`frivo-ia:${u.id}`} estado={{ disponivel, ferramentas, limite }}
            introducao={disponivel ? <SuaSemana compacto className="mb-2" /> : undefined}
            sugestoes={prontas.map((p) => ({ texto: p.pergunta, detalhe: p.detalhe }))} />
        </>
      )}
    </div>
  );
}
