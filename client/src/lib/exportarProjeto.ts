import type { Rascunho } from "./assistenteApi";

/**
 * Exporta o projeto escrito no assistente para Word (.docx) e PDF (impressão do navegador).
 * O texto das seções é markdown leve: títulos (#), listas (-, *, 1.), **negrito** e *itálico*.
 * Citações internas ([1, p. 3]) saem; marcadores [preencher: …] ficam destacados para a pessoa completar.
 */

type Trecho = { texto: string; negrito?: boolean; italico?: boolean; preencher?: boolean };
type Bloco =
  | { tipo: "titulo"; nivel: number; trechos: Trecho[] }
  | { tipo: "paragrafo"; trechos: Trecho[] }
  | { tipo: "item"; ordenado: boolean; numero: number; trechos: Trecho[] };

/** Mesmo formato de citação do chat: "[1, p. 3]", "[2]", "[1, p. 2-4; 3, p. 9]". */
const CITACAO_RE =
  /\s?\[(\d{1,2}(?:,\s*p(?:ág|ag)?\.?\s*\d+(?:\s*[-–]\s*\d+)?(?:\s*,\s*\d+(?:\s*[-–]\s*\d+)?)*)?(?:;\s*\d{1,2}(?:,\s*p(?:ág|ag)?\.?\s*\d+(?:\s*[-–]\s*\d+)?(?:\s*,\s*\d+(?:\s*[-–]\s*\d+)?)*)?)*)\](?!\()/g;

export function limparCitacoes(texto: string): string {
  return texto.replace(CITACAO_RE, "");
}

/** Quebra uma linha em trechos com negrito/itálico/[preencher]. Links markdown viram só o texto. */
export function trechosDaLinha(linha: string): Trecho[] {
  const s = linha.replace(/\[([^\]]+)\]\((?:[^)]+)\)/g, "$1");
  const out: Trecho[] = [];
  const re = /(\*\*[^*]+\*\*|__[^_]+__|\*[^*\s][^*]*\*|_[^_\s][^_]*_|\[preencher[^\]]*\])/gi;
  let ultimo = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    if (m.index > ultimo) out.push({ texto: s.slice(ultimo, m.index) });
    const t = m[0];
    if (/^\[preencher/i.test(t)) out.push({ texto: t, preencher: true });
    else if (t.startsWith("**") || t.startsWith("__")) out.push({ texto: t.slice(2, -2), negrito: true });
    else out.push({ texto: t.slice(1, -1), italico: true });
    ultimo = m.index + t.length;
  }
  if (ultimo < s.length) out.push({ texto: s.slice(ultimo) });
  return out.filter((t) => t.texto);
}

export function blocosDoTexto(texto: string): Bloco[] {
  const blocos: Bloco[] = [];
  let paragrafo: string[] = [];
  const fecharParagrafo = () => {
    if (paragrafo.length) blocos.push({ tipo: "paragrafo", trechos: trechosDaLinha(paragrafo.join(" ")) });
    paragrafo = [];
  };
  for (const bruta of limparCitacoes(texto).split("\n")) {
    const linha = bruta.trim();
    if (!linha) {
      fecharParagrafo();
      continue;
    }
    const titulo = linha.match(/^(#{1,6})\s+(.*)$/);
    const item = linha.match(/^[-*•]\s+(.*)$/);
    const numerado = linha.match(/^(\d+)[.)]\s+(.*)$/);
    if (titulo) {
      fecharParagrafo();
      blocos.push({ tipo: "titulo", nivel: titulo[1].length, trechos: trechosDaLinha(titulo[2]) });
    } else if (item) {
      fecharParagrafo();
      blocos.push({ tipo: "item", ordenado: false, numero: 0, trechos: trechosDaLinha(item[1]) });
    } else if (numerado) {
      fecharParagrafo();
      blocos.push({ tipo: "item", ordenado: true, numero: Number(numerado[1]), trechos: trechosDaLinha(numerado[2]) });
    } else {
      paragrafo.push(linha);
    }
  }
  fecharParagrafo();
  return blocos;
}

function nomeArquivo(r: Rascunho, ext: string): string {
  const base = (r.titulo || "projeto")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 70);
  return `${base || "projeto"}.${ext}`;
}

function baixarBlob(blob: Blob, nome: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

const hoje = () => new Date().toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" });

// ---------------------------------------------------------------------------
// Word

export async function baixarDocx(r: Rascunho): Promise<void> {
  const { AlignmentType, Document, HeadingLevel, Packer, Paragraph, TextRun } = await import("docx");
  const runs = (trechos: Trecho[]) =>
    trechos.map(
      (t) =>
        new TextRun({
          text: t.texto,
          bold: t.negrito,
          italics: t.italico,
          ...(t.preencher ? { highlight: "yellow" as const } : {}),
        }),
    );
  const NIVEIS = [HeadingLevel.HEADING_2, HeadingLevel.HEADING_3, HeadingLevel.HEADING_4];

  const filhos: InstanceType<typeof Paragraph>[] = [
    new Paragraph({ heading: HeadingLevel.TITLE, alignment: AlignmentType.CENTER, children: [new TextRun(r.titulo || "Projeto")] }),
  ];
  if (r.edital_titulo) {
    filhos.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 120 },
        children: [new TextRun({ text: `Edital: ${r.edital_titulo}`, italics: true })],
      }),
    );
  }
  filhos.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 360 },
      children: [new TextRun({ text: `Gerado no Origem.Lab em ${hoje()}`, size: 18, color: "666666" })],
    }),
  );

  r.secoes.forEach((sec, i) => {
    filhos.push(new Paragraph({ heading: HeadingLevel.HEADING_1, spacing: { before: 360, after: 120 }, children: [new TextRun(`${i + 1}. ${sec.titulo}`)] }));
    if (!sec.texto.trim()) {
      filhos.push(new Paragraph({ children: [new TextRun({ text: "[preencher: seção ainda não escrita]", highlight: "yellow" })] }));
      return;
    }
    for (const b of blocosDoTexto(sec.texto)) {
      if (b.tipo === "titulo") {
        filhos.push(new Paragraph({ heading: NIVEIS[Math.min(b.nivel, 3) - 1] ?? HeadingLevel.HEADING_4, children: runs(b.trechos) }));
      } else if (b.tipo === "item") {
        filhos.push(
          b.ordenado
            ? new Paragraph({ indent: { left: 360, hanging: 260 }, spacing: { after: 60 }, children: [new TextRun(`${b.numero}. `), ...runs(b.trechos)] })
            : new Paragraph({ bullet: { level: 0 }, spacing: { after: 60 }, children: runs(b.trechos) }),
        );
      } else {
        filhos.push(new Paragraph({ alignment: AlignmentType.JUSTIFIED, spacing: { after: 160, line: 300 }, children: runs(b.trechos) }));
      }
    }
  });

  const doc = new Document({
    creator: "Origem.Lab",
    title: r.titulo || "Projeto",
    styles: { default: { document: { run: { font: "Calibri", size: 22 } } } },
    sections: [{ properties: { page: { margin: { top: 1134, bottom: 1134, left: 1418, right: 1134 } } }, children: filhos }],
  });
  baixarBlob(await Packer.toBlob(doc), nomeArquivo(r, "docx"));
}

// ---------------------------------------------------------------------------
// PDF (via impressão do navegador: "Salvar como PDF")

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function htmlTrechos(trechos: Trecho[]): string {
  return trechos
    .map((t) => {
      let h = esc(t.texto);
      if (t.negrito) h = `<strong>${h}</strong>`;
      if (t.italico) h = `<em>${h}</em>`;
      if (t.preencher) h = `<mark>${h}</mark>`;
      return h;
    })
    .join("");
}

export function htmlDoProjeto(r: Rascunho): string {
  const corpo = r.secoes
    .map((sec, i) => {
      const blocos = sec.texto.trim() ? blocosDoTexto(sec.texto) : [];
      let html = "";
      let lista: "ul" | "ol" | null = null;
      const fecharLista = () => {
        if (lista) html += `</${lista}>`;
        lista = null;
      };
      for (const b of blocos) {
        if (b.tipo === "item") {
          const tag = b.ordenado ? "ol" : "ul";
          if (lista !== tag) {
            fecharLista();
            html += `<${tag}>`;
            lista = tag;
          }
          html += `<li>${htmlTrechos(b.trechos)}</li>`;
          continue;
        }
        fecharLista();
        html += b.tipo === "titulo" ? `<h3>${htmlTrechos(b.trechos)}</h3>` : `<p>${htmlTrechos(b.trechos)}</p>`;
      }
      fecharLista();
      return `<section><h2>${i + 1}. ${esc(sec.titulo)}</h2>${html || "<p><mark>[preencher: seção ainda não escrita]</mark></p>"}</section>`;
    })
    .join("");
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(r.titulo || "Projeto")}</title>
<style>
  @page { size: A4; margin: 2cm 2cm 2cm 2.5cm; }
  body { font-family: Georgia, "Times New Roman", serif; color: #111; font-size: 11.5pt; line-height: 1.5; }
  h1 { font-size: 20pt; text-align: center; margin: 0 0 6pt; }
  .meta { text-align: center; color: #555; font-size: 10pt; margin: 0 0 2pt; }
  .meta.edital { font-style: italic; }
  hr { border: 0; border-top: 1px solid #ccc; margin: 16pt 0 8pt; }
  h2 { font-size: 14pt; margin: 18pt 0 6pt; page-break-after: avoid; }
  h3 { font-size: 12pt; margin: 12pt 0 4pt; page-break-after: avoid; }
  p { margin: 0 0 8pt; text-align: justify; }
  ul, ol { margin: 0 0 8pt 18pt; padding: 0; }
  li { margin: 0 0 3pt; }
  mark { background: #fff59d; }
  section { break-inside: auto; }
</style></head><body>
<h1>${esc(r.titulo || "Projeto")}</h1>
${r.edital_titulo ? `<p class="meta edital">Edital: ${esc(r.edital_titulo)}</p>` : ""}
<p class="meta">Gerado no Origem.Lab em ${esc(hoje())}</p>
<hr>${corpo}</body></html>`;
}

/** Abre a impressão do navegador num iframe oculto (sem pop-up); a pessoa escolhe "Salvar como PDF". */
export function baixarPdf(r: Rascunho): void {
  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  iframe.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
  document.body.appendChild(iframe);
  const doc = iframe.contentDocument;
  if (!doc || !iframe.contentWindow) {
    iframe.remove();
    throw new Error("Não foi possível preparar o PDF.");
  }
  doc.open();
  doc.write(htmlDoProjeto(r));
  doc.close();
  const win = iframe.contentWindow;
  // Título do documento vira o nome sugerido do arquivo na janela de impressão.
  const tituloAnterior = document.title;
  document.title = nomeArquivo(r, "pdf").replace(/\.pdf$/, "");
  setTimeout(() => {
    win.focus();
    win.print();
    setTimeout(() => {
      document.title = tituloAnterior;
      iframe.remove();
    }, 1000);
  }, 250);
}

export function baixarMarkdown(r: Rascunho, markdown: string): void {
  baixarBlob(new Blob([limparCitacoes(markdown)], { type: "text/markdown;charset=utf-8" }), nomeArquivo(r, "md"));
}
