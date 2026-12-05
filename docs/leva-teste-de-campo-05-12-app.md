# Leva "teste de campo 05/12" — app do técnico

Origem: o Edione executou a OS-4471 e a OS-4472 no app em 05/12 e aprovou tudo o que está abaixo.
Este arquivo guarda o pedido inteiro (partes 1 e 2 e o acréscimo do ponto 23), com a numeração dele.

## Regras da leva

- Um PR por bloco (T1, T2, T3, T4), base `master`, nesta ordem.
- Prints antes/depois a 390 px em `docs/prints/`.
- Sem cara de IA (`docs/padrao-visual-app-tecnico.md`): nada de borda tracejada, nada de parágrafo de instrução, sem emoji.
- Banco de produção com dados reais: SQL só aditivo e idempotente em `prisma/sql/`, escrito por extenso no corpo do PR
  para aprovação; nada altera dado existente.
- Multiempresa, RBAC, testes, um jeito só, nada se perde (as funções de hoje continuam e os testes seguem passando).
- O relatório em si (PDF, link, mensagem) é da sessão do Escritório: não mexer em `components/relatorio` nem em
  `lib/relatorio-*`. Quando um item pede algo no relatório, o PR diz o que falta lá.
- Fora desta leva: vistoria gerar orçamento pelo app (o Edione quer pensar). O ponto 23 abaixo é só a marcação
  "Precisa de orçamento"; a pendência fica com o Escritório.

## PR T1 — Telas e navegação

1. **OS em andamento:** tirar o botão Rota (só aparece antes de iniciar); Detalhes vira ícone pequeno.
2. **Lista do Meu dia:** tocar no ícone de detalhes expande a OS ali mesmo com o essencial (o que fazer inteiro,
   local, contato, equipamentos).
3. **Localização:** tirar a faixa "Localização compartilhada com a empresa" de TODAS as telas. Vira ícone no topo e o
   detalhe vai para o Perfil; a faixa só volta quando há problema (permissão negada, GPS desligado).
4. **Meu dia:** ganhar espaço no topo (cabeçalho mais baixo, sem a barra de progresso vazia). A barra tem que contar
   de verdade as OS em andamento e concluídas (hoje fica vazia com 2 OS em andamento).
14. **Tipo de OS em destaque na lista e na tela da OS:**
    - 1ª linha: tipo de OS com bolinha na cor do tipo (a mesma do calendário do escritório);
    - 2ª: nome da LOCALIZAÇÃO inteiro (hoje sai "Colegio Estad...");
    - 3ª, menor: cliente e quantidade de equipamentos;
    - estado e prazo embaixo.
    - A tela da OS hoje nem mostra a localização: mostrar.
19. **Barra fina FIXA no topo das telas internas** (OS, equipamento, checklist, cadastro de equipamento):
    - voltar à esquerda, chat à direita; ao rolar, o meio mostra "Tipo de OS · OS-0000";
    - substitui o cabeçalho "Frivo · Técnico / Sincronizado" nas telas internas (marca só no Meu dia; a sincronização
      vira ícone na barra);
    - tocar em "Meu dia" na barra de baixo volta para a lista de qualquer tela;
    - o gesto de voltar do iPhone funciona; a lista reabre na mesma posição;
    - com algo digitado e não salvo, pergunta antes de sair.
10. **Lista de equipamentos:** "Concluído" no lugar de "Completo", etiqueta suave (verde bem claro) à direita;
    "Faltam N" segue âmbar; pendentes primeiro, concluídos descem; progresso com número.

**Defeitos a corrigir junto:**
- contagem inconsistente no equipamento ("4 de 4" / "Tudo respondido" / "Faltam 2" ao mesmo tempo);
- prazo escrito de 3 jeitos ("Vence hoje", "Prazo 07/12", "Vence hoje 05/12"): um formato só;
- nome do cliente cortado numa OS e inteiro na outra, com letras de tamanhos diferentes;
- botão redondo da câmera cobrindo a linha do equipamento;
- última linha das listas cortada atrás do botão fixo e da barra de baixo;
- "Próximo equipamento" aparecendo nas abas Materiais/Fotos/Extras (só na aba Equipamentos);
- "O que fazer" cortado com reticências (mostrar inteiro ou abrir no toque);
- "QR QR-" duplicado;
- "+ Legenda" solto.

## PR T2 — Fotos, checklist e abas por tipo de OS

5. **Câmera em sequência:** tirar várias fotos sem voltar para a tela a cada uma; botão Concluir na câmera.
8. **Checklist sem "Foto antes"/"Foto depois"** quando a OS já tem as abas Antes/Depois. Esses itens também não vão
   para o relatório (hoje saem como "Não se aplica" com as fotos embaixo).
9. **Checklist sem cara de IA** (sem o verde chapado de hoje): linhas sóbrias, estado por etiqueta discreta.
13. **O TIPO DE OS define as abas** do equipamento e da OS, configurável por tipo de OS no escritório (multiempresa):
    - higienização/preventiva: Antes / Checklist / Depois;
    - vistoria: Fotos / Checklist, sem Materiais;
    - padrão para os demais: como hoje.
12. **Tipo de OS sem modelo de checklist próprio abre SEM checklist** (hoje cai no da preventiva).
    - Novo tipo de resposta "texto longo" no checklist (app, escritório e relatório).
    - Existe um modelo "Vistoria" provisório criado por SQL com 1 item: manter funcionando.
20. **Aba Fotos da OS (fotos gerais):**
    - "Tirar foto" e "Escolher da galeria" (várias de uma vez);
    - foto da galeria fica marcada como da galeria, com data/hora original, visível no escritório;
    - configuração por empresa para permitir galeria (padrão ligado);
    - nas fotos do equipamento continua SÓ câmera;
    - foto primeiro, pergunta depois: classifica depois de tirar, legenda opcional, uma classificação vale para o lote;
      um botão de câmera só na tela;
    - reduzir a foto no aparelho antes de enviar (alvo ~1600 px, ~200 KB) respeitando a orientação EXIF;
    - aviso (sem travar) ao concluir equipamento sem foto antes ou depois quando o tipo de OS tem essas abas.
    - **Detalhe (5 e 20, pedido do Edione em campo, depois da parte 1):** nas FOTOS GERAIS a câmera fica aberta e
      ele tira várias em sequência, até 60 por OS, sem voltar para a tela a cada foto (contador "12 de 60" na
      câmera, botão Concluir). Só DEPOIS de concluir aparece, uma vez, a classificação do lote, já com "Geral da OS"
      escolhido e legenda OPCIONAL (hoje exige "A que esta foto se refere" + legenda antes de cada foto, e ele
      digita "Fotos gerais" só para passar).
      - Tirar o texto "Para adicionar: escolha a que a foto se refere..." e o botão desabilitado "Adicionar à OS":
        as fotos entram ao concluir a câmera.
      - Reduzir no aparelho e enviar em fila, sem travar a tela; se cair o sinal, continuam na fila.
      - Limite configurável no servidor (padrão 60 gerais por OS), com aviso ao chegar no limite.
      - No relatório as gerais saem em grade pequena (a sessão do Escritório cuida do relatório).
22. **Assinatura do técnico:** ele NÃO assina a cada OS.
    - No Perfil do app, "Minha assinatura": desenha uma vez, pode refazer.
    - Grava no cadastro do colaborador, no MESMO campo que a sessão do Escritório está criando para o bloco
      "Executado por" do relatório (nome da coluna combinado com ela pelo PR; SQL aditivo).
    - Se hoje o app pede assinatura do técnico ao concluir, tirar esse passo.
    - A assinatura do CLIENTE (aceite) continua como está.

## PR T3 — Equipamento

6. **Cadastro de equipamento pelo app:** tirar o aviso sobre a Anthropic/IA da tela. Leitura automática da etiqueta
   mais rápida: reduzir a foto antes de mandar e mostrar os campos assim que voltarem.
7. **Marca do equipamento** na lista e na tela do equipamento; tocar no nome abre a ficha do equipamento em leitura.
11. **Leitor único "Ler etiqueta ou QR"** no lugar de "Ler QR Code".
    - Tenta o QR do Frivo, depois código de barras/número de série, depois foto da etiqueta (leitura automática).
    - Resultado:
      - está nesta OS: abre;
      - é do cliente e não está na OS: oferece "Vincular a esta OS";
      - é de outro local/cliente: avisa;
      - não existe: abre Novo equipamento preenchido.
    - NADA TRAVA: número de série continua opcional; sem série, filtra por marca/modelo/capacidade e o técnico
      escolhe pela sala.
17. **Unidade externa (condensadora),** sempre OPCIONAL e sem travar:
    - split 1 para 1: seção recolhida "Unidade externa" no MESMO cadastro (marca, modelo, número de série, local),
      preenchida por foto da etiqueta;
    - multi-split/VRF: a condensadora é equipamento próprio e cada evaporadora aponta para ela ("Ligada a"); a ficha da
      condensadora lista as internas;
    - a leitura reconhece se a etiqueta é de interna ou externa e grava no lugar certo;
    - condensadora já cadastrada solta pode ser ligada sem duplicar;
    - aparece no escritório, no relatório e no PMOC;
    - SQL só aditivo em `prisma/sql`, idempotente.

**Tela "Equipamentos da unidade" (vincular):**
- título = sala/ambiente;
- 2ª linha = tipo, capacidade, marca, TAG (hoje repete o tipo e não mostra marca);
- "Selecionar todos";
- agrupar por setor/bloco;
- "Cadastrar novo equipamento" vira botão secundário comum (sem tracejado).

### Correção do T3 (depois do merge do #421; PR de correção separado, com teste)

Defeito achado pelo Edione em campo: "Ler etiqueta ou QR", fotografando a etiqueta do fabricante, NÃO encontrou um
equipamento cadastrado e vinculado à OS. Na OS dele: 15 equipamentos, 11 sem número de série (a leitura não trouxe a
série), 8 idênticos (ELGIN HEFI18B2FB 18000 BTU/h).
1. Etiqueta sem série, ou série que não bate: NUNCA "não encontrado" se há equipamentos da OS/localização com a mesma
   marca+modelo (ou marca+capacidade): mostrar os candidatos ("8 equipamentos deste modelo nesta OS: escolha pela
   sala"), título pela sala, pendentes primeiro; 1 candidato só = abre direto.
2. Comparar marca e modelo sem diferenciar maiúsculas, acentos, espaços e hífens ("Elgin" x "ELGIN").
3. Equipamento escolhido sem série e a etiqueta trouxe série: oferecer gravar a série no cadastro.
4. Melhorar a captura da série: nas etiquetas ELGIN a série costuma estar num adesivo de código de barras separado;
   ler código de barras na mesma foto e aceitar rótulos como S/N, Serial, Nº de série, N/S.
5. Só dizer "não encontrado" quando nada na localização combina, e aí oferecer "Cadastrar este equipamento" já
   preenchido.
6. Normalizar também o setor ao gravar ("Bloco Administrativo" x "Bloco administrativo" viraram dois setores).

## PR T4 — Regras

18. **OS simultâneas:** configuração da empresa em Configurações do App do técnico com 3 opções: uma OS por vez /
    mais de uma no MESMO LOCAL (padrão) / sem restrição.
    - A regra é pela LOCALIZAÇÃO, não só pelo cliente.
    - Ao iniciar a segunda em outro local: "Você está com a OS-0000 em andamento em [local]. Pausar e iniciar esta?"
      (Pausar e iniciar / Voltar; a pausa pede motivo como hoje).
    - "A caminho" entra na regra.
    - Vale sem sinal (regra no aparelho e conferida no servidor ao sincronizar).
    - Horas de OS simultâneas não contam em dobro em produtividade/comissão.
    - Ao iniciar longe do endereço da OS: aviso com a distância e confirmação, sem travar, registrado para o escritório.
    - OS esquecida em andamento de um dia para o outro: aviso ao técnico e ao escritório.
16. **Material padrão por item de serviço** (por equipamento, podendo variar por capacidade), cadastrado no escritório
    com itens do cadastro de materiais.
    - Ao tocar em Concluir atividade sem material lançado, o app mostra a lista pronta (material padrão × equipamentos
      concluídos): confirma com um toque e aí baixa o estoque, ou ajusta.
    - Se ignorar e concluir, vai ao escritório como "material sugerido, a conferir" SEM baixar estoque.
    - Nunca lançar calado.
21. **Envio do relatório ao cliente (parte do app):** tirar do app o envio pelo WhatsApp do técnico.
    - Vira permissão por perfil "Enviar relatório ao cliente" (padrão desligado para técnico).
    - "Baixar PDF do relatório" continua.
    - O relatório em si (PDF, link, mensagem) está com a sessão do Escritório.
23. **Acréscimo: "Precisa de orçamento".**
    - Botão na OS do app (menu "⋯" e também ao concluir a atividade), com observação curta opcional; qualquer tipo de OS.
    - Marca a OS para o escritório, que cria a pendência "Orçamento a fazer" (a sessão do Escritório faz a pendência
      no PR R5 dela; o campo é combinado com ela — sugestão `atividades_os.precisa_orcamento` + observação, SQL aditivo).
    - Funciona sem sinal; o técnico pode desmarcar enquanto a OS não foi concluída.
    - Em tipo de OS configurado com "Ao concluir, pedir orçamento" (ex.: Vistoria), o app só mostra o aviso discreto
      "Esta OS gera pedido de orçamento ao concluir", sem botão.

### Detalhe do T4: resumo dos serviços no "Concluir atividade" (aprovado pelo Edione)

Hoje o "Resumo para o escritório" vem só com "15 equipamentos atendidos.". Quer o resumo no MESMO formato que a sessão
do Escritório está fazendo no relatório (R4):
1. linha de totais ("15 equipamentos atendidos · 2 com atenção");
2. uma linha por equipamento: sala/ambiente + setor primeiro, depois tipo, capacidade e marca; situação (Normal /
   Atenção / Parado) e o que foi encontrado e o que precisa (texto do técnico nos itens em atenção e na observação do
   equipamento, sem o prefixo "Atenção em" nem o nome do item repetido);
3. com atenção primeiro, depois os normais, agrupados por setor; não atendidos listados com o motivo.
- UMA função só para montar o resumo, compartilhada com o relatório (combinar com a sessão do Escritório pelo PR;
  se ela já criou, reaproveitar; se não, criar em lib/ e ela reaproveita).
- O campo continua editável e obrigatório; com muitos equipamentos, recolhido com "ver tudo".
- Tirar o parágrafo "O app escreveu o resumo com o que foi registrado. Confira; corrija ou complete por voz ou
  teclado." (no máximo um rótulo curto).
- Funciona sem sinal (montado no aparelho com o que está gravado nele).

## PR T5 — Desvincular equipamento da OS pelo app (pedido novo, aprovado pelo Edione)

Ponta solta achada em campo: hoje não existe como desvincular. Fazer depois de T2, T4 e da correção do leitor; PR
próprio, base master, prints antes/depois 390 px, sem cara de IA. SQL só aditivo. Testes de servidor para cada regra.
1. **Dois caminhos, mesma ação:** menu "⋯" do equipamento = "Desvincular desta OS"; e arrastar a linha do equipamento
   para a esquerda na lista, que REVELA o botão vermelho "Desvincular" (o arrasto não desvincula sozinho; toque fora
   fecha).
2. **Equipamento sem nada lançado** (sem foto, sem resposta, sem material): desvincula na hora, com "Desfazer" por
   alguns segundos.
3. **Com fotos ou respostas: NÃO apagar calado.** Uma pergunta só, dizendo o que existe ("7 fotos e 3 respostas neste
   equipamento"), com três saídas:
   - "Mover para outro equipamento": escolhe o certo, e fotos, respostas, observação e materiais vão junto (é o caso
     mais comum: vinculou ou fotografou o aparelho errado);
   - "Desvincular e apagar";
   - "Voltar".
4. **Apagar com rede:** o que for apagado fica marcado como removido e recuperável pelo escritório até a OS ser
   concluída; nunca entra no relatório.
5. **Quem pode:**
   - equipamento vinculado em campo por técnico: pode desvincular (o próprio técnico, ou o responsável da OS);
   - equipamento que veio do escritório/contrato/PMOC (previsto na OS): NÃO desvincula pelo app; mostra "Marcar como
     não atendido" com motivo;
   - permissão configurável.
6. **Deixar claro no menu a diferença:** "Desvincular desta OS" (o equipamento continua cadastrado na localização) ×
   "Desfazer cadastro" (apaga o equipamento criado por engano, N6).
7. **Pontas:**
   - fotos/respostas de um colega no equipamento: avisa, e só o responsável confirma;
   - OS concluída: não desvincula;
   - sem sinal: entra na fila, na ordem;
   - progresso, contagem e comissão recalculados;
   - registro no histórico da OS (quem, quando, o que foi apagado ou movido).
8. **No escritório:** remover equipamento da OS com a mesma pergunta e as mesmas regras (conferir se já existe; se não,
   incluir).
