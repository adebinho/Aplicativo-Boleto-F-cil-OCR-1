"use strict";

const $ = (selector) => document.querySelector(selector);

const elements = {
  dropZone: $("#dropZone"),
  dropPrompt: $("#dropPrompt"),
  fileInput: $("#fileInput"),
  previewArea: $("#previewArea"),
  imagePreview: $("#imagePreview"),
  pdfCanvas: $("#pdfCanvas"),
  textPreview: $("#textPreview"),
  fileTypeBadge: $("#fileTypeBadge"),
  fileName: $("#fileName"),
  rawText: $("#rawText"),
  clearCurrentBtn: $("#clearCurrentBtn"),
  convertBtn: $("#convertBtn"),
  progressWrap: $("#progressWrap"),
  progressLabel: $("#progressLabel"),
  progressPercent: $("#progressPercent"),
  progressBar: $("#progressBar"),
  statusMessage: $("#statusMessage"),
  emptyState: $("#emptyState"),
  documentList: $("#documentList"),
  documentCount: $("#documentCount"),
  summarizeBtn: $("#summarizeBtn"),
  clearAllBtn: $("#clearAllBtn"),
  summarySection: $("#summarySection"),
  summaryStats: $("#summaryStats"),
  summaryOutput: $("#summaryOutput"),
  copySummaryBtn: $("#copySummaryBtn"),
  downloadSummaryBtn: $("#downloadSummaryBtn"),
  toast: $("#toast"),
};

const state = {
  activeSource: null,
  documents: [],
  objectUrl: null,
  isProcessing: false,
};

const labelMap = {
  loading: "Carregando mecanismo de leitura…",
  initializing: "Preparando reconhecimento…",
  "loading language traineddata": "Carregando idioma português…",
  "initializing api": "Iniciando leitura…",
  "recognizing text": "Lendo o documento…",
};

function setStatus(message, isError = false) {
  elements.statusMessage.textContent = message;
  elements.statusMessage.classList.toggle("error", isError);
}

function showToast(message) {
  elements.toast.textContent = message;
  elements.toast.classList.add("show");
  window.clearTimeout(showToast.timer);
  showToast.timer = window.setTimeout(() => elements.toast.classList.remove("show"), 2600);
}

function escapeHtml(value = "") {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function cleanupObjectUrl() {
  if (state.objectUrl) {
    URL.revokeObjectURL(state.objectUrl);
    state.objectUrl = null;
  }
}

function clearCurrent({ keepText = false } = {}) {
  cleanupObjectUrl();
  state.activeSource = null;
  elements.fileInput.value = "";
  elements.dropPrompt.hidden = false;
  elements.previewArea.hidden = true;
  elements.imagePreview.hidden = true;
  elements.imagePreview.removeAttribute("src");
  elements.pdfCanvas.hidden = true;
  elements.textPreview.hidden = true;
  elements.textPreview.textContent = "";
  elements.clearCurrentBtn.hidden = true;
  if (!keepText) elements.rawText.value = "";
  setProgress(0, "");
  elements.progressWrap.hidden = true;
  setStatus("");
}

function showPreview(type, name) {
  elements.dropPrompt.hidden = true;
  elements.previewArea.hidden = false;
  elements.clearCurrentBtn.hidden = false;
  elements.fileTypeBadge.textContent = type.toUpperCase();
  elements.fileName.textContent = name;
}

async function handleFile(file) {
  if (!file) return;

  clearCurrent();
  const extension = file.name.split(".").pop()?.toLowerCase() || "arquivo";
  const isImage = file.type.startsWith("image/");
  const isPdf = file.type === "application/pdf" || extension === "pdf";
  const isXml = ["xml"].includes(extension) || file.type.includes("xml");
  const isText = file.type.startsWith("text/") || extension === "txt";

  try {
    if (isImage) {
      state.objectUrl = URL.createObjectURL(file);
      state.activeSource = { kind: "image", file, source: state.objectUrl, name: file.name };
      elements.imagePreview.src = state.objectUrl;
      elements.imagePreview.hidden = false;
      showPreview(extension, file.name);
      setStatus("Imagem pronta para leitura.");
      return;
    }

    if (isPdf) {
      await loadPdf(file);
      showPreview("PDF", file.name);
      setStatus("Primeira página do PDF pronta para leitura.");
      return;
    }

    if (isXml || isText) {
      const text = await file.text();
      state.activeSource = { kind: isXml ? "xml" : "text", text, name: file.name };
      elements.textPreview.textContent = text.slice(0, 12000);
      elements.textPreview.hidden = false;
      elements.rawText.value = isText ? text : "";
      showPreview(isXml ? "NF-e XML" : "TXT", file.name);
      setStatus(isXml ? "XML pronto para organizar." : "Texto pronto para organizar.");
      return;
    }

    throw new Error("Formato não reconhecido. Use imagem, PDF, TXT ou XML.");
  } catch (error) {
    clearCurrent();
    setStatus(error.message || "Não foi possível abrir o arquivo.", true);
  }
}

async function loadPdf(file) {
  if (!window.pdfjsLib) {
    throw new Error("O leitor de PDF não carregou. Verifique sua internet e tente novamente.");
  }

  window.pdfjsLib.GlobalWorkerOptions.workerSrc =
    "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js";
  const bytes = await file.arrayBuffer();
  const pdf = await window.pdfjsLib.getDocument({ data: bytes }).promise;
  const page = await pdf.getPage(1);
  const baseViewport = page.getViewport({ scale: 1 });
  const targetWidth = 1500;
  const scale = Math.max(1.2, Math.min(2.4, targetWidth / baseViewport.width));
  const viewport = page.getViewport({ scale });
  const canvas = elements.pdfCanvas;
  const context = canvas.getContext("2d", { willReadFrequently: true });

  canvas.width = viewport.width;
  canvas.height = viewport.height;
  await page.render({ canvasContext: context, viewport }).promise;

  state.activeSource = { kind: "pdf", file, source: canvas, name: file.name };
  canvas.hidden = false;
}

function setProgress(progress, label) {
  const percent = Math.round(Math.max(0, Math.min(1, progress || 0)) * 100);
  elements.progressBar.style.width = `${percent}%`;
  elements.progressPercent.textContent = `${percent}%`;
  if (label) elements.progressLabel.textContent = label;
}

async function recognizeDocument(source) {
  if (!window.Tesseract) {
    throw new Error("O leitor de imagem não carregou. Verifique sua internet e tente novamente.");
  }

  elements.progressWrap.hidden = false;
  setProgress(0.03, "Preparando leitura…");

  const result = await window.Tesseract.recognize(source, "por", {
    logger(message) {
      const label = labelMap[message.status] || "Processando documento…";
      setProgress(message.progress || 0.05, label);
    },
  });

  setProgress(1, "Leitura concluída");
  return result.data.text;
}

function normalizeSpaces(value = "") {
  return value.replace(/[\t ]+/g, " ").replace(/\s*\n\s*/g, "\n").trim();
}

function getLines(text) {
  return normalizeSpaces(text)
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function cleanCapturedValue(value = "") {
  return value
    .replace(/^[:\-–—|.\s]+/, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function captureByLabels(lines, labels) {
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const normalized = line.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    for (const label of labels) {
      const labelNormalized = label.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
      const position = normalized.indexOf(labelNormalized);
      if (position === -1) continue;

      const inlineValue = cleanCapturedValue(line.slice(position + label.length));
      if (inlineValue && inlineValue.length > 2 && !/^(cpf|cnpj|nome|endereco)$/i.test(inlineValue)) {
        return inlineValue.slice(0, 140);
      }

      const nextLine = lines[index + 1];
      if (nextLine && nextLine.length > 2) return cleanCapturedValue(nextLine).slice(0, 140);
    }
  }
  return "";
}

function extractDate(text, labels = []) {
  const datePattern = /(0?[1-9]|[12]\d|3[01])[\/\-.](0?[1-9]|1[0-2])[\/\-.]((?:19|20)?\d{2})/;
  const lines = getLines(text);

  for (const label of labels) {
    const line = lines.find((item) => item.toLowerCase().includes(label.toLowerCase()));
    const match = line?.match(datePattern);
    if (match) return match[0].replaceAll("-", "/").replaceAll(".", "/");
  }

  return text.match(datePattern)?.[0]?.replaceAll("-", "/").replaceAll(".", "/") || "";
}

function parseMoneyToNumber(value = "") {
  if (!value) return 0;
  const cleaned = value.replace(/[^\d,.-]/g, "");
  if (cleaned.includes(",")) {
    return Number(cleaned.replaceAll(".", "").replace(",", ".")) || 0;
  }
  return Number(cleaned) || 0;
}

function formatMoney(value) {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(Number(value) || 0);
}

function extractMoney(text) {
  const candidates = [];
  const patterns = [
    /(?:valor\s*(?:do\s*)?(?:documento|cobrado|boleto|total)?|total\s*a\s*pagar)\s*[:\-]?\s*(?:r\$)?\s*([\d.]+,\d{2})/gi,
    /r\$\s*([\d.]+,\d{2})/gi,
  ];

  for (const pattern of patterns) {
    let match;
    while ((match = pattern.exec(text)) !== null) candidates.push(match[1]);
    if (candidates.length) break;
  }

  return candidates.length ? parseMoneyToNumber(candidates.at(-1)) : 0;
}

function extractCpfCnpj(text) {
  const match = text.match(/(?:\d{2}[.\s]?\d{3}[.\s]?\d{3}[\/]?\d{4}[-\s]?\d{2}|\d{3}[.\s]?\d{3}[.\s]?\d{3}[-\s]?\d{2})/);
  return match?.[0]?.replace(/\s+/g, "") || "";
}

function extractBoletoCode(text) {
  const lines = text.split(/\n+/);
  const labeled = lines.filter((line) => /linha\s*digit[aá]vel|c[oó]digo\s*de\s*barras/i.test(line));
  const candidates = [...labeled, ...lines, text];

  for (const item of candidates) {
    const digits = item.replace(/[^\d]/g, "");
    for (const length of [48, 47, 44]) {
      if (digits.length === length) return digits;
      if (digits.length > length && digits.length <= length + 4) return digits.slice(0, length);
    }
  }
  return "";
}

function formatBoletoCode(code) {
  if (!code) return "Não identificado";
  if (code.length === 47) {
    return `${code.slice(0, 5)}.${code.slice(5, 10)} ${code.slice(10, 15)}.${code.slice(15, 21)} ${code.slice(21, 26)}.${code.slice(26, 32)} ${code.slice(32, 33)} ${code.slice(33)}`;
  }
  return code.replace(/(.{4})/g, "$1 ").trim();
}

function detectBank(text, code) {
  const knownBanks = [
    "Banco do Brasil",
    "Bradesco",
    "Itaú",
    "Santander",
    "Caixa Econômica Federal",
    "Sicoob",
    "Sicredi",
    "Nubank",
    "Inter",
    "Mercado Pago",
  ];
  const found = knownBanks.find((bank) => text.toLowerCase().includes(bank.toLowerCase()));
  if (found) return found;

  const bankCodes = {
    "001": "Banco do Brasil",
    "033": "Santander",
    "077": "Banco Inter",
    "104": "Caixa Econômica Federal",
    "237": "Bradesco",
    "260": "Nubank",
    "341": "Itaú",
    "422": "Banco Safra",
    "748": "Sicredi",
    "756": "Sicoob",
  };
  return bankCodes[code.slice(0, 3)] || "Não identificado";
}

function parseBoleto(text, fileName = "Boleto") {
  const lines = getLines(text);
  const code = extractBoletoCode(text);
  const beneficiary = captureByLabels(lines, ["beneficiário", "beneficiario", "cedente"]);
  const payer = captureByLabels(lines, ["pagador", "sacado"]);
  const dueDate = extractDate(text, ["vencimento", "data de vencimento"]);
  const issueDate = extractDate(text, ["data do documento", "emissão", "emissao"]);
  const amount = extractMoney(text);

  return {
    id: crypto.randomUUID?.() || `${Date.now()}-${Math.random()}`,
    type: "boleto",
    title: beneficiary || fileName.replace(/\.[^.]+$/, "") || "Boleto",
    sourceName: fileName,
    bank: detectBank(text, code),
    beneficiary: beneficiary || "Não identificado",
    payer: payer || "Não identificado",
    documentId: extractCpfCnpj(text) || "Não identificado",
    dueDate: dueDate || "Não identificado",
    issueDate: issueDate || "Não identificado",
    amount,
    code,
    rawText: text,
  };
}

function xmlElementsByLocalName(root, name) {
  return [...root.getElementsByTagName("*")].filter((node) => node.localName === name);
}

function xmlText(root, name, fallback = "") {
  return xmlElementsByLocalName(root, name)[0]?.textContent?.trim() || fallback;
}

function directXmlText(root, name, fallback = "") {
  if (!root?.children) return fallback;
  return [...root.children].find((node) => node.localName === name)?.textContent?.trim() || fallback;
}

function parseNfeXml(xml, fileName = "NF-e.xml") {
  const parser = new DOMParser();
  const documentXml = parser.parseFromString(xml, "application/xml");
  if (documentXml.querySelector("parsererror")) {
    throw new Error("O XML está inválido ou incompleto.");
  }

  const infNfe = xmlElementsByLocalName(documentXml, "infNFe")[0];
  if (!infNfe) throw new Error("Este XML não parece ser uma NF-e: campo infNFe não encontrado.");

  const ide = xmlElementsByLocalName(infNfe, "ide")[0];
  const emit = xmlElementsByLocalName(infNfe, "emit")[0];
  const dest = xmlElementsByLocalName(infNfe, "dest")[0];
  const total = xmlElementsByLocalName(infNfe, "ICMSTot")[0];
  const detNodes = xmlElementsByLocalName(infNfe, "det");
  const products = detNodes.map((det) => {
    const prod = xmlElementsByLocalName(det, "prod")[0];
    return {
      name: directXmlText(prod, "xProd", "Produto"),
      quantity: directXmlText(prod, "qCom", "0"),
      unit: directXmlText(prod, "uCom", "UN"),
      value: parseMoneyToNumber(directXmlText(prod, "vProd", "0")),
    };
  });

  const accessKey = (infNfe.getAttribute("Id") || "").replace(/^NFe/, "") || xmlText(documentXml, "chNFe");
  const issuer = directXmlText(emit, "xNome", "Emitente não identificado");

  return {
    id: crypto.randomUUID?.() || `${Date.now()}-${Math.random()}`,
    type: "nfe",
    title: issuer,
    sourceName: fileName,
    issuer,
    issuerId: directXmlText(emit, "CNPJ", directXmlText(emit, "CPF", "Não identificado")),
    recipient: directXmlText(dest, "xNome", "Não identificado"),
    recipientId: directXmlText(dest, "CNPJ", directXmlText(dest, "CPF", "Não identificado")),
    number: directXmlText(ide, "nNF", "Não identificado"),
    series: directXmlText(ide, "serie", "Não identificado"),
    issueDate: directXmlText(ide, "dhEmi", directXmlText(ide, "dEmi", "Não identificado")).slice(0, 10),
    amount: parseMoneyToNumber(directXmlText(total, "vNF", "0")),
    accessKey: accessKey || "Não identificada",
    products,
    rawText: xml,
  };
}

function hasUsefulBoletoData(documentData) {
  return Boolean(
    documentData.code ||
      documentData.amount ||
      documentData.dueDate !== "Não identificado" ||
      documentData.beneficiary !== "Não identificado",
  );
}

async function convertCurrent() {
  if (state.isProcessing) return;
  const typedText = elements.rawText.value.trim();

  if (!state.activeSource && !typedText) {
    setStatus("Adicione um documento ou cole um texto antes de converter.", true);
    elements.dropZone.focus();
    return;
  }

  state.isProcessing = true;
  elements.convertBtn.disabled = true;
  setStatus("");

  try {
    let documentData;
    let extractedText = typedText;
    const source = state.activeSource;

    if (source?.kind === "xml") {
      documentData = parseNfeXml(source.text, source.name);
    } else {
      if (!extractedText && ["image", "pdf"].includes(source?.kind)) {
        extractedText = await recognizeDocument(source.source);
        elements.rawText.value = extractedText;
      } else if (!extractedText && source?.kind === "text") {
        extractedText = source.text;
      }

      if (!extractedText) throw new Error("Não foi encontrado texto para organizar.");
      documentData = parseBoleto(extractedText, source?.name || "Texto colado");
      if (!hasUsefulBoletoData(documentData)) {
        throw new Error("O texto foi lido, mas não encontrei campos de boleto. Confira o texto e tente novamente.");
      }
    }

    state.documents.unshift(documentData);
    renderDocuments();
    setStatus(`${documentData.type === "nfe" ? "NF-e" : "Boleto"} organizado e enviado para a lista.`);
    showToast("Documento adicionado ao resumo");
    window.setTimeout(() => clearCurrent(), 950);
  } catch (error) {
    setStatus(error.message || "Não foi possível converter o documento.", true);
  } finally {
    state.isProcessing = false;
    elements.convertBtn.disabled = false;
  }
}

function field(label, value, { wide = false, money = false } = {}) {
  return `
    <div class="field${wide ? " wide" : ""}">
      <span>${escapeHtml(label)}</span>
      <strong class="${money ? "money" : ""}" title="${escapeHtml(value)}">${escapeHtml(value)}</strong>
    </div>`;
}

function renderDocumentCard(documentData) {
  const isNfe = documentData.type === "nfe";
  const subtitle = isNfe
    ? `NF-e nº ${documentData.number} · ${documentData.products.length} produto(s)`
    : `${documentData.bank} · vence ${documentData.dueDate}`;
  const fields = isNfe
    ? [
        field("Emitente", documentData.issuer, { wide: true }),
        field("Destinatário", documentData.recipient),
        field("Emissão", documentData.issueDate),
        field("Valor total", formatMoney(documentData.amount), { money: true }),
        field("NF-e / Série", `${documentData.number} / ${documentData.series}`),
        field("Chave de acesso", documentData.accessKey, { wide: true }),
      ].join("")
    : [
        field("Beneficiário", documentData.beneficiary, { wide: true }),
        field("Pagador", documentData.payer),
        field("CPF/CNPJ", documentData.documentId),
        field("Vencimento", documentData.dueDate),
        field("Valor", formatMoney(documentData.amount), { money: true }),
        field("Linha digitável", formatBoletoCode(documentData.code), { wide: true }),
      ].join("");

  return `
    <article class="document-card" data-id="${escapeHtml(documentData.id)}">
      <div class="document-card-header">
        <div class="doc-kind">
          <div class="doc-kind-icon">${isNfe ? "NF" : "BL"}</div>
          <div>
            <strong title="${escapeHtml(documentData.title)}">${escapeHtml(documentData.title)}</strong>
            <small>${escapeHtml(subtitle)}</small>
          </div>
        </div>
        <button class="delete-document" type="button" data-delete-id="${escapeHtml(documentData.id)}" aria-label="Excluir documento">×</button>
      </div>
      <div class="field-grid">${fields}</div>
    </article>`;
}

function renderDocuments() {
  const count = state.documents.length;
  elements.documentList.innerHTML = state.documents.map(renderDocumentCard).join("");
  elements.emptyState.hidden = count > 0;
  elements.documentCount.textContent = `${count} ${count === 1 ? "item" : "itens"}`;
  elements.summarizeBtn.disabled = count === 0;
  elements.clearAllBtn.disabled = count === 0;

  if (!count) {
    elements.summarySection.hidden = true;
    elements.summaryOutput.textContent = "";
  }
}

function buildSummary() {
  const boletos = state.documents.filter((item) => item.type === "boleto");
  const nfes = state.documents.filter((item) => item.type === "nfe");
  const total = state.documents.reduce((sum, item) => sum + (item.amount || 0), 0);
  const lines = [
    "RESUMO DE DOCUMENTOS",
    `Gerado em ${new Intl.DateTimeFormat("pt-BR", { dateStyle: "long", timeStyle: "short" }).format(new Date())}`,
    "",
    `Documentos: ${state.documents.length}`,
    `Boletos: ${boletos.length}`,
    `Notas fiscais: ${nfes.length}`,
    `Valor total: ${formatMoney(total)}`,
    "",
  ];

  state.documents.forEach((item, index) => {
    lines.push(`${index + 1}. ${item.type === "nfe" ? "NF-e" : "BOLETO"} — ${item.title}`);
    if (item.type === "boleto") {
      lines.push(`   Banco: ${item.bank}`);
      lines.push(`   Beneficiário: ${item.beneficiary}`);
      lines.push(`   Pagador: ${item.payer}`);
      lines.push(`   Vencimento: ${item.dueDate}`);
      lines.push(`   Valor: ${formatMoney(item.amount)}`);
      lines.push(`   Linha digitável: ${formatBoletoCode(item.code)}`);
    } else {
      lines.push(`   Emitente: ${item.issuer} (${item.issuerId})`);
      lines.push(`   Destinatário: ${item.recipient} (${item.recipientId})`);
      lines.push(`   NF-e: ${item.number} · Série: ${item.series}`);
      lines.push(`   Emissão: ${item.issueDate}`);
      lines.push(`   Valor: ${formatMoney(item.amount)}`);
      lines.push(`   Chave: ${item.accessKey}`);
      lines.push(`   Produtos (${item.products.length}):`);
      item.products.forEach((product) => {
        lines.push(`     • ${product.name} — ${product.quantity} ${product.unit} — ${formatMoney(product.value)}`);
      });
    }
    lines.push("");
  });

  return { text: lines.join("\n").trim(), boletos: boletos.length, nfes: nfes.length, total };
}

function summarizeAll() {
  if (!state.documents.length) return;
  const summary = buildSummary();
  elements.summaryStats.innerHTML = `
    <div class="stat"><span>Documentos</span><strong>${state.documents.length}</strong></div>
    <div class="stat"><span>Boletos / NF-e</span><strong>${summary.boletos} / ${summary.nfes}</strong></div>
    <div class="stat"><span>Valor total</span><strong>${escapeHtml(formatMoney(summary.total))}</strong></div>`;
  elements.summaryOutput.textContent = summary.text;
  elements.summarySection.hidden = false;
  elements.summarySection.scrollIntoView({ behavior: "smooth", block: "start" });
}

async function copySummary() {
  try {
    await navigator.clipboard.writeText(elements.summaryOutput.textContent);
    showToast("Resumo copiado");
  } catch {
    const selection = window.getSelection();
    const range = document.createRange();
    range.selectNodeContents(elements.summaryOutput);
    selection.removeAllRanges();
    selection.addRange(range);
    showToast("Resumo selecionado — pressione Ctrl+C");
  }
}

function downloadSummary() {
  const blob = new Blob([elements.summaryOutput.textContent], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `resumo-documentos-${new Date().toISOString().slice(0, 10)}.txt`;
  link.click();
  URL.revokeObjectURL(url);
}

elements.dropZone.addEventListener("click", (event) => {
  if (event.target.closest(".preview-area")) return;
  elements.fileInput.click();
});

elements.dropZone.addEventListener("keydown", (event) => {
  if (["Enter", " "].includes(event.key)) {
    event.preventDefault();
    elements.fileInput.click();
  }
});

elements.fileInput.addEventListener("change", () => handleFile(elements.fileInput.files[0]));

["dragenter", "dragover"].forEach((eventName) => {
  elements.dropZone.addEventListener(eventName, (event) => {
    event.preventDefault();
    elements.dropZone.classList.add("is-dragging");
  });
});

["dragleave", "drop"].forEach((eventName) => {
  elements.dropZone.addEventListener(eventName, (event) => {
    event.preventDefault();
    elements.dropZone.classList.remove("is-dragging");
  });
});

elements.dropZone.addEventListener("drop", (event) => handleFile(event.dataTransfer.files[0]));

document.addEventListener("paste", (event) => {
  const imageItem = [...(event.clipboardData?.items || [])].find((item) => item.type.startsWith("image/"));
  if (imageItem) {
    event.preventDefault();
    const file = imageItem.getAsFile();
    const extension = file.type.split("/")[1] || "png";
    handleFile(new File([file], `imagem-colada-${Date.now()}.${extension}`, { type: file.type }));
    showToast("Imagem colada com sucesso");
    return;
  }

  if (document.activeElement === elements.rawText) return;
  const pastedText = event.clipboardData?.getData("text/plain")?.trim();
  if (pastedText && pastedText.length > 10) {
    elements.rawText.value = pastedText;
    setStatus("Texto colado. Clique em “Ler e organizar”.");
    showToast("Texto colado com sucesso");
  }
});

elements.clearCurrentBtn.addEventListener("click", (event) => {
  event.stopPropagation();
  clearCurrent();
});

elements.convertBtn.addEventListener("click", convertCurrent);
elements.summarizeBtn.addEventListener("click", summarizeAll);
elements.copySummaryBtn.addEventListener("click", copySummary);
elements.downloadSummaryBtn.addEventListener("click", downloadSummary);

elements.documentList.addEventListener("click", (event) => {
  const button = event.target.closest("[data-delete-id]");
  if (!button) return;
  state.documents = state.documents.filter((item) => item.id !== button.dataset.deleteId);
  renderDocuments();
});

elements.clearAllBtn.addEventListener("click", () => {
  state.documents = [];
  renderDocuments();
  showToast("Lista limpa");
});

window.addEventListener("beforeunload", cleanupObjectUrl);
renderDocuments();
