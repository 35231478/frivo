import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { pode } from "@/lib/permissoes";
import { listarLotes, type LoteDaLista } from "@/lib/documentos/lote-server";
import { textoDoLote } from "@/lib/documentos/lote";
import { ConteudoUrl, ListaUrl, PaginacaoUrl, TabelaProUrl } from "@/components/listagem/lista-url";
import { AcaoVazio } from "@/components/listagem/acao-vazio";
import { PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";
import { StatusPill } from "@/components/ui/status-pill";
import { TopoLotes } from "@/components/documentos-em-lote/topo-lotes";
import { PLANILHA } from "@/lib/planilha";
import { cn, formatarDataHora } from "@/lib/utils";

export const metadata: Metadata = { title: "Documentos em lote" };

const AJUDA = "Envia um modelo de documento, como um aditivo, para vários colaboradores já contratados. Cada um assina o próprio documento pelo link ou pelo app.";
const POR_PAGINA = 25;
const tom = (l: LoteDaLista) => (!l.total ? "previsto" : l.assinados === l.total ? "ok" : "atencao") as "previsto" | "ok" | "atencao";

/** DOCUMENTOS EM LOTE (Equipes): os envios de um documento para vários colaboradores e quantos faltam assinar em cada um. */
export default async function DocumentosEmLotePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const { user } = await exigirModuloNaPagina("documentos"); // Loja de Módulos: desligado, redireciona e explica
  if (!pode(user.permissoes, "documentos", "criar", user.role)) redirect("/sem-permissao");
  const busca = (sp.q ?? "").trim(), pagina = Math.max(1, Number(sp.pagina) || 1);
  const { lotes, total } = await listarLotes(user.empresaId, { busca, pagina, porPagina: POR_PAGINA });

  const colunas = [
    { id: "documento", titulo: "Documento", obrigatoria: true, classe: "truncate" },
    { id: "situacao", titulo: "Assinaturas", largura: 200 },
    { id: "quando", titulo: "Enviado em", largura: 170 },
    { id: "por", titulo: "Por", largura: 180, classe: "truncate" },
  ];
  const linhas = lotes.map((l) => ({
    id: l.id, href: `/documentos-em-lote/${l.id}`, atributos: { "data-lote": l.id },
    celulas: {
      documento: <Link prefetch={false} href={`/documentos-em-lote/${l.id}`} className={cn(PLANILHA.nome, "truncate hover:text-primary-600")}>{l.titulo}</Link>,
      situacao: <StatusPill tom={tom(l)}>{textoDoLote(l)}</StatusPill>,
      quando: <span className={cn(PLANILHA.data, PLANILHA.apagado)}>{formatarDataHora(l.criadoEm)}</span>,
      por: <span className={cn(PLANILHA.apagado, "truncate")}>{l.criadoPor ?? "—"}</span>,
    },
    titulos: { documento: l.titulo, por: l.criadoPor ?? "" },
  }));
  const cartoes = (
    <ul className="divide-y divide-surface-linha" data-cartoes-lotes>
      {lotes.map((l) => (
        <li key={l.id}>
          <Link prefetch={false} href={`/documentos-em-lote/${l.id}`} className="block py-3 space-y-1" data-cartao-lote={l.id}>
            <span className="block font-semibold text-ink truncate">{l.titulo}</span>
            <StatusPill tom={tom(l)}>{textoDoLote(l)}</StatusPill>
            <span className="block text-xs text-ink-muted">{formatarDataHora(l.criadoEm)}{l.criadoPor ? ` · ${l.criadoPor}` : ""}</span>
          </Link>
        </li>
      ))}
    </ul>
  );

  return (
    <div className="space-y-4">
      <ListaUrl chave="documentos-em-lote" paramBusca="q" qAtual={busca}>
        <TopoLotes total={total} ajuda={AJUDA} />
        <ConteudoUrl>
          {!lotes.length ? (
            <div className="bg-white rounded-card shadow-card border border-surface-border">
              {busca ? <SemResultado busca={busca} /> : <PrimeiraVez frase="Nenhum envio feito." acao={<AcaoVazio rotulo="Novo envio" href="/documentos-em-lote/novo" />} />}
            </div>
          ) : <TabelaProUrl tela="documentos-em-lote" colunas={colunas} linhas={linhas} cartoes={cartoes} padrao="quando" dirPadrao="desc" atributos={{ "data-tabela-lotes": true }} />}
        </ConteudoUrl>
        <PaginacaoUrl total={total} pagina={pagina} porPagina={POR_PAGINA} rotulo="envios" />
      </ListaUrl>
    </div>
  );
}
