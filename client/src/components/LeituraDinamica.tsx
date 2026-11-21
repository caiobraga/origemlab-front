import { useEffect, useState } from "react";
import { CalendarClock, Check, Clock3, Copy, Loader2, RefreshCw, Users, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import EditalMarkdown, { type FonteEdital } from "@/components/EditalMarkdown";
import { fetchLeituraDinamica, leituraParaMarkdown, type LeituraDinamica as Leitura } from "@/lib/editalLeituraApi";
import { useAuth } from "@/contexts/AuthContext";
import { useUserProfile } from "@/hooks/useUserProfile";

type Props = { editalId: string; titulo: string };

const DESTAQUES = [
  { key: "valor_por_projeto", label: "Valor por projeto", icon: Wallet },
  { key: "prazo_submissao", label: "Submissão até", icon: CalendarClock },
  { key: "duracao", label: "Duração", icon: Clock3 },
  { key: "publico", label: "Quem pode participar", icon: Users },
] as const;

/**
 * "Leitura dinâmica": principais pontos do edital (cronograma, valor por projeto, áreas, público-alvo,
 * uso dos recursos, pontuação, demais pontos), gerados por IA a partir do texto integral do edital.
 */
export default function LeituraDinamica({ editalId, titulo }: Props) {
  const { user } = useAuth();
  const { profile } = useUserProfile();
  const [leitura, setLeitura] = useState<Leitura | null>(null);
  const [loading, setLoading] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);

  const carregar = async (force = false) => {
    setLoading(true);
    setErro(null);
    try {
      setLeitura(await fetchLeituraDinamica(editalId, { force }));
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível gerar a leitura do edital.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!user) return;
    setLeitura(null);
    void carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editalId, user?.id]);

  const copiar = async () => {
    if (!leitura) return;
    try {
      await navigator.clipboard.writeText(leituraParaMarkdown(titulo, leitura));
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch {
      /* clipboard indisponível */
    }
  };

  if (!user) {
    return <p className="text-sm text-gray-600">Entre na sua conta para ver os principais pontos deste edital.</p>;
  }

  if (loading && !leitura) {
    return (
      <div className="flex items-start gap-3 py-6 text-sm text-gray-600">
        <Loader2 className="w-5 h-5 animate-spin text-primary shrink-0" />
        <div>
          <p className="font-medium text-gray-800">Lendo o edital completo…</p>
          <p>Na primeira abertura a IA lê o edital e os anexos inteiros. Leva cerca de 30 segundos.</p>
        </div>
      </div>
    );
  }

  if (erro) {
    return (
      <div className="flex flex-wrap items-center gap-3 text-sm text-gray-700">
        <span>{erro}</span>
        <Button size="sm" variant="outline" onClick={() => void carregar()}>
          Tentar novamente
        </Button>
      </div>
    );
  }

  if (!leitura) return null;
  const fontes: FonteEdital[] = leitura.fontes ?? [];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {DESTAQUES.map(({ key, label, icon: Icon }) => {
          const v = leitura.destaques[key];
          if (!v) return null;
          return (
            <div key={key} className="flex items-start gap-3 rounded-md border border-border bg-secondary/40 p-3">
              <Icon className="w-5 h-5 text-primary mt-0.5 shrink-0" />
              <div className="min-w-0">
                <div className="text-xs text-gray-600">{label}</div>
                <div className="font-semibold text-gray-900 break-words">{v}</div>
              </div>
            </div>
          );
        })}
      </div>

      {leitura.sem_pdf && (
        <p className="text-sm rounded-md border border-amber-200 bg-amber-50 p-3 text-amber-900">
          O PDF deste edital ainda não foi processado. Este resumo usa só os dados do catálogo e pode estar incompleto.
        </p>
      )}

      <div className="space-y-6">
        {leitura.secoes.map((s, i) => (
          <section key={s.chave} aria-labelledby={`leitura-${s.chave}`}>
            <h3 id={`leitura-${s.chave}`} className="text-base md:text-lg font-bold text-gray-900 mb-2">
              {i + 1}. {s.titulo}
            </h3>
            <EditalMarkdown fontes={fontes}>{s.conteudo_md}</EditalMarkdown>
          </section>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3 text-xs text-gray-500">
        <span>
          Gerado por IA a partir do texto integral do edital em{" "}
          {new Date(leitura.gerado_em).toLocaleDateString("pt-BR")}. As citações [n, p. X] indicam fonte e página — confira
          no edital antes de submeter.
        </span>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={copiar}>
            {copiado ? <Check className="w-4 h-4 mr-1" /> : <Copy className="w-4 h-4 mr-1" />}
            {copiado ? "Copiado" : "Copiar"}
          </Button>
          {profile?.isAdmin && (
            <Button size="sm" variant="ghost" disabled={loading} onClick={() => void carregar(true)} title="Regerar (admin)">
              <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
