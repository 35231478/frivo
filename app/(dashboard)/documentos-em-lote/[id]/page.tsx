import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { pode } from "@/lib/permissoes";
import { emailConfigAtiva } from "@/lib/email";
import { detalheDoLote, type DocumentoDoLote } from "@/lib/documentos/lote-server";
import { ROTULO_NO_LOTE, SITUACOES_NO_LOTE, textoDoLote, type SituacaoNoLote } from "@/lib/documentos/lote";
import { ConteudoUrl, FiltroSelectUrl, ListaUrl, TabelaProUrl } from "@/components/listagem/lista-url";
import { SemResultado } from "@/components/ui/sem-dado";
import { StatusPill, type TomStatus } from "@/components/ui/status-pill";
import { TopoDoLote } from "@/components/documentos-em-lote/topo-lotes";
import { AcoesDoDocumento, EmailAQuemFalta } from "@/components/documentos-em-lote/acoes-do-lote";
import { PLANILHA } from "@/lib/planilha";
import { cn, formatarData, formatarDataHora } from "@/lib/utils";

export const metadata: Metadata = { title: "Documentos em lote" };

const TOM: Record<SituacaoNoLote, TomStatus> = { FALTA: "atencao", ASSINADO: "ok", CANCELADO: "previsto" };
const semAcento = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const link = (d: DocumentoDoLote) => (d.situacao !== "FALTA" ? "—" : !d.linkExpiraEm ? "Link desativado" : `${d.linkVale ? "Até" : "Vencido em"} ${formatarData(d.linkExpiraEm)}`);
const email = (d: DocumentoDoLote) => d.emailErro ?? (d.emailEm ? `Enviado em ${formatarDataHora(d.emailEm)}` : d.temEmail ? "Não enviado" : "Sem e-mail no cadastro");

/** UM ENVIO EM LOTE: quem assinou e quem falta, com o link e o e-mail de cada um. */
export default async function LotePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const [{ id }, sp, { user }] = await Promise.all([params, searchParams, exigirModuloNaPagina("documentos")]);
  if (!pode(user.permissoes, "documentos", "criar", user.role)) redirect("/sem-permissao");
  const [lote, emailAtivo] = await Promise.all([detalheDoLote(id, user.empresaId), emailConfigAtiva(user.empresaId)]);
  if (!lote) notFound();
  const abreFicha = pode(user.permissoes, "equipes", "visualizar", user.role) && pode(user.permissoes, "equipes", "gerenciar", user.role);

  const busca = (sp.q ?? "").trim(), situacao = SITUACOES_NO_LOTE.find((s) => s === sp.situacao);
  const docs = lote.documentos.filter((d) => (!situacao || d.situacao === situacao) && semAcento(d.nome).includes(semAcento(busca)));
  const faltam = lote.documentos.filter((d) => d.situacao === "FALTA"), comEmail = faltam.filter((d) => d.temEmail);
  const opcoes = SITUACOES_NO_LOTE.map((s) => ({ value: s, label: ROTULO_NO_LOTE[s] }));
  const nome = (d: DocumentoDoLote, classe: string) => abreFicha ? <Link prefetch={false} href={`/colaboradores/${d.colaboradorId}/editar?aba=documentos`} className={cn(classe, "hover:text-primary-600")}>{d.nome}</Link> : <span className={classe}>{d.nome}</span>;

  const colunas = [
    { id: "colaborador", titulo: "Colaborador", obrigatoria: true, classe: "truncate" },
    { id: "cargo", titulo: "Cargo", largura: 180, classe: "truncate" },
    { id: "situacao", titulo: "Situação", largura: 130 },
    { id: "quando", titulo: "Assinado em", largura: 150 },
    { id: "link", titulo: "Link", largura: 170 },
    { id: "email", titulo: "E-mail", largura: 210, classe: "truncate" },
    { id: "acoes", titulo: "Ações", largura: 56, fixa: true, semTitulo: true, alinhar: "direita" as const },
  ];
  const linhas = docs.map((d) => ({
    id: d.id, atributos: { "data-documento": d.id, "data-situacao": d.situacao },
    celulas: {
      colaborador: nome(d, cn(PLANILHA.nome, "truncate")),
      cargo: <span className="truncate">{d.cargo ?? "—"}</span>,
      situacao: <StatusPill tom={TOM[d.situacao]}>{ROTULO_NO_LOTE[d.situacao]}</StatusPill>,
      quando: <span className={cn(PLANILHA.data, PLANILHA.apagado)}>{d.situacao === "ASSINADO" && d.em ? formatarDataHora(d.em) : "—"}</span>,
      link: <span className={d.situacao === "FALTA" && !d.linkVale ? "text-atrasado-texto" : PLANILHA.apagado} data-link-do-lote>{link(d)}</span>,
      email: <span className={d.emailErro ? "text-atrasado-texto" : PLANILHA.apagado}>{email(d)}</span>,
      acoes: <AcoesDoDocumento loteId={lote.id} documento={d} emailAtivo={emailAtivo} />,
    },
    titulos: { colaborador: d.nome, email: email(d) },
  }));
  const cartoes = (
    <ul className="divide-y divide-surface-linha" data-cartoes-do-lote>
      {docs.map((d) => (
        <li key={d.id} className="py-3 flex items-start justify-between gap-3" data-cartao-documento={d.id}>
          <div className="min-w-0 space-y-1">
            {nome(d, "font-semibold text-ink block truncate")}
            <p className="text-xs text-ink-muted truncate">{d.cargo ?? "Sem cargo"}</p>
            <StatusPill tom={TOM[d.situacao]}>{ROTULO_NO_LOTE[d.situacao]}</StatusPill>
            {d.situacao === "ASSINADO" && d.em && <p className="text-xs text-ink-muted">{formatarDataHora(d.em)}</p>}
            {d.situacao === "FALTA" && <p className="text-xs text-ink-muted"><span className={d.linkVale ? "" : "text-atrasado-texto"}>Link: {link(d)}</span> · <span className={d.emailErro ? "text-atrasado-texto" : ""}>E-mail: {email(d)}</span></p>}
          </div>
          <AcoesDoDocumento loteId={lote.id} documento={d} emailAtivo={emailAtivo} />
        </li>
      ))}
    </ul>
  );

  return (
    <div className="space-y-4">
      <ListaUrl chave="documentos-do-lote" paramBusca="q" qAtual={busca}>
        <TopoDoLote
          titulo={lote.titulo} total={docs.length} situacoes={opcoes}
          campoSituacao={<FiltroSelectUrl param="situacao" vazio="Todas as situações" rotulo="Situação" className="w-full" opcoes={opcoes} />}
          acao={emailAtivo && comEmail.length > 0 ? <EmailAQuemFalta loteId={lote.id} ids={comEmail.map((d) => d.id)} semEmail={faltam.length - comEmail.length} /> : null}
        />
        <div className="flex flex-wrap items-center gap-2 text-sm text-ink-muted" data-resumo-do-lote>
          <StatusPill tom={!lote.total ? "previsto" : faltam.length ? "atencao" : "ok"}>{textoDoLote(lote)}</StatusPill>
          <span>Enviado em {formatarDataHora(lote.criadoEm)}{lote.criadoPor ? ` por ${lote.criadoPor}` : ""}</span>
        </div>
        <ConteudoUrl>
          {!docs.length ? <div className="bg-white rounded-card shadow-card border border-surface-border"><SemResultado busca={busca} /></div>
            : <TabelaProUrl tela="documentos-do-lote" colunas={colunas} linhas={linhas} cartoes={cartoes} atributos={{ "data-tabela-do-lote": true }} />}
        </ConteudoUrl>
      </ListaUrl>
    </div>
  );
}
