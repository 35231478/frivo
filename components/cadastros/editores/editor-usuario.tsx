"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Loader2, ShieldCheck, ShieldOff } from "lucide-react";
import { confirmar, toast } from "@/components/ui/avisos";
import { formatarData } from "@/lib/utils";
import { AcessoPorConvite, type EstadoAcesso, type LinkNaMemoria } from "@/components/acesso/acesso-por-convite";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/ui/form-field";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { Drawer } from "@/components/ui/drawer";
import { Modal } from "@/components/ui/modal";
import { NotificacoesEmail } from "@/components/perfil/notificacoes-email";
import { salvarCadastro, type EditorCadastroProps } from "@/components/cadastros/cadastro-padrao";
import { PermissoesDoPerfil } from "@/components/cadastros/permissoes-do-perfil";
import type { Permissoes } from "@/lib/permissoes";
import type { TrocaPendente } from "@/lib/acesso/troca-email";
import { SeletorCadastro, useCadastro } from "@/components/cadastros/seletor-cadastro";
import { ErroAoCarregar } from "@/components/ui/sem-dado";

const limpo = (email: string) => email.trim().toLowerCase();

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
  const [tentativa, setTentativa] = useState(0);
  useEffect(() => {
    setEstado(inicial); setErro("");
    if (!usuario || inicial) return;
    let vivo = true;
    fetch(`/api/usuarios/${usuario.id}/acesso`)
      .then(async (r) => { const d = await r.json().catch(() => ({})); if (!vivo) return; if (r.ok) setEstado(d); else setErro(d.erro ?? "Não foi possível carregar o acesso. Tente de novo."); })
      .catch(() => vivo && setErro("Sem conexão. Tente de novo."));
    return () => { vivo = false; };
  }, [usuario?.id, inicial, tentativa]);
  return (
    <Modal aberto={!!usuario} onFechar={onFechar} titulo={usuario ? `Acesso de ${usuario.nome}` : "Acesso"} tamanho="md">
      {erro ? <ErroAoCarregar oque="o acesso" motivo={erro} onTentar={() => { setErro(""); setTentativa((n) => n + 1); }} />
        : !estado || !usuario ? <p className="text-sm text-ink-muted flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Carregando…</p>
        : <>
            <AcessoPorConvite endpoint={`/api/usuarios/${usuario.id}/acesso`} nome={usuario.nome} email={usuario.email}
              telefone={usuario.telefone} empresaNome={empresaNome} inicial={estado} linkInicial={linkInicial} ondeEmail="o cadastro do usuário"
              dicaEmail="É o login. A troca é feita em Editar." />
            {(estado as EstadoComDoisFatores).doisFatores && (
              <DoisFatoresDoUsuario usuarioId={usuario.id} nome={usuario.nome} inicial={(estado as EstadoComDoisFatores).doisFatores!} />
            )}
          </>}
    </Modal>
  );
}

/** O 2FA da pessoa, como a rota de acesso devolve (nunca o segredo nem os códigos) */
interface DoisFatoresDoAcesso { ativo: boolean; ativadoEm: string | null; exigido: boolean; zerado?: { em: string; por: string | null } | null }
type EstadoComDoisFatores = EstadoAcesso & { doisFatores?: DoisFatoresDoAcesso };

/**
 * Verificação em duas etapas no Acesso do usuário (Acesso e contador, PR 2): ligada desde quando e, para quem perdeu o
 * celular, "Zerar": a pessoa entra de novo só com a senha (e, se o perfil exige, liga de novo com o celular novo).
 */
function DoisFatoresDoUsuario({ usuarioId, nome, inicial }: { usuarioId: string; nome: string; inicial: DoisFatoresDoAcesso }) {
  const [df, setDf] = useState(inicial);
  const [zerando, setZerando] = useState(false);
  useEffect(() => setDf(inicial), [inicial]);
  async function zerar() {
    const primeiro = nome.split(" ")[0];
    if (!(await confirmar({
      titulo: "Zerar a verificação em duas etapas",
      mensagem: df.exigido
        ? `${primeiro} entra de novo com a senha e liga a verificação no celular novo (o perfil exige).`
        : `${primeiro} entra de novo só com a senha e pode ligar a verificação no celular novo.`,
      confirmarTexto: "Zerar", perigo: true,
    }))) return;
    setZerando(true);
    try {
      const r = await fetch(`/api/usuarios/${usuarioId}/acesso`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acao: "zerar-2fa" }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.erro ?? "Não foi possível zerar. Tente de novo.", "erro"); return; }
      if (d.doisFatores) setDf(d.doisFatores);
      toast("Verificação em duas etapas zerada.");
    } catch { toast("Sem conexão: nada foi alterado. Tente de novo.", "erro"); }
    finally { setZerando(false); }
  }
  return (
    <div className="mt-5 pt-4 border-t border-surface-border flex flex-col sm:flex-row sm:items-center gap-3 sm:justify-between" data-2fa-usuario={df.ativo ? "ligada" : "desligada"}>
      <div className="flex items-start gap-2.5 text-sm">
        {df.ativo ? <ShieldCheck className="w-5 h-5 text-ok shrink-0" aria-hidden /> : <ShieldOff className="w-5 h-5 text-ink-muted shrink-0" aria-hidden />}
        <div>
          <p className="text-ink font-medium">Verificação em duas etapas</p>
          <p className="text-xs text-ink-muted mt-0.5">
            {df.ativo ? `Ligada desde ${formatarData(df.ativadoEm!)}.` : df.exigido ? "Desligada. O perfil exige: liga no próximo acesso." : "Desligada."}
          </p>
          {df.zerado && (
            <p className="text-xs text-ink-muted mt-0.5" data-2fa-zerada>
              Zerada {df.zerado.por ? `por ${df.zerado.por} ` : ""}em {formatarData(df.zerado.em)}.
            </p>
          )}
        </div>
      </div>
      {df.ativo && (
        <Button type="button" variant="outline" loading={zerando} onClick={() => void zerar()} data-zerar-2fa>
          Zerar (perdeu o celular)
        </Button>
      )}
    </div>
  );
}

/**
 * Editor de usuário (CadastroPadrao › usuarios): nome, e-mail de login e perfil de acesso. Na edição, o e-mail novo só
 * vale depois que a pessoa abre o link mandado a ele (lib/acesso/troca-email); até lá, fica "a confirmar" aqui e na lista. A senha NÃO é definida aqui: ao criar, o sistema envia o convite. As travas (o próprio
 * perfil, perfil com mais acesso, último admin…) ficam no servidor.
 */
export function criarEditorUsuario(usuarioAtualId: string, emailsTecnicos: string[] = []) {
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
    // O login de agora (muda na hora para quem ainda não criou a senha) e o novo e-mail a confirmar
    const [login, setLogin] = useState("");
    const [pendente, setPendente] = useState<TrocaPendente | null>(null);
    const [mexendo, setMexendo] = useState<"reenviar" | "cancelar" | null>(null);
    // Reenviou ou cancelou sem salvar: ao fechar, a lista relê
    const mudouTroca = useRef(false);

    useEffect(() => {
      if (!aberto) return;
      mudouTroca.current = false; setLogin(item?.email ?? ""); setPendente(item?.trocaEmail ?? null);
      erros.limparTudo(); setNome(item?.nome ?? ""); setEmail(item?.email ?? ""); setPerfilAcessoId(item?.perfilAcessoId ?? "");
    }, [aberto, item]);

    const proprio = item?.id === usuarioAtualId;
    const admin = item?.role === "ADMIN";
    // Quem troca o e-mail em outro lugar: a própria pessoa (Meu perfil pede a senha) e o login do app (a ficha do colaborador)
    const emailEmOutroLugar = !item ? null : proprio ? "A troca é feita em Meu perfil." : item.role === "SUPER_ADMIN" ? "A própria pessoa troca em Meu perfil."
      : item.role === "TECNICO" && emailsTecnicos.includes(limpo(item.email ?? "")) ? "Login do app: a troca é feita na ficha do colaborador." : null;
    const perfilEscolhido = perfis.find((p) => p.id === perfilAcessoId);

    /** Pede a troca (ou reenvia). null = recusada, com o motivo no campo */
    async function pedirTroca(novo: string): Promise<{ pendente?: TrocaPendente; email?: string; convite?: LinkNaMemoria | null } | null> {
      try {
        const r = await fetch(`/api/usuarios/${item!.id}/email`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: novo }) });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) { erros.erroDaApi(d, "Não foi possível trocar o e-mail. Tente de novo."); return null; }
        mudouTroca.current = true;
        if (d.pendente) setPendente(d.pendente); else { setPendente(null); setLogin(d.email); }
        return d;
      } catch { erros.definirGeral("Sem conexão: nada foi salvo. Tente de novo."); erros.focar(); return null; }
    }
    async function reenviar() {
      if (!pendente) return;
      erros.limparTudo(); setMexendo("reenviar");
      if (await pedirTroca(pendente.email)) toast("Link enviado de novo.");
      setMexendo(null);
    }
    async function cancelarTroca() {
      erros.limparTudo(); setMexendo("cancelar");
      try {
        const r = await fetch(`/api/usuarios/${item!.id}/email`, { method: "DELETE" });
        const d = await r.json().catch(() => ({}));
        if (r.ok) { mudouTroca.current = true; setPendente(null); toast("Troca de e-mail cancelada."); } else toast(d.erro ?? "Não foi possível cancelar. Tente de novo.", "erro");
      } catch { toast("Sem conexão: nada foi alterado. Tente de novo.", "erro"); } finally { setMexendo(null); }
    }

    const fechar = () => (mudouTroca.current ? onSalvo(item!) : onFechar());

    async function salvar() {
      const faltando: Record<string, string> = {};
      if (!nome.trim()) faltando.nome = "Informe o nome.";
      if (!email.trim()) faltando.email = "Informe o e-mail (é o login).";
      // Usuário novo sem perfil entraria sem ver nada: o perfil é escolhido já no convite (depois dá para tirar)
      if (!item && perfis.length && !perfilAcessoId) faltando.perfilAcessoId = "Escolha o perfil de acesso.";
      if (!erros.validar(faltando)) return;
      // O e-mail primeiro: recusado, nada foi salvo e o motivo fica no campo
      const novo = limpo(email);
      let troca: Awaited<ReturnType<typeof pedirTroca>> = null;
      if (item && !emailEmOutroLugar && novo !== limpo(login) && novo !== limpo(pendente?.email ?? "")) {
        setSalvando(true);
        troca = await pedirTroca(novo);
        if (!troca) { setSalvando(false); return; }
        setEmail(troca.email ?? login);
      }
      const corpo: Record<string, unknown> = item
        ? { nome, ...(!proprio && !admin && { perfilAcessoId: perfilAcessoId || null }) }
        : { nome, email, perfilAcessoId: perfilAcessoId || null };
      setSalvando(true);
      const r = await salvarCadastro("usuarios", item?.id ?? null, corpo, item);
      setSalvando(false);
      if (!r.ok) { erros.erroDaApi(r); return; }
      // Criou: abre o acesso já com o convite que saiu (o link fica na memória para copiar / WhatsApp)
      if (!item && r.item.acesso) {
        setSalvo(r.item);
        setConvite({ estado: { email: r.item.email, temLogin: true, acessoAtivo: true, role: r.item.role, ...r.item.acesso }, link: r.item.convite ?? null });
        return;
      }
      if (troca?.pendente) toast(`Link de confirmação enviado para ${troca.pendente.email}.`);
      // Ainda sem senha: o e-mail já mudou e saiu outro convite. Abre o acesso com o link novo, como ao criar
      if (troca?.email) {
        const acesso = await fetch(`/api/usuarios/${item!.id}/acesso`).then((x) => (x.ok ? x.json() : null)).catch(() => null);
        if (acesso) { setSalvo({ ...r.item, email: troca.email }); setConvite({ estado: acesso, link: troca.convite ?? null }); return; }
      }
      onSalvo(r.item);
    }

    return (
      <>
        <Drawer
          aberto={aberto && !convite} onFechar={fechar}
          titulo={item ? `Editar ${item.nome}` : "Novo usuário"}
          rodape={<>
            <Button type="button" variant="secondary" onClick={fechar}>Cancelar</Button>
            <Button type="button" loading={salvando} onClick={salvar}><Check className="w-4 h-4" /> {item ? "Salvar" : "Criar e enviar convite"}</Button>
          </>}
        >
          <ErrosDoFormulario valor={erros}>
          <div className="space-y-4" ref={erros.ref}>
            <ResumoDeErros />
            <FormField label="Nome" required name="nome"><Input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Nome completo" /></FormField>
            <FormField label="E-mail (login)" required name="email" formato="email" hint={item ? emailEmOutroLugar ?? undefined : "Vai receber o convite para definir a própria senha."}
              dica={item && !emailEmOutroLugar ? "O novo e-mail recebe um link de confirmação. Até a pessoa confirmar, o login é o atual. A senha não muda." : undefined}>
              <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} disabled={!!emailEmOutroLugar} placeholder="nome@empresa.com.br" />
            </FormField>
            {item && pendente && (
              <div className="rounded-lg border border-atencao/30 bg-atencao-claro px-3 py-2.5 text-sm text-atencao-texto" role="status" data-email-a-confirmar>
                <p className="[overflow-wrap:anywhere]">Novo e-mail a confirmar: <strong>{pendente.email}</strong></p>
                <p className="text-xs mt-0.5">Link válido até {formatarData(pendente.expiraEm, "dd/MM 'às' HH:mm")}.</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button type="button" size="sm" variant="secondary" loading={mexendo === "reenviar"} disabled={!!mexendo} onClick={() => void reenviar()} data-reenviar-troca>Reenviar link</Button>
                  <Button type="button" size="sm" variant="secondary" loading={mexendo === "cancelar"} disabled={!!mexendo} onClick={() => void cancelarTroca()} data-cancelar-troca>Cancelar troca</Button>
                </div>
              </div>
            )}
            <FormField label="Perfil de acesso" name="perfilAcessoId" valor={perfilAcessoId} required={!item && perfis.length > 0}
              hint={item ? "Define o que a pessoa vê e faz. Sem perfil = sem acesso (só o início)." : "Define o que a pessoa vê e faz."}>
              {admin ? (
                <p className="inline-flex items-center gap-1 text-xs font-semibold bg-atrasado-claro text-atrasado px-2 py-1 rounded-full"><ShieldCheck className="w-3.5 h-3.5" /> Administrador: acesso total</p>
              ) : proprio ? (
                <p className="text-sm text-ink-muted">{item?.perfilAcesso?.nome ?? "Sem perfil"} · ninguém altera o próprio perfil de acesso</p>
              ) : (
                <SeletorCadastro entidade="perfis-acesso" itens={perfis} valor={perfilAcessoId} onChange={setPerfilAcessoId}
                  {...(item ? { vazio: "Sem perfil (sem acesso)" } : { placeholder: "Escolha o perfil" })} />
              )}
            </FormField>
            {perfilEscolhido && !admin && <PermissoesDoPerfil nome={perfilEscolhido.nome} permissoes={(perfilEscolhido.permissoes ?? {}) as Permissoes} />}
            {/* Grava na hora, como em Gerenciar perfil: é a mesma escolha */}
            {item && (
              <section className="pt-2" data-avisos-email-usuario>
                <h3 className="text-sm font-semibold text-ink">Avisos por e-mail</h3>
                <NotificacoesEmail endpoint={`/api/usuarios/${item.id}/notificacoes-email`} vazio="Este perfil de acesso não recebe avisos por e-mail." />
              </section>
            )}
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
