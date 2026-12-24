/** "Importar" NFS-e (regras puras): o XML do Padrão Nacional e do ABRASF, um por nota, com os acentos certos. */
import { describe, expect, it } from "vitest";
import { ERRO_FORMATO, guardarXml, lerNotasEmitidas, xmlGuardado } from "@/lib/nfse/importar-xml";
import { lerArquivoXml } from "@/lib/nfse/ler-arquivo-xml";
import { compNfse, xmlAbrasf } from "./helpers/nfse-abrasf";

const nacional = (tpAmb = "1", ret = "1") => `<?xml version="1.0" encoding="UTF-8"?><NFSe xmlns="http://www.sped.fazenda.gov.br/nfse"><infNFSe Id="NFS${"3".repeat(50)}"><nNFSe>41</nNFSe><dhProc>2026-10-06T10:00:00-03:00</dhProc>
<emit><CNPJ>12345678000190</CNPJ></emit><valores><pAliqAplic>5.00</pAliqAplic></valores><DPS><infDPS><tpAmb>${tpAmb}</tpAmb><dhEmi>2026-10-06T09:59:00-03:00</dhEmi><serie>1</serie><nDPS>77</nDPS>
<toma><CNPJ>60701190000104</CNPJ><xNome>Hospital Santa Clara</xNome></toma><serv><cServ><cTribNac>140101</cTribNac><xDescServ>Manutenção</xDescServ></cServ></serv>
<valores><vServPrest><vServ>300.00</vServ></vServPrest><vDescCondIncond><vDescIncond>10.00</vDescIncond></vDescCondIncond><trib><tribMun><tpRetISSQN>${ret}</tpRetISSQN></tribMun></trib></valores></infDPS></DPS></infNFSe></NFSe>`;

describe("ler o XML da NFS-e emitida", () => {
  it("Padrão Nacional", () => {
    const [n] = lerNotasEmitidas(nacional("1", "2"));
    expect(n).toMatchObject({ numero: "41", rpsNumero: "77", rpsSerie: "1", prestadorDocumento: "12345678000190", tomadorDocumento: "60701190000104", tomadorNome: "Hospital Santa Clara",
      valorServicos: 300, valorDesconto: 10, aliquotaIss: 5, issRetido: true, codigoLc116: "14.01", codigoTributacao: "140101", discriminacao: "Manutenção", homologacao: false, cancelada: false });
    expect(n.emitidaEm.toISOString()).toBe("2026-10-06T13:00:00.000Z");
    expect(lerNotasEmitidas(nacional("2"))[0].homologacao).toBe(true);
  });
  it("ABRASF: data sem fuso é a de Brasília; 0.05 e 5.00 são a mesma alíquota; retido e cancelada", () => {
    const [n] = lerNotasEmitidas(xmlAbrasf({ numero: "122", retido: "1" }));
    expect(n).toMatchObject({ numero: "122", codigoVerificacao: "ABCD-122", rpsNumero: "9122", rpsSerie: "U", valorServicos: 300, aliquotaIss: 5, issRetido: true, codigoLc116: "14.01", discriminacao: "Manutenção & limpeza", cancelada: false });
    expect(n.emitidaEm.toISOString()).toBe("2026-10-05T12:30:00.000Z");
    expect(lerNotasEmitidas(xmlAbrasf({ numero: "1", aliquota: "5.00" }))[0].aliquotaIss).toBe(5);
    expect(lerNotasEmitidas(xmlAbrasf({ numero: "1", aliquota: "0.02" }))[0].aliquotaIss).toBe(2);
    expect(lerNotasEmitidas(xmlAbrasf({ numero: "1", cancelada: true }))[0].cancelada).toBe(true);
  });
  it("várias notas num arquivo: cada uma guarda só o XML dela, com o namespace, e ele é lido de novo", () => {
    const notas = lerNotasEmitidas(xmlAbrasf({ numero: "1" }, { numero: "2", valor: "450.50" }));
    expect(notas.map((n) => [n.numero, n.valorServicos])).toEqual([["1", 300], ["2", 450.5]]);
    expect(notas[1].xml).not.toContain("ABCD-1<");
    expect(notas[1].xml).toContain('xmlns="http://www.abrasf.org.br/nfse.xsd"');
    expect(lerNotasEmitidas(notas[1].xml)[0].numero).toBe("2");
    // com prefixo nas etiquetas
    const ns = lerNotasEmitidas(`<ns2:Lista xmlns:ns2="http://x">${compNfse({ numero: "7" }, "ns2:")}${compNfse({ numero: "8" }, "ns2:")}</ns2:Lista>`);
    expect(ns.map((n) => n.numero)).toEqual(["7", "8"]);
    expect(lerNotasEmitidas(ns[0].xml)).toHaveLength(1);
  });
  it("o que não é NFS-e tem motivo claro", () => {
    expect(() => lerNotasEmitidas("")).toThrow("vazio");
    for (const x of ["não é xml", "<nfeProc><NFe/></nfeProc>", "<Rps><Numero>1</Numero></Rps>"]) expect(() => lerNotasEmitidas(x)).toThrow(ERRO_FORMATO);
    expect(() => lerNotasEmitidas(xmlAbrasf({ numero: "", valor: "10.00" }))).toThrow("número da nota");
    expect(() => lerNotasEmitidas(xmlAbrasf({ numero: "1", valor: "0.00" }))).toThrow("valor do serviço");
  });
  it("o arquivo em ISO-8859-1 vira UTF-8, e o guardado volta igual", async () => {
    const iso = Buffer.from('<?xml version="1.0" encoding="ISO-8859-1"?><a>Manutenção</a>', "latin1");
    const texto = await lerArquivoXml(new Blob([new Uint8Array(iso)]));
    expect(texto).toBe('<?xml version="1.0" encoding="UTF-8"?><a>Manutenção</a>');
    expect(Buffer.from(xmlGuardado(guardarXml(texto))!).toString("utf8")).toBe(texto);
    expect(xmlGuardado("https://api.exemplo/nfse/xml/1")).toBeNull();
  });
});
