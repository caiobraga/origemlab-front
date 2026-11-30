import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Link } from "wouter";

export type FonteEdital = { id: number; nome: string; paginas: number | null };

/** Citação no formato "[1, p. 3]" / "[1, p. 2-4; 3, p. 9]" / "[2]". */
const CITACAO_RE =
  /\[(\d{1,2}(?:,\s*p(?:ág|ag)?\.?\s*\d+(?:\s*[-–]\s*\d+)?(?:\s*,\s*\d+(?:\s*[-–]\s*\d+)?)*)?(?:;\s*\d{1,2}(?:,\s*p(?:ág|ag)?\.?\s*\d+(?:\s*[-–]\s*\d+)?(?:\s*,\s*\d+(?:\s*[-–]\s*\d+)?)*)?)*)\](?!\()/g;

/** Transforma as citações em links "#cite:…" para renderizá-las como selos (sem tocar em links reais). */
export function marcarCitacoes(md: string): string {
  return md.replace(CITACAO_RE, (_m, inner: string) => `[${inner}](#cite:${encodeURIComponent(inner)})`);
}

function tituloCitacao(inner: string, fontes: FonteEdital[]): string {
  return inner
    .split(";")
    .map((parte) => {
      const [idRaw, ...resto] = parte.split(",");
      const fonte = fontes.find((f) => f.id === Number(idRaw.trim()));
      const nome = fonte ? fonte.nome.replace(/_/g, " ") : `Fonte ${idRaw.trim()}`;
      return resto.length ? `${nome}, ${resto.join(",").trim()}` : nome;
    })
    .join(" · ");
}

/** Markdown das respostas da IA sobre editais: tabelas (GFM) e citações [fonte, página] como selos. */
export default function EditalMarkdown({
  children,
  fontes = [],
  compact = false,
}: {
  children: string;
  fontes?: FonteEdital[];
  compact?: boolean;
}) {
  const text = compact ? "text-sm" : "text-sm md:text-[15px]";
  return (
    <div className={`${text} leading-relaxed text-gray-800 break-words`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: ({ node, ...props }) => <h3 className="font-bold text-base mt-3 mb-1.5 text-gray-900" {...props} />,
          h2: ({ node, ...props }) => <h3 className="font-bold text-base mt-3 mb-1.5 text-gray-900" {...props} />,
          h3: ({ node, ...props }) => <h4 className="font-semibold mt-3 mb-1 text-gray-900" {...props} />,
          h4: ({ node, ...props }) => <h5 className="font-semibold mt-2 mb-1 text-gray-900" {...props} />,
          p: ({ node, ...props }) => <p className="mb-2 last:mb-0" {...props} />,
          ul: ({ node, ...props }) => <ul className="list-disc pl-5 mb-2 space-y-1" {...props} />,
          ol: ({ node, ...props }) => <ol className="list-decimal pl-5 mb-2 space-y-1" {...props} />,
          strong: ({ node, ...props }) => <strong className="font-semibold text-gray-900" {...props} />,
          table: ({ node, ...props }) => (
            <div className="my-2 overflow-x-auto rounded border border-border">
              <table className="w-full text-left text-[13px] border-collapse" {...props} />
            </div>
          ),
          thead: ({ node, ...props }) => <thead className="bg-secondary" {...props} />,
          th: ({ node, ...props }) => <th className="px-2.5 py-1.5 font-semibold text-gray-900 border-b border-border" {...props} />,
          td: ({ node, ...props }) => <td className="px-2.5 py-1.5 align-top border-b border-border/60" {...props} />,
          code: ({ node, ...props }) => <code className="bg-gray-100 px-1 py-0.5 rounded text-[13px] font-mono" {...props} />,
          blockquote: ({ node, ...props }) => <blockquote className="border-l-4 border-primary/40 pl-3 my-2 text-gray-700" {...props} />,
          a: ({ node, href, children: label, ...props }) => {
            if (href?.startsWith("#cite:")) {
              const inner = decodeURIComponent(href.slice(6));
              return (
                <span
                  title={tituloCitacao(inner, fontes)}
                  className="inline-flex items-center mx-0.5 px-1.5 rounded bg-primary/10 text-primary text-[11px] font-medium align-baseline whitespace-nowrap cursor-help"
                >
                  {label}
                </span>
              );
            }
            // Links internos (ex.: /edital/<id> sugerido pelo assistente) navegam na mesma aba.
            if (href?.startsWith("/") && !href.startsWith("//")) {
              return (
                <Link href={href} className="text-primary underline font-medium hover:text-primary/80">
                  {label}
                </Link>
              );
            }
            return (
              <a href={href} className="text-primary underline hover:text-primary/80" target="_blank" rel="noopener noreferrer" {...props}>
                {label}
              </a>
            );
          },
        }}
      >
        {marcarCitacoes(children)}
      </ReactMarkdown>
    </div>
  );
}
