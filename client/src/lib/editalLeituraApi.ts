import { apiFetch } from "./backendApi";

export type SecaoLeitura = { chave: string; titulo: string; conteudo_md: string };

export type LeituraDinamica = {
  versao: number;
  secoes: SecaoLeitura[];
  destaques: {
    valor_por_projeto: string | null;
    prazo_submissao: string | null;
    duracao: string | null;
    publico: string | null;
  };
  fontes?: Array<{ id: number; nome: string; paginas: number | null }>;
  modelo: string;
  sem_pdf: boolean;
  gerado_em: string;
};

/** Leitura dinâmica (principais pontos) do edital. 1ª vez gera com IA (~20–40 s); depois vem do cache. */
export async function fetchLeituraDinamica(editalId: string, opts: { force?: boolean } = {}): Promise<LeituraDinamica> {
  const q = opts.force ? "?force=1" : "";
  const out = await apiFetch<{ leitura: LeituraDinamica }>(`/api/editais/${encodeURIComponent(editalId)}/leitura${q}`);
  return out.leitura;
}

export function leituraParaMarkdown(titulo: string, l: LeituraDinamica): string {
  return [`# ${titulo}`, "", ...l.secoes.flatMap((s) => [`## ${s.titulo}`, "", s.conteudo_md, ""])].join("\n");
}
