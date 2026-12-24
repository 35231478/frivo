import type { Celula, Tabela } from "@/lib/folha/planilha";

/**
 * Leitura do .xls (Excel 97-2003), o formato em que o Conta Azul e outros sistemas exportam o financeiro. Sem dependência
 * externa: o arquivo é um "disco" com setores (CFB) e, dentro dele, a pasta de trabalho é uma fila de registros (BIFF8).
 * Lê o texto, o número, a data (o número de dias, como no .xlsx) e o último valor da fórmula, de todas as abas de
 * planilha, na ordem delas. O tamanho já vem limitado por quem chama; cada cadeia de setores tem o teto dos setores do
 * arquivo, para um arquivo quebrado nunca ficar em laço.
 */
export class ErroXls extends Error {}
const QUEBRADO = "Arquivo Excel inválido ou corrompido. Envie outro.";

/* ───────── O disco (CFB) ───────── */

const FIM = 0xfffffffe;
function pastaDeTrabalho(buf: Buffer): Buffer {
  const setor = 1 << buf.readUInt16LE(30), mini = 1 << buf.readUInt16LE(32);
  if ((setor !== 512 && setor !== 4096) || mini !== 64) throw new ErroXls(QUEBRADO);
  const nSetores = Math.ceil(buf.length / setor);
  const lerSetor = (n: number) => {
    const ini = (n + 1) * setor;
    if (n >= nSetores || ini >= buf.length) throw new ErroXls(QUEBRADO);
    const s = buf.subarray(ini, ini + setor);
    return s.length === setor ? s : Buffer.concat([s, Buffer.alloc(setor - s.length)]);
  };
  // Onde estão os setores da tabela de cadeias (FAT): 109 no cabeçalho, o resto nos setores DIFAT
  const daFat: number[] = [];
  for (let i = 0; i < 109; i++) daFat.push(buf.readUInt32LE(76 + i * 4));
  for (let n = buf.readUInt32LE(68), voltas = 0; n < nSetores; voltas++) {
    if (voltas > nSetores) throw new ErroXls(QUEBRADO);
    const s = lerSetor(n);
    for (let i = 0; i < setor - 4; i += 4) daFat.push(s.readUInt32LE(i));
    n = s.readUInt32LE(setor - 4);
  }
  const fat = Buffer.concat(daFat.filter((n) => n < nSetores).map(lerSetor));
  const cadeia = (inicio: number, proximo: Buffer, ler: (n: number) => Buffer, teto: number) => {
    const partes: Buffer[] = [];
    for (let n = inicio; n !== FIM; n = proximo.readUInt32LE(n * 4)) {
      if (partes.length > teto || (n + 1) * 4 > proximo.length) throw new ErroXls(QUEBRADO);
      partes.push(ler(n));
    }
    return Buffer.concat(partes);
  };
  const diretorio = cadeia(buf.readUInt32LE(48), fat, lerSetor, nSetores);
  const entradas: { nome: string; tipo: number; inicio: number; tamanho: number }[] = [];
  for (let i = 0; i + 128 <= diretorio.length; i += 128) {
    const e = diretorio.subarray(i, i + 128), n = e.readUInt16LE(64);
    entradas.push({ nome: n >= 2 && n <= 64 ? e.toString("utf16le", 0, n - 2) : "", tipo: e[66], inicio: e.readUInt32LE(116), tamanho: e.readUInt32LE(120) });
  }
  // Documento protegido por senha no formato novo (.xlsx com senha) usa o mesmo disco
  if (entradas.some((e) => e.nome === "EncryptedPackage")) throw new ErroXls("A planilha tem senha. Retire a senha no Excel e envie de novo.");
  const pasta = entradas.find((e) => e.tipo === 2 && e.nome === "Workbook");
  if (!pasta) throw new ErroXls(entradas.some((e) => e.nome === "Book")
    ? "Formato do Excel 95 ou mais antigo. No Excel, use “Salvar como” e escolha .xlsx."
    : "Arquivo inválido: não é uma planilha do Excel.");
  if (pasta.tamanho >= buf.readUInt32LE(56)) return cadeia(pasta.inicio, fat, lerSetor, nSetores).subarray(0, pasta.tamanho);
  // Pasta pequena: fica nos minissetores, dentro do espaço da entrada raiz
  const raiz = entradas.find((e) => e.tipo === 5);
  if (!raiz) throw new ErroXls(QUEBRADO);
  const espaco = cadeia(raiz.inicio, fat, lerSetor, nSetores);
  const miniFat = cadeia(buf.readUInt32LE(60), fat, lerSetor, nSetores);
  return cadeia(pasta.inicio, miniFat, (n) => espaco.subarray(n * mini, (n + 1) * mini), Math.ceil(espaco.length / mini)).subarray(0, pasta.tamanho);
}

/* ───────── Os registros (BIFF8) ───────── */

interface Registro { tipo: number; dados: Buffer; /** Onde começa cada continuação dentro de `dados` */ cortes: number[] }
function registros(p: Buffer): Registro[] {
  const saida: Registro[] = [];
  for (let i = 0; i + 4 <= p.length;) {
    const tipo = p.readUInt16LE(i), n = p.readUInt16LE(i + 2), dados = p.subarray(i + 4, i + 4 + n);
    i += 4 + n;
    const ultimo = saida[saida.length - 1];
    // A tabela de textos passa do tamanho de um registro e continua nos seguintes: só ela precisa ser emendada
    if (tipo === 0x3c && ultimo?.tipo === 0xfc) { ultimo.cortes.push(ultimo.dados.length); ultimo.dados = Buffer.concat([ultimo.dados, dados]); }
    else saida.push({ tipo, dados, cortes: [] });
  }
  return saida;
}

/** A tabela de textos da pasta. O texto cortado entre dois registros recomeça com um byte que diz se é de 1 ou 2 bytes por letra */
function textos({ dados: d, cortes }: Registro): string[] {
  const saida: string[] = [];
  const total = d.readUInt32LE(4), fronteira = new Set(cortes);
  let i = 8;
  while (saida.length < total && i + 3 <= d.length) {
    let faltam = d.readUInt16LE(i);
    let opcoes = d[i + 2];
    i += 3;
    const trechos = opcoes & 8 ? d.readUInt16LE(i) : 0; if (opcoes & 8) i += 2;
    const extra = opcoes & 4 ? d.readUInt32LE(i) : 0; if (opcoes & 4) i += 4;
    let t = "";
    while (faltam > 0 && i < d.length) {
      if (fronteira.has(i)) { opcoes = d[i]; i++; }
      const larga = opcoes & 1 ? 2 : 1, corte = cortes.find((c) => c > i) ?? d.length;
      const n = Math.min(faltam, Math.floor((corte - i) / larga));
      if (n <= 0) break;
      t += larga === 2 ? d.toString("utf16le", i, i + n * 2) : d.toString("latin1", i, i + n);
      i += n * larga; faltam -= n;
    }
    i += trechos * 4 + extra;
    saida.push(t);
  }
  return saida;
}
/** Texto solto num registro: o tamanho (1 ou 2 bytes), o byte de opções e as letras */
function textoCurto(d: Buffer, i: number, tamanhoEm: 1 | 2): string {
  if (i + tamanhoEm + 1 > d.length) return "";
  const n = tamanhoEm === 1 ? d[i] : d.readUInt16LE(i), larga = d[i + tamanhoEm] & 1, ini = i + tamanhoEm + 1;
  return larga ? d.toString("utf16le", ini, Math.min(d.length, ini + n * 2)) : d.toString("latin1", ini, Math.min(d.length, ini + n));
}
/** O número compacto: inteiro de 30 bits ou a metade alta de um número comum, dividido por 100 ou não */
function rk(v: number): number {
  let n: number;
  if (v & 2) n = v >> 2;
  else { const b = Buffer.alloc(8); b.writeUInt32LE((v & 0xfffffffc) >>> 0, 4); n = b.readDoubleLE(0); }
  return v & 1 ? Number((n / 100).toFixed(10)) : n;
}

/** Todas as abas de planilha do .xls, na ordem */
export function lerXlsAbas(buf: Buffer): { nome: string; tabela: Tabela }[] {
  try { return lerAbas(buf); } catch (e) { throw e instanceof ErroXls ? e : new ErroXls(QUEBRADO); }
}
function lerAbas(buf: Buffer): { nome: string; tabela: Tabela }[] {
  const lidos = registros(pastaDeTrabalho(buf));
  if (lidos[0]?.tipo !== 0x809 || lidos[0].dados.readUInt16LE(0) !== 0x600) throw new ErroXls("Formato do Excel 95 ou mais antigo. No Excel, use “Salvar como” e escolha .xlsx.");
  if (lidos.some((r) => r.tipo === 0x2f)) throw new ErroXls("A planilha tem senha. Retire a senha no Excel e envie de novo.");
  const sst = lidos.find((r) => r.tipo === 0xfc);
  const comuns = sst ? textos(sst) : [];
  // Cada BOF depois do primeiro abre uma folha, na ordem dos nomes; gráfico e macro também são folhas
  const nomes = lidos.filter((r) => r.tipo === 0x85).map((r) => ({ nome: textoCurto(r.dados, 6, 1), planilha: (r.dados[5] & 0x0f) === 0 }));
  const abas: { nome: string; tabela: Tabela }[] = [];
  let folha = -1, nivel = 0, tabela: Tabela = [];
  let formula: [number, number] | null = null;
  const por = (l: number, c: number, v: Celula) => {
    const linha = (tabela[l] ??= []);
    while (linha.length < c) linha.push(null);
    linha[c] = typeof v === "string" && v.trim() === "" ? null : v;
  };
  for (const { tipo, dados: d } of lidos.slice(1)) {
    if (tipo === 0x809) { if (nivel++ === 0) { folha++; tabela = []; } continue; }
    if (tipo === 0x0a) {
      if (nivel > 0 && --nivel === 0 && nomes[folha]?.planilha) abas.push({ nome: nomes[folha].nome, tabela: Array.from(tabela, (l) => l ?? []) });
      continue;
    }
    if (nivel !== 1) continue; // o gráfico dentro da folha
    if (tipo === 0x207) { if (formula) por(formula[0], formula[1], textoCurto(d, 0, 2)); formula = null; continue; }
    if (d.length < 6) continue;
    const l = d.readUInt16LE(0), c = d.readUInt16LE(2);
    if (tipo === 0xfd) por(l, c, comuns[d.readUInt32LE(6)] ?? null);
    else if (tipo === 0x204) por(l, c, textoCurto(d, 6, 2));
    else if (tipo === 0x203) por(l, c, d.readDoubleLE(6));
    else if (tipo === 0x27e) por(l, c, rk(d.readInt32LE(6)));
    else if (tipo === 0xbd) for (let k = 0; 4 + k * 6 + 6 <= d.length - 2; k++) por(l, c + k, rk(d.readInt32LE(4 + k * 6 + 2)));
    else if (tipo === 0x205) por(l, c, d[7] ? null : d[6] ? "sim" : "não");
    else if (tipo === 0x06) {
      // O último valor da fórmula: número, ou a marca de que o texto vem no registro seguinte
      if (d.readUInt16LE(12) !== 0xffff) por(l, c, d.readDoubleLE(6));
      else if (d[6] === 0) formula = [l, c];
      else if (d[6] === 1) por(l, c, d[8] ? "sim" : "não");
    }
  }
  if (!abas.length) throw new ErroXls("A planilha não tem nenhuma aba. Confira o arquivo.");
  return abas;
}
