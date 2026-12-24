"use client";

import { useMemo, useRef, useState } from "react";
import { AlertTriangle, KeyRound, ShieldCheck } from "lucide-react";
import { CadastroPadrao } from "@/components/cadastros/cadastro-padrao";
import { ModalAcessoUsuario, criarEditorUsuario } from "@/components/cadastros/editores/editor-usuario";
import { ROTULO_SITUACAO, rotuloDaSituacao, type EstadoConvite } from "@/lib/acesso/convite-estado";
import { StatusPill } from "@/components/ui/status-pill";
import { formatarData } from "@/lib/utils";

type Item = { id: string; [k: string]: any };
/** O grupo do cartão: o perfil; quem é administrador tem acesso total, com ou sem perfil */
const grupoDoUsuario = (u: Item): string => (u.role === "ADMIN" ? "Administrador" : u.perfilAcesso?.nome ?? "Sem perfil");

/**
 * Usuários do sistema no padrão: criar (com convite para a pessoa definir a senha), editar nome e
 * perfil, inativar/reativar. Travas no servidor: ninguém inativa a si mesmo nem o último
 * administrador; ninguém altera o próprio perfil; quem não é administrador não mexe em quem tem
 * mais acesso. Usuário inativado perde o acesso na hora (sessão conferida a cada requisição).
 */
export function UsuariosTela({ usuarioAtualId, emailsTecnicos = [] }: { usuarioAtualId: string; emailsTecnicos?: string[] }) {
  const Editor = useMemo(() => criarEditorUsuario(usuarioAtualId), [usuarioAtualId]);
  // O acesso (convite) de quem a linha mostra: o mesmo componente do Acesso ao app do colaborador
  const [acesso, setAcesso] = useState<{ id: string; nome: string; email: string; telefone?: string | null } | null>(null);
  // Fechou o modal: a lista relê (a coluna mostra a situação do convite)
  const recarregarLista = useRef<() => void>(() => {});

  const celula = (col: string, u: Item) => {
    if (col === "nome") return (
      <span className="block min-w-0">
        <span className="flex items-center gap-1.5 flex-wrap">
          <span className="font-medium">{u.nome}</span>
          {u.id === usuarioAtualId && <span className="text-[10px] font-medium bg-surface-alt text-ink-muted border border-surface-border px-2 py-0.5 rounded-full">acesso atual</span>}
          {/* Quem ainda não aceitou o convite aparece como Pendente, sem procurar na coluna do acesso */}
          {u.ativo && !u.ultimoAcesso && <span data-usuario-pendente><StatusPill tom="atencao" tamanho="sm">Pendente</StatusPill></span>}
        </span>
      </span>
    );
    if (col === "perfil") {
      // Y11: papel Técnico só abre o APP quando existe Técnico ativo com o MESMO e-mail —
      // sem isso a pessoa entra no sistema comum "vazio" e ninguém entende o porquê.
      const avisoTecnico = u.role === "TECNICO" && u.ativo && !emailsTecnicos.includes((u.email ?? "").trim().toLowerCase()) && (
        <span data-aviso-tecnico className="inline-flex items-center gap-1 text-[10px] font-semibold bg-atencao-claro text-atencao-texto px-2 py-0.5 rounded-full"
          title="Sem técnico ativo com este e-mail em Equipes › Colaboradores: a pessoa entra no sistema comum, não no app. Cadastre o técnico com o mesmo e-mail.">
          <AlertTriangle className="w-3 h-3" /> sem técnico vinculado — não cai no app
        </span>
      );
      if (u.role === "ADMIN") return <span className="inline-flex items-center gap-1 text-xs font-semibold bg-atrasado-claro text-atrasado px-2 py-1 rounded-full"><ShieldCheck className="w-3.5 h-3.5" /> Acesso total</span>;
      if (!u.perfilAcesso) return <span className="flex items-center gap-1.5 flex-wrap"><span className="text-xs text-ink-muted">Sem perfil (sem acesso)</span>{avisoTecnico}</span>;
      return (
        <span className="flex items-center gap-1.5 flex-wrap">
          <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: u.perfilAcesso.cor }} />
          <span>{u.perfilAcesso.nome}</span>
          {!u.perfilAcesso.ativo && <span className="text-[10px] font-semibold bg-atencao-claro text-atencao-texto px-2 py-0.5 rounded-full" title="Perfil inativo: este usuário está sem acesso">perfil inativo · sem acesso</span>}
          {avisoTecnico}
        </span>
      );
    }
    if (col === "ultimoAcesso") {
      if (u.ultimoAcesso) return formatarData(u.ultimoAcesso);
      const a = u.acesso as EstadoConvite | undefined;
      if (a?.situacao === "CONVITE_ENVIADO") return <span className="flex flex-col items-start gap-0.5" data-situacao-acesso={a.situacao}><StatusPill tom="acento" tamanho="sm">{rotuloDaSituacao(a)}</StatusPill>{a.convite && <span className="text-[11px] text-ink-muted">expira {formatarData(a.convite.expiraEm, "dd/MM 'às' HH:mm")}</span>}</span>;
      if (a?.situacao === "CONVITE_EXPIRADO") return <span data-situacao-acesso={a.situacao}><StatusPill tom="atencao" tamanho="sm">{ROTULO_SITUACAO[a.situacao]}</StatusPill></span>;
      if (a?.situacao === "SEM_ACESSO") return <span data-situacao-acesso={a.situacao}><StatusPill tom="previsto" tamanho="sm">Convite cancelado</StatusPill></span>;
      return <span className="text-xs text-atencao-texto">Ainda não entrou</span>;
    }
    return undefined;
  };
  const cartaoDoUsuario = (u: Item) => (
    <>
      <div className="text-sm">{celula("nome", u)}</div>
      <dl className="mt-3 grid grid-cols-[auto,1fr] items-baseline gap-x-3 gap-y-1.5 text-xs">
        <dt className="text-ink-muted">Tipo de usuário</dt><dd className="min-w-0 text-sm" data-tipo-de-usuario>{celula("perfil", u)}</dd>
        <dt className="text-ink-muted">Login</dt><dd className="min-w-0 truncate text-sm" title={u.email} data-login-do-usuario>{u.email}</dd>
        <dt className="text-ink-muted">Último acesso</dt><dd className="min-w-0 text-sm">{celula("ultimoAcesso", u)}</dd>
      </dl>
    </>
  );

  return (
    <>
      <CadastroPadrao
        cartoesPor={{ grupo: grupoDoUsuario, cartao: cartaoDoUsuario }}
        entidade="usuarios"
        Editor={Editor}
        ajuda="Cada pessoa cria a própria senha pelo link do convite (e-mail, link copiado ou WhatsApp). Sem perfil, o acesso é só à tela inicial; mudanças valem no próximo acesso."
        celula={celula}
        acoesLinha={(u, recarregar) => u.id !== usuarioAtualId && (
          <button
            type="button" title={`Acesso e convite de ${u.nome}`} aria-label={`Acesso e convite de ${u.nome}`} data-abrir-acesso
            className="p-1.5 text-ink-muted hover:text-primary-600 hover:bg-primary-50 rounded"
            onClick={() => { recarregarLista.current = recarregar; setAcesso({ id: u.id, nome: u.nome, email: u.email, telefone: u.telefone }); }}
          >
            <KeyRound className="w-4 h-4" />
          </button>
        )}
      />
      <ModalAcessoUsuario usuario={acesso} onFechar={() => { setAcesso(null); recarregarLista.current(); }} />
    </>
  );
}
