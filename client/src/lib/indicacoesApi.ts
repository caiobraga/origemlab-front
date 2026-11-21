import type { DatabaseEdital } from "@/lib/editaisApi";
import { apiFetch } from "@/lib/backendApi";

export type EditalIndicacaoRow = {
  edital_id: string;
  user_id: string;
  score: number;
  motivos: string[];
  gerado_em: string;
};

export type EditalIndicacaoItem = {
  score: number;
  motivos: string[];
  /** Pontos a confirmar no edital (ex.: "Voltado a mulheres — confirme"). */
  alertas: string[];
  geradoEm: string;
  edital: DatabaseEdital;
};

export async function refreshMyIndicacoes(limit = 20, empresaId?: string | null): Promise<number> {
  const out = await apiFetch<{ refreshed: number }>("/api/indicacoes/refresh", {
    method: "POST",
    body: JSON.stringify({
      limit,
      ...(empresaId ? { empresa_id: empresaId } : {}),
    }),
  });
  return Number(out.refreshed ?? 0);
}

export async function fetchMyIndicacoes(
  userId: string,
  limit = 20,
  empresaId?: string | null,
): Promise<EditalIndicacaoItem[]> {
  const qs = new URLSearchParams({ limit: String(limit) });
  if (empresaId) qs.set("empresa_id", empresaId);
  const out = await apiFetch<{ rows: Array<any> }>(`/api/indicacoes?${qs.toString()}`, { method: "GET" });
  const rows = (out.rows ?? []) as Array<{
    score: number;
    motivos: string[] | null;
    alertas?: string[] | null;
    gerado_em: string;
    edital: DatabaseEdital | null;
  }>;

  return rows
    .filter((r) => r.edital != null)
    .map((r) => ({
      score: r.score,
      motivos: r.motivos ?? [],
      alertas: r.alertas ?? [],
      geradoEm: r.gerado_em,
      edital: r.edital as DatabaseEdital,
    }));
}

