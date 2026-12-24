"use client";

import { useEffect, useState } from "react";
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
import { marcadas, planoDoPerfil } from "@/lib/perfis/perfil-da-pessoa";
import { perfilSomenteLeitura, type Permissoes } from "@/lib/permissoes";
import { SeletorCadastro, useCadastro } from "@/components/cadastros/seletor-cadastro";
import { ErroAoCarregar } from "@/components/ui/sem-dado";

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
              dicaEmail="O e-mail é o login: não muda depois de criado." />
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
    // As permissões mudadas aqui, ainda não gravadas (null = as do perfil)
    const [ajuste, setAjuste] = useState<Permissoes | null>(null);
    // O perfil criado por um salvar que parou depois dele (ex.: e-mail em uso): a nova tentativa usa o mesmo
    const [criado, setCriado] = useState<string | null>(null);
    const [salvando, setSalvando] = useState(false);
    const [convite, setConvite] = useState<{ estado: EstadoAcesso; link: LinkNaMemoria | null } | null>(null);
    const [salvo, setSalvo] = useState<any>(null);

    useEffect(() => {
      if (!aberto) return;
      erros.limparTudo(); setNome(item?.nome ?? ""); setEmail(item?.email ?? ""); setPerfilAcessoId(item?.perfilAcessoId ?? ""); setAjuste(null); setCriado(null);
    }, [aberto, item]);

    const proprio = item?.id === usuarioAtualId;
    const admin = item?.role === "ADMIN";
    const perfilEscolhido = perfis.find((p) => p.id === perfilAcessoId);
    const doPerfil = (perfilEscolhido?.permissoes ?? {}) as Permissoes;
    const mudou = !!ajuste && marcadas(ajuste) !== marcadas(doPerfil);
    // O próprio perfil não se altera, e o somente leitura (Contador) não ganha nada além do modelo dele
    const editaPermissoes = !!perfilEscolhido && !admin && !proprio && !perfilSomenteLeitura(String(perfilEscolhido.tipo ?? ""));
    const plano = perfilEscolhido && mudou ? planoDoPerfil(perfilEscolhido as any, nome, item?.perfilAcessoId === perfilAcessoId) : null;

    async function salvar() {
      const faltando: Record<string, string> = {};
      if (!nome.trim()) faltando.nome = "Informe o nome.";
      if (!item && !email.trim()) faltando.email = "Informe o e-mail (é o login).";
      // Usuário novo sem perfil entraria sem ver nada: o perfil é escolhido já no convite (depois dá para tirar)
      if (!item && perfis.length && !perfilAcessoId) faltando.perfilAcessoId = "Escolha o perfil de acesso.";
      if (!erros.validar(faltando)) return;
      setSalvando(true);
      let perfilFinal = perfilAcessoId;
      if (plano && ajuste) {
        const p = await salvarCadastro("perfis-acesso", criado ?? plano.id, criado || plano.id ? { permissoes: ajuste } : { ...plano.novo, permissoes: ajuste });
        if (!p.ok) { setSalvando(false); erros.erroDaApi({ ...p, campos: { perfilAcessoId: p.erro } } as any); return; }
        perfilFinal = p.item.id;
        if (!plano.id) setCriado(p.item.id);
      }
      const corpo: Record<string, unknown> = item
        ? { nome, ...(!proprio && !admin && { perfilAcessoId: perfilFinal || null }) }
        : { nome, email, perfilAcessoId: perfilFinal || null };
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
            <FormField label="Perfil de acesso" name="perfilAcessoId" valor={perfilAcessoId} required={!item && perfis.length > 0}
              hint={item ? "Define o que a pessoa vê e faz. Sem perfil = sem acesso (só o início)." : "Define o que a pessoa vê e faz."}>
              {admin ? (
                <p className="inline-flex items-center gap-1 text-xs font-semibold bg-atrasado-claro text-atrasado px-2 py-1 rounded-full"><ShieldCheck className="w-3.5 h-3.5" /> Administrador: acesso total</p>
              ) : proprio ? (
                <p className="text-sm text-ink-muted">{item?.perfilAcesso?.nome ?? "Sem perfil"} · ninguém altera o próprio perfil de acesso</p>
              ) : (
                <SeletorCadastro entidade="perfis-acesso" itens={perfis} valor={perfilAcessoId} onChange={(v: string) => { setPerfilAcessoId(v); setAjuste(null); setCriado(null); }}
                  {...(item ? { vazio: "Sem perfil (sem acesso)" } : { placeholder: "Escolha o perfil" })} />
              )}
            </FormField>
            {perfilEscolhido && !admin && <PermissoesDoPerfil nome={perfilEscolhido.nome} permissoes={ajuste ?? doPerfil}
              onMudar={editaPermissoes ? setAjuste : undefined} aviso={plano?.aviso} />}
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
