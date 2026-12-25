"use client";

import { useMemo, useRef, useState, type ReactNode } from "react";
import { AlertTriangle, KeyRound } from "lucide-react";
import { CadastroPadrao } from "@/components/cadastros/cadastro-padrao";
import type { ItemCadastroTela } from "@/components/cadastros/salvar-cadastro";
import { ModalAcessoUsuario, criarEditorUsuario } from "@/components/cadastros/editores/editor-usuario";
import { ROTULO_SITUACAO, rotuloDaSituacao, type EstadoConvite } from "@/lib/acesso/convite-estado";
import { StatusPill } from "@/components/ui/status-pill";
import { formatarData } from "@/lib/utils";

const ehAdministrador = (u: ItemCadastroTela) => u.role === "ADMIN" || u.role === "SUPER_ADMIN";

/** O grupo do cartão: o administrador (acesso total, sem perfil), o perfil de acesso, ou quem ainda está sem perfil */
export const grupoDoUsuario = (u: ItemCadastroTela) => ehAdministrador(u) ? { id: "administrador", titulo: "Administrador" }
  : u.perfilAcesso ? { id: u.perfilAcesso.id as string, titulo: u.perfilAcesso.nome as string, cor: u.perfilAcesso.cor as string } : { id: "sem-perfil", titulo: "Sem perfil de acesso", porUltimo: true };

/** O que a pessoa é no sistema, além do nome do perfil (que cada empresa escolhe) */
export function tipoDoUsuario(u: ItemCadastroTela): string {
  if (ehAdministrador(u)) return "Administrador, acesso total";
  if (u.perfilAcesso?.tipo === "CONTADOR") return "Contador, somente leitura";
  if (u.role === "TECNICO" || u.perfilAcesso?.tipo === "TECNICO") return "Colaborador de campo";
  return u.perfilAcesso ? "Escritório" : "Sem acesso até ter um perfil";
}

const Linha = ({ rotulo, children }: { rotulo: string; children: ReactNode }) => (
  <div><dt className="text-xs text-ink-muted">{rotulo}</dt><dd className="min-w-0">{children}</dd></div>
);

/** O último acesso ou, para quem ainda não entrou, a situação do convite */
function ultimoAcesso(u: ItemCadastroTela): ReactNode {
  if (u.ultimoAcesso) return formatarData(u.ultimoAcesso);
  const a = u.acesso as EstadoConvite | undefined;
  if (a?.situacao === "CONVITE_ENVIADO") return <span className="flex items-center gap-1.5 flex-wrap" data-situacao-acesso={a.situacao}><StatusPill tom="acento" tamanho="sm">{rotuloDaSituacao(a)}</StatusPill>{a.convite && <span className="text-[11px] text-ink-muted">expira {formatarData(a.convite.expiraEm, "dd/MM 'às' HH:mm")}</span>}</span>;
  if (a?.situacao === "CONVITE_EXPIRADO") return <span data-situacao-acesso={a.situacao}><StatusPill tom="atencao" tamanho="sm">{ROTULO_SITUACAO[a.situacao]}</StatusPill></span>;
  if (a?.situacao === "SEM_ACESSO") return <span data-situacao-acesso={a.situacao}><StatusPill tom="previsto" tamanho="sm">Convite cancelado</StatusPill></span>;
  return <span className="text-atencao-texto">Ainda não entrou</span>;
}

/**
 * Usuários do sistema no padrão, em cartões agrupados pelo perfil de acesso (como no Conta Azul): criar (com convite para a pessoa definir a senha), editar nome,
 * e-mail de login (a pessoa confirma pelo novo e-mail) e perfil, inativar/reativar. Travas no servidor: ninguém inativa a si mesmo nem o último
 * administrador; ninguém altera o próprio perfil; quem não é administrador não mexe em quem tem
 * mais acesso. Usuário inativado perde o acesso na hora (sessão conferida a cada requisição).
 */
export function UsuariosTela({ usuarioAtualId, emailsTecnicos = [], titulo }: { titulo?: string; usuarioAtualId: string; emailsTecnicos?: string[] }) {
  const Editor = useMemo(() => criarEditorUsuario(usuarioAtualId, emailsTecnicos), [usuarioAtualId, emailsTecnicos]);
  // O acesso (convite) de quem a linha mostra: o mesmo componente do Acesso ao app do colaborador
  const [acesso, setAcesso] = useState<{ id: string; nome: string; email: string; telefone?: string | null } | null>(null);
  // Fechou o modal: a lista relê (a coluna mostra a situação do convite)
  const recarregarLista = useRef<() => void>(() => {});

  return (
    <>
      <CadastroPadrao
        entidade="usuarios" titulo={titulo}
        Editor={Editor}
        ajuda="Cada pessoa cria a própria senha pelo link do convite (e-mail, link copiado ou WhatsApp). Sem perfil, o acesso é só à tela inicial. A troca de perfil vale na hora."
        cartoesEmGrupos={{
          ordem: "perfil",
          grupo: grupoDoUsuario,
          conteudo: (u, editar) => {
            const nome = <span className="font-semibold text-sm [overflow-wrap:anywhere]">{u.nome}</span>;
            const semTecnico = u.role === "TECNICO" && u.ativo && !emailsTecnicos.includes((u.email ?? "").trim().toLowerCase());
            return (
              <div className="space-y-2.5">
                {/* A direita fica livre para os botões do cartão */}
                <div className="flex items-center gap-1.5 flex-wrap pr-28 max-sm:pr-10 min-h-7">
                  {editar ? <button type="button" onClick={editar} className="text-left hover:text-primary-600" aria-label={`Editar ${u.nome}`} data-editar-usuario>{nome}</button> : nome}
                  {u.id === usuarioAtualId && <span className="text-[10px] font-medium bg-surface-alt text-ink-muted border border-surface-border px-2 py-0.5 rounded-full">acesso atual</span>}
                  {/* Quem ainda não aceitou o convite aparece como Pendente */}
                  {u.ativo && !u.ultimoAcesso && <span data-usuario-pendente><StatusPill tom="atencao" tamanho="sm">Pendente</StatusPill></span>}
                  {!u.ativo && <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-surface-alt text-ink-muted">Inativo</span>}
                </div>
                <dl className="space-y-1.5 text-sm">
                  <Linha rotulo="Tipo de usuário"><span data-tipo-usuario>{tipoDoUsuario(u)}</span></Linha>
                  <Linha rotulo="Login"><span className="[overflow-wrap:anywhere]" data-login-usuario>{u.email}</span>
                    {u.trocaEmail && <span className="mt-1 block" data-troca-email><StatusPill tom="atencao" tamanho="sm">Novo e-mail a confirmar</StatusPill> <span className="text-xs text-ink-muted [overflow-wrap:anywhere]">{u.trocaEmail.email}</span></span>}
                  </Linha>
                  <Linha rotulo="Último acesso">{ultimoAcesso(u)}</Linha>
                </dl>
                {u.perfilAcesso && !u.perfilAcesso.ativo && u.role !== "ADMIN" && <span className="inline-block text-[10px] font-semibold bg-atencao-claro text-atencao-texto px-2 py-0.5 rounded-full" title="Perfil inativo: este usuário está sem acesso">perfil inativo · sem acesso</span>}
                {/* Y11: papel Técnico só abre o APP quando existe Técnico ativo com o MESMO e-mail: sem isso a pessoa entra
                    no sistema comum "vazio" e ninguém entende o porquê */}
                {semTecnico && (
                  <span data-aviso-tecnico className="inline-flex items-center gap-1 text-[10px] font-semibold bg-atencao-claro text-atencao-texto px-2 py-0.5 rounded-full"
                    title="Sem técnico ativo com este e-mail em Equipes › Colaboradores: a pessoa entra no sistema comum, não no app. Cadastre o técnico com o mesmo e-mail.">
                    <AlertTriangle className="w-3 h-3" /> Sem técnico vinculado: não entra no app
                  </span>
                )}
              </div>
            );
          },
        }}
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
