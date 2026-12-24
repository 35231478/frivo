/**
 * O ENVIO DE ANEXOS na tela (navegador): um caminho só para todo lugar que recebe arquivo.
 *
 *  - `prepararArquivo`: confere pelos bytes ANTES de enviar (vídeo, compactado, vazio, tipo que a tela não aceita), passa a
 *    foto HEIC do iPhone para JPG quando o navegador abre, e reduz a foto que não cabe num envio. Um arquivo que não
 *    entra volta com o motivo; a foto que o navegador não abre segue como veio, quando a tela só guarda o arquivo;
 *  - `enviarArquivo`: envia e traduz a falha. Sem conexão, tempo esgotado e erro do servidor podem ser tentados de novo
 *    (o servidor reconhece o arquivo que já entrou: `repetido`); recusa não.
 */
import {
  LIMITE_ENVIO_ANEXO, MSG_HEIC_NAO_ABRE, MSG_TIPO_NAO_PERMITIDO, TIPOS_ANEXO, identificarTipo, motivoEspecifico, msgArquivoGrande, nomeSeguro,
} from "@/lib/anexos";

export type Preparado = { ok: true; arquivo: File } | { ok: false; erro: string };
export interface OpcoesPreparar {
  tipos?: readonly string[];
  mensagemTipo?: string;
  limite?: number;
  /** A imagem precisa abrir (galeria, relatório, documento do cliente): a HEIC que o navegador não abre é recusada */
  imagemPrecisaAbrir?: boolean;
  /**
   * A foto serve para ver na tela e no papel, não para guardar o original: vai reduzida mesmo quando cabe no envio. A do
   * celular (2 a 4 MB) levava meio minuto no 3G, e o cliente baixava o mesmo peso ao abrir o link
   */
  fotoLeve?: boolean;
}

/** Foto até isto vai como está */
const FOTO_JA_LEVE = 600 * 1024;
/** Lado maior e qualidade da foto leve: legível impressa em meia página */
const FOTO_LEVE = [1600, 0.8] as const;

/** A foto reduzida para caber num envio continua legível para imprimir */
const FOTO_ANEXO = [[2560, 0.85], [2048, 0.8], [1600, 0.75]] as const;
const MB = (n: number) => `${Math.floor(n / 1024 / 1024)} MB`;

const cabecalho = async (f: Blob) => new Uint8Array(await f.slice(0, 32).arrayBuffer());
/** É foto? Pelo tipo declarado ou pelos bytes (no Windows, a HEIC chega sem tipo e era recusada como "não é imagem") */
export async function ehFoto(f: Blob): Promise<boolean> {
  return f.type.startsWith("image/") || !!identificarTipo(await cabecalho(f).catch(() => new Uint8Array()))?.startsWith("image/");
}
const nomeJpg = (nome: string) => `${nome.replace(/\.[a-z0-9]{1,5}$/i, "") || "foto"}.jpg`;

export async function prepararArquivo(f: File, op: OpcoesPreparar = {}): Promise<Preparado> {
  const tipos = op.tipos ?? TIPOS_ANEXO, limite = op.limite ?? LIMITE_ENVIO_ANEXO, msgTipo = op.mensagemTipo ?? MSG_TIPO_NAO_PERMITIDO;
  if (!f.size) return { ok: false, erro: "Arquivo vazio. Envie outro." };
  let inicio: Uint8Array;
  try { inicio = await cabecalho(f); } catch { return { ok: false, erro: "Não foi possível ler o arquivo. Escolha de novo." }; }
  const tipo = identificarTipo(inicio, nomeSeguro(f.name));
  if (!tipo || !tipos.includes(tipo)) return { ok: false, erro: (!tipo && motivoEspecifico(inicio)) || msgTipo };

  if (tipo.startsWith("image/") && (tipo === "image/heic" || f.size > limite)) {
    try {
      const { dataUrlParaArquivo, reduzirImagem } = await import("@/lib/imagem-cliente");
      for (const [lado, qualidade] of FOTO_ANEXO) {
        const { imagem } = await reduzirImagem(f, lado, qualidade);
        if (imagem.bytes <= limite) return { ok: true, arquivo: dataUrlParaArquivo(imagem.dataUrl, nomeJpg(f.name)) };
      }
    } catch {
      if (tipo === "image/heic" && (op.imagemPrecisaAbrir || f.size > limite)) return { ok: false, erro: MSG_HEIC_NAO_ABRE };
    }
  }
  // PNG fica: costuma ser desenho ou print, que o JPEG borra
  if (op.fotoLeve && (tipo === "image/jpeg" || tipo === "image/webp") && f.size > FOTO_JA_LEVE && f.size <= limite) {
    try {
      const { dataUrlParaArquivo, reduzirImagem } = await import("@/lib/imagem-cliente");
      const { imagem } = await reduzirImagem(f, ...FOTO_LEVE);
      if (imagem.bytes < f.size) return { ok: true, arquivo: dataUrlParaArquivo(imagem.dataUrl, nomeJpg(f.name)) };
    } catch { /* o navegador não abriu: segue como veio */ }
  }
  if (f.size > limite) {
    return { ok: false, erro: limite === LIMITE_ENVIO_ANEXO ? msgArquivoGrande(f.size) : `Arquivo de ${(f.size / 1024 / 1024).toFixed(1).replace(".", ",")} MB: o limite é ${MB(limite)}. Reduza o arquivo e envie de novo.` };
  }
  return { ok: true, arquivo: f };
}

/** O arquivo que vai dentro do JSON (documento do colaborador e do veículo, comprovante): em base64 ele cresce um terço */
export const LIMITE_ENVIO_JSON = 3 * 1024 * 1024;
export async function prepararDataUrl(f: File, op: OpcoesPreparar = {}): Promise<{ ok: true; nome: string; tipo: string; tamanho: number; dataUrl: string } | { ok: false; erro: string }> {
  const p = await prepararArquivo(f, { limite: LIMITE_ENVIO_JSON, ...op });
  if (!p.ok) return p;
  try {
    // O tipo vem dos bytes: a planilha e a HEIC chegam sem ele no Windows, e o servidor confere pelo data URL
    const tipo = identificarTipo(await cabecalho(p.arquivo), nomeSeguro(p.arquivo.name)) ?? p.arquivo.type;
    const dataUrl = await new Promise<string>((ok, falha) => {
      const r = new FileReader();
      r.onload = () => ok(String(r.result).replace(/^data:[^,]*,/, `data:${tipo};base64,`));
      r.onerror = () => falha(r.error);
      r.readAsDataURL(p.arquivo);
    });
    return { ok: true, nome: p.arquivo.name, tipo, tamanho: p.arquivo.size, dataUrl };
  } catch { return { ok: false, erro: "Não foi possível ler o arquivo. Escolha de novo." }; }
}

export const MSG_SEM_CONEXAO_ENVIO = "Sem conexão: não foi enviado. Tente de novo.";
export type ResultadoEnvio<T = any> = { ok: true; dados: T } | { ok: false; erro: string; tentarDeNovo: boolean };

export async function enviarArquivo<T = any>(url: string, f: File, campos: Record<string, string> = {}): Promise<ResultadoEnvio<T>> {
  const fd = new FormData();
  fd.append("arquivo", f, f.name);
  for (const [k, v] of Object.entries(campos)) fd.append(k, v);
  let res: Response;
  try { res = await fetch(url, { method: "POST", body: fd }); } catch { return { ok: false, erro: MSG_SEM_CONEXAO_ENVIO, tentarDeNovo: true }; }
  const j = await res.json().catch(() => null);
  if (res.ok && j) return { ok: true, dados: j as T };
  // A hospedagem recusa pelo tamanho com uma página, não com a resposta da rota
  if (res.status === 413) return { ok: false, erro: msgArquivoGrande(f.size), tentarDeNovo: false };
  const erro = j?.campos?.anexos ?? j?.erro;
  return { ok: false, erro: typeof erro === "string" ? erro : "O arquivo não foi enviado. Tente de novo.", tentarDeNovo: res.ok || res.status >= 500 };
}
