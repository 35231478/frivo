# ISS por município e retenções (IR, PIS, COFINS, CSLL, INSS): o Frivo e o Conta Azul (17/12)

Conferência do que já entrou e do que falta. **Só o registro: nada foi construído neste documento.**

Fontes:
- **Frivo:** o código da master de 17/12 (arquivos citados em cada linha).
- **Conta Azul:** a Central de Ajuda (ajuda.contaazul.com), links no fim.
  - A Central não diz tudo. Quando um tema não tem página, a linha diz "a Central não trata"; isso não quer dizer que o Conta Azul não faça.
  - Prints do Conta Azul não entram aqui.

## Resumo

O que o Frivo já tem cobre o essencial do Conta Azul no ISS e na conta a receber.
- **ISS por município:**
  - a regra fica por cidade, na tabela de Dados fiscais;
  - o local de prestação é deduzido da OS, do orçamento, do contrato ou do cliente;
  - a NFS-e separa as notas por regra.
- **Retenções:**
  - entram no faturamento (OS, orçamento, medição do contrato e Faturar o mês);
  - a conta a receber e o boleto saem pelo líquido.

O que falta, em ordem de impacto:

1. **A NFS-e não leva as retenções federais.** Só o ISS retido vai para o PlugNotas. IR, PIS, COFINS, CSLL e INSS ficam na fatura e na conta a receber, mas não na nota. No Conta Azul eles saem na nota (no Padrão Nacional, PIS, COFINS e CSLL agrupados como CSRF).
2. **Nenhuma regra automática de quando reter.** Quem decide é a caixinha "reter" do serviço ou da cidade.
   - O Conta Azul decide pelo regime do cliente (Simples, Regime Normal, Órgão Público) e por limites:
     - PIS/COFINS/CSLL: "sempre", "acima de R$ 215,05 na nota" ou "nunca";
     - IRRF: "sempre", "imposto acima de R$ 10,00" ou "nunca";
     - IRRF de órgão público: 4,80%.
   - O Frivo já guarda "optante pelo Simples" no cliente, mas as retenções não usam esse dado. "Órgão público" não existe no cadastro.
3. **O município de incidência não vai na nota.** Com ISS retido, o Conta Azul usa o município da prestação; o Frivo manda só a cidade do tomador.
4. **Retenção na nova receita avulsa.** Financeiro › Contas a receber › Nova não tem retenção; só o faturamento tem. *Feito em 17/12.*
5. **O orçamento calcula o ISS pela alíquota da empresa.** Ele não usa a regra da cidade do local. O valor do ISS no orçamento pode diferir do da fatura.
6. **Relatório de retenções e DRE.**
   - Não há relatório do que foi retido por mês, imposto e cliente: é o que o contador pede para conferir as guias.
   - A DRE conta a receita pelo valor recebido (líquido), sem mostrar as retenções como dedução.
   - O Conta Azul tem ao menos a orientação de lançar ISS e INSS retidos como dedução na DRE (só o título do artigo foi visto).
7. **Retenção como tomador (contas a pagar).** Quando a empresa contrata um serviço e precisa reter do fornecedor, o Frivo não tem onde marcar. A Central do Conta Azul não trata.

## Comparação, tema por tema

Legenda: **Tem** = o Frivo já faz; **Parcial**; **Falta**; **Sem par** = o Conta Azul não documenta.

### 1. ISS por município

| Tema | Frivo | Conta Azul | Situação |
|---|---|---|---|
| Onde fica a regra da cidade | Configurações › Dados fiscais › ISS por município: uma linha por cidade, com alíquota (vazia = a do serviço), ISS retido e as retenções federais da cidade (`iss_municipios`, `lib/fiscal/iss-municipio.ts`). | No cadastro do serviço, "Impostos municipais": para cada cidade, local de prestação, ISS retido, responsável pelo recolhimento e alíquota. | **Tem** (organizado por cidade e não por serviço; o efeito é o mesmo) |
| Sem regra para a cidade | Vale o cadastro do serviço; sem alíquota no serviço, a da empresa. | Repete a alíquota e a retenção da última NFS-e (do contrato ou da empresa); sem nenhuma, a nota sai sem alíquota. | **Tem** (o Frivo é mais previsível) |
| Local de prestação | Deduzido, nesta ordem: local da OS › do orçamento › do contrato (quando todos os locais ficam na mesma cidade) › cidade do cliente. | Campo na venda, vindo da cidade da empresa e alterável à mão; ao mudar, recalcula. | **Tem** (deduzido; não há campo para trocar na mão na fatura) |
| Venda com mais de um serviço | Cada linha usa a regra dela; cidades com regra própria saem em notas separadas. | Vale só o primeiro serviço. | **Tem** (além do Conta Azul) |
| ISS retido só para um cliente | Pela cidade (todos os clientes da cidade) ou pelo serviço. Não há retido por cliente. | Criar um serviço só para esse cliente. | **Parcial** (o mesmo contorno do Conta Azul) |
| Município de incidência na NFS-e | Vai explícito (`codigoCidadeIncidencia`): padrão o município do prestador (LC 116, art. 3º); exceção marcada na cidade ou no serviço, o local da prestação. O local vai na discriminação como informação. | Padrão Nacional: sem retenção, município do prestador; com retenção, município da prestação (automático). | **Feito (17/12, item 2)** |
| Código de tributação municipal e tributação por cidade | Ficam no serviço, iguais em todas as cidades (decisão de 01/12, `docs/anotacoes-01-12-fiscal-municipio.md`). | "Código de serviço municipal" no serviço; a Central não trata o caso por cidade. | **Sem par** |
| ISS no orçamento | A alíquota da cidade onde o ISS é devido, pela mesma regra da nota (`lib/orcamentos/iss-orcamento.ts`): padrão o município do prestador; exceção marcada na cidade, o local (unidade do "Para:" ou cidade do cliente). Sem alíquota na regra, a da empresa. Congelada no orçamento; a edição oferece atualizar. | A venda recalcula pelo local de prestação. | **Feito (17/12, item 4)** |

### 2. Retenções federais (IR, PIS, COFINS, CSLL, INSS)

| Tema | Frivo | Conta Azul | Situação |
|---|---|---|---|
| Onde se configura | No serviço: "reter" + alíquota de cada imposto (`Servico.retIr…retInss`, `aliquotaIR…INSS`). Na cidade: só "reter" (a alíquota é a do serviço). | Regra global em Configurações de notas fiscais › NFS-e › "Regras de automatização de impostos de NFS-e" (só Regime Normal), com as alíquotas do serviço. | **Tem** (por serviço e cidade, em vez de global) |
| Alíquotas padrão sugeridas | Nenhuma: cada serviço tem as suas. | PIS 0,65%, COFINS 3%, CSLL 1%, IRRF 1,5%, IRRF órgão público 4,8%, editáveis. | **Falta** (sugestão na tela do serviço) |
| Regime do cliente decide | Não. O cliente tem "optante pelo Simples" (`Cliente.optanteSimples`), mas as retenções não o leem. Não existe "órgão público". | O cliente precisa ter o regime marcado (Simples, Regime Normal, Órgão Público). Cliente do Simples não sofre PIS/COFINS/CSLL; o IRRF pode valer. | **Falta** |
| Limites | Nenhum: marcou, retém qualquer valor (`lib/financeiro/retencoes.ts`). | PIS/COFINS/CSLL: sempre, acima de R$ 215,05 na nota, ou nunca. IRRF: sempre, imposto acima de R$ 10,00, ou nunca. Os três sociais andam juntos. | **Falta** |
| Empresa do Simples Nacional | Sem regra: o que estiver marcado vale. | No Simples, a NFS-e não destaca impostos federais; a tela de regras nem aparece. | **Falta** (avisar ou impedir quando o emitente é do Simples) |
| INSS (cessão de mão de obra) | Retém com a alíquota do serviço, como os outros. | Campo INSS no serviço; a Central não explica a regra de retenção. | **Tem** (no mesmo nível) |

### 3. O que as retenções mudam

| Tema | Frivo | Conta Azul | Situação |
|---|---|---|---|
| Valor líquido da cobrança | A fatura guarda alíquotas e total (`Medicao.ret*Aliquota`, `valorRetencoes`); a conta a receber e o boleto saem pelo líquido. A gaveta da conta mostra o detalhe. | "O valor líquido da venda já reflete as retenções"; a cobrança é pelo líquido. | **Tem** |
| Onde as retenções entram | Faturar OS e orçamento (`lib/faturamento/faturar-server.ts`), medição do contrato, Faturar o mês, sugestão na fatura e prévia no contrato (`lib/financeiro/retencoes-server.ts`). | Venda avulsa e recorrente (contrato). | **Tem** |
| Nova receita avulsa | Chave "Reter impostos na fonte?" com a mesma grade do faturamento (`GradeRetencoes`); a conta sai pelo líquido e guarda alíquotas, valor da nota e total retido (`ContaReceber.ret*Aliquota`, `valorBruto`, `valorRetencoes`). | A venda avulsa calcula. | **Feito** (17/12) |
| NFS-e | Só o ISS retido (`lib/nfse/servico.ts`: `iss.retido` e `responsavelRetencao`). | Os federais retidos vão na nota; no Padrão Nacional, PIS, COFINS e CSLL aparecem juntos como CSRF no PDF e separados no XML. | **Falta** |
| Mudar o contrato depois | A fatura nova usa a regra do momento; fatura já gerada não muda. | Igual; tem "Editar todas as próximas vendas do contrato". | **Tem** |
| Relatório de retenções | Não há. | A Central não tem artigo dedicado. | **Feito**: Relatórios > Análise financeira > Retenções na fonte, por mês, imposto e cliente, com Excel (`lib/financeiro/relatorio-retencoes.ts`). Inclui a receita avulsa com retenção (Nova receita), marcada como "Receita avulsa". |
| DRE | Receita pelo valor recebido (líquido); retenções não aparecem como dedução (`lib/financeiro/dre-server.ts`). | Há artigo sobre configurar ISS e INSS retidos como dedução da receita na DRE (só o título foi visto). | **Feito**: na visão por competência a receita bruta vai pelo valor da nota e as retenções entram em Deduções, uma linha por imposto; o resultado não muda. A visão de caixa continua pelo recebido. |

### 4. Retenção quando a empresa é tomadora (contas a pagar)

| Tema | Frivo | Conta Azul | Situação |
|---|---|---|---|
| Reter do fornecedor (IR, PIS, COFINS, CSLL, INSS, ISS) | Não existe na conta a pagar nem na nota de compra. | A Central não trata. | **Sem par** (falta no Frivo; não dá para dizer se o Conta Azul tem) |

## Para construir depois (sugestão de ordem, um tema por PR)

1. **Retenções federais na NFS-e.** Levar IR, PIS, COFINS, CSLL e INSS retidos de cada nota para o PlugNotas, com o valor da fatura. Só código, sem SQL.
2. **Regime do cliente nas retenções.**
   - Usar o "optante pelo Simples" que o cliente já tem.
   - Criar "órgão público" no cliente (SQL aditivo: uma coluna opcional).
   - Na empresa, a regra global do Conta Azul: "sempre / acima do limite / nunca" para PIS-COFINS-CSLL juntos e para o IRRF (SQL aditivo em `configuracoes`).
   - O serviço e a cidade continuam dizendo o que é retível.
3. **Município de incidência na NFS-e.** Feito em 17/12 com a correção do Edione: na Termofrio todo ISS é 5% e devido a Senador Canedo (município do prestador), mesmo com o serviço feito na cidade do cliente. A nota informa o município de incidência pela regra de Dados fiscais (padrão: prestador; exceção marcada na cidade ou no serviço: local da prestação), e o local vai como informação.
4. **Relatório de retenções** por mês, imposto e cliente, a partir das faturas. A DRE ganha a linha de deduções. **Feito.**
5. **ISS do orçamento pela regra da cidade** do local escolhido. **Feito**: a mesma regra de incidência da nota. Na Termofrio, uma OS em Goiânia sai com 5% de Senador Canedo.
6. **Alíquotas padrão sugeridas** no serviço (PIS 0,65%, COFINS 3%, CSLL 1%, IR 1,5%).
7. **Retenção na conta a pagar** (empresa tomadora): pede conversa antes. A Central do Conta Azul não ajuda a definir.

## Links da Central do Conta Azul

- ISS que saiu diferente, prioridade e município de incidência: https://ajuda.contaazul.com/hc/pt-br/articles/48941915563405
- Contrato sem retenção de ISS (serviço só para um cliente): https://ajuda.contaazul.com/hc/pt-br/articles/49670245243277
- Campos do serviço para calcular impostos (regime do cliente): https://ajuda.contaazul.com/hc/pt-br/articles/45973498650381
- Local da prestação e impostos: https://ajuda.contaazul.com/hc/pt-br/articles/45974872985613
- Cálculo de impostos na venda de serviço (valor líquido): https://ajuda.contaazul.com/hc/pt-br/articles/32252428460429
- Automatização de impostos federais (alíquotas padrão): https://ajuda.contaazul.com/hc/pt-br/articles/45657313269645
- Retenção de IRRF: https://ajuda.contaazul.com/hc/pt-br/articles/45657269715341
- Retenção de PIS, COFINS e CSLL (R$ 215,05): https://ajuda.contaazul.com/hc/pt-br/articles/45657209421581
- Contrato: alterar a retenção de PIS, COFINS, CSLL e IRRF: https://ajuda.contaazul.com/hc/pt-br/articles/51065965533837
- PIS, COFINS e CSLL juntos como CSRF: https://ajuda.contaazul.com/hc/pt-br/articles/44695216463629
- Cliente: optante pelo Simples e órgão público: https://ajuda.contaazul.com/hc/pt-br/articles/115007916448
