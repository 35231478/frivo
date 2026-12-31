"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Copy, MapPin, Send, UserPlus } from "lucide-react";
import { FormField } from "@/components/ui/form-field";
import { MSG_SEM_CONEXAO } from "@/lib/publico/ja-respondido";
import { Input } from "@/components/ui/input";
import { WhatsAppInput } from "@/components/ui/whatsapp-input";
import { StatusPill, type TomStatus } from "@/components/ui/status-pill";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { PortalSecao } from "@/components/portal/portal-ui";
import { whatsappLink } from "@/lib/utils";
import { PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";
import { CampoBusca, SelectFiltro } from "@/components/listagem/listagem-ui";
import { useLotes, VerMaisLote } from "@/components/ui/em-lotes";
import { LOCAIS_SEM_BUSCA } from "@/components/portal/seletor-de-local";
import { combinaPessoa, contemTexto, mensagemDoConvite } from "@/lib/portal/pessoas";
import { MSG_LIMITE_NO_PORTAL } from "@/lib/portal/limite-acessos";

type Situacao = "ATIVO" | "CONVITE" | "INATIVO" | "BLOQUEADO";
export interface PessoaTela {
  id: string;
  nome: string;
  email: string | null;
  whatsapp: string | null;
  situacao: Situacao;
  locais: { id: string; nome: string; padrao: boolean }[];
}
interface Local { id: string; nome: string }
/** Quem conta no limite e não é Usuário de local: o Administrador e os acessos que a empresa liberou */
export interface OutroAcessoTela { id: string; nome: string; administrador: boolean; situacao: "ATIVO" | "CONVITE" }
interface Convite { pessoa: PessoaTela; conviteEnviado: boolean; conviteErro: string | null; link: string | null; validadeConviteHoras: number }

/**
 * Os botões do formulário no celular: grudam logo acima da barra de baixo do portal (Início, Chamados, Mais), para
 * nunca ficarem escondidos atrás dela; no computador, no fim do formulário, como sempre.
 */
const GRUDA_ACIMA_DA_BARRA = "sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] z-10 py-3 border-t border-surface-linha md:static md:mx-0 md:px-0 md:py-0 md:border-0 md:bg-transparent";
const ACOES_DO_CONVITE = `flex justify-end gap-2 -mx-5 px-5 bg-white ${GRUDA_ACIMA_DA_BARRA}`;
/** "Trocar locais" fica dentro da lista (que corta o que passa da borda): ali o bloco rola até ficar acima da barra */
const ACIMA_DA_BARRA = "scroll-mb-[calc(5rem+env(safe-area-inset-bottom))] md:scroll-mb-0";

/** O que conta no limite: o mesmo critério da empresa na ficha do cliente (lib/portal/limite-acessos-server) */
const REGRA_DO_CONTADOR = "Contam os ativos e os convites enviados. Inativo e bloqueado não contam.";

const SITUACAO: Record<Situacao, { texto: string; tom: TomStatus }> = {
  ATIVO: { texto: "Ativo", tom: "ok" },
  CONVITE: { texto: "Convite enviado", tom: "atencao" },
  INATIVO: { texto: "Inativo", tom: "previsto" },
  // #607, item e: a empresa bloqueou; aqui não há ação (só a empresa desbloqueia). O bloqueado não ocupa vaga
  BLOQUEADO: { texto: "Bloqueado", tom: "atrasado" },
};

/**
 * Pessoas no portal (#607, item c): a lista dos Usuários de local do cliente e o convite. O Administrador convida
 * (nome, e-mail e os locais), reenvia o convite, inativa (a vaga volta) e troca os locais. O convite vai por e-mail;
 * o mesmo link pode seguir pelo WhatsApp.
 */
export function PessoasPortal({ inicial, outros = [], locais, limite, quemConvida, clienteNome }: {
  inicial: PessoaTela[]; outros?: OutroAcessoTela[]; locais: Local[]; limite: { limite: number; usados: number } | null; quemConvida: string; clienteNome: string;
}) {
  const [pessoas, setPessoas] = useState(inicial);
  const [uso, setUso] = useState(limite);
  const [convidando, setConvidando] = useState(false);
  const [convite, setConvite] = useState<Convite | null>(null);
  const [editando, setEditando] = useState<string | null>(null);
  const [inativando, setInativando] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [erroLinha, setErroLinha] = useState<{ id: string; erro: string } | null>(null);
  const cheio = !!uso && uso.usados >= uso.limite;
  // Rede de 40 unidades: achar quem saiu pelo nome, pelo e-mail ou pelo local, e ver só os convites que ninguém aceitou
  const [busca, setBusca] = useState("");
  const [situacao, setSituacao] = useState<Situacao | "">("");
  const comFiltro = pessoas.length > LOCAIS_SEM_BUSCA;
  const achadas = useMemo(() => pessoas.filter((p) => (!situacao || p.situacao === situacao) && combinaPessoa(p, busca)), [pessoas, situacao, busca]);
  const lotes = useLotes(achadas.length, `${situacao}|${busca.trim()}`);
  const situacoes = (Object.keys(SITUACAO) as Situacao[]).map((v) => ({ v, n: pessoas.filter((p) => p.situacao === v).length })).filter((x) => x.n > 0);

  function trocar(p: PessoaTela, vaga: -1 | 0 | 1 = 0) {
    setPessoas((ps) => (ps.some((x) => x.id === p.id) ? ps.map((x) => (x.id === p.id ? p : x)) : [...ps, p].sort((a, b) => a.nome.localeCompare(b.nome))));
    if (vaga && uso) setUso({ ...uso, usados: Math.max(0, uso.usados + vaga) });
  }

  async function acao(id: string, url: string, init: RequestInit, aoTerminar: (d: any) => void) {
    setOcupado(id); setErroLinha(null);
    try {
      const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json" } });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setErroLinha({ id, erro: d.erro ?? "Não foi possível concluir. Tente de novo." }); return; }
      aoTerminar(d);
    } catch { setErroLinha({ id, erro: MSG_SEM_CONEXAO }); } finally { setOcupado(null); }
  }

  const reenviar = (p: PessoaTela) => acao(p.id, `/api/portal/pessoas/${p.id}/convite`, { method: "POST" }, (d: Convite) => {
    trocar(d.pessoa, p.situacao === "INATIVO" ? 1 : 0);
    setConvite(d);
  });
  const inativar = (p: PessoaTela) => acao(p.id, `/api/portal/pessoas/${p.id}`, { method: "DELETE" }, (d: { pessoa: PessoaTela }) => {
    trocar(d.pessoa, -1);
    setInativando(null);
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        {uso ? (
          <p className="text-sm text-ink-muted" data-pessoas-uso>
            <span className="font-medium text-ink tabular-nums">{uso.usados} de {uso.limite}</span> acessos em uso
            <span className="block text-xs" data-pessoas-regra>{REGRA_DO_CONTADOR}</span>
          </p>
        ) : <span />}
        {!convidando && (
          <button type="button" className="btn-primary" onClick={() => { setConvidando(true); setConvite(null); }} disabled={cheio || !locais.length} data-convidar>
            <UserPlus className="w-4 h-4" aria-hidden /> Convidar pessoa
          </button>
        )}
      </div>
      {cheio && !convidando && (
        <p className="text-sm text-ink-muted" data-pessoas-cheio>
          {MSG_LIMITE_NO_PORTAL}
        </p>
      )}

      {convite && <AvisoDoConvite convite={convite} quemConvida={quemConvida} clienteNome={clienteNome} onFechar={() => setConvite(null)} />}

      {convidando && (
        <FormConvite
          locais={locais}
          onCancelar={() => setConvidando(false)}
          onConvidado={(d) => { trocar(d.pessoa, 1); setConvite(d); setConvidando(false); }}
        />
      )}

      <PortalSecao titulo="Usuários de local" apoio={pessoas.length || undefined} corpo="lista" data-pessoas-lista>
        {comFiltro && (
          <div className="flex flex-col sm:flex-row gap-2 p-3 border-b border-surface-linha" data-filtro-pessoas>
            <div className="flex-1 min-w-0" data-busca-pessoas><CampoBusca valor={busca} onChange={setBusca} placeholder="Pesquisar por nome, e-mail ou local" rotulo="Pesquisar pessoa" /></div>
            {situacoes.length > 1 && (
              <SelectFiltro valor={situacao} onChange={(v) => setSituacao(v as Situacao | "")} vazio="Todas as situações" rotulo="Situação"
                opcoes={situacoes.map((x) => ({ value: x.v, label: `${SITUACAO[x.v].texto} (${x.n})` }))} className="min-h-[44px] sm:min-h-[36px]" />
            )}
          </div>
        )}
        {pessoas.length > 0 && !achadas.length && <SemResultado busca={busca.trim()} onLimpar={() => { setBusca(""); setSituacao(""); }} />}
        {!pessoas.length ? (
          <PrimeiraVez compacto frase="Nenhum usuário de local." texto="Convide quem cuida de cada local: a pessoa entra e vê só o que é do local dela." />
        ) : achadas.slice(0, lotes.mostrados).map((p) => (
          <div key={p.id} className="border-b border-surface-linha last:border-0 px-5 py-3 space-y-2" data-pessoa={p.id}>
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div className="min-w-0">
                <p className="text-sm font-medium text-ink truncate">{p.nome}</p>
                <p className="text-xs text-ink-muted truncate">{p.email ?? "Sem e-mail"}</p>
                <p className="text-xs text-ink-muted mt-0.5 flex items-center gap-1" data-pessoa-locais>
                  <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden />
                  {p.locais.length ? p.locais.map((l) => l.nome).join(", ") : "Nenhum local"}
                </p>
              </div>
              <StatusPill tom={SITUACAO[p.situacao].tom} tamanho="sm" data-pessoa-situacao={p.situacao}>{SITUACAO[p.situacao].texto}</StatusPill>
            </div>
            {p.situacao === "BLOQUEADO" ? (
              <p className="text-xs text-ink-muted" data-pessoa-bloqueada>A empresa bloqueou este acesso. Só a empresa desbloqueia.</p>
            ) : (
            <div className="flex items-center gap-3 flex-wrap text-sm">
              {p.situacao !== "ATIVO" && (
                <button type="button" className="inline-flex min-h-[44px] items-center sm:min-h-0 text-acento font-medium hover:underline disabled:opacity-50" disabled={ocupado === p.id || (p.situacao === "INATIVO" && cheio)} onClick={() => reenviar(p)} data-reenviar>
                  {p.situacao === "INATIVO" ? "Reativar com convite" : "Reenviar convite"}
                </button>
              )}
              <button type="button" className="inline-flex min-h-[44px] items-center sm:min-h-0 text-acento font-medium hover:underline disabled:opacity-50" onClick={() => setEditando(editando === p.id ? null : p.id)} data-trocar-locais>Trocar locais</button>
              {p.situacao !== "INATIVO" && (
                <button type="button" className="inline-flex min-h-[44px] items-center sm:min-h-0 text-ink-muted hover:text-atrasado-texto" onClick={() => setInativando(p.id)} data-inativar>Inativar</button>
              )}
            </div>
            )}
            {inativando === p.id && (
              <div className="rounded-lg border border-surface-border bg-surface-page p-3 text-sm space-y-2" data-confirmar-inativar>
                <p className="text-ink">Inativar {p.nome}? A pessoa deixa de entrar no portal e a vaga volta. Dá para reativar depois.</p>
                <div className="flex gap-2">
                  <button type="button" className="btn-primary" disabled={ocupado === p.id} onClick={() => inativar(p)} data-confirmar>Inativar</button>
                  <button type="button" className="btn-secondary" onClick={() => setInativando(null)}>Cancelar</button>
                </div>
              </div>
            )}
            {editando === p.id && (
              <EditarLocais
                pessoa={p} locais={locais}
                onCancelar={() => setEditando(null)}
                onSalvo={(np) => { trocar(np); setEditando(null); }}
              />
            )}
            {erroLinha?.id === p.id && <p className="text-sm text-atrasado-texto" role="alert" data-erro-pessoa>{erroLinha.erro}</p>}
          </div>
        ))}
        <VerMaisLote {...lotes} className="px-5 py-3" />
      </PortalSecao>

      {outros.length > 0 && (
        <PortalSecao titulo="Outros acessos" apoio={outros.length} corpo="lista" data-pessoas-outros>
          {outros.map((o) => (
            <div key={o.id} className="border-b border-surface-linha last:border-0 px-5 py-3 flex items-start justify-between gap-3" data-outro-acesso={o.id}>
              <div className="min-w-0">
                <p className="text-sm font-medium text-ink truncate">{o.nome}</p>
                <p className="text-xs text-ink-muted">{o.administrador ? "Administrador, todos os locais" : "Liberado pela empresa, todos os locais"}</p>
              </div>
              <StatusPill tom={SITUACAO[o.situacao].tom} tamanho="sm" data-outro-situacao={o.situacao}>{SITUACAO[o.situacao].texto}</StatusPill>
            </div>
          ))}
        </PortalSecao>
      )}
    </div>
  );
}

/** Os locais: com um só, ele já vem marcado; com mais de um marcado, o padrão do chamado */
function EscolhaDeLocais({ locais, marcados, padrao, onMarcados, onPadrao }: {
  locais: Local[]; marcados: string[]; padrao: string; onMarcados: (v: string[]) => void; onPadrao: (v: string) => void;
}) {
  const [busca, setBusca] = useState("");
  const muitos = locais.length > LOCAIS_SEM_BUSCA;
  const visiveis = muitos ? locais.filter((l) => contemTexto(l.nome, busca)) : locais;
  const escolhidos = locais.filter((l) => marcados.includes(l.id));
  return (
    <div className="space-y-3">
      <fieldset className="space-y-1.5" data-escolha-locais>
        <legend className="text-sm font-medium text-ink mb-1">Locais</legend>
        {muitos && (
          <div className="space-y-1.5" data-busca-locais>
            <Input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Pesquisar local" aria-label="Pesquisar local" autoComplete="off"
              onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} />
            {/* O que já foi marcado fica à vista mesmo quando a busca esconde a linha */}
            <p className="text-xs text-ink-muted" role="status" data-locais-marcados>{escolhidos.length ? escolhidos.map((l) => l.nome).join(", ") : "Nenhum local marcado"}</p>
          </div>
        )}
        <div className={muitos ? "max-h-64 overflow-y-auto rounded-lg border border-surface-border divide-y divide-surface-linha" : "space-y-1.5"} data-lista-locais={muitos ? "com-busca" : "inteira"}>
        {!visiveis.length && <p className="px-3 py-3 text-sm text-ink-muted">Nenhum local com esse nome.</p>}
        {visiveis.map((l) => (
          <label key={l.id} className={muitos ? "flex min-h-[44px] items-center gap-2 px-3 text-sm text-ink sm:min-h-[36px]" : "flex items-center gap-2 text-sm text-ink"}>
            <input
              type="checkbox" checked={marcados.includes(l.id)} data-local={l.id}
              onChange={(e) => onMarcados(e.target.checked ? [...marcados, l.id] : marcados.filter((x) => x !== l.id))}
            />
            {l.nome}
          </label>
        ))}
        </div>
      </fieldset>
      {marcados.length > 1 && (
        <label className="block text-sm text-ink">
          <span className="font-medium">Local que já vem marcado no chamado</span>
          <select className="mt-1 w-full border border-surface-border rounded-lg px-3 py-2 text-sm bg-white" value={marcados.includes(padrao) ? padrao : marcados[0]} onChange={(e) => onPadrao(e.target.value)} data-local-padrao>
            {locais.filter((l) => marcados.includes(l.id)).map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}
          </select>
        </label>
      )}
    </div>
  );
}

function FormConvite({ locais, onCancelar, onConvidado }: { locais: Local[]; onCancelar: () => void; onConvidado: (d: Convite) => void }) {
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [marcados, setMarcados] = useState<string[]>(locais.length === 1 ? [locais[0].id] : []);
  const [padrao, setPadrao] = useState("");
  const [enviando, setEnviando] = useState(false);
  const erros = useErrosDoFormulario();

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    const faltando: Record<string, string> = {};
    if (nome.trim().length < 2) faltando.nome = "Informe o nome.";
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) faltando.email = "Informe um e-mail válido.";
    if (!marcados.length) faltando.locais = "Escolha ao menos um local.";
    if (!erros.validar(faltando)) return;
    setEnviando(true);
    try {
      const res = await fetch("/api/portal/pessoas", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nome: nome.trim(), email: email.trim(), whatsapp: whatsapp || null, locais: marcados, localPadrao: padrao || null }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { erros.erroDaApi(d, "Não foi possível enviar o convite. Tente de novo."); return; }
      onConvidado(d);
    } catch { erros.definirGeral(MSG_SEM_CONEXAO); erros.focar(); } finally { setEnviando(false); }
  }

  return (
    <ErrosDoFormulario valor={erros}>
      <form ref={erros.ref} onSubmit={enviar} noValidate className="bg-white rounded-card border border-surface-border shadow-card p-5 space-y-4" data-form-convite>
        <h2 className="text-sm font-semibold text-ink">Convidar pessoa</h2>
        <ResumoDeErros className="py-2 px-3" />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <FormField label="Nome" name="nome" required>
            <Input value={nome} onChange={(e) => setNome(e.target.value)} maxLength={120} autoComplete="off" data-convite-nome />
          </FormField>
          <FormField label="E-mail" name="email" required hint="O convite vai para este e-mail, que também é o login.">
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={160} autoComplete="off" data-convite-email />
          </FormField>
          <FormField label="WhatsApp" name="whatsapp">
            <WhatsAppInput value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} maxLength={30} data-convite-whatsapp />
          </FormField>
        </div>
        <FormField label="Locais" name="locais" rotuloOculto>
          {/* Marcado o local, o aviso "Escolha ao menos um local." sai do campo e do resumo */}
          <EscolhaDeLocais locais={locais} marcados={marcados} padrao={padrao} onMarcados={(v) => { setMarcados(v); if (v.length) erros.limpar("locais"); }} onPadrao={setPadrao} />
        </FormField>
        <div className={ACOES_DO_CONVITE} data-acoes-convite>
          <button type="button" className="btn-secondary" onClick={onCancelar}>Cancelar</button>
          <button type="submit" className="btn-primary" disabled={enviando} data-enviar-convite>
            <Send className="w-4 h-4" aria-hidden /> {enviando ? "Enviando…" : "Enviar convite"}
          </button>
        </div>
      </form>
    </ErrosDoFormulario>
  );
}

function EditarLocais({ pessoa, locais, onCancelar, onSalvo }: { pessoa: PessoaTela; locais: Local[]; onCancelar: () => void; onSalvo: (p: PessoaTela) => void }) {
  const [marcados, setMarcados] = useState(pessoa.locais.map((l) => l.id).filter((id) => locais.some((l) => l.id === id)));
  const [padrao, setPadrao] = useState(pessoa.locais.find((l) => l.padrao)?.id ?? "");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function salvar() {
    if (!marcados.length) { setErro("Escolha ao menos um local."); return; }
    setSalvando(true); setErro(null);
    try {
      const res = await fetch(`/api/portal/pessoas/${pessoa.id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ locais: marcados, localPadrao: padrao || null }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setErro(d.erro ?? "Não foi possível salvar. Tente de novo."); return; }
      onSalvo(d.pessoa);
    } catch { setErro(MSG_SEM_CONEXAO); } finally { setSalvando(false); }
  }

  // Ao abrir, o bloco inteiro (com os botões) fica à vista, acima da barra de baixo no celular
  const bloco = useRef<HTMLDivElement>(null);
  useEffect(() => { bloco.current?.scrollIntoView({ block: "nearest" }); }, []);

  return (
    <div ref={bloco} className={`rounded-lg border border-surface-border bg-surface-page p-3 space-y-3 ${ACIMA_DA_BARRA}`} data-editar-locais>
      <EscolhaDeLocais locais={locais} marcados={marcados} padrao={padrao} onMarcados={(v) => { setMarcados(v); if (v.length) setErro(null); }} onPadrao={setPadrao} />
      {erro && <p className="text-sm text-atrasado-texto" role="alert">{erro}</p>}
      <div className="flex gap-2" data-acoes-locais>
        <button type="button" className="btn-primary" disabled={salvando} onClick={salvar} data-salvar-locais>{salvando ? "Salvando…" : "Salvar locais"}</button>
        <button type="button" className="btn-secondary" onClick={onCancelar}>Cancelar</button>
      </div>
    </div>
  );
}

/** Depois do convite: se o e-mail saiu e o link para mandar também pelo WhatsApp (o mesmo link do e-mail) */
function AvisoDoConvite({ convite, quemConvida, clienteNome, onFechar }: { convite: Convite; quemConvida: string; clienteNome: string; onFechar: () => void }) {
  const [copiado, setCopiado] = useState(false);
  const { pessoa, link } = convite;
  const mensagem = link ? mensagemDoConvite({ nome: pessoa.nome, quemConvidou: quemConvida, clienteNome, link, validadeHoras: convite.validadeConviteHoras }) : null;
  const validade = `vale ${convite.validadeConviteHoras} h`;
  const apoio = convite.conviteEnviado ? `O link ${validade}. Também pode ir pelo WhatsApp.` : `${convite.conviteErro ?? "E-mail não enviado. Tente de novo."} Mande o link pelo WhatsApp (${validade}).`;
  const zap = mensagem ? (pessoa.whatsapp ? whatsappLink(pessoa.whatsapp, mensagem) : `https://wa.me/?text=${encodeURIComponent(mensagem)}`) : null;
  return (
    <div className="bg-white rounded-card border border-surface-border shadow-card p-5 space-y-3" role="status" data-aviso-convite={convite.conviteEnviado ? "enviado" : "nao-enviado"}>
      <p className="text-sm font-semibold text-ink">
        {convite.conviteEnviado ? `Convite enviado para ${pessoa.email}` : `O convite de ${pessoa.nome} não saiu por e-mail`}
      </p>
      <p className="text-sm text-ink-muted">{apoio}</p>
      <div className="flex items-center gap-2 flex-wrap">
        {zap && <a href={zap} target="_blank" rel="noopener noreferrer" className="btn-secondary" data-convite-whatsapp-link>Mandar pelo WhatsApp</a>}
        {link && (
          <button type="button" className="btn-secondary" data-copiar-link
            onClick={() => { void navigator.clipboard?.writeText(link).then(() => setCopiado(true), () => setCopiado(false)); }}>
            <Copy className="w-4 h-4" aria-hidden /> {copiado ? "Link copiado" : "Copiar link"}
          </button>
        )}
        <button type="button" className="inline-flex min-h-[44px] items-center px-2 text-sm text-ink-muted hover:text-ink sm:min-h-0" onClick={onFechar}>Fechar</button>
      </div>
    </div>
  );
}
