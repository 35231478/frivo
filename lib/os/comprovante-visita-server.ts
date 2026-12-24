/** COMPROVANTE DA VISITA, o lado do servidor: junta o que o app registrou da visita (lib/os/comprovante-visita). Só leitura. */
import { prisma } from "@/lib/prisma";
import { haversine } from "@/lib/geo";
import { chaveDiaBR } from "@/lib/fuso";
import { temCoordenada } from "@/lib/calendario/sugestao-horario";
import { horasReais } from "@/lib/relatorio-os/horas";
import { carregarGaleria } from "@/lib/os/galeria-server";
import { rotuloDaOs } from "@/lib/os/rotulo";
import { ACAO_LONGE } from "@/lib/tecnico/chegada-longe";
import { FOLGA_POSICAO_MIN, type DadosDoComprovante } from "@/lib/os/comprovante-visita";

const iso = (d: Date | null | undefined) => d?.toISOString() ?? null;
/** "a 1,2 km do endereço" do Histórico, em metros */
export function metrosDoHistorico(detalhes: string | null | undefined): number | null {
  const m = /chegada a ([\d.,]+)\s*(km|m)\s+do endereço/.exec((detalhes ?? "").replace(/\u00a0/g, " "));
  if (!m) return null;
  const n = Number(m[1].replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) ? Math.round(m[2] === "km" ? n * 1000 : n) : null;
}

export async function comprovanteDaVisita(empresaId: string, osId: string, atividadeId: string, op: { verPosicao: boolean }): Promise<{ dados: DadosDoComprovante; concluida: boolean } | null> {
  const a = await prisma.atividadeOs.findFirst({
    where: { id: atividadeId, empresaId, ordemServicoId: osId },
    select: {
      titulo: true, status: true, dataAgendada: true, semHorario: true, iniciadaEm: true, concluidaEm: true, tecnicoId: true, tecnico: { select: { nome: true } },
      tecnicosEquipe: { select: { tecnico: { select: { id: true, nome: true } } }, orderBy: { criadoEm: "asc" } },
      avisosCliente: { select: { evento: true, registradoEm: true, avisoStatus: true, avisoPara: true, avisoEm: true }, orderBy: { registradoEm: "asc" } },
      ordemServico: { select: {
        numero: true, cliente: { select: { nome: true, nomeFantasia: true } }, aceite: { select: { situacao: true, metodo: true, nome: true, confirmadoEm: true } },
        unidade: { select: { logradouro: true, numero: true, complemento: true, bairro: true, cidade: true, estado: true, latitude: true, longitude: true } },
      } },
    },
  });
  if (!a) return null;
  const os = a.ordemServico, un = os.unidade, h = horasReais(a);
  // Só com o "Cheguei" (o cliente não abriu a porta, por exemplo), a última chegada vale
  const chegada = h.chegada ?? (a.iniciadaEm ? null : a.avisosCliente.filter((x) => x.evento === "CHEGOU").at(-1)?.registradoEm ?? null);
  const comeco = chegada ?? a.iniciadaEm;
  const caminho = a.avisosCliente.filter((x) => x.evento === "A_CAMINHO" && (!comeco || (x.registradoEm <= comeco && chaveDiaBR(x.registradoEm) === chaveDiaBR(comeco)))).at(-1)?.registradoEm ?? null;
  const daChegada = chegada ? a.avisosCliente.find((x) => x.evento === "CHEGOU" && +x.registradoEm === +chegada) : undefined;
  const [galeria, longe, posicao] = await Promise.all([
    carregarGaleria(empresaId, osId),
    chegada ? prisma.osHistorico.findFirst({ where: { ordemServicoId: osId, acao: ACAO_LONGE, criadoEm: chegada }, select: { detalhes: true } }) : null,
    op.verPosicao && comeco && a.tecnicoId ? prisma.tecnicoPosicao.findFirst({ where: { empresaId, tecnicoId: a.tecnicoId }, select: { latitude: true, longitude: true, registradoEm: true } }) : null,
  ]);
  const folga = FOLGA_POSICAO_MIN * 60_000, ponto = un ? { lat: un.latitude, lng: un.longitude } : null;
  const metros = metrosDoHistorico(longe?.detalhes);
  const naVisita = posicao && comeco && +posicao.registradoEm >= +comeco - folga && +posicao.registradoEm <= (a.concluidaEm ? +a.concluidaEm : a.status === "EM_ANDAMENTO" ? Date.now() : +comeco) + folga;
  const lugar: DadosDoComprovante["lugar"] = metros !== null ? { origem: "chegada", metros, em: iso(chegada) }
    : naVisita && temCoordenada(ponto) ? { origem: "posicao", metros: Math.round(haversine(posicao.latitude, posicao.longitude, ponto.lat, ponto.lng) * 1000), em: iso(posicao.registradoEm) } : null;
  const ac = os.aceite;
  const dados: DadosDoComprovante = {
    os: rotuloDaOs(os.numero), titulo: a.titulo, cliente: os.cliente?.nomeFantasia || os.cliente?.nome || "Sem cliente",
    endereco: un ? [[un.logradouro, un.numero].filter(Boolean).join(", "), un.complemento, un.bairro, [un.cidade, un.estado].filter(Boolean).join("/")].filter(Boolean).join(" · ") || null : null,
    tecnicos: [...new Set([a.tecnico?.nome, ...a.tecnicosEquipe.map((t) => t.tecnico.nome)].filter((x): x is string => !!x))],
    agendada: iso(a.dataAgendada), semHorario: a.semHorario, caminho: iso(caminho), chegada: iso(chegada), inicio: iso(h.inicio), fim: iso(h.fim),
    avisado: daChegada?.avisoStatus === "ENVIADO" && daChegada.avisoPara ? { para: daChegada.avisoPara, em: iso(daChegada.avisoEm ?? daChegada.registradoEm)! } : null,
    lugar,
    // A assinatura é da OS: entra só a colhida no local depois que esta visita começou
    assinatura: ac?.situacao === "CONFIRMADO" && ac.metodo === "LOCAL" && ac.confirmadoEm && comeco && ac.confirmadoEm >= comeco ? { nome: ac.nome, em: iso(ac.confirmadoEm)! } : null,
    fotos: galeria.fotos.filter((f) => f.atividade?.id === atividadeId).map((f) => ({
      chave: f.chave, src: f.src, mini: f.mini ?? null, baixar: f.baixar, legenda: f.legenda, em: f.galeria?.tiradaEm ?? f.enviadoEm, por: f.enviadoPor,
    })).sort((x, y) => x.em.localeCompare(y.em)),
  };
  return { dados, concluida: a.status === "CONCLUIDA" };
}
