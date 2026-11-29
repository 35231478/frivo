# Projetos / obras — O-4, PR A: o plano de recebimento e a forma de faturamento da obra

A O-4 (medições e recebimento) veio antes da O-3 a pedido do dono: a obra real é paga por medição. Ela tem três PRs:
- **PR A (este):** o plano de recebimento e a forma de faturamento por obra;
- **PR B:** as medições, o boletim e a aprovação;
- **PR C:** as contas a receber da medição, as pendências e o resumo.

**Reusa o financeiro que existe.** Antes de desenhar, o PR leu como o sistema já fatura: a medição de Serviços e
contratos, as contas a receber, a fatura, os perfis de faturamento, o boleto e a NFS-e.
- As contas da obra **são contas a receber do sistema** (`ContaReceber`). Não há um segundo financeiro.
- Boleto, baixa, recebimento parcial, parcelamento, perda, renegociação, cobrança e NFS-e funcionam nelas como em qualquer
  outra conta.
- A medição antiga continua como está.

🔵 **SQL aditivo e idempotente:** `prisma/sql/2027-03-16_projetos_o4_recebimento.sql`, por cima dos SQLs da O-1 e da O-2.
- **Uma tabela nova:** `projeto_parcelas` (as linhas do plano).
- **Colunas opcionais** em `projetos` (`plano_recebimento`, `divisao_tipo`, `divisao_materiais`, e `faturamento` com o
  padrão `SERVICO`, o que toda obra já fazia).
- **Colunas opcionais** em `contas_receber` (`projeto_id`, `projeto_parcela_id`, `projeto_documento`). A conta que já
  existe fica sem obra.
- **Nenhum enum**, nenhuma linha alterada e nenhum perfil tocado.
- **Conferido:** aplicado duas vezes, as colunas, a tabela, os índices e as chaves novos são iguais aos do Prisma
  (`sql-projetos-o4-recebimento`).

Prints com dados fictícios em `docs/prints/projetos-o4-recebimento/`, a 390 px e a 1366 px.

## A permissão

**Projetos › Medições** (`projetos.medicoes`, o rótulo "Medições" que o sistema já usa) é nova no módulo Projetos.
- Ela grava o plano de recebimento e a forma de faturamento. No PR B, também vai emitir medições.
- **Perfis existentes:** nenhum ganha. Nenhum UPDATE em perfis: o dono liga.
- **Administrador:** tem sempre.
- **Ver o plano** pede Projetos › Visualizar.

## O plano de recebimento (aba Financeiro)

| Plano | Linhas | O que vira conta a receber |
|---|---|---|
| **Por medição** | nenhuma | Só as medições (PR B) |
| **Entrada + parcelas** | entrada e parcelas | Cada linha |
| **Tudo na entrega** | uma linha, já com o valor fechado no fim previsto | A linha |
| **Misto (entrada + medições)** | a entrada | A entrada; o resto vem das medições (o desconto da entrada nas medições é do PR B) |

- **Cada linha vira conta a receber PREVISTA:**
  - ligada à obra e à linha;
  - número CR-N pelo contador;
  - cliente da obra;
  - descrição "Entrada — OBR-1 Sede", "Parcela 2/3 — …" ou "Na entrega — …";
  - evento "Criada" na linha do tempo da conta.
  - No contas a receber, a origem aparece como **Obra OBR-N**, com o link para a aba Financeiro da obra.
- **Editável enquanto não recebida:**
  - mudar o vencimento ou o valor muda a conta (evento "Editada");
  - a linha que sai do plano cancela a conta, com o motivo "Saiu do plano de recebimento da obra OBR-N";
  - trocar o plano tira as linhas que ele não aceita;
  - a tela pede confirmação antes de cancelar.
- **A linha travada** não muda nem sai: a conta tem recebimento (total ou parcial), boleto vivo, nota fiscal, ou foi
  parcelada, renegociada ou lançada como perda. É a mesma regra do "Cancelar" do contas a receber. A tela mostra a linha
  bloqueada, com o motivo.
- **Gerar entrada e parcelas:**
  - entrada em % ou em valor (ou sem entrada);
  - parcelas mensais iguais, a partir da primeira data;
  - **o centavo que sobra fica na última parcela**, e a soma é sempre o total;
  - o dia que não existe no mês vira o último (31/01 + 1 mês = 28/02);
  - substitui as linhas da tela, para a pessoa conferir e salvar.
- **O total contra o valor fechado:**
  - só **avisa**: "O plano soma R$ X: R$ Y acima (abaixo) do valor fechado";
  - no Misto, avisa se a entrada passa do valor fechado;
  - o card do valor fechado mostra **"Pelas medições: R$ Z"** (Por medição e Misto).
- **A forma antiga da O-1** (texto: medição, parcelas, à vista…) só sugere o plano na primeira vez. Nada é convertido no
  banco.
- **Trilha da obra** ("Alterou o recebimento"): o plano, cada linha nova, mudada ou que saiu, a forma de faturamento e a
  observação.
- **Caminho curto:** a obra de entrada + saldo escolhe o plano, gera as linhas e salva. Medição não aparece.

## A forma de faturamento

- **Tudo como serviço** (o padrão): um documento por cobrança.
- **Materiais e equipamentos separados da mão de obra:** **duas contas por cobrança** (materiais e equipamentos; serviços).
  - **Divisão em %** de materiais (abaixo de 100%), ou **em valor** de materiais na obra (a fração é o valor ÷ o valor
    fechado, abaixo dele).
  - **A soma dos dois é sempre o valor da cobrança:** materiais arredondado ao centavo, e o centavo que sobra fica no
    serviço.
  - A parte zerada não vira conta.
  - Mudar a divisão refaz as contas das linhas não travadas. Com linha travada, a forma não muda (erro no campo).
  - A tela mostra a prévia na obra: "Materiais e equipamentos R$ X · Serviços R$ Y".
- **Só guarda e separa as contas.** A emissão fiscal segue o que o sistema já tem: NFS-e para serviço, como hoje. Nas
  medições do PR B, a divisão é ajustável em cada medição.

## Contas feitas à mão (os testes conferem)

| Caso | Conta |
|---|---|
| Entrada de 30% em R$ 100.000,00 e 3 parcelas | 30.000,00 + 23.333,33 + 23.333,33 + **23.333,34** = 100.000,00 |
| Entrada de R$ 100.000,00 em R$ 486.500,00 e 7 parcelas | 386.500,00 ÷ 7 = 55.214,2857 → 6 × 55.214,28 + **55.214,32** |
| 62% de materiais numa entrada de R$ 145.950,00 | materiais 90.489,00; serviço 55.461,00 |
| 33,33% de materiais em R$ 1.000,01 | 333,303… → 333,30; serviço **666,71** (o centavo fica no serviço) |
| R$ 97.300,00 de materiais numa obra de R$ 486.500,00 | 20%: na entrada de 145.950,00 → 29.190,00 + 116.760,00 |
| Misto com entrada de R$ 145.950,00 | pelas medições: 486.500,00 − 145.950,00 = 340.550,00 |

## Testes

- **`projetos-recebimento-regras`** (puro):
  - os planos e as linhas;
  - erro no campo;
  - o aviso do total;
  - a divisão (percentual e valor, a soma exata em 25 combinações, a parte zerada);
  - gerar parcelas (o centavo na última, a soma exata em 16 combinações, os meses).
- **`projetos-recebimento-pg`** (PostgreSQL real, rotas reais):
  - as contas previstas (CR-N, descrição, evento, origem Obra) e a trilha;
  - editar, tirar e trocar o plano;
  - **a conta com recebimento parcial trava a linha** (não muda, não sai, a forma não muda; a outra linha segue livre);
  - separado (as duas contas somam, mudar a divisão refaz, voltar a serviço cancela as duas);
  - Tudo na entrega;
  - permissão, multiempresa, obra inativa.
- **`projetos-recebimento-ui`** (DOM real):
  - Tudo na entrega com o valor fechado;
  - Por medição;
  - gerar parcelas e o corpo enviado;
  - a linha travada com a conta;
  - erro no campo, da tela e do servidor;
  - a divisão e a prévia;
  - só leitura.
- **`sql-projetos-o4-recebimento`:** duas vezes, igual ao Prisma, a obra antiga nasce "tudo como serviço", a conta antiga
  sem obra, apagar a obra só solta as contas, só aditivo.
- **Testes antigos que mudaram de propósito:**
  - `projetos-regras`: a ação nova Medições em Projetos;
  - `projetos-ui`: a aba Financeiro agora tem o plano.

## Decisões de produto (para o dono confirmar)

1. **Editar o plano pede Projetos › Medições.** Ele mexe no contas a receber, e Projetos › Editar sozinho não basta.
   Nenhum perfil ganha; o administrador tem sempre.
2. **As contas do plano nascem PREVISTAS.** O financeiro libera e emite boleto ou nota como faz com as outras previsões.
3. **A divisão materiais × serviços vale também para a entrada e as parcelas** (duas contas por linha), não só para as
   medições. Na medição (PR B), ela é ajustável em cada uma.
4. **O total do plano diferente do valor fechado só avisa**, como a planilha do contrato.
5. **A linha que sai do plano cancela a conta** (não exclui): a conta fica no histórico do financeiro, com o motivo.
6. **A forma de recebimento da O-1 não é convertida:** só sugere o plano na primeira vez que a aba abre.
