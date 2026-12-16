"use client";

import { useEffect, useState } from "react";
import { cn, formatarData } from "@/lib/utils";
import { PortalAcessoContato } from "@/components/forms/portal-acesso-contato";
import { AtalhoCadastrarContatos } from "@/components/forms/atalho-contatos";
import { Loader2, UserCircle, Mail, Headset } from "lucide-react";

interface Contato {
  id: string;
  nome: string;
  email?: string | null;
  whatsapp?: string | null;
  temAcesso?: boolean;
  acessoConcedidoEm?: string | null;
  permissoes?: Record<string, boolean> | null;
  /** Ainda não criou a própria senha (1º acesso pendente) */
  trocarSenha?: boolean;
  /** A última entrada no portal (PC-23: o escritório vê quem usa o acesso) */
  ultimoAcesso?: string | null;
}

/**
 * Aba Portal: lista todos os contatos do cliente e, para cada um, permite conceder,
 * revelar, redefinir e revogar o acesso ao portal (reutiliza PortalAcessoContato).
 */
export function PortalContatos({ clienteId, ativo, onGerenciar, linkContatos, onAcessoLiberado }: {
  clienteId: string; ativo: boolean; onGerenciar: () => void;
  /** QA-26: na ficha em consulta, o "Cadastrar contatos" é um link para a edição (components/forms/atalho-contatos) */
  linkContatos?: string;
  /** O servidor liga o portal do cliente ao liberar um contato: a chave "Portal ativo" da ficha acompanha */
  onAcessoLiberado?: () => void;
}) {
  const [contatos, setContatos] = useState<Contato[] | null>(null);

  useEffect(() => {
    if (!ativo) return;
    let cancelado = false;
    setContatos(null);
    fetch(`/api/clientes/${clienteId}/contatos`)
      .then((r) => r.json())
      .then((d) => { if (!cancelado) setContatos(Array.isArray(d) ? d : []); })
      .catch(() => { if (!cancelado) setContatos([]); });
    return () => { cancelado = true; };
  }, [clienteId, ativo]);

  function onAcessoChange(id: string, info: { temAcesso: boolean; senhaProvisoria: string | null; acessoConcedidoEm: string | null }) {
    setContatos((prev) => (prev ?? []).map((c) => c.id === id
      ? {
          ...c,
          temAcesso: info.temAcesso,
          acessoConcedidoEm: info.acessoConcedidoEm ?? c.acessoConcedidoEm,
          // senha provisória nova: o contato volta a dever o 1º acesso
          trocarSenha: info.senhaProvisoria ? true : info.temAcesso ? c.trocarSenha : false,
        }
      : c));
    if (info.temAcesso) onAcessoLiberado?.();
  }

  if (contatos === null) {
    return <div className="flex items-center gap-2 text-sm text-ink-muted py-3"><Loader2 className="w-4 h-4 animate-spin" /> Carregando contatos…</div>;
  }

  if (contatos.length === 0) {
    return (
      <div className="text-center py-8 border border-dashed border-surface-border rounded-card">
        <Headset className="w-6 h-6 text-ink-subtle mx-auto mb-2" />
        <p className="text-sm text-ink-muted">Nenhum contato cadastrado para conceder acesso.</p>
        <AtalhoCadastrarContatos onGerenciar={onGerenciar} linkContatos={linkContatos} />
      </div>
    );
  }

  // Grava sozinho (cada acesso na hora): não arma o "Sair sem salvar?" do formulário em volta
  return (
    <div className="space-y-2" data-sem-aviso>
      <p className="text-xs text-ink-muted mb-1">
        Acesso de cada contato ao portal. Ao liberar, o convite segue por e-mail; a senha provisória aparece uma vez.
      </p>
      {contatos.map((c) => {
        const temAcesso = !!c.temAcesso;
        const aguardando = temAcesso && !!c.trocarSenha;
        return (
          <div key={c.id} className="border border-surface-border rounded-lg p-3 space-y-2">
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-ink flex items-center gap-1.5"><UserCircle className="w-4 h-4 text-primary-600" /> {c.nome}</p>
                <p className="text-xs text-ink-muted flex items-center gap-1"><Mail className="w-3 h-3" /> {c.email || "sem e-mail"}</p>
                {temAcesso && !aguardando && (
                  <p className="text-xs text-ink-muted" data-ultimo-acesso-portal>
                    {c.ultimoAcesso ? `Último acesso ${formatarData(c.ultimoAcesso)}` : "Ainda não entrou"}
                  </p>
                )}
              </div>
              <span
                className={cn("text-[10px] font-semibold px-2 py-0.5 rounded-full", aguardando ? "bg-atencao-claro text-atencao-texto" : temAcesso ? "bg-success-50 text-success-700" : "bg-surface-linha text-ink-muted")}
                title={aguardando ? "O contato ainda não entrou para criar a própria senha." : undefined}
                data-situacao-portal={aguardando ? "aguardando" : temAcesso ? "ativo" : "sem"}
              >
                {aguardando ? "Aguardando 1º acesso" : temAcesso ? "Acesso ativo" : "Sem acesso"}
              </span>
            </div>
            <PortalAcessoContato
              clienteId={clienteId}
              contatoId={c.id}
              contatoNome={c.nome}
              emailInicial={c.email}
              whatsappInicial={c.whatsapp}
              temAcesso={temAcesso}
              acessoConcedidoEmInicial={c.acessoConcedidoEm}
              permissoesIniciais={c.permissoes ?? null}
              onChange={(info) => onAcessoChange(c.id, info)}
            />
          </div>
        );
      })}
    </div>
  );
}
