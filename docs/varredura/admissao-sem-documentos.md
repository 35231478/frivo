# Admissão: a empresa que não pede documentos

**Defeito 1:** ao tirar todos os documentos em Configurações › Admissão digital e salvar, o aviso dizia que salvou, mas a lista padrão
voltava inteira. O link continuava cobrando RG, CPF, comprovante e carteira de trabalho.

**Defeito 2:** quando a empresa deixava de pedir um documento, o arquivo que o colaborador já tinha enviado sumia do acompanhamento e do
pacote do contador, sem aviso.

**Correção:** a lista vazia fica vazia e diz "Nenhum documento pedido.", e a etapa Documentos do link diz que não há nada a enviar. O padrão vale só para a empresa que nunca
salvou. O que já foi enviado pelo link continua no acompanhamento e no pacote.

Testes: `admissao-regras` e `admissao-entrega-pg`. Sem SQL.
