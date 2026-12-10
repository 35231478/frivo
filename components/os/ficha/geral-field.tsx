"use client";

/**
 * A GERAL BEM IGUAL AO FIELD, coluna larga (docs/os-field/igual-ao-field.md, parte 1). Os cartões do Field, na ordem
 * e com os rótulos dele: Resumo da OS, Dados do cliente (com a Localização do cliente e o Endereço da ordem de
 * serviço) e Dados da OS. Depois, recolhidos no fim, o que só o Frivo tem: "Mais informações" e "Valores".
 *
 * Os campos têm o desenho de campo do Field. A edição é a de hoje: o lápis do cliente e do local corrige o CADASTRO
 * (vale com a OS fechada), e o lápis do topo abre "Editar a OS" (descrição, prazo, identificador).
 */
import { useEffect, useState, type ReactNode } from "react";
import { CalendarDays, ChevronDown, ChevronUp, Copy, Check, Map as MapaIcone, MapPin, Sparkles } from "lucide-react";
import { AvatarCliente } from "@/components/ui/avatar-cliente";
import { EditarNoContexto } from "@/components/ui/select-cadastro-rapido";
import { CLIENTE, UNIDADE } from "@/components/cadastro-rapido/definicoes";
import { StatusPill, TOM_PRAZO } from "@/components/ui/status-pill";
import { cn, formatarCpfCnpj, formatarDataHora } from "@/lib/utils";
import { formatarDiaCivil, textoPrazo } from "@/lib/os/prazos";
import { prazoEfetivo } from "@/lib/os/prazo-execucao";
import { atendimentoDaOs } from "@/lib/atendimento/prazo";
import type { CentralOs } from "@/lib/os/central";
import { enderecoPorExtenso, linkDoMapa, resumoProvisorio, tipoDaOs } from "@/lib/os/ficha/geral-field";

/** O cartão branco do Field */
function CartaoField({ titulo, children, dados }: { titulo: ReactNode; children: ReactNode; dados?: Record<`data-${string}`, string> }) {
  return (
    <section className="bg-white rounded-card border border-surface-border shadow-card p-5" {...dados}>
      <h2 className="font-display text-[15px] font-semibold text-ink mb-4">{titulo}</h2>
      {children}
    </section>
  );
}

const Rotulo = ({ children, className }: { children: ReactNode; className?: string }) => (
  <p className={cn("text-sm text-ink-muted mb-1.5", className)}>{children}</p>
);

/** O "campo" do Field: a caixa com borda, só leitura aqui */
function Campo({ children, apagado, className, dados }: { children: ReactNode; apagado?: boolean; className?: string; dados?: Record<`data-${string}`, string> }) {
  return (
    <div {...dados} className={cn("min-h-10 rounded-lg border border-surface-campo px-3 py-2 flex items-center gap-2 text-sm min-w-0",
      apagado ? "bg-surface-page text-ink-subtle" : "bg-white text-ink", className)}>
      {children}
    </div>
  );
}

/** O botão quadrado de contorno do Field (copiar, editar, mapa) */
function BotaoQuadrado({ titulo, onClick, href, children, dados }: { titulo: string; onClick?: () => void; href?: string | null; children: ReactNode; dados?: Record<`data-${string}`, string> }) {
  const cls = "shrink-0 w-10 h-10 rounded-lg border border-acento text-acento bg-white inline-flex items-center justify-center hover:bg-acento-claro";
  if (href) return <a href={href} target="_blank" rel="noopener noreferrer" title={titulo} aria-label={titulo} className={cls} {...dados}>{children}</a>;
  return <button type="button" onClick={onClick} title={titulo} aria-label={titulo} className={cls} {...dados}>{children}</button>;
}

function BotaoCopiar({ texto, titulo, dados }: { texto: string; titulo: string; dados?: Record<`data-${string}`, string> }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <BotaoQuadrado titulo={copiado ? "Copiado" : titulo} dados={dados} onClick={() => {
      void navigator.clipboard?.writeText(texto).then(() => { setCopiado(true); setTimeout(() => setCopiado(false), 1500); }).catch(() => null);
    }}>
      {copiado ? <Check className="w-4 h-4" aria-hidden /> : <Copy className="w-4 h-4" aria-hidden />}
    </BotaoQuadrado>
  );
}

/** O lápis do cadastro (o de hoje), no quadrado do Field */
function LapisQuadrado({ children }: { children: ReactNode }) {
  return <span className="shrink-0 w-10 h-10 rounded-lg border border-acento text-acento bg-white inline-flex items-center justify-center [&_button]:text-acento">{children}</span>;
}

/** Resumo da OS: o fundo azul claro do Field, o título no centro e "Mostrar mais". A IA (refazer, editar) é a parte 7 */
export function ResumoDaOs({ os }: { os: any }) {
  const texto = resumoProvisorio(os);
  const [aberto, setAberto] = useState(false);
  if (!texto) return null;
  return (
    <section className="rounded-card bg-acento-claro p-5" data-resumo-os>
      <h2 className="flex items-center justify-center gap-2 font-display text-[15px] font-semibold text-ink mb-3">
        <Sparkles className="w-4 h-4 text-acento" aria-hidden /> Resumo da OS
      </h2>
      <p className={cn("text-sm text-ink-muted whitespace-pre-wrap break-words", !aberto && "line-clamp-4")} data-resumo-texto>{texto}</p>
      {/* "Mostrar mais" só quando o texto passa das 4 linhas */}
      {(texto.length > 320 || texto.split("\n").length > 4) && <button type="button" onClick={() => setAberto((v) => !v)} aria-expanded={aberto} data-resumo-mostrar
        className="mt-3 mx-auto flex items-center gap-1 text-xs font-semibold text-acento hover:underline">
        {aberto ? <>Mostrar menos <ChevronUp className="w-3.5 h-3.5" aria-hidden /></> : <>Mostrar mais <ChevronDown className="w-3.5 h-3.5" aria-hidden /></>}
      </button>}
    </section>
  );
}

/** Dados do cliente: Cliente *, o quadro com o CPF/CNPJ e "Ver mais detalhes", Localização do cliente * e o Endereço da OS */
export function DadosDoCliente({ os, onAtualizado }: { os: any; onAtualizado?: (parcial: any) => void }) {
  const cli = os.cliente ?? {};
  const nome = cli.nomeFantasia ?? cli.nome ?? "";
  const endCliente = enderecoPorExtenso(cli);
  const un = os.unidade;
  const endOs = enderecoPorExtenso(un);
  const mapa = un ? linkDoMapa(un) : null;
  const [detalhes, setDetalhes] = useState(false);
  return (
    <CartaoField titulo="Dados do cliente" dados={{ "data-ficha-cliente": "" }}>
      <Rotulo>Cliente *</Rotulo>
      <div className="flex items-stretch gap-2">
        <Campo className="flex-1">
          <AvatarCliente nome={nome} logoUrl={cli.logo ?? null} size={20} />
          <span className="font-semibold truncate shrink-0 max-w-[60%]" data-cliente-os>{nome}</span>
          {endCliente && <span className="text-ink-muted truncate">{endCliente}</span>}
        </Campo>
        <BotaoCopiar texto={[nome, endCliente].filter(Boolean).join(" - ")} titulo="Copiar o cliente" dados={{ "data-copiar-cliente": "" }} />
        <LapisQuadrado><EditarNoContexto id={cli.id} rotulo="Editar o cadastro do cliente" edicao={CLIENTE.edicao()} /></LapisQuadrado>
      </div>
      <div className="mt-3 rounded-lg border border-surface-border p-4" data-quadro-cliente>
        <div className="flex items-center gap-3 flex-wrap">
          <AvatarCliente nome={nome} logoUrl={cli.logo ?? null} size={40} />
          <span className="font-semibold text-sm text-ink flex-1 min-w-[10rem] break-words">{cli.nome ?? nome}</span>
          {cli.cpfCnpj && (
            <span className="text-sm flex-1 min-w-[9rem]"><span className="block text-ink-muted">CPF/CNPJ</span>
              <strong className="font-semibold tabular-nums" data-documento-cliente>{formatarCpfCnpj(cli.cpfCnpj)}</strong></span>
          )}
        </div>
        {detalhes && (
          <dl className="mt-3 grid grid-cols-[7rem_1fr] gap-x-3 gap-y-1 text-sm" data-detalhes-cliente>
            {cli.telefone && <><dt className="text-ink-muted">Telefone</dt><dd className="text-ink">{cli.telefone}</dd></>}
            {cli.email && <><dt className="text-ink-muted">E-mail</dt><dd className="text-ink break-all">{cli.email}</dd></>}
            {endCliente && <><dt className="text-ink-muted">Endereço</dt><dd className="text-ink">{endCliente}</dd></>}
            <dt className="text-ink-muted">Cadastro</dt><dd><a href={`/clientes/${cli.id}`} className="text-acento hover:underline">Abrir o cadastro do cliente</a></dd>
          </dl>
        )}
        <button type="button" onClick={() => setDetalhes((v) => !v)} aria-expanded={detalhes} data-ver-mais-cliente
          className="mt-3 mx-auto flex items-center gap-1 text-xs font-semibold text-acento hover:underline">
          {detalhes ? <>Ver menos detalhes <ChevronUp className="w-3.5 h-3.5" aria-hidden /></> : <>Ver mais detalhes <ChevronDown className="w-3.5 h-3.5" aria-hidden /></>}
        </button>
      </div>

      {un && (
        <>
          <Rotulo className="mt-5">Localização do cliente *</Rotulo>
          <div className="flex items-stretch gap-2">
            <Campo className="flex-1">
              <MapPin className="w-4 h-4 text-acento shrink-0" aria-hidden />
              <span className="font-semibold truncate shrink-0 max-w-[60%]" data-local-os>{un.nome}</span>
              {endOs && <span className="text-ink-muted truncate">{endOs}</span>}
            </Campo>
            <BotaoCopiar texto={[un.nome, endOs].filter(Boolean).join(" - ")} titulo="Copiar a localização" dados={{ "data-copiar-local": "" }} />
            <LapisQuadrado>
              <EditarNoContexto id={un.id} rotulo="Editar o cadastro do local"
                edicao={UNIDADE.edicao<{ id: string; nome: string; cidade?: string | null; estado?: string | null }>(cli.id, (u) => onAtualizado?.({ unidade: { ...un, nome: u.nome, cidade: u.cidade ?? null, estado: u.estado ?? null } }))} />
            </LapisQuadrado>
          </div>
          <div className="mt-3 rounded-lg border border-surface-border px-4 py-3 flex items-center gap-3" data-endereco-os>
            <div className="min-w-0 flex-1">
              <p className="text-sm text-ink-muted">Endereço da ordem de serviço</p>
              <p className="text-sm font-semibold text-ink truncate" title={endOs ?? undefined}>{endOs ?? [un.cidade, un.estado].filter(Boolean).join(" - ") ?? "—"}</p>
            </div>
            {mapa && <BotaoQuadrado titulo="Abrir no mapa" href={mapa} dados={{ "data-abrir-mapa": "" }}><MapaIcone className="w-4 h-4" aria-hidden /></BotaoQuadrado>}
          </div>
        </>
      )}
    </CartaoField>
  );
}

/**
 * Dados da OS, na ordem do Field: Identificador * e Prazo lado a lado, Tipo de OS * com os minutos, Descrição com o
 * contador e o Acordo de atendimento. Os Marcadores e o "Reescrever texto" chegam na parte 7 (precisam de banco e da IA).
 */
export function DadosDaOs({ os, central }: { os: any; central: Pick<CentralOs, "prazoOs"> }) {
  const tipo = tipoDaOs(os.atividades ?? []);
  const prazo = prazoEfetivo(os);
  const descricao: string = os.descricao ?? "";
  const atendimento = atendimentoDaOs(os);
  const acordo = [
    atendimento.comparecer.limite && `Comparecer até ${formatarDataHora(atendimento.comparecer.limite)}`,
    atendimento.resolver.limite && `Resolver até ${formatarDataHora(atendimento.resolver.limite)}`,
  ].filter(Boolean).join(" · ");
  return (
    <CartaoField titulo="Dados da OS" dados={{ "data-dados-da-os": "" }}>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-4">
        <div>
          <Rotulo>Identificador *</Rotulo>
          <Campo apagado dados={{ "data-identificador-os": "" }}>{os.chamadoNumero ?? os.numero}</Campo>
        </div>
        <div>
          <Rotulo>Prazo</Rotulo>
          <Campo dados={{ "data-prazo-dados-os": central.prazoOs?.situacao ?? "" }}>
            <span data-dia>{prazo ? formatarDiaCivil(prazo) : "—"}</span>
            {central.prazoOs && <StatusPill tom={TOM_PRAZO[central.prazoOs.situacao] ?? "previsto"} tamanho="sm">{textoPrazo(central.prazoOs, true)}</StatusPill>}
            <CalendarDays className="w-4 h-4 text-ink-subtle ml-auto shrink-0" aria-hidden />
          </Campo>
        </div>
      </div>
      <Rotulo className="mt-4">Tipo de OS *</Rotulo>
      <Campo dados={{ "data-tipo-os": "" }}>
        {tipo ? <><strong className="font-semibold truncate">{tipo.nome}</strong>{tipo.minutos && <span className="text-ink-muted shrink-0">{tipo.minutos} minutos</span>}</>
          : <span className="text-ink-subtle">Sem tipo</span>}
      </Campo>
      <Rotulo className="mt-4">Descrição</Rotulo>
      <Campo className="items-start min-h-[5.5rem] whitespace-pre-wrap break-words" dados={{ "data-descricao-os": "" }}>{descricao}</Campo>
      <p className="mt-1 text-right text-xs text-ink-subtle tabular-nums" data-contador-descricao>{descricao.length} / 10000</p>
      <Rotulo className="mt-2">Acordo de atendimento</Rotulo>
      <Campo dados={{ "data-acordo-atendimento": "" }}>
        {acordo ? <span className="text-ink-muted">{acordo}</span> : <span className="text-ink-subtle">Sem acordo</span>}
      </Campo>
    </CartaoField>
  );
}

/** O que só o Frivo tem, recolhido no fim da coluna (o Field não tem): um título, o resumo numa linha e o conteúdo */
export function RecolhidoFrivo({ titulo, resumo, children, dados, abertoInicial = false }: {
  titulo: string; resumo?: ReactNode; children: ReactNode;
  /** vira data-recolhido="…" (o que os testes e os links procuram) */
  dados?: string;
  /** aberto ao montar e sempre que passar a true (o link dos prazos abre "Mais informações") */
  abertoInicial?: boolean;
}) {
  const [aberto, setAberto] = useState(abertoInicial);
  useEffect(() => { if (abertoInicial) setAberto(true); }, [abertoInicial]);
  return (
    <section className="bg-white rounded-card border border-surface-border shadow-card" data-recolhido={dados} data-aberto={aberto ? "" : undefined}>
      <button type="button" onClick={() => setAberto((v) => !v)} aria-expanded={aberto}
        className="w-full flex items-center gap-3 px-5 py-3.5 text-left" data-abrir-recolhido>
        <span className="font-display text-[15px] font-semibold text-ink shrink-0">{titulo}</span>
        {resumo && !aberto && <span className="text-xs text-ink-muted truncate min-w-0">{resumo}</span>}
        <ChevronDown className={cn("w-4 h-4 text-ink-muted ml-auto shrink-0 transition-transform", aberto && "rotate-180")} aria-hidden />
      </button>
      {/* fica montado (escondido): o que está dentro guarda o estado e os links continuam achando */}
      <div className="px-5 pb-5 space-y-4" hidden={!aberto}>{children}</div>
    </section>
  );
}
