# Detalhes do lançamento igual ao Conta Azul (Contas a receber e Contas a pagar)

Pedido do Edione (10/12, 19:56): o jeito de entrar numa conta a receber ainda não está igual ao Conta Azul. Ele quer
o mesmo cuidado no Contas a pagar: entrar na conta, sair dela e ver os detalhes, com tudo igual ao Conta Azul.

Regra fixa (doc do projeto `claude/regra-cada-clique-funciona.md`): copiar o desenho não basta. Cada botão tem que
funcionar de verdade. Cada parte traz uma tabela "o que cada clique faz", e nenhum botão fica sem ação.

Os prints do Conta Azul servem só para olhar. Não entram no repositório nem no PR.

> Gravado como veio no pedido. Só os números de documento e de conta dos prints, que são dados reais, viraram
> "N" ou "…".

## Como o Conta Azul faz (olhado em 10/12 à noite)

### Entrar e sair

- **Clique na linha.** Abre o detalhe por cima da tela inteira, que é um painel de largura total e não uma gaveta
  lateral estreita. O clique vale para qualquer ponto da linha, menos a caixa de seleção e o menu de ações.
- **O que fica por baixo.** A lista continua montada. O endereço ganha só um parâmetro na consulta e não navega para
  outra página.
- **Formas de sair.** Botão "Voltar" (rodapé, à esquerda), X no canto superior direito ou tecla Esc.
- **Ao voltar.** A lista volta exatamente como estava: mesmo período, mesmos filtros, mesma busca, mesma página e
  mesma posição de rolagem. Nada recarrega do zero.
- **Dica no resumo.** Passar o mouse no "Resumo do lançamento" mostra uma dica com o documento (Venda N), a categoria
  e o cliente.
- **Período lembrado.** O Conta Azul guarda o último período escolhido em cada lista. No Contas a pagar, abriu com o
  período usado antes.

### Detalhe de uma conta sem parcelas ("Detalhes da receita", com "Venda: N" ao lado do título)

1. **Informações de lançamento.**
   - Cliente: link azul para o cadastro.
   - Tipo de receita (Venda).
   - Data de competência.
   - Categoria: com o lápis para editar ali mesmo; com rateio, mostra "2 informadas".
   - Centro de custo: com lápis.
   - Código de referência: com o ícone "?".
   - Vencimento.
   - Descrição: com lápis.
   - Valor total: grande, à direita.
2. **Informações detalhadas do recebimento.** Uma tabela com uma linha por recebimento.
   - Colunas: Vencimento, Forma de pagamento, Conta, Valor R$, Juros/Multa R$, Desconto/Tarifas R$ e Situação.
   - No fim da linha, o ícone do boleto (quando há boleto) e o botão "Ações ▾".
   - Ações da conta em aberto: Gerar cobrança, Informar recebimento, Editar, Marcar como perda, Renegociar.
   - Ações da conta recebida: Acessar cobrança, Enviar cobrança, Editar recebimento, Desfazer conciliação (no Frivo,
     "Estornar recebimento"), Emitir recibo.
   - Abaixo da linha, um quadro que abre e fecha com "Valor em aberto (R$)" e "Valor recebido (R$)" lado a lado,
     detalhados por Parcelas, Descontos, Juros, Multas e Tarifas.
3. **Observações**, com o botão "Inserir observação". Abre e fecha.
4. **Anexos**, com o botão "Inserir anexos". Abre e fecha.
5. **Informações de categoria e centro de custo.** Abre e fecha, e mostra o rateio.
6. **Rodapé fixo.**
   - À esquerda: "Voltar".
   - À direita: "Editar" e a ação principal em verde, que muda com a situação. Em aberto, a ação é "Informar
     recebimento"; recebida, é "Emitir recibo".

### Detalhe de uma parcela ("Detalhes da parcela 2/3", com "Venda: N")

1. **Informações sobre a competência.**
   - A frase "Esta é a parcela 2/3. Para mais detalhes e ações relacionadas à competência, acesse diretamente a
     venda", com um link que abre o lançamento inteiro.
   - Cliente, Categoria (lápis), Centro de custo (lápis), Data de competência e Recorrente (Sim/Não).
2. **Informações detalhadas do recebimento.**
   - Parcela (2/3), Vencimento, Descrição (lápis) e "Valor da parcela" grande à direita, com o ícone "?".
   - Depois, a mesma tabela e o mesmo quadro de valores da conta sem parcelas.
3. **Rodapé.**
   - Voltar.
   - "Outras ações ▾", em dois grupos: "Ações da parcela" (Adicionar anexos, Adicionar observação) e "Outras ações"
     (Visualizar lançamento, Editar lançamento).
   - A ação principal em verde: Emitir recibo ou Informar recebimento.

### Contas a pagar

O mesmo desenho, com "Detalhes da despesa" ou "Detalhes da parcela 6/12" e "Compra: …" ao lado do título.

- Fornecedor no lugar de Cliente.
- "Informações detalhadas do pagamento", com o botão "Vincular a um boleto DDA". No Frivo, o DDA não existe, então
  esse botão não entra.
- Colunas da tabela: Desconto R$ (sem Tarifas). Valor em aberto e "Valor pago".
- Situação "Em aberto" com o ícone de relógio quando está agendado.
- Ações da parcela em aberto: Informar pagamento, Desmarcar (ou Marcar) como agendado, Editar.
- Rodapé: Voltar, Outras ações ▾ e "Informar pagamento" em verde.

## Como o Frivo está hoje (produção, 10/12)

- **Contas a receber.**
  - Clicar na linha abre uma gaveta estreita à direita, de um terço da tela, com outro desenho: um topo com o número
    (CR-…) e o cliente, depois Origem, Dados da conta em duas colunas, Recebimentos, Documentos e Histórico.
  - O rodapé tem só Voltar e Editar. Não há ação principal (Informar recebimento ou Emitir recibo), não há "Ações" na
    linha do recebimento e não há o quadro de valores em aberto e recebido.
  - O "Ver detalhes" do menu ⋮ abre a mesma gaveta.
- **Contas a pagar.** No P6, "Ver detalhes" leva a outra página (`/financeiro/contas-pagar/[id]`). Ou seja, os dois
  lados não entram do mesmo jeito.

## O que fazer

1. Um componente só para os dois lados, "Detalhe do lançamento", com as variações receita/despesa e conta/parcela. É
   painel de largura total por cima da lista, como no Conta Azul, com a lista intacta por baixo. Usar um parâmetro na
   URL (por exemplo, `?conta=ID`), para funcionar o voltar do navegador, o link direto e o recarregar. A página
   `/financeiro/contas-pagar/[id]` e a do receber, se existir, passam a abrir a lista com o painel aberto, para os
   links antigos continuarem funcionando.
2. Seções, ordem e rótulos iguais aos do Conta Azul descritos acima. Lápis só onde o Conta Azul tem lápis (categoria,
   centro de custo e descrição), editando ali mesmo, com as mesmas regras e permissões do Editar.
3. "Ações ▾" em cada linha de recebimento ou pagamento, com os itens do Conta Azul na ordem dele. Cada item chama o
   fluxo que já existe no Frivo (Informar recebimento, Gerar/Enviar cobrança, boleto do Inter, Renegociar, Marcar
   como perda, Estornar, Emitir recibo, Agendado). Nada novo sem ligação.
4. Rodapé fixo: Voltar | Editar ou Outras ações ▾ | a ação principal em verde, conforme a situação.
5. Voltar, X e Esc devolvem a lista exatamente como estava: período, filtros, busca, página, rolagem e linhas
   selecionadas. Medir isso com teste.
6. Dica ao passar o mouse no resumo da linha: documento, categoria e cliente.
7. Lembrar o último período escolhido em cada lista (por usuário). Ver se já existe.
8. O que só o Frivo tem fica no lugar natural, sem tomar o lugar de um bloco do Conta Azul.
   - Origem (OS, contrato, PMOC, fatura) vira um link no topo, ao lado do documento ("Venda: N" → "OS 1220",
     "Contrato …").
   - Documentos (boleto PDF, NFS-e) entram pelo ícone do boleto e pelas Ações da linha.
   - O Histórico vira uma seção que abre e fecha, depois de Anexos.
9. Celular (390): o painel ocupa a tela, as seções empilham e o rodapé continua fixo.
10. Ligação com o operacional, que é o Frivo nativo. Quando a conta veio de uma OS, o link da origem abre a OS. Na OS,
    a aba Cobrança abre este mesmo painel. Um componente só, nos dois lugares.

Entregar em PR com os prints antes e depois (1366 e 390), com dados fictícios da base de demonstração, e com a tabela
"o que cada clique faz". Começar pelo receber, depois o pagar, num PR cada, ou num só se ficar pequeno. SQL, se
precisar, deve ser só aditivo, num arquivo em `prisma/sql`.

## Complemento (10/12, depois de mais 5 prints do Conta Azul, só para referência)

- **(a) Os painéis do Conta Azul empilham.** Da lista, abre Detalhes; do Detalhes, abre Informar recebimento ou
  Editar lançamento por cima. Cancelar, Voltar e Esc voltam um nível só (do Editar para o Detalhes, do Detalhes para a
  lista). O endereço guarda cada nível num parâmetro. Faça igual.
- **(b) Informar recebimento** (r09, r10): painel "Informações do recebimento", com a frase sobre recebimento total ou
  parcial. Campos: Valor da parcela (travado), Data do recebimento\*, Forma de recebimento, Conta\*, Valor recebido\*
  (?), Juros\*, Multa\*, Desconto\*, Tarifa\*, e "Total Recebido" grande à direita. Depois, Observações e Anexos (abre e
  fecha). Rodapé: Cancelar | Outras ações (Confirmar e emitir recibo) | Confirmar recebimento, em verde. No pagar é o
  mesmo, com "pagamento".
- **(c) Editar lançamento** (r11, r12): Informações do lançamento (Cliente, Competência, Descrição, Valor; o que veio
  de venda fica travado), Habilitar rateio + Categoria + Centro de custo + Código de referência, e "Saldo em aberto" à
  direita. Depois, a tabela de rateio, Condição de pagamento (Parcelamento, Vencimento, Forma, Conta de recebimento,
  Recebido), Previsão de recebimento (Vencimento previsto, Juros, Multa, Desconto, Tarifa, Valor a receber) e as abas
  Observações/Anexo. Rodapé: Voltar | Salvar ▾. Compare com o Editar do Frivo e iguale o que faltar, usando o
  formulário comum que já existe.
- **(d) r08:** dica ao passar o mouse no resumo da linha da lista.

**Pedido novo do Edione (20:04):** não se limite ao que ele aponta. Varra todas as telas e funcionalidades do Contas
a receber e do Contas a pagar (lista, detalhe, nova, editar, informar, lote, filtros, colunas, relatórios, importar,
imprimir), clicando em tudo, entrando e saindo. Liste no documento cada diferença com o Conta Azul e corrija.
