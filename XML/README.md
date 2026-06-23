# Resumo Fácil — Boletos e NF-e

Aplicativo local em HTML, CSS e JavaScript para:

- colar uma imagem com `Ctrl+V` ou enviar JPG, PNG, WEBP e PDF;
- reconhecer o texto do boleto com OCR;
- identificar beneficiário, pagador, CPF/CNPJ, vencimento, valor, banco e linha digitável;
- importar XML de NF-e, incluindo emitente, destinatário, chave, total e produtos;
- juntar vários documentos e gerar um resumo em texto.

## Como abrir no VS Code

1. Abra esta pasta no VS Code.
2. Instale a extensão **Live Server** (se ainda não tiver).
3. Clique com o botão direito em `index.html` e escolha **Open with Live Server**.
4. Na primeira leitura de imagem, mantenha a internet ligada: o OCR carrega o idioma português pela CDN.

Também é possível abrir `index.html` diretamente, mas o Live Server é recomendado para o leitor de PDF e para copiar o resumo.

## Privacidade e conferência

O documento é processado no navegador e não existe servidor próprio neste projeto. As bibliotecas de OCR e PDF são carregadas pelo jsDelivr. Sempre confira valor, vencimento, beneficiário e linha digitável antes de efetuar um pagamento: OCR pode confundir caracteres quando a imagem está desfocada ou cortada.
