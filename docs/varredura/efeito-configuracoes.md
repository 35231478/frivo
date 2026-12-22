# Efeito das configurações e volta da importação (22/12/2026)

Continuação da caçada de cadastros e configurações: cada configuração que tinha sido conferida só na gravação foi
conferida na tela onde vale. Base de QA (`frivo_qa`, dados fictícios); nada rodou no banco de produção. Prints em
`prints/efeito-configuracoes/` (antes = master, depois = este PR), 1440 e 390.

## Corrigidos neste PR

### E-1. Impressão da OS: seis seções não respondiam no relatório que a tela e o cliente abrem
- **Reproduzir:** Configurações › Impressão da OS → desligar Quem acompanhou, Produto aplicado, Método, Foto de quem
  atendeu ou Situação do equipamento → abrir o relatório da OS, o link do cliente ou o portal. Nada mudava.
- **Causa:** desde o relatório único, essas telas abrem o relatório da OS, que não desenhava essas partes; só o PDF. A
  conclusão escrita pelo escritório e o próximo passo também não chegavam ao cliente.
- **Correção:** as partes saem da mesma montagem do PDF, cada uma com a sua chave, em português, inglês e espanhol. O
  limite de fotos por equipamento e o modelo do tipo de OS também valem ali.
- **Teste:** `efeito-impressao-os`. **Prints:** `relatorio-os-*`, `relatorio-os-conclusao-depois-*`.

### E-2. App do colaborador: "Perguntar quem está junto na atividade" não perguntava
- **Reproduzir:** a chave ligada (é o padrão), atividade com duas pessoas, abrir a OS no app. Nenhuma pergunta.
- **Causa:** o servidor guardava a resposta, mas o app não tinha a tela. As horas, o Executado por, o desempenho e a
  comissão contavam sempre a equipe inteira.
- **Correção:** o cartão "Quem está junto?" aparece uma vez, com a equipe já marcada, e a resposta vale sem sinal. A
  resposta recusada não segura o serviço da OS nem inicia a atividade.
- **Teste:** `app-presentes-ui` (tela), `a9-presentes-pg` (servidor). **Prints:** `app-presentes-*`.

### E-3. App do colaborador: "Exigir localização ativa" sozinho não fazia nada
- **Reproduzir:** ligar só essa chave → o app abre sem localização. Só travava com o rastreio, que ficava em outra seção.
- **Correção:** a tela mostra a escolha que o app já usa (Não usar, Só na chegada, Acompanhar no mapa), com a distância
  da chegada, que não tinha onde ser configurada. Exigir aparece dentro de Acompanhar no mapa.
- **Teste:** `mapa-ui`, `app-colaborador-ui`. **Prints:** `app-localizacao-*`.

### E-4. Modelos de e-mail: variável de outro modelo saía em branco
- **Reproduzir:** abrir Aditivo do contrato da obra → o editor oferece Vencimento e Dias em atraso → usar → a prévia
  preenche, o e-mail sai em branco.
- **Correção:** o editor oferece só as variáveis que aquele modelo recebe, e a prévia mostra o e-mail como sai.
- **Teste:** `modelos-email-com-envio`. **Prints:** `email-modelo-*`.

### E-5. Importação: a planilha exportada voltava com erro, duplicando ou perdendo dado
Exportar e importar de volta sem alterar nada falhava em 9 dos 10 cadastros do teste, que usa registros como os da vida
real (cargo, tabela e unidade inativos, documento antigo, nomes repetidos):
- cliente com tabela de preços inativa ou CNPJ antigo inválido era recusado;
- cargo inativo virava um cargo novo com o código interno no nome;
- equipamento em unidade inativa ou com capacidade fora do padrão era recusado; sem a coluna unidade, todos iam para a
  unidade principal;
- contatos com o mesmo nome ou e-mail e unidades com o mesmo nome eram recusados.

Também: CSV do Excel brasileiro em Windows-1252 (travessão, aspas curvas), linha vazia formatada que engolia a seguinte
e o "enter" colado de outro programa, que virava `_x000D_` no texto.
- **Correção:** na linha com `id_sistema`, a célula igual ao cadastro não conta como mudança.
- **Teste:** `importacao-ida-e-volta-pg`: volta sem alterar, uma célula alterada por cadastro, `.xlsx` e CSV com ponto e
  vírgula. **Prints:** `importar-clientes-*` (os 8 erros do antes são CNPJ fictício da base, com dígito inválido).

## Conferido, com efeito

| Grupo | No navegador | Só por teste |
|---|---|---|
| Impressão da OS (12) | as 12 seções | |
| App do colaborador | dados do cliente, avisar o cliente, o que levar, despesas, cadastrar equipamento, corrigir, conclusão obrigatória, foto só pela câmera, quem está junto | localização (`app-p01-localizacao`), desvincular, um dispositivo, medir uso, OS simultâneas, marca-d'água |
| Portal (9) | ver OS, abrir chamados, documentos, equipamentos, faturas, boletos, valores | aprovar faturas e enviar pedido de compra (sem pendência na base) |
| Numeração (11) | OS (próximo número e recusa do já usado) | os outros 10: `numeracao-pg` |
| Tipos de OS | abas, etapas do equipamento, fotos mínimas, acompanhante, materiais, orçamento, prazo em dias | checklist geral (não muda atividade já iniciada, de propósito), exigir equipamento |
| Horário | hora padrão da agenda | horário comercial: prazos e alarmes do WhatsApp |
| SLA e etapas com prazo | prazo pelo tipo de OS | `prazos-pr1` a `prazos-pr5` |
| Comissões | | regra, divisão, teto e presentes: `comissoes-pg`, `com2-executor-pg`, `com2b-pg` |
| Modelos de WhatsApp | | envio, alarmes e resposta automática (a conta da Meta não existe na base) |

## Decidido na revisão

- **Modelo de e-mail OS concluída:** não era usado por nenhum envio. Passa a ser o texto do envio automático do relatório,
  que já existia (Configurações › Envio do relatório › Automático ao concluir a OS). Nenhum envio novo: no modo Conferir
  nada sai, e quem não carregou o modelo, deixou inativo ou só editou o Relatório de serviço segue com o e-mail de antes.
  Teste: `modelos-email-com-envio`, `relatorio-automatico-pg`.

## Registro

Chaves com efeito no sistema e sem tela para mudar: `appAnteriorOutrasOs`, `appSituacaoEquipamento`, `appPrimeiroAcesso`,
`appLocaisExterna`, `appTipoEquipamentoRegras`, `artEmailEscritorio`, `iaLimiteMensalUsd`, `relatorioConfirmarRecebimento`.

Colunas antigas sem tela e sem uso: `mostrarDistancia`, `mostrarMapa`, `mostrarTecnicoProximo`, `notifEmailAbrirOs`,
`notifEmailConcluirOs`, `notifWhatsappAbrirOs`, `notifWhatsappConcluirOs`, `orcamentoMostrarValoresMateriais`,
`osExigirAssinatura`, `osExigirFoto`, `osExigirQuestionario`, `osPermitirEdicaoConcluida`, `osPermitirSemContrato`,
`corrigirDigitacao`.
