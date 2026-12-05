# Leva "Teste de campo 05/12": escritório e relatório

O Edione executou a OS-4471 em campo e aprovou esta leva. Esta é a parte do escritório e do relatório. O app do técnico
fica com a sessão do App: aqui não se mexe em `app/(tecnico)` nem em `lib/execucao`.

Regras de todos os PRs: um PR novo por item, base master; prints antes e depois em 1366 e 390; sem cara de IA; SQL só
aditivo e idempotente em `prisma/sql`; nenhum dado existente alterado (migração de dado: só script e plano, sem rodar).

Ordem: R1 (prioridade), R2, R3; depois R4 e R5.

Situação dos PRs anteriores: #416 e #417 abertos aguardando o Edione; o SQL dos dois já foi aplicado em produção.

---

## PR R1. Relatório: fotos (prioridade: é o documento que o cliente vê)

Achados conferidos em produção na atividade `cmxaah46t0005jv08b3s0ovn7` (99 fotos, 33 MB, 11 equipamentos):

- (a) "Baixar PDF" (`lib/relatorio-atividade-pdf.ts`) tem `MAX_BYTES_FOTOS` = 3,5 MB e embute a foto no tamanho
  original: cabem cerca de 10 fotos e os outros equipamentos saem sem foto, com um aviso pequeno no fim.
- (b) A página do link pesa 65 MB porque as fotos de `fotos_atendimento` vêm inteiras como data URL.
- (c) Em `components/relatorio/relatorio-os-documento.tsx` a função `Fotos` usa `w-full h-32 object-cover`: foto em
  pé perde mais da metade.
- (d) Na impressão pelo iPhone a linha de fotos é fatiada entre páginas (`breakInside: avoid` dentro de grid não é
  respeitado no Safari).

Fazer:

1. PDF sempre completo: reduzir cada foto no servidor para tamanho de impressão (cerca de 800 px, cerca de 50 KB,
   respeitando a orientação EXIF) antes de embutir; gerar e gravar o PDF no armazenamento de arquivos e entregar por
   download, sem o teto de 4,5 MB; nunca cortar foto calado; se ainda houver limite, dividir de forma justa (todo
   equipamento com pelo menos antes e depois) e avisar no topo.
2. Foto inteira, sem recorte: moldura proporcional com `object-contain` em fundo neutro.
3. Quebra de página por linha de fotos que o Safari respeite; título do equipamento nunca sozinho no fim da página.
4. Duas faixas com título, "Antes do serviço" e "Depois do serviço", em vez de legenda repetida em cada foto.
5. Link leve: miniaturas na página e foto cheia no toque.
6. Um caminho só de PDF: "Baixar PDF" e "Imprimir" hoje geram documentos diferentes.
7. Conferir o mesmo corte no relatório geral da OS, no PMOC mensal e no diário de obra (`MAX_FOTOS_PDF`).
8. Itens "Foto antes" e "Foto depois" do checklist: **não** aparecem no relatório quando o equipamento tem fotos de
   antes e depois (hoje saem como "Não se aplica" com as fotos embaixo). Correção do Edione.

Levar `fotos_atendimento` para o armazenamento de arquivos com miniatura para fotos NOVAS. A migração das antigas é
alteração de dado: só escrever o script e o plano, não rodar.

### Acréscimo ao R1 (pedido do Edione): relatório assinado pelo técnico, automático

- O relatório já sai assinado pelo técnico automaticamente, sem ele assinar a cada OS.
- Bloco "Executado por" no fim do relatório (tela e PDF): assinatura, nome completo, função, registro profissional se
  houver no cadastro (CFT/CREA), data e hora da conclusão.
- A assinatura vem do cadastro do colaborador: campo novo "Assinatura", desenhada uma vez, no escritório na ficha do
  colaborador. A sessão do App faz o desenho no Perfil do app gravando no MESMO campo (combinar o nome da coluna;
  sugestão: `tecnicos.assinatura_url` / chave no armazenamento; SQL aditivo).
- Sem assinatura cadastrada: o nome em letra de rubrica (fonte cursiva sóbria embutida no PDF) sobre a linha, com o
  nome em letra normal embaixo.
- Mais de um técnico na atividade: um bloco por técnico que executou.
- Configuração por empresa em Impressão da OS/relatório: mostrar ou não o bloco "Executado por".
- Não confundir com a assinatura do CLIENTE (aceite), que continua como está, nem com a do responsável técnico do
  PMOC/ART.
- A assinatura fica congelada no relatório no momento da conclusão: trocar a assinatura no cadastro não muda
  relatório antigo.

---

## PR R2. Envio do relatório ao cliente

Hoje sai pelo WhatsApp do técnico com a prévia "Relatório de atividade | Frivo - Sistema de Gestão..." e o link
comprido com token.

Fazer:

- Link curto (`/r/<código curto não adivinhável>`), cancelável e renovável.
- Prévia (Open Graph) com LOGO e NOME DA EMPRESA do assinante; título "Relatório de serviço · <empresa>"; descrição
  "<tipo de OS> · <localização> · <data>". O nome Frivo só discreto no rodapé da página.
- Modelo de mensagem configurável por empresa, com campos automáticos (contato, serviço, quantidade de equipamentos,
  localização, OS, link, empresa).
- Configuração da empresa "Envio do relatório": ao concluir a OS automaticamente OU depois que o escritório confere
  (padrão), com botão "Conferir e enviar" na OS.
- Envia aos contatos marcados para receber relatório, por canal: e-mail já; WhatsApp oficial quando a frente do
  WhatsApp entrar (até lá o escritório envia com a mensagem pronta).
- Registro na OS (enviado a quem, canal, quando, aberto) com reenviar.
- Cliente sem contato marcado vira aviso em Pendências.
- Permissão por perfil "Enviar relatório ao cliente".

---

## PR R3. Pontas do escritório

1. Endereço: o sistema troca maiúsculas ao salvar ("C.E." virou "C.e.", "Rua JM 24" virou "Rua Jm 24"): preservar
   siglas e o que o usuário digitou.
2. Botão flutuante "Anotar" cobre "Salvar"/"Inativar" em telas de cadastro.
3. OS criada pelo escritório nasce com 08:00 sozinha: sem horário informado, nasce "sem horário".
4. ISS/NFS-e pela cidade da LOCALIZAÇÃO atendida (ex.: cliente com endereço principal em Aparecida de Goiânia e
   serviço em Senador Canedo): conferir e corrigir se usa a cidade errada.
5. Na conferência da OS, mostrar previsto x executado (descrição/orçamento com 11 aparelhos x equipamentos atendidos).

---

## PR R4. Relatório ao cliente: conteúdo (depois de R1 a R3)

Revisão do REL-4447 (vistoria OS-4472).

Corrigir:

1. Título pelo tipo de serviço ("Relatório de vistoria", "Relatório de higienização"...), não "Relatório de
   atividade".
2. Mostrar o endereço da LOCALIZAÇÃO atendida (hoje mostra o principal do cliente).
3. Horas REAIS: chegada, início, fim e duração (hoje "Início 08:00" é a hora agendada e "Duração" sai vazia).
4. Nada de etiquetas "0 OK / 1 Atenção" em vistoria; nunca mostrar contagem zerada.
5. Legendas: sem "Antes/Depois do serviço" em tipo de OS sem essas abas, e sem repetir o nome do item do checklist
   embaixo de cada foto.
6. Trocar a "Descrição da atividade" montada por máquina por um RESUMO NO TOPO: equipamentos atendidos, com defeito,
   parados, e tabela curta (sala/ambiente, equipamento, situação, o que precisa).
7. Rótulo "CNPJ" ou "CPF" conforme o caso; um nome só para Unidade/Localização; padronizar marca (AGRATTO x Agratto).

Acrescentar:

- Situação por equipamento (funcionando / com restrição / parado).
- Conclusão e próximo passo (texto do escritório na conferência, ex.: "orçamento será enviado até dd/mm").
- Quem acompanhou no local (nome e função).
- TAG/QR do equipamento.
- Escopo "atendidos N de M da localização".
- Código de verificação/QR no PDF que abre o original.
- No link: índice por equipamento, foto ampliável, entrada para o portal do cliente.
- Na conferência do escritório ("Conferir e enviar" do R2), o texto do técnico pode ser corrigido antes do envio
  (guardando o original).

Seções por tipo de OS, configuráveis pela empresa (estender a configuração de impressão que já existe):

- Começar por VISTORIA (resumo de defeitos + situação por equipamento) e HIGIENIZAÇÃO (produto usado com fabricante e
  registro, método, antes/depois).
- Deixar preventiva/PMOC (medições com faixa), corretiva (defeito, causa, solução, peças, garantia) e instalação
  preparadas no modelo, sem implementar agora.

---

## PR R5. Pendência de orçamento (depois de R1 a R3)

- Configuração por tipo de OS: "Ao concluir, pedir orçamento" (ligada por padrão em Vistoria e Visita técnica).
- Ao concluir a OS nasce a pendência "Orçamento a fazer" ligada à OS: aparece em Pendências, no sino e por e-mail para
  quem tem a permissão de orçamento (por permissão, nunca nome fixo).
- Prazo configurável (padrão 2 dias úteis), com novo aviso ao vencer; uma pendência por OS.
- Botão "Criar orçamento" na OS: abre o orçamento com cliente, localização e equipamentos preenchidos e, ao lado, o
  que o técnico escreveu e as fotos.
- A pendência fecha sozinha quando o orçamento é criado, ou é dispensada com motivo; NÃO trava a OS nem o faturamento.
- Também nasce quando o técnico marca "Precisa de orçamento" numa OS qualquer. A sessão do App faz o botão; combinar o
  campo (sugestão: `atividades_os.precisa_orcamento` + observação).
- Rastro: a OS mostra o orçamento que nasceu dela, e o orçamento aprovado mostra a OS de execução.
- Indicador simples: vistorias concluídas x orçamentos enviados x aprovados.
- NÃO fazer a escolha automática de itens e peças (fica para depois).
