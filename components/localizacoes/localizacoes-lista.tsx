"use client";

import { useState } from "react";
import { formatarDocumento } from "@/lib/documento";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { FileSpreadsheet, Pencil, QrCode, Merge } from "lucide-react";
import { cn, formatarData, formatarTelefone } from "@/lib/utils";
import { PLANILHA } from "@/lib/planilha";
import type { FiltroDef } from "@/components/listagem/barra-filtros";
import { BotaoNovo, CabecalhoLista, MaisAcoes, type AcaoLista } from "@/components/listagem/cabecalho-lista";
import { BotaoFiltros, FiltrosAplicados } from "@/components/listagem/filtros-lista";
import { FiltroEscolhas } from "@/components/listagem/filtro-escolhas";
import { BuscaSimplesUrl, ConteudoUrl, ListaUrl, PaginacaoUrl, TabelaProUrl, useListaUrl } from "@/components/listagem/lista-url";
import { CheckboxSelecao, CheckboxSelecaoPagina, SelecaoLinhasProvider, useSelecaoLinhas } from "@/components/listagem/selecao-linhas";
import { TAMANHO_OPERACIONAL } from "@/lib/listagem";
import type { LinhaLocalizacao, OpcoesLocalizacoes } from "@/lib/localizacoes/lista-server";
import { etiquetaDeCadastro } from "@/lib/listagem/etiqueta-filtro";
import { PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";
import { AcaoVazio } from "@/components/listagem/acao-vazio";
import { AvatarCliente } from "@/components/ui/avatar-cliente";
import { JuntarLocais } from "@/components/localizacoes/juntar-locais";

const hrefLocal = (l: LinhaLocalizacao) => `/localizacoes/${l.id}`;

/** `novo`: quem edita Clientes; vale também para o lápis da linha */
interface Permissoes { exportar: boolean; etiquetas: boolean; novo: boolean }

function Topo({ total, opcoes, pode }: { total: number; opcoes: OpcoesLocalizacoes; pode: Permissoes }) {
  const { selecionados, idsPagina } = useSelecaoLinhas();
  const { navegar, limpar, pendente } = useListaUrl();
  const sp = useSearchParams();
  const [juntando, setJuntando] = useState(false);
  const deEscolhas = (id: string, label: string, lista: OpcoesLocalizacoes["clientes"]): FiltroDef => ({
    id, label, params: [id],
    etiqueta: () => etiquetaDeCadastro(label, sp.get(id), lista),
    render: () => <FiltroEscolhas opcoes={lista} valor={sp.get(id) ?? ""} onChange={(v) => navegar({ [id]: v })} rotulo={label} />,
  });
  const filtros: FiltroDef[] = [deEscolhas("cliente", "Cliente", opcoes.clientes), deEscolhas("cidade", "Cidade", opcoes.cidades), {
    id: "inativos", label: "Inativos", params: ["inativos"], etiqueta: () => "Inativos",
    render: () => (
      <label className="flex items-center gap-2 text-sm text-ink cursor-pointer">
        <input type="checkbox" className="accent-primary-600" checked={sp.get("inativos") === "1"} onChange={(e) => navegar({ inativos: e.target.checked ? "1" : null })} />
        Mostrar só os inativos
      </label>
    ),
  }];
  // As etiquetas são as dos equipamentos: dos locais marcados ou, sem marcar, dos desta página
  const doQr = selecionados.size ? [...selecionados] : idsPagina;
  const acoes: AcaoLista[] = [
    ...(pode.etiquetas && doQr.length ? [{ id: "qr", icone: QrCode, dados: { "data-etiquetas": true } as const, href: `/qrcodes/imprimir?unidades=${doQr.join(",")}&de=/localizacoes`,
      rotulo: selecionados.size ? `QR Code dos selecionados (${selecionados.size})` : "QR Code desta página" }] : []),
    ...(pode.exportar && total > 0 ? [{ id: "exportar", rotulo: "Exportar para o Excel", icone: FileSpreadsheet, href: `/api/unidades/exportar?${sp.toString()}`, download: true, dados: { "data-exportar": true } as const }] : []),
    ...(pode.novo && total > 0 ? [{ id: "juntar", rotulo: "Juntar locais em dobro", icone: Merge, onClick: () => setJuntando(true), dados: { "data-abrir-juntar": true } as const }] : []),
  ];
  return (
    <>
      <CabecalhoLista titulo="Localizações" total={total} carregando={pendente}
        busca={<BuscaSimplesUrl placeholder="Pesquisar localizações" rotulo="Pesquisar por local, cliente, endereço ou telefone" />}
        filtros={<BotaoFiltros tela="localizacoes" filtros={filtros} navegar={navegar} />}
        maisAcoes={<MaisAcoes acoes={acoes} />} novo={pode.novo && <BotaoNovo rotulo="Nova localização" href="/localizacoes/nova" dados={{ "data-nova-localizacao": true }} />} />
      <FiltrosAplicados filtros={filtros} navegar={navegar} onLimpar={limpar} />
      <JuntarLocais aberto={juntando} onFechar={() => setJuntando(false)} />
    </>
  );
}

const Traco = () => <span className="text-ink-subtle">—</span>;

/** Clientes › Localizações: um local por linha, de todos os clientes, com o endereço, o contato e os equipamentos */
export function LocalizacoesLista({ linhas, opcoes, total, pagina, porPagina, q, verEquipamentos, pode }: {
  linhas: LinhaLocalizacao[]; opcoes: OpcoesLocalizacoes; total: number; pagina: number; porPagina: number; q: string;
  /** O número de equipamentos abre a lista deles: só para quem vê Equipamentos */
  verEquipamentos: boolean;
  pode: Permissoes;
}) {
  const sp = useSearchParams();
  const filtrada = ["inativos", "cliente", "cidade"].some((k) => sp.get(k));
  return (
    <ListaUrl chave="localizacoes" qAtual={q} rota="/localizacoes">
     <SelecaoLinhasProvider idsPagina={linhas.map((l) => l.id)}>
      <div className="space-y-3" data-pagina-localizacoes>
        <Topo total={total} opcoes={opcoes} pode={pode} />
        <div className="card overflow-hidden">
          <ConteudoUrl>
            {linhas.length === 0 ? (
              q || filtrada
                ? <SemResultado busca={q} data-lista-vazia />
                : <PrimeiraVez frase="Nenhuma localização cadastrada." acao={pode.novo && <AcaoVazio rotulo="Nova localização" href="/localizacoes/nova" />} data-lista-vazia />
            ) : (
              <>
                <ul className="md:hidden divide-y divide-surface-border" data-cartoes>
                  {linhas.map((l) => (
                    <li key={l.id} data-cartao={l.id} className={cn("px-4 py-3", !l.ativo && "opacity-60")}>
                      <Link prefetch={false} href={hrefLocal(l)} className="block min-w-0">
                        <span className="block font-semibold text-ink truncate">{l.nome}</span>
                        <span className="block text-sm text-ink-muted truncate">{l.cliente}</span>
                        <span className="block text-xs text-ink-muted">{[l.endereco, l.cidade].filter(Boolean).join(", ") || "Sem endereço"}</span>
                        {verEquipamentos && l.equipamentos > 0 && <span className="block text-xs text-ink-muted tabular-nums" data-equipamentos-cartao>{l.equipamentos === 1 ? "1 equipamento" : `${l.equipamentos} equipamentos`}</span>}
                      </Link>
                      {l.telefone && <a href={`tel:${l.telefone.replace(/\D/g, "")}`} className="inline-flex items-center min-h-11 text-sm text-acento tabular-nums">{formatarTelefone(l.telefone)}</a>}
                    </li>
                  ))}
                </ul>
                <TabelaProUrl tela="localizacoes" padrao="criadoEm" dirPadrao="desc" atributos={{ "data-tabela-localizacoes": true }}
                  colunas={[
                    { id: "sel", titulo: "Selecionar a página", fixa: true, largura: 36, cabecalho: <CheckboxSelecaoPagina />, classe: "pl-3" },
                    { id: "nome", titulo: "Nome", ordenar: "nome", obrigatoria: true, minimo: 200 },
                    { id: "documento", titulo: "CPF/CNPJ", largura: 170, ordenar: "documento" },
                    { id: "cliente", titulo: "Cliente", ordenar: "cliente", minimo: 200 },
                    { id: "criadoEm", titulo: "Criado em", largura: 120, ordenar: "criadoEm" },
                    { id: "endereco", titulo: "Endereço", oculta: true, minimo: 220, classe: "truncate" },
                    { id: "cidade", titulo: "Cidade", oculta: true, largura: 170, ordenar: "cidade", classe: "truncate" },
                    { id: "contato", titulo: "Contato", oculta: true, largura: 160, classe: "truncate" },
                    { id: "telefone", titulo: "Telefone", oculta: true, largura: 150 },
                    { id: "equipamentos", titulo: "Equipamentos", oculta: true, largura: 130, alinhar: "centro", ordenar: "equipamentos" },
                    ...(pode.novo ? [{ id: "acoes", titulo: "Editar", fixa: true, grudada: true, largura: 64, alinhar: "direita" as const, classe: "py-0.5" }] : []),
                  ]}
                  linhas={linhas.map((l) => ({
                    id: l.id, href: hrefLocal(l), classe: l.ativo ? undefined : "opacity-60", atributos: { "data-localizacao": l.id },
                    titulos: { nome: l.nome, cliente: l.cliente, endereco: l.endereco ?? undefined },
                    celulas: {
                      sel: <CheckboxSelecao id={l.id} rotulo={l.nome} />,
                      documento: l.documento ? <span className={cn(PLANILHA.apagado, "tabular-nums")}>{formatarDocumento(l.documento)}</span> : <Traco />,
                      criadoEm: <span className={PLANILHA.data}>{formatarData(l.criadoEm)}</span>,
                      nome: (
                        <span className="flex items-center gap-2 min-w-0">
                          <Link prefetch={false} href={hrefLocal(l)} className={cn(PLANILHA.nome, "truncate hover:text-primary-600")}>{l.nome}</Link>
                          {!l.ativo && <span className="text-[10px] font-bold bg-surface-linha text-ink-muted px-2 py-0.5 rounded-full whitespace-nowrap">Inativo</span>}
                        </span>
                      ),
                      cliente: (
                        <Link prefetch={false} href={`/clientes/${l.clienteId}`} className={cn(PLANILHA.apagado, "flex items-center gap-2 min-w-0 hover:text-primary-600")}>
                          <AvatarCliente nome={l.cliente} logoUrl={l.clienteLogo} size={24} /><span className="truncate">{l.cliente}</span>
                        </Link>
                      ),
                      acoes: (
                        <Link prefetch={false} href={hrefLocal(l)} aria-label={`Editar ${l.nome}`} title="Editar a localização" data-editar-local={l.id}
                          className="inline-flex items-center justify-center w-8 h-8 rounded-md border border-primary-200 text-primary-700 hover:bg-primary-50">
                          <Pencil className="w-3.5 h-3.5" aria-hidden />
                        </Link>
                      ),
                      endereco: l.endereco ? <span className={PLANILHA.apagado}>{l.endereco}</span> : <Traco />,
                      cidade: l.cidade ? <span className={PLANILHA.apagado}>{l.cidade}</span> : <Traco />,
                      contato: l.contato ? <span className={PLANILHA.apagado}>{l.contato}</span> : <Traco />,
                      telefone: l.telefone ? <span className={cn(PLANILHA.apagado, "tabular-nums")}>{formatarTelefone(l.telefone)}</span> : <Traco />,
                      equipamentos: verEquipamentos && l.equipamentos > 0
                        ? <Link prefetch={false} href={`/equipamentos?cliente=${l.clienteId}&unidade=${l.id}`} className={cn(PLANILHA.apagado, "tabular-nums hover:text-primary-600 hover:underline")} data-equipamentos-local>{l.equipamentos}</Link>
                        : <span className={cn(PLANILHA.apagado, "tabular-nums")}>{l.equipamentos}</span>,
                    },
                  }))} />
              </>
            )}
          </ConteudoUrl>
          <div className="px-4 py-3 border-t border-surface-border">
            <PaginacaoUrl total={total} pagina={pagina} porPagina={porPagina} rotulo="localizações" estilo="field" padrao={TAMANHO_OPERACIONAL} />
          </div>
        </div>
      </div>
     </SelecaoLinhasProvider>
    </ListaUrl>
  );
}
