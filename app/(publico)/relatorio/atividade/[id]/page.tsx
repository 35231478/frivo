import { notFound, redirect } from "next/navigation";
import { carregarAtividade } from "@/lib/relatorio-server";
import { DocumentoCancelado } from "@/components/public/documento-cancelado";
import { atividadeDoRelatorioCancelada } from "@/lib/publico/cancelado";
import { AtividadeDocumento } from "@/components/relatorio/atividade-documento";
import { AcoesRelatorioAtividade } from "@/components/relatorio/acoes-relatorio-atividade";
import { metadataDoLinkComprido } from "@/lib/relatorio-envio/metadata-server";
import { linkarDocumento, linkarRespostas, refFoto, urlFoto } from "@/lib/relatorio-os/foto-link";
import { quemAtendeu } from "@/lib/relatorio-os/quem-atendeu";
import { fotosDasEquipes } from "@/lib/equipes/foto";
import { executadoPorDaAtividade } from "@/lib/relatorio-os/executado-por-server";
import { mostraSecao } from "@/lib/relatorio-os/config";
import { confirmacaoNoRelatorio } from "@/lib/relatorio-os/confirmar-recebimento-server";
import { ConfirmarRecebimento } from "@/components/relatorio/confirmar-recebimento";
import { atividadeVencidaNoLink } from "@/lib/publico/validade-server";
import { empresaDoLink } from "@/lib/publico/empresa-do-link";
import { LinkVencido } from "@/components/public/link-vencido";
import { destinoDoLinkDaAtividade } from "@/lib/relatorio-os/destino-unico-server";
import { paginaDoLink } from "@/lib/publico/limite-do-link-server";

export const dynamic = "force-dynamic";
/** A prévia do link (R2): a empresa assinante, o serviço, o local e a data; sem o token certo, nada */
export const generateMetadata = metadataDoLinkComprido;

/** Link público: /relatorio/atividade/<id>?t=<token>. Sem o token certo, 404 (a mesma do id inexistente). */
async function RelatorioAtividadePage({
  params, searchParams,
}: { params: Promise<{ id: string }>; searchParams: Promise<{ t?: string | string[]; imprimir?: string }> }) {
  const { id } = await params;
  const { t, imprimir } = await searchParams;
  const pdf = `/relatorio/atividade/${encodeURIComponent(id)}/pdf?t=${encodeURIComponent(String(t))}`;
  // R1 (teste de campo 05/12): imprimir é o MESMO PDF do "Baixar PDF", aberto no leitor de PDF (a rota confere o token)
  if (imprimir === "1") redirect(`${pdf}&imprimir=1`);
  // Relatório único (c): o link da atividade abre o relatório da OS, na seção dela (o cancelado e o vencido seguem abaixo)
  const destino = await destinoDoLinkDaAtividade(id, t);
  if (destino) redirect(destino);
  // As fotos não vão dentro do HTML: cada uma aponta para a rota de foto do link (o mesmo token), a miniatura na grade e
  // a foto cheia no toque (lib/relatorio-os/foto-link)
  const dados = await carregarAtividade(id, t, { fotos: "referencia" });
  if (!dados) notFound();
  // SEG-12: a OS ou a atividade cancelada, o link (e o /r/<código> que leva até aqui) mostra só "cancelado"
  if (atividadeDoRelatorioCancelada(dados.os.status, dados.atividade.status)) return <DocumentoCancelado empresa={await empresaDoLink(dados.atividade.empresaId)} />;
  // SEG-12: 180 dias desde o último envio (quem está logado no sistema ou no portal abre sempre)
  if (await atividadeVencidaNoLink(dados.atividade)) return <LinkVencido empresa={await empresaDoLink(dados.atividade.empresaId)} />;
  const link = { base: `/relatorio/atividade/${encodeURIComponent(id)}/foto`, t: String(t) };
  const { empresa, os, numero } = dados;
  const { equipamentos, adicionais, fotosServico } = linkarDocumento({ equipamentos: dados.equipamentos, adicionais: dados.adicionais, fotosServico: dados.fotosServico }, link);
  const atividade = { ...dados.atividade, respostas: linkarRespostas(dados.atividade.respostas, link) };
  // R1 "Executado por" (versão do cliente; vazio quando a empresa desligou em Impressão da OS). Anotação 07/12: os
  // mesmos executores dão o "Quem atendeu", que sai mesmo com o "Executado por" desligado
  const equipe = dados.atividade.equipe;
  const [executores, confirmacao, fotosEquipe] = await Promise.all([
    executadoPorDaAtividade(dados.atividade.id, dados.atividade.empresaId),
    // R14: "Confirmar recebimento" enquanto o aceite da OS concluída está pendente (o mesmo aceite da OS)
    confirmacaoNoRelatorio(os.id, dados.atividade.empresaId),
    // 17/12: a foto da equipe ao lado do nome dela, também pela rota do link
    equipe ? fotosDasEquipes([equipe.id]) : null,
  ]);
  const executadoPor = mostraSecao(dados.config, "executadoPor") ? executores : [];
  const quem = {
    pessoas: quemAtendeu(executores, dados.atividade.tecnicoId),
    fotos: Object.fromEntries(executores.filter((e) => e.foto).map((e) => [e.tecnicoId, urlFoto(link, refFoto("tc", e.tecnicoId), "mini")])),
    fotoEquipe: equipe && fotosEquipe?.has(equipe.id) ? urlFoto(link, refFoto("tm", equipe.id), "mini") : null,
  };

  return (
    <>
      <style>{`
        @page { size: A4; margin: 1.5cm; }
        @media print { body { background: white !important; } .print-hide { display: none !important; } }
      `}</style>
      <div className="min-h-screen bg-surface-page py-6 print:bg-white print:py-0">
        <div className="max-w-4xl mx-auto bg-white p-6 md:p-10 rounded-2xl shadow-card print:shadow-none print:rounded-none print:p-0">
          <AtividadeDocumento empresa={empresa} os={os} atividade={atividade} equipamentos={equipamentos} adicionais={adicionais} fotosServico={fotosServico} numero={numero}
            materiais={dados.materiais} aceite={dados.aceite} executadoPor={executadoPor} conteudo={dados.conteudo} verificacao={dados.verificacao} quemAtendeu={quem} />
        </div>
        {confirmacao && <ConfirmarRecebimento {...confirmacao} />}
        {/* R4: a entrada para o portal do cliente que já existe (só com o módulo ligado e o portal liberado ao cliente) */}
        <AcoesRelatorioAtividade pdf={pdf} portal={dados.portal ? "/portal" : null} />
      </div>
    </>
  );
}

export default paginaDoLink(RelatorioAtividadePage);
