"use client";

import { useEffect, useState } from "react";
import { Check, Loader2, ShieldCheck } from "lucide-react";
import { AcessoPorConvite, type EstadoAcesso, type LinkNaMemoria } from "@/components/acesso/acesso-por-convite";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/ui/form-field";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { Drawer } from "@/components/ui/drawer";
import { Modal } from "@/components/ui/modal";
import { salvarCadastro, type EditorCadastroProps } from "@/components/cadastros/cadastro-padrao";
import { SeletorCadastro, useCadastro } from "@/components/cadastros/seletor-cadastro";

/**
 * O acesso de um usuário num modal: o MESMO componente do Acesso ao app do colaborador (components/acesso) — enviar
 * convite, reenviar, copiar link, WhatsApp, cancelar. Bloquear aqui é o Inativar da lista (com as travas de lá).
 * Abre logo depois de criar o usuário (com o link recém-gerado na memória) e pelo botão da linha.
 */
export function ModalAcessoUsuario({ usuario, inicial = null, linkInicial = null, empresaNome, onFechar }: {
  usuario: { id: string; nome: string; email: string; telefone?: string | null } | null;
  inicial?: EstadoAcesso | null;
  linkInicial?: LinkNaMemoria | null;
  empresaNome?: string | null;
  onFechar: () => void;
}) {
  const [estado, setEstado] = useState<EstadoAcesso | null>(inicial);
  const [erro, setErro] = useState("");
  useEffect(() => {
    setEstado(inicial); setErro("");
    if (!usuario || inicial) return;
    let vivo = true;
    fetch(`/api/usuarios/${usuario.id}/acesso`)
      .then(async (r) => { const d = await r.json().catch(() => ({})); if (!vivo) return; if (r.ok) setEstado(d); else setErro(d.erro ?? "Não foi possível carregar o acesso."); })
      .catch(() => vivo && setErro("Erro de conexão."));
    return () => { vivo = false; };
  }, [usuario?.id, inicial]);
  return (
    <Modal aberto={!!usuario} onFechar={onFechar} titulo={usuario ? `Acesso de ${usuario.nome}` : "Acesso"} tamanho="md">
      {erro ? <p role="alert" className="text-sm text-atrasado-texto">{erro}</p>
        : !estado || !usuario ? <p className="text-sm text-ink-muted flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Carregando…</p>
        : <AcessoPorConvite endpoint={`/api/usuarios/${usuario.id}/acesso`} nome={usuario.nome} email={usuario.email}
            telefone={usuario.telefone} empresaNome={empresaNome} inicial={estado} linkInicial={linkInicial} ondeEmail="o cadastro do usuário"
            dicaEmail="O e-mail é o login: não muda depois de criado." />}
    </Modal>
  );
}

/**
 * Editor de usuário (CadastroPadrao › usuarios): nome, e-mail (só ao criar — é o login) e perfil de
 * acesso. A senha NÃO é definida aqui: ao criar, o sistema envia o convite. As travas (o próprio
 * perfil, perfil com mais acesso, último admin…) ficam no servidor.
 */
export function criarEditorUsuario(usuarioAtualId: string) {
  return function EditorUsuario({ item, aberto, onFechar, onSalvo }: EditorCadastroProps) {
    const { itens: perfis } = useCadastro("perfis-acesso");
    const [nome, setNome] = useState("");
    const [email, setEmail] = useState("");
    const [perfilAcessoId, setPerfilAcessoId] = useState("");
    // ERRO NO CAMPO: o e-mail de login já usado (ou inválido) fica no campo do e-mail, com foco nele
    const erros = useErrosDoFormulario();
    const [salvando, setSalvando] = useState(false);
    const [convite, setConvite] = useState<{ estado: EstadoAcesso; link: LinkNaMemoria | null } | null>(null);
    const [salvo, setSalvo] = useState<any>(null);

    useEffect(() => {
      if (!aberto) return;
      erros.limparTudo(); setNome(item?.nome ?? ""); setEmail(item?.email ?? ""); setPerfilAcessoId(item?.perfilAcessoId ?? "");
    }, [aberto, item]);

    const proprio = item?.id === usuarioAtualId;
    const admin = item?.role === "ADMIN";

    async function salvar() {
      const faltando: Record<string, string> = {};
      if (!nome.trim()) faltando.nome = "Informe o nome.";
      if (!item && !email.trim()) faltando.email = "Informe o e-mail (é o login).";
      if (!erros.validar(faltando)) return;
      const corpo: Record<string, unknown> = item
        ? { nome, ...(!proprio && !admin && { perfilAcessoId: perfilAcessoId || null }) }
        : { nome, email, perfilAcessoId: perfilAcessoId || null };
      setSalvando(true);
      const r = await salvarCadastro("usuarios", item?.id ?? null, corpo);
      setSalvando(false);
      if (!r.ok) { erros.erroDaApi(r); return; }
      // Criou: abre o acesso já com o convite que saiu (o link fica na memória para copiar / WhatsApp)
      if (!item && r.item.acesso) {
        setSalvo(r.item);
        setConvite({ estado: { email: r.item.email, temLogin: true, acessoAtivo: true, role: r.item.role, ...r.item.acesso }, link: r.item.convite ?? null });
        return;
      }
      onSalvo(r.item);
    }

    return (
      <>
        <Drawer
          aberto={aberto && !convite} onFechar={onFechar}
          titulo={item ? `Editar ${item.nome}` : "Novo usuário"}
          rodape={<>
            <Button type="button" variant="secondary" onClick={onFechar}>Cancelar</Button>
            <Button type="button" loading={salvando} onClick={salvar}><Check className="w-4 h-4" /> {item ? "Salvar" : "Criar e enviar convite"}</Button>
          </>}
        >
          <ErrosDoFormulario valor={erros}>
          <div className="space-y-4" ref={erros.ref}>
            <ResumoDeErros />
            <FormField label="Nome" required name="nome"><Input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Nome completo" /></FormField>
            <FormField label="E-mail (login)" required name="email" formato="email" hint={item ? "O e-mail é o login: não muda depois de criado." : "Vai receber o convite para definir a própria senha."}>
              <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} disabled={!!item} placeholder="nome@empresa.com.br" />
            </FormField>
            <FormField label="Perfil de acesso" name="perfilAcessoId" valor={perfilAcessoId} hint="Define o que a pessoa vê e faz. Sem perfil = sem acesso (só o início).">
              {admin ? (
                <p className="inline-flex items-center gap-1 text-xs font-semibold bg-atrasado-claro text-atrasado px-2 py-1 rounded-full"><ShieldCheck className="w-3.5 h-3.5" /> Administrador: acesso total</p>
              ) : proprio ? (
                <p className="text-sm text-ink-muted">{item?.perfilAcesso?.nome ?? "Sem perfil"} · ninguém altera o próprio perfil de acesso</p>
              ) : (
                <SeletorCadastro entidade="perfis-acesso" itens={perfis} valor={perfilAcessoId} vazio="Sem perfil (sem acesso)" onChange={setPerfilAcessoId} />
              )}
            </FormField>
            {!item && <p className="text-xs text-ink-muted bg-surface-alt rounded-lg px-3 py-2">A senha não é definida aqui: a pessoa recebe um link (72 h, uso único) para criar a dela.</p>}
          </div>
          </ErrosDoFormulario>
        </Drawer>
        <ModalAcessoUsuario usuario={convite && salvo ? { id: salvo.id, nome: salvo.nome, email: salvo.email, telefone: salvo.telefone } : null}
          inicial={convite?.estado ?? null} linkInicial={convite?.link ?? null} onFechar={() => { setConvite(null); onSalvo(salvo); }} />
      </>
    );
  };
}
