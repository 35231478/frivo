import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, ChevronRight } from "lucide-react";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { pode, type Permissoes } from "@/lib/permissoes";
import { formatarData } from "@/lib/utils";
import { emModoTecnico } from "@/lib/tecnico/modo";
import { lerPaginacao, paginaValida } from "@/lib/listagem";
import { ListaUrl, PaginacaoUrl } from "@/components/listagem/lista-url";
import { listarContagens, pessoasQueContam } from "@/lib/estoque/contagem-server";
import { ROTULO_SITUACAO_CONTAGEM, type SituacaoContagem } from "@/lib/estoque/contagem";
import { StatusPill, type TomStatus } from "@/components/ui/status-pill";
import { NovaContagem } from "@/components/estoque/contagem/nova-contagem";
import { CabecalhoLista } from "@/components/listagem/cabecalho-lista";
import { Dica } from "@/components/ui/dica";
import { CancelarContagem, ExcluirContagem, TrocarQuemConta } from "@/components/estoque/contagem/acoes-contagem";
import { prisma } from "@/lib/prisma";
import { PrimeiraVez } from "@/components/ui/sem-dado";

export const metadata: Metadata = { title: "Contagens de estoque" };
export const dynamic = "force-dynamic";

const TOM: Record<SituacaoContagem, TomStatus> = { ABERTA: "atencao", CONFERENCIA: "acento", APROVADA: "ok", CANCELADA: "previsto" };

/**
 * Estoque › Contagens (ESTOQUE-CONTAGEM): quem aprova vê todas e abre a "Nova contagem"; quem conta vê só as dele e
 * entra para contar. Rota de quem tem "Estoque › Contar" ou "Aprovar contagem" (sem exigir Visualizar: o middleware
 * deixa passar e a página confere). Também abre no app do técnico (lib/tecnico/modo › LIBERADAS).
 */
export default async function ContagensPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const u = (await exigirModuloNaPagina("estoque"))!.user!;
  const ator = { empresaId: u.empresaId, usuarioId: u.id, role: u.role, permissoes: u.permissoes as Permissoes };
  const gestor = pode(u.permissoes, "estoque", "aprovarContagem", u.role);
  if (!gestor && !pode(u.permissoes, "estoque", "contar", u.role)) redirect("/sem-permissao");
  const { pagina: pedida, porPagina } = lerPaginacao(await searchParams);
  const todas = await listarContagens(ator);
  const pagina = paginaValida(pedida, porPagina, todas.length);
  const contagens = todas.slice((pagina - 1) * porPagina, pagina * porPagina);
  const [pessoas, veiculos, categorias] = gestor ? await Promise.all([
    pessoasQueContam(u.empresaId),
    prisma.veiculo.findMany({ where: { empresaId: u.empresaId, status: { not: "INATIVO" } }, orderBy: { placa: "asc" }, select: { id: true, placa: true, modelo: true } }),
    prisma.categoriaProduto.findMany({ where: { empresaId: u.empresaId, ativo: true }, orderBy: { nome: "asc" }, select: { id: true, nome: true } }),
  ]) : [[], [], []];
  const voltar = emModoTecnico(u) ? "/tecnico?ver=perfil" : pode(u.permissoes, "estoque", "visualizar", u.role) ? "/estoque" : null;
  // Quem conta vai direto para a tela de contar; o gestor, para a conferência (a dele, se for quem conta e está aberta)
  const destino = (c: (typeof contagens)[number]) => (c.minha && c.situacao === "ABERTA" ? `/estoque/contagens/${c.id}/contar` : gestor ? `/estoque/contagens/${c.id}` : null);

  return (
    <div className="space-y-3" data-contagens>
      {voltar && <Link href={voltar} className="inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink"><ArrowLeft className="w-4 h-4" /> Voltar</Link>}
      <CabecalhoLista
        titulo="Contagens" total={todas.length}
        ajuda={<Dica rotulo="Contagens" lado="direita" texto={gestor ? "Todas as contagens de estoque. Quem conta vê só as dele e entra por aqui para contar." : "As contagens a fazer."} />}
        novo={gestor ? <NovaContagem pessoas={pessoas} veiculos={veiculos.map((v) => ({ id: v.id, nome: `${v.placa} · ${v.modelo}` }))} categorias={categorias} /> : null}
      />

      {contagens.length === 0 ? (
        <div className="card"><PrimeiraVez frase={gestor ? "Nenhuma contagem feita." : "Nenhuma contagem a fazer."} acao={gestor && <NovaContagem pessoas={pessoas} veiculos={veiculos.map((v) => ({ id: v.id, nome: `${v.placa} · ${v.modelo}` }))} categorias={categorias} />} /></div>
      ) : (
        <ul className="card divide-y divide-surface-border overflow-hidden">
          {contagens.map((c) => {
            const href = destino(c);
            const corpo = (
              <>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-ink">{c.numero}</span>
                    <StatusPill tom={TOM[c.situacao]} tamanho="sm" data-situacao={c.situacao}>{c.recontar ? `Recontar ${c.recontar}` : ROTULO_SITUACAO_CONTAGEM[c.situacao]}</StatusPill>
                  </div>
                  <p className="text-sm text-ink truncate">{c.local}{c.categoria ? ` · ${c.categoria}` : ""}</p>
                  <p className="text-xs text-ink-muted">{c.planilha ? `Planilha de ${c.responsavel}` : c.responsavel} · {c.contados}/{c.itens} contados · {formatarData(c.criadoEm)}</p>
                </div>
                {href && <ChevronRight className="w-5 h-5 text-ink-subtle shrink-0" />}
              </>
            );
            return (
              <li key={c.id} data-contagem={c.id}>
                {href ? <Link href={href} className="flex items-center gap-3 px-4 py-3 hover:bg-surface-alt touch-target">{corpo}</Link> : <div className="flex items-center gap-3 px-4 py-3">{corpo}</div>}
                {/* Anotações 01/12 (F): quem aprova cancela (com motivo) a aberta/em conferência; a sem nada contado também se exclui */}
                {gestor && (c.situacao === "ABERTA" || c.situacao === "CONFERENCIA") && (
                  <div className="flex flex-wrap justify-end gap-2 px-4 pb-3 -mt-1" data-acoes-contagem>
                    {c.contados === 0 && <ExcluirContagem id={c.id} numero={c.numero} />}
                    {c.situacao === "ABERTA" && <TrocarQuemConta id={c.id} numero={c.numero} responsavelId={c.responsavelId} pessoas={pessoas} compacto />}
                    <CancelarContagem id={c.id} numero={c.numero} compacto />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {todas.length > contagens.length && <ListaUrl chave="contagens" paramBusca="q" qAtual=""><PaginacaoUrl total={todas.length} pagina={pagina} porPagina={porPagina} rotulo="contagens" /></ListaUrl>}
    </div>
  );
}
